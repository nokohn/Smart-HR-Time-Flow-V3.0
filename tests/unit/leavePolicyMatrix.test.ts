import { describe, expect, it } from 'vitest';
import {
  LHSE_LEAVE_POLICY_PRESETS,
  buildSanitizedLeaveTypePayload,
  computeAccrualRatePerPeriod,
  normalizeLeavePolicy,
  resolveTenureBonusDays,
  simulateLeaveAccrual
} from '../../src/utils/leavePolicyMatrix';
import type { LeaveTypeRecord } from '../../src/types/enterprise';

describe('Leave Policy & Accrual Rule Configuration Matrix', () => {
  it('computes accurate accrual rates per period across all frequencies', () => {
    expect(computeAccrualRatePerPeriod(15, 'MONTHLY')).toBe(1.25);
    expect(computeAccrualRatePerPeriod(16, 'QUARTERLY')).toBe(4);
    expect(computeAccrualRatePerPeriod(30, 'ANNUAL_UPFRONT')).toBe(30);
    expect(computeAccrualRatePerPeriod(105, 'PER_EVENT')).toBe(105);
  });

  it('normalizes legacy leave_types records with safe backward-compatible defaults', () => {
    const legacy: LeaveTypeRecord = {
      id: 'lt-annual',
      organizationId: 'LHSE',
      departmentId: 'ADM-FIN',
      code: 'annual',
      nameLo: 'ລາພັກປະຈຳປີ',
      nameEn: 'Annual Leave',
      annualEntitlementDays: 15,
      allowPartialDay: true,
      approvalStatus: 'APPROVED',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'uid-1',
      version: 1
    };

    const norm = normalizeLeavePolicy(legacy);
    expect(norm.code).toBe('ANNUAL');
    expect(norm.isPaid).toBe(true);
    expect(norm.accrualFrequency).toBe('ANNUAL_UPFRONT');
    expect(norm.accrualRatePerPeriod).toBe(15);
    expect(norm.maxCarryOverDays).toBe(0);
    expect(norm.probationWaitingDays).toBe(0);
    expect(norm.genderScope).toBe('ALL');
  });

  it('resolves highest qualifying tenure bonus tier', () => {
    const tiers = [
      { minYears: 3, bonusDays: 1 },
      { minYears: 5, bonusDays: 3 },
      { minYears: 10, bonusDays: 5 }
    ];
    expect(resolveTenureBonusDays(tiers, 2)).toBe(0);
    expect(resolveTenureBonusDays(tiers, 3)).toBe(1);
    expect(resolveTenureBonusDays(tiers, 6)).toBe(3);
    expect(resolveTenureBonusDays(tiers, 12)).toBe(5);
  });

  it('simulates monthly accrual, carry-over cap/expiry, tenure bonus, and mid-year probation lockout', () => {
    const annualPreset = LHSE_LEAVE_POLICY_PRESETS.find((p) => p.code === 'ANNUAL')!;
    const policy = normalizeLeavePolicy(
      buildSanitizedLeaveTypePayload({
        id: 'lt-annual-sim',
        departmentId: 'ADM-FIN',
        ...annualPreset,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'uid-admin',
        version: 1
      })
    );

    // Existing employee with 5 yrs tenure (+3d bonus -> 18d/yr = 1.5d/mo) and 8d prior unused (capped at 5d, expires after March)
    const existingSim = simulateLeaveAccrual({
      policy,
      tenureYears: 5,
      hireMonthInYear: 0,
      priorYearUnusedDays: 8,
      lang: 'lo'
    });

    expect(existingSim.baseAnnualDays).toBe(15);
    expect(existingSim.tenureBonusDays).toBe(3);
    expect(existingSim.effectiveAnnualDays).toBe(18);
    expect(existingSim.appliedCarryOverDays).toBe(5);
    expect(existingSim.forfeitedCarryOverDays).toBe(3);
    // Month 3 (March): 3 * 1.5 = 4.5 accrued + 5 carry-over = 9.5 available
    expect(existingSim.months[2].carryOverAvailable).toBe(5);
    expect(existingSim.months[2].totalAvailable).toBe(9.5);
    // Month 4 (April): carry-over expired -> 4 * 1.5 = 6.0 available
    expect(existingSim.months[3].carryOverAvailable).toBe(0);
    expect(existingSim.months[3].carryOverExpired).toBe(5);
    expect(existingSim.months[3].totalAvailable).toBe(6);
    expect(existingSim.yearEndAvailableDays).toBe(18);

    // Mid-year hire in July (month 7) with 90-day probation (~3 months lockout -> eligible from month 10)
    const newHireSim = simulateLeaveAccrual({
      policy,
      tenureYears: 0,
      hireMonthInYear: 7,
      priorYearUnusedDays: 4,
      lang: 'en'
    });
    expect(newHireSim.appliedCarryOverDays).toBe(0);
    expect(newHireSim.effectiveAnnualDays).toBe(7.5); // 6/12 of 15 days
    expect(newHireSim.months[6].eligibleForUse).toBe(false); // July
    expect(newHireSim.months[8].eligibleForUse).toBe(false); // Sep
    expect(newHireSim.months[9].eligibleForUse).toBe(true); // Oct
  });

  it('sanitizes payloads within firebase-blueprint volumetric boundaries', () => {
    const payload = buildSanitizedLeaveTypePayload({
      id: 'lt custom id!@#',
      departmentId: 'ADM-FIN',
      code: '  special_long_code  ',
      nameLo: 'ລາພິເສດ',
      nameEn: 'Special Leave',
      annualEntitlementDays: 999,
      allowPartialDay: true,
      isPaid: true,
      accrualFrequency: 'MONTHLY',
      prorateOnHire: true,
      probationWaitingDays: 9000,
      maxCarryOverDays: 400,
      carryOverExpiryMonth: 15,
      maxConsecutiveDays: 500,
      requiresDocumentAfterDays: 90,
      genderScope: 'ALL',
      tenureBonusTiers: Array.from({ length: 15 }, (_, i) => ({ minYears: i + 1, bonusDays: i + 1 })),
      notes: 'x'.repeat(800),
      approvalStatus: 'NEEDS_APPROVAL',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'uid-1',
      version: 1
    });

    expect(payload.id).toMatch(/^[a-zA-Z0-9_\-]+$/);
    expect(payload.annualEntitlementDays).toBe(365);
    expect(payload.probationWaitingDays).toBe(730);
    expect(payload.maxCarryOverDays).toBe(180);
    expect(payload.carryOverExpiryMonth).toBe(12);
    expect(payload.maxConsecutiveDays).toBe(365);
    expect(payload.requiresDocumentAfterDays).toBe(60);
    expect(payload.tenureBonusTiers?.length).toBe(10);
    expect(payload.notes?.length).toBe(500);
  });
});
