import { describe, expect, it } from 'vitest';
import {
  buildMilestoneAlertIdempotencyKey,
  buildMilestoneAlertNotificationCopy,
  buildMilestoneEmailMailtoHref,
  buildMilestoneNotificationDocId,
  computeCalendarDaysBetween,
  findApproachingMonthlyKpiMilestones,
  KPI_MILESTONE_ALERT_DAYS_KEY,
  KPI_MILESTONE_ALERTS_ENABLED_KEY,
  resolveKpiMilestoneAlertConfig
} from '../../src/utils/kpiMilestoneAlerts';
import type {
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  SystemSettingRecord
} from '../../src/types/enterprise';

function makeMonthlyPlan(overrides: Partial<EmployeeKpiTargetRecord> = {}): EmployeeKpiTargetRecord {
  return {
    id: 'ekpi-2026-m04-emp-01',
    organizationId: 'LHSE',
    employeeId: 'emp-01',
    linkedUserId: 'uid-emp-01',
    departmentId: 'ADM-FIN',
    fiscalYear: 2026,
    quarter: 'Q2',
    cycleLabel: '2026-04',
    targets: [],
    totalTargetWeightPercent: 100,
    milestones: [
      {
        id: 'ms-1',
        titleLo: 'ສົ່ງບົດລາຍງານຕົ້ນເດືອນ',
        titleEn: 'Early-Month Financial Report',
        quarterMonth: 1,
        dueDate: '2026-04-10',
        deliverableTarget: '30%',
        weightPercent: 30,
        status: 'ACHIEVED',
        completionPercent: 100
      },
      {
        id: 'ms-2',
        titleLo: 'ກວດສອບກາງເດືອນ',
        titleEn: 'Mid-Month Audit Review',
        quarterMonth: 2,
        dueDate: '2026-04-20',
        deliverableTarget: '65%',
        weightPercent: 30,
        status: 'IN_PROGRESS',
        completionPercent: 50
      },
      {
        id: 'ms-3',
        titleLo: 'ປິດບັນຊີທ້າຍເດືອນ',
        titleEn: 'Month-End Reconciliation',
        quarterMonth: 3,
        dueDate: '2026-04-30',
        deliverableTarget: '100%',
        weightPercent: 40,
        status: 'PENDING',
        completionPercent: 0
      }
    ],
    totalMilestoneWeightPercent: 100,
    overallAttainmentPercent: 55,
    milestoneProgressPercent: 45,
    status: 'IN_PROGRESS',
    assignedBy: 'uid-hr-1',
    createdBy: 'uid-hr-1',
    version: 1,
    createdAt: '2026-04-01T00:00:00Z',
    updatedAt: '2026-04-15T00:00:00Z',
    ...overrides
  };
}

const sampleEmployees: EmployeeRecord[] = [
  {
    id: 'emp-01',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    employeeCode: 'LHSE-001',
    fullNameLo: 'ສົມຊາຍ ພົມມະວົງ',
    fullNameEn: 'Somchai Phommavong',
    email: 'somchai@lhse.la',
    hireDate: '2024-01-10',
    unitType: 'DEPARTMENT',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    employmentStatus: 'ACTIVE',
    linkedUserId: 'uid-emp-01',
    createdBy: 'uid-hr-1',
    version: 1,
    createdAt: '2024-01-10T00:00:00Z',
    updatedAt: '2026-04-01T00:00:00Z'
  }
];

