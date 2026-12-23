import { describe, expect, it } from 'vitest';
import {
  buildDynamicStatusOptions,
  detectStatusField,
  extractRecordStatus,
  filterRecordsByStatuses,
  normalizeStatusValue,
  resolveStatusSemanticTone,
  toggleStatusSelection
} from '../../src/utils/multiSelectStatusFilter';
import { filterAndSortResolutions } from '../../src/utils/lhseResolutions';
import { buildKpiEvaluationsCsvExport } from '../../src/utils/kpiExport';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  LhseMeetingResolutionRecord
} from '../../src/types/enterprise';

describe('Multi-Select Dynamic Status Filter utilities', () => {
  it('detects canonical status fields across diverse record schemas', () => {
    expect(detectStatusField([])).toBeNull();
    expect(detectStatusField([{ id: '1', name: 'No status field' }])).toBeNull();
    expect(detectStatusField([{ id: '1', status: 'OPEN' }])).toBe('status');
    expect(detectStatusField([{ id: '1', employmentStatus: 'ACTIVE' }])).toBe('employmentStatus');
    expect(detectStatusField([{ id: '1', rsvpStatus: 'CONFIRMED' }])).toBe('rsvpStatus');
    expect(detectStatusField([{ id: '1', approvalStatus: 'PENDING' }])).toBe('approvalStatus');
    expect(detectStatusField([{ id: '1', attendanceStatus: 'PRESENT' }])).toBe('attendanceStatus');
  });

  it('normalizes status values safely and ignores invalid or overly long values', () => {
    expect(normalizeStatusValue('  ACTIVE  ')).toBe('ACTIVE');
    expect(normalizeStatusValue('')).toBeNull();
    expect(normalizeStatusValue('   ')).toBeNull();
    expect(normalizeStatusValue(null)).toBeNull();
    expect(normalizeStatusValue(123)).toBeNull();
    expect(normalizeStatusValue('A'.repeat(49))).toBeNull();
  });

  it('extracts status via field key or custom accessor', () => {
    const row = { id: 'r1', status: 'IN_PROGRESS', nested: { state: 'APPROVED' } };
    expect(extractRecordStatus(row, 'status')).toBe('IN_PROGRESS');
    expect(extractRecordStatus(row, (r) => r.nested.state)).toBe('APPROVED');
    expect(extractRecordStatus(row, null)).toBeNull();
  });

  it('resolves semantic tones accurately across ERP statuses', () => {
    expect(resolveStatusSemanticTone('APPROVED')).toBe('success');
    expect(resolveStatusSemanticTone('IMPLEMENTED')).toBe('success');
    expect(resolveStatusSemanticTone('PENDING')).toBe('warning');
    expect(resolveStatusSemanticTone('IN_PROGRESS')).toBe('warning');
    expect(resolveStatusSemanticTone('REJECTED')).toBe('danger');
    expect(resolveStatusSemanticTone('OVERDUE')).toBe('danger');
    expect(resolveStatusSemanticTone('CANCELLED')).toBe('neutral');
    expect(resolveStatusSemanticTone('ARCHIVED')).toBe('neutral');
    expect(resolveStatusSemanticTone('CUSTOM_WORKFLOW_STATE')).toBe('info');
  });

  it('builds dynamic status options with live counts, known ordering, and preserved active selections', () => {
    const rows = [
      { id: '1', status: 'OPEN' },
      { id: '2', status: 'OPEN' },
      { id: '3', status: 'RESOLVED' },
      { id: '4', status: 'CUSTOM_STATE' }
    ];

    const options = buildDynamicStatusOptions(rows, {
      lang: 'en',
      knownStatuses: [
        { value: 'OPEN', label: 'Open' },
        { value: 'IN_PROGRESS', label: 'In Progress' },
        { value: 'RESOLVED', label: 'Resolved' }
      ],
      includeZeroCountKnown: true,
      selectedValues: ['ARCHIVED']
    });

    // Known statuses appear first in declared order, followed by discovered + selected statuses
    expect(options.map((o) => o.value)).toEqual([
      'OPEN',
      'IN_PROGRESS',
      'RESOLVED',
      'CUSTOM_STATE',
      'ARCHIVED'
    ]);
    expect(options.find((o) => o.value === 'OPEN')).toMatchObject({
      label: 'Open',
      count: 2,
      tone: 'warning'
    });
    expect(options.find((o) => o.value === 'IN_PROGRESS')).toMatchObject({
      label: 'In Progress',
      count: 0,
      tone: 'warning'
    });
    expect(options.find((o) => o.value === 'ARCHIVED')).toMatchObject({
      count: 0,
      tone: 'neutral'
    });
  });

  it('filters records by union of selected statuses case-insensitively and returns all when empty', () => {
    const rows = [
      { id: '1', employmentStatus: 'ACTIVE' },
      { id: '2', employmentStatus: 'PROBATION' },
      { id: '3', employmentStatus: 'ON_LEAVE' },
      { id: '4', employmentStatus: 'TERMINATED' }
    ];

    expect(filterRecordsByStatuses(rows, [])).toHaveLength(4);
    expect(
      filterRecordsByStatuses(rows, ['active', 'ON_LEAVE']).map((r) => r.id)
    ).toEqual(['1', '3']);
    expect(
      filterRecordsByStatuses(rows, ['PROBATION', 'TERMINATED'], (r) => r.employmentStatus).map(
        (r) => r.id
      )
    ).toEqual(['2', '4']);
  });

  it('toggles status selections immutably', () => {
    const initial = ['OPEN'];
    const added = toggleStatusSelection(initial, 'IN_PROGRESS');
    expect(added).toEqual(['OPEN', 'IN_PROGRESS']);
    expect(initial).toEqual(['OPEN']);

    const removed = toggleStatusSelection(added, 'OPEN');
    expect(removed).toEqual(['IN_PROGRESS']);
  });

  it('supports multi-select status arrays in filterAndSortResolutions', () => {
    const base: LhseMeetingResolutionRecord = {
      id: 'res-1',
      organizationId: 'LHSE',
      departmentId: 'ADM-FIN',
      resolutionCode: 'RES-26-001',
      resolutionNumber: '001/2026',
      meetingId: 'mtg-1',
      meetingTitle: 'Board Meeting',
      subject: 'Test Subject',
      decisionText: 'Test Decision',
      responsiblePersonName: 'Officer A',
      targetDeadline: '2026-06-15',
      priority: 'NORMAL',
      status: 'OPEN',
      createdAt: '2026-06-01T00:00:00.000Z',
      createdBy: 'uid-1',
      version: 1
    };

    const records: LhseMeetingResolutionRecord[] = [
      { ...base, id: 'r1', status: 'OPEN' },
      { ...base, id: 'r2', status: 'IN_PROGRESS' },
      { ...base, id: 'r3', status: 'IMPLEMENTED' },
      { ...base, id: 'r4', status: 'DEFERRED' }
    ];

    expect(
      filterAndSortResolutions(records, { status: ['OPEN', 'DEFERRED'], todayIso: '2026-06-10' }).map(
        (r) => r.id
      )
    ).toEqual(['r1', 'r4']);

    expect(
      filterAndSortResolutions(records, { status: [], todayIso: '2026-06-10' })
    ).toHaveLength(4);
  });

  it('supports multi-select status arrays in buildKpiEvaluationsCsvExport', () => {
    const employees: EmployeeRecord[] = [
      {
        id: 'emp-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-HR',
        unitType: 'DEPARTMENT',
        employeeCode: 'LHSE-001',
        fullNameLo: 'ສົມຊາຍ',
        fullNameEn: 'Somchai',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        hireDate: '2024-01-01',
        createdAt: '2024-01-01T00:00:00.000Z',
        createdBy: 'admin',
        version: 1
      }
    ];

    const baseEval: KpiEvaluationRecord = {
      id: 'kpi-1',
      organizationId: 'LHSE',
      departmentId: 'ADM-HR',
      employeeId: 'emp-1',
      cycleLabel: '2026-Q1',
      cycleType: 'QUARTERLY',
      indicators: [
        { name: 'Delivery', weightPercent: 100, targetValue: '100%', selfScore: 85, supervisorScore: 90 }
      ],
      weightedScore: 90,
      status: 'FINAL_APPROVED',
      createdAt: '2026-03-31T00:00:00.000Z',
      createdBy: 'admin',
      version: 1
    };

    const evals: KpiEvaluationRecord[] = [
      { ...baseEval, id: 'kpi-1', status: 'FINAL_APPROVED', weightedScore: 90 },
      { ...baseEval, id: 'kpi-2', status: 'HR_REVIEW', weightedScore: 80 },
      { ...baseEval, id: 'kpi-3', status: 'DRAFT', weightedScore: 70 }
    ];

    const multi = buildKpiEvaluationsCsvExport({
      evaluations: evals,
      employees,
      lang: 'en',
      statusFilter: ['FINAL_APPROVED', 'DRAFT']
    });
    expect(multi.exportedCount).toBe(2);
    expect(multi.averageScore).toBe(80);

    const emptyAll = buildKpiEvaluationsCsvExport({
      evaluations: evals,
      employees,
      lang: 'en',
      statusFilter: []
    });
    expect(emptyAll.exportedCount).toBe(3);
  });
});