describe('Automated monthly KPI milestone deadline alerts', () => {
  it('computes calendar day differences accurately across boundaries', () => {
    expect(computeCalendarDaysBetween('2026-04-18', '2026-04-20')).toBe(2);
    expect(computeCalendarDaysBetween('2026-04-20', '2026-04-20')).toBe(0);
    expect(computeCalendarDaysBetween('2026-04-22', '2026-04-20')).toBe(-2);
    expect(computeCalendarDaysBetween('2026-02-28', '2026-03-02')).toBe(2);
    expect(computeCalendarDaysBetween('invalid', '2026-04-20')).toBeNull();
  });

  it('detects approaching, due-today, and overdue monthly milestones while ignoring achieved, completed, and quarterly plans', () => {
    const approachingPlan = makeMonthlyPlan();
    const overduePlan = makeMonthlyPlan({
      id: 'ekpi-2026-m04-emp-02',
      employeeId: 'emp-02',
      departmentId: 'TECH-OP',
      milestones: [
        {
          id: 'ms-overdue',
          titleLo: 'ກວດກາຄວາມປອດໄພ',
          titleEn: 'Safety Audit',
          quarterMonth: 1,
          dueDate: '2026-04-16',
          deliverableTarget: '100%',
          weightPercent: 50,
          status: 'IN_PROGRESS',
          completionPercent: 20
        },
        {
          id: 'ms-today',
          titleLo: 'ລາຍງານປະຈຳວັນ',
          titleEn: 'Mid-Month Dispatch',
          quarterMonth: 2,
          dueDate: '2026-04-18',
          deliverableTarget: '100%',
          weightPercent: 50,
          status: 'PENDING',
          completionPercent: 0
        }
      ]
    });
    const quarterlyPlan = makeMonthlyPlan({
      id: 'ekpi-2026-q2-emp-01',
      cycleLabel: '2026-Q2'
    });
    const completedPlan = makeMonthlyPlan({
      id: 'ekpi-2026-m03-emp-01',
      cycleLabel: '2026-03',
      status: 'COMPLETED'
    });

    const alerts = findApproachingMonthlyKpiMilestones({
      targetPlans: [approachingPlan, overduePlan, quarterlyPlan, completedPlan],
      employees: sampleEmployees,
      todayIso: '2026-04-18',
      leadDays: 3
    });

    expect(alerts).toHaveLength(3);
    expect(alerts.map((a) => `${a.milestoneId}:${a.severity}:${a.daysUntilDue}`)).toEqual([
      'ms-overdue:OVERDUE:-2',
      'ms-today:DUE_TODAY:0',
      'ms-2:APPROACHING:2'
    ]);

    // Department filter scopes properly
    const admOnly = findApproachingMonthlyKpiMilestones({
      targetPlans: [approachingPlan, overduePlan],
      employees: sampleEmployees,
      todayIso: '2026-04-18',
      leadDays: 3,
      departmentFilter: 'ADM-FIN'
    });
    expect(admOnly).toHaveLength(1);
    expect(admOnly[0].milestoneId).toBe('ms-2');
  });

  it('resolves and clamps organization alert configuration from system_settings', () => {
    expect(resolveKpiMilestoneAlertConfig([])).toEqual({ enabled: true, leadDays: 3 });

    const settings: SystemSettingRecord[] = [
      {
        id: KPI_MILESTONE_ALERTS_ENABLED_KEY,
        organizationId: 'LHSE',
        key: KPI_MILESTONE_ALERTS_ENABLED_KEY,
        value: 'false',
        status: 'ACTIVE',
        updatedAt: '2026-04-01T00:00:00Z',
        updatedBy: 'uid-admin'
      },
      {
        id: KPI_MILESTONE_ALERT_DAYS_KEY,
        organizationId: 'LHSE',
        key: KPI_MILESTONE_ALERT_DAYS_KEY,
        value: '99',
        status: 'ACTIVE',
        updatedAt: '2026-04-01T00:00:00Z',
        updatedBy: 'uid-admin'
      }
    ];

    expect(resolveKpiMilestoneAlertConfig(settings)).toEqual({ enabled: false, leadDays: 14 });
  });

  it('builds Firestore-compliant deterministic notification IDs, bilingual copy, and mailto links', () => {
    const alerts = findApproachingMonthlyKpiMilestones({
      targetPlans: [makeMonthlyPlan()],
      employees: sampleEmployees,
      todayIso: '2026-04-18',
      leadDays: 3
    });
    expect(alerts).toHaveLength(1);
    const alert = alerts[0];

    const key1 = buildMilestoneAlertIdempotencyKey(alert, 'uid-emp-01');
    const key2 = buildMilestoneAlertIdempotencyKey(alert, 'uid-emp-01');
    expect(key1).toBe(key2);

    const docId = buildMilestoneNotificationDocId(key1);
    expect(docId.length).toBeLessThanOrEqual(64);
    expect(docId).toMatch(/^[a-zA-Z0-9_-]+$/);

    const selfCopy = buildMilestoneAlertNotificationCopy(alert, true);
    expect(selfCopy.titleEn).toContain('2026-04');
    expect(selfCopy.titleEn).toContain('Due in 2d');
    expect(selfCopy.titleLo).toContain('2026-04');

    const mailto = buildMilestoneEmailMailtoHref(alert, 'en');
    expect(mailto).toContain('mailto:somchai%40lhse.la');
    expect(mailto).toContain('Monthly%20KPI%20Milestone%20Reminder');
  });
});
