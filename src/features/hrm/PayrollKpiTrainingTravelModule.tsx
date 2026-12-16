import React from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Banknote, Briefcase, CalendarCheck, CheckCircle2, Clock, FileCheck, GraduationCap, HeartHandshake, Plus, Printer, Receipt, ShieldAlert, TrendingUp } from 'lucide-react';
import {
  Button,
  DataTable,
  DatePicker,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  Select,
  StatusBadge,
  type ColumnDef
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts,
  aggregateSums
} from '../../components/charts/ModuleAnalyticsSection';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  emitIntegrationEvent,
  formatLak,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import type {
  BenefitRequestRecord,
  BusinessTripRecord,
  EmployeeRecord,
  EmploymentContract,
  KpiEvaluationRecord,
  LanguageCode,
  OvertimeRequestRecord,
  PayrollPolicyRecord,
  PayrollRecordItem,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

export const PayrollKpiTrainingTravelModule: React.FC<{
  subTab: 'payroll' | 'payslips' | 'kpi' | 'training' | 'welfare' | 'business-travel';
  profile: UserProfile;
  lang: LanguageCode;
  employees: EmployeeRecord[];
  employmentContracts: EmploymentContract[];
  overtimeRequests: OvertimeRequestRecord[];
  payrollPolicies: PayrollPolicyRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  benefitRequests: BenefitRequestRecord[];
  businessTrips: BusinessTripRecord[];
}> = ({
  subTab,
  profile,
  lang,
  employees,
  employmentContracts,
  overtimeRequests,
  payrollPolicies,
  payrollRecords,
  kpiEvaluations,
  trainingEnrollments,
  benefitRequests,
  businessTrips
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();

  const canManagePayroll = ['SUPER_ADMIN', 'PAYROLL_ADMIN'].includes(profile.roleTemplate);
  const canApprovePayroll = ['SUPER_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(profile.roleTemplate);
  const canManageHr = ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);

  // Payroll Policy modal
  const [policyOpen, setPolicyOpen] = React.useState(false);
  const [pNameLo, setPNameLo] = React.useState('ນະໂຍບາຍເງິນເດືອນ LHSE 2026');
  const [pTax, setPTax] = React.useState('5');
  const [pSso, setPSso] = React.useState('5.5');
  const [pOtMult, setPOtMult] = React.useState('1.5');
  const [runPeriod, setRunPeriod] = React.useState(new Date().toISOString().slice(0, 7));
  const [selectedPayslip, setSelectedPayslip] = React.useState<PayrollRecordItem | null>(null);

  // KPI modal
  const [kpiOpen, setKpiOpen] = React.useState(false);
  const [kEmpId, setKEmpId] = React.useState('');
  const [kCycle, setKCycle] = React.useState('2026-Q2');
  const [kInd1Score, setKInd1Score] = React.useState('85');
  const [kInd2Score, setKInd2Score] = React.useState('90');

  // Training modal
  const [trnOpen, setTrnOpen] = React.useState(false);
  const [trnEmpId, setTrnEmpId] = React.useState('');
  const [trnTitleLo, setTrnTitleLo] = React.useState('');
  const [trnProvider, setTrnProvider] = React.useState('');
  const [trnCost, setTrnCost] = React.useState('0');
  const [trnExpiry, setTrnExpiry] = React.useState('');

  // Welfare modal
  const [welOpen, setWelOpen] = React.useState(false);
  const [welType, setWelType] = React.useState('MEDICAL');
  const [welTitleLo, setWelTitleLo] = React.useState('');
  const [welAmount, setWelAmount] = React.useState('0');

  // Business Travel modal
  const [tripOpen, setTripOpen] = React.useState(false);
  const [tripPurpose, setTripPurpose] = React.useState('');
  const [tripDest, setTripDest] = React.useState('');
  const [tripDep, setTripDep] = React.useState(new Date().toISOString().slice(0, 10));
  const [tripRet, setTripRet] = React.useState(new Date().toISOString().slice(0, 10));
  const [tripBudget, setTripBudget] = React.useState('0');
  const [tripNeedVehicle, setTripNeedVehicle] = React.useState(false);

  const selfEmp = employees.find((e) => e.linkedUserId === profile.uid || e.email === profile.email) || employees[0];
  const approvedPolicy = payrollPolicies.find((p) => p.approvalStatus === 'APPROVED');

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePayroll) return;
    const id = `pol-${Date.now()}`;
    await saveScopedDoc('payroll_policies', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      nameLo: pNameLo.trim(),
      nameEn: pNameLo.trim(),
      taxRatePercent: Number(pTax) || 0,
      socialSecurityRatePercent: Number(pSso) || 0,
      overtimeMultiplier: Number(pOtMult) || 1.5,
      effectiveDate: new Date().toISOString().slice(0, 10),
      approvalStatus: 'NEEDS_APPROVAL',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'PAYROLL_POLICY_CREATED', 'PAYROLL_POLICY', id, 'SUCCESS', pNameLo.trim());
    pushToast('info', 'Payroll policy saved as NEEDS_APPROVAL until authorized review');
    setPolicyOpen(false);
  };

  const handleApprovePolicy = async (pol: PayrollPolicyRecord) => {
    if (!canApprovePayroll) return;
    if (pol.createdBy === profile.uid && profile.roleTemplate !== 'SUPER_ADMIN') {
      pushToast('error', 'Maker-checker enforcement: policy creator cannot self-approve');
      return;
    }
    await updateScopedDoc('payroll_policies', pol.id, {
      approvalStatus: 'APPROVED',
      approvedBy: profile.uid,
      version: (pol.version || 1) + 1
    });
    await writeAuditLog(profile, 'PAYROLL_POLICY_APPROVED', 'PAYROLL_POLICY', pol.id, 'SUCCESS', pol.nameLo);
    pushToast('success', 'Payroll policy approved for calculation');
  };

  const handleRunPayrollForEmployees = async () => {
    if (!canManagePayroll) return;
    if (!approvedPolicy) {
      pushToast('error', 'Approved payroll policy required before calculating payroll');
      return;
    }
    const activeEmps = employees.filter((e) => e.employmentStatus === 'ACTIVE');
    if (activeEmps.length === 0) {
      pushToast('info', 'No active employees in scoped registry to calculate');
      return;
    }
    let created = 0;
    for (const emp of activeEmps) {
      const contract = employmentContracts.find((c) => c.employeeId === emp.id && c.status === 'ACTIVE');
      const baseSalaryLak = contract?.baseSalaryLak || 0;
      const otHours = overtimeRequests
        .filter((o) => o.employeeId === emp.id && o.status === 'APPROVED')
        .reduce((acc, o) => acc + (o.approvedPayableHours ?? 0), 0);
      const hourlyRate = Math.round(baseSalaryLak / 176);
      const approvedOtLak = Math.round(otHours * hourlyRate * approvedPolicy.overtimeMultiplier);

      const calc = await apiFetch<{
        grossEarningsLak: number;
        taxLak: number;
        socialSecurityLak: number;
        netSalaryLak: number;
      }>('/api/v1/payroll/calculate', profile, {
        method: 'POST',
        body: JSON.stringify({
          baseSalaryLak,
          allowancesLak: 0,
          approvedOtLak,
          bonusesLak: 0,
          deductionsLak: 0,
          taxRatePercent: approvedPolicy.taxRatePercent,
          socialSecurityRatePercent: approvedPolicy.socialSecurityRatePercent
        })
      });

      const docId = `pay-${runPeriod}-${emp.id}`;
      await saveScopedDoc('payroll_records', docId, {
        id: docId,
        organizationId: 'LHSE',
        departmentId: emp.departmentId,
        employeeId: emp.id,
        linkedUserId: emp.linkedUserId || '',
        periodCode: runPeriod,
        policyId: approvedPolicy.id,
        baseSalaryLak,
        allowancesLak: 0,
        approvedOtLak,
        bonusesLak: 0,
        grossEarningsLak: calc.grossEarningsLak,
        deductionsLak: 0,
        taxLak: calc.taxLak,
        socialSecurityLak: calc.socialSecurityLak,
        netSalaryLak: calc.netSalaryLak,
        status: 'CALCULATED',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      });
      created++;
    }
    await writeAuditLog(profile, 'PAYROLL_CALCULATED', 'PAYROLL', runPeriod, 'SUCCESS', `Calculated ${created} payslips`);
    pushToast('success', `Calculated ${created} payroll records for ${runPeriod}`);
  };

  const handlePayrollTransition = async (rec: PayrollRecordItem, nextStatus: PayrollRecordItem['status']) => {
    if (nextStatus === 'APPROVED' && rec.createdBy === profile.uid && profile.roleTemplate !== 'SUPER_ADMIN') {
      pushToast('error', 'Maker-checker policy: creator cannot self-approve payroll run');
      return;
    }
    await updateScopedDoc('payroll_records', rec.id, {
      status: nextStatus,
      approvedBy: nextStatus === 'APPROVED' ? profile.uid : rec.approvedBy || '',
      updatedAt: new Date().toISOString(),
      version: (rec.version || 1) + 1
    });
    await writeAuditLog(profile, `PAYROLL_${nextStatus}`, 'PAYROLL', rec.id, 'SUCCESS', rec.periodCode, rec.departmentId);
    pushToast('success', `Payroll record updated to ${nextStatus}`);
  };

  const handleSaveKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const indicators = [
      { name: 'Operational Delivery', weightPercent: 60, targetValue: '100%', selfScore: Number(kInd1Score) || 0, supervisorScore: Number(kInd1Score) || 0 },
      { name: 'Compliance & Attendance', weightPercent: 40, targetValue: '100%', selfScore: Number(kInd2Score) || 0, supervisorScore: Number(kInd2Score) || 0 }
    ];
    try {
      const calc = await apiFetch<{ weightedScore: number }>('/api/v1/kpi/calculate', profile, {
        method: 'POST',
        body: JSON.stringify({
          indicators: indicators.map((i) => ({ name: i.name, weightPercent: i.weightPercent, score: i.supervisorScore }))
        })
      });
      const targetEmp = employees.find((emp) => emp.id === kEmpId) || selfEmp;
      const id = `kpi-${Date.now()}`;
      await saveScopedDoc('kpi_evaluations', id, {
        id,
        organizationId: 'LHSE',
        departmentId: targetEmp?.departmentId || profile.departmentId,
        employeeId: targetEmp?.id || profile.uid,
        linkedUserId: targetEmp?.linkedUserId || profile.uid,
        cycleType: 'QUARTERLY',
        cycleLabel: kCycle,
        indicators,
        weightedScore: calc.weightedScore,
        status: 'SUPERVISOR_REVIEW',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      });
      pushToast('success', `KPI Evaluation recorded (weighted score: ${calc.weightedScore})`);
      setKpiOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'KPI calculation failed');
    }
  };

  const handleSaveTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find((emp) => emp.id === trnEmpId) || selfEmp;
    const id = `trn-${Date.now()}`;
    await saveScopedDoc('training_enrollments', id, {
      id,
      organizationId: 'LHSE',
      departmentId: targetEmp?.departmentId || profile.departmentId,
      employeeId: targetEmp?.id || profile.uid,
      courseTitleLo: trnTitleLo.trim(),
      courseTitleEn: trnTitleLo.trim(),
      providerName: trnProvider.trim(),
      costLak: Number(trnCost) || 0,
      certificateExpiry: trnExpiry || '',
      status: 'NOMINATED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'Training nomination recorded');
    setTrnOpen(false);
  };

  const handleSaveWelfare = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `ben-${Date.now()}`;
    await saveScopedDoc('benefit_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: selfEmp?.id || profile.uid,
      benefitTypeCode: welType,
      titleLo: welTitleLo.trim(),
      titleEn: welTitleLo.trim(),
      amountLak: Number(welAmount) || 0,
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'Welfare benefit claim submitted');
    setWelOpen(false);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `trp-${Date.now()}`;
    const dept = selfEmp?.departmentId || profile.departmentId;
    await saveScopedDoc('business_trips', id, {
      id,
      organizationId: 'LHSE',
      departmentId: dept,
      leadEmployeeId: selfEmp?.id || profile.uid,
      purpose: tripPurpose.trim(),
      destination: tripDest.trim(),
      departureDate: tripDep,
      returnDate: tripRet,
      estimatedBudgetLak: Number(tripBudget) || 0,
      fleetRequestStatus: tripNeedVehicle ? 'PENDING_FLEET_MODULE' : 'NOT_NEEDED',
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    if (tripNeedVehicle) {
      await emitIntegrationEvent(profile, 'business-travel', 'fleet', 'TRIP_REQUIRES_VEHICLE', id, 'pending-booking', dept);
    }
    pushToast('success', 'Business travel request submitted');
    setTripOpen(false);
  };

  const payrollCols: Array<ColumnDef<PayrollRecordItem>> = [
    { key: 'period', header: 'Period', sortValue: (r) => r.periodCode, render: (r) => <span className="font-mono-tabular font-semibold">{r.periodCode}</span> },
    { key: 'emp', header: 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
    {
      key: 'gross',
      header: 'Gross (LAK)',
      align: 'right',
      render: (r) => (profile.canViewSensitive || r.linkedUserId === profile.uid ? formatLak(r.grossEarningsLak) : t('common.unauthorizedField'))
    },
    {
      key: 'net',
      header: 'Net Salary (LAK)',
      align: 'right',
      render: (r) => (profile.canViewSensitive || r.linkedUserId === profile.uid ? formatLak(r.netSalaryLak) : t('common.unauthorizedField'))
    },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) => (
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setSelectedPayslip(r)}>Payslip</Button>
          {canApprovePayroll && r.status === 'CALCULATED' && (
            <Button size="sm" onClick={() => handlePayrollTransition(r, 'APPROVED')}>Approve</Button>
          )}
          {canManagePayroll && r.status === 'APPROVED' && (
            <Button size="sm" variant="outline" onClick={() => handlePayrollTransition(r, 'RELEASED')}>Release</Button>
          )}
        </div>
      )
    }
  ];

  const myPayslips = payrollRecords.filter((p) => p.linkedUserId === profile.uid || p.createdBy === profile.uid || profile.canViewSensitive);

  return (
    <div className="space-y-6">
      {subTab === 'payroll' && (
        <>
          <ModuleBanner
            tone="emerald"
            icon={<Banknote className="w-5 h-5" />}
            title={t('hrmSub.payroll')}
            subtitle="Tax & SSO formulas require approved LHSE Payroll Policy (no hardcoded tax rates)"
            rightContent={
              <div className="flex flex-wrap items-center gap-2">
                <Input type="month" value={runPeriod} onChange={(e) => setRunPeriod(e.target.value)} className="w-40 bg-white dark:bg-slate-900" />
                {canManagePayroll && (
                  <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setPolicyOpen(true)}>Configure Policy</Button>
                )}
                {canManagePayroll && (
                  <Button size="sm" onClick={handleRunPayrollForEmployees} disabled={!approvedPolicy}>
                    Calculate Payroll
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ລາຍການເງິນເດືອນທັງໝົດ' : 'Payroll Records'} value={payrollRecords.length} tone="primary" icon={<Receipt className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ນະໂຍບາຍທີ່ອະນຸມັດ' : 'Approved Policies'} value={payrollPolicies.filter((p) => p.approvalStatus === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າອະນຸມັດ' : 'Pending Approval'} value={payrollRecords.filter((p) => p.status === 'CALCULATED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ຍອດສຸດທິລວມ (ຕາມສິດ)' : 'Authorized Net Total'}
              value={profile.canViewSensitive ? formatLak(payrollRecords.reduce((s, p) => s + (p.netSalaryLak || 0), 0)) : t('common.unauthorizedField')}
              tone="teal"
              icon={<Banknote className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະບັນທຶກເງິນເດືອນ' : 'Payroll Records by Status'}
              data={aggregateCounts(payrollRecords, (p) => p.status)}
              accent="emerald"
            />
            {profile.canViewSensitive ? (
              <ModuleBarChartCard
                title={lang === 'lo' ? 'ຍອດເງິນເດືອນສຸດທິຕາມງວດ (LAK)' : 'Net Payroll by Period (LAK)'}
                data={aggregateSums(payrollRecords, (p) => p.periodCode, (p) => p.netSalaryLak || 0)}
                valueFormatter={(v) => formatLak(v)}
                color="#0755AD"
                accent="teal"
              />
            ) : (
              <ModuleBarChartCard
                title={lang === 'lo' ? 'ຈຳນວນລາຍການຕາມງວດ (ປິດບັງຈຳນວນເງິນ)' : 'Payroll Record Count by Period (Amounts Masked)'}
                data={aggregateCounts(payrollRecords, (p) => p.periodCode)}
                color="#64748B"
                accent="blue"
              />
            )}
          </div>

          {!approvedPolicy && (
            <div className="p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 text-xs flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Payroll policy status is NEEDS_APPROVAL. Configure and approve an official LHSE payroll policy before generating runs.</span>
            </div>
          )}

          {payrollPolicies.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Payroll Policy Versions</h3>
              <DataTable
                data={payrollPolicies}
                keyExtractor={(r) => r.id}
                columns={[
                  { key: 'name', header: 'Policy', render: (r) => r.nameLo },
                  { key: 'rates', header: 'Tax / SSO / OT', render: (r) => `${r.taxRatePercent}% / ${r.socialSecurityRatePercent}% / ${r.overtimeMultiplier}x` },
                  { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.approvalStatus} /> },
                  {
                    key: 'act',
                    header: t('common.actions'),
                    render: (r) =>
                      canApprovePayroll && r.approvalStatus === 'NEEDS_APPROVAL' ? (
                        <Button size="sm" onClick={() => handleApprovePolicy(r)}>Approve Policy</Button>
                      ) : (
                        '—'
                      )
                  }
                ]}
              />
            </div>
          )}

          <DataTable data={payrollRecords} columns={payrollCols} keyExtractor={(r) => r.id} />
        </>
      )}

      {subTab === 'payslips' && (
        <>
          <ModuleBanner
            tone="teal"
            icon={<Receipt className="w-5 h-5" />}
            title={t('hrmSub.payslips')}
            subtitle={lang === 'lo' ? 'ໃບແຈ້ງເງິນເດືອນທີ່ອະນຸມັດ ແລະ ປ່ອຍໃຫ້ພະນັກງານ' : 'Released & Scoped Employee Payslip Statements'}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ໃບແຈ້ງເງິນເດືອນທັງໝົດ' : 'Scoped Payslips'} value={myPayslips.length} tone="primary" icon={<Receipt className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ປ່ອຍໃບແຈ້ງແລ້ວ' : 'Released'} value={myPayslips.filter((p) => p.status === 'RELEASED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ງວດລ່າສຸດ' : 'Latest Period'} value={myPayslips[0]?.periodCode || '—'} tone="indigo" icon={<CalendarCheck className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ຍອດສຸດທິສະສົມ' : 'Authorized Net Total'}
              value={formatLak(
                myPayslips.reduce(
                  (s, p) => s + (profile.canViewSensitive || p.linkedUserId === profile.uid ? p.netSalaryLak || 0 : 0),
                  0
                )
              )}
              tone="teal"
              icon={<Banknote className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະໃບແຈ້ງເງິນເດືອນ' : 'Payslips by Status'}
              data={aggregateCounts(myPayslips, (p) => p.status)}
              accent="teal"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຍອດເງິນເດືອນສຸດທິຕາມງວດ (LAK)' : 'Net Pay by Period (LAK)'}
              data={aggregateSums(
                myPayslips.filter((p) => profile.canViewSensitive || p.linkedUserId === profile.uid),
                (p) => p.periodCode,
                (p) => p.netSalaryLak || 0
              )}
              valueFormatter={(v) => formatLak(v)}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable data={myPayslips} columns={payrollCols} keyExtractor={(r) => r.id} />
        </>
      )}

      {subTab === 'kpi' && (
        <>
          <ModuleBanner
            tone="indigo"
            icon={<Award className="w-5 h-5" />}
            title={t('hrmSub.kpi')}
            subtitle="Dynamic indicator weight validation (must sum to 100%) — human review always required"
            rightContent={
              canManageHr ? (
                <Button size="sm" onClick={() => { setKEmpId(employees[0]?.id || ''); setKpiOpen(true); }}>
                  <Plus className="w-4 h-4" /> New KPI Evaluation
                </Button>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ການປະເມີນທັງໝົດ' : 'Total Evaluations'} value={kpiEvaluations.length} tone="indigo" icon={<Award className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ຄະແນນສະເລ່ຍ' : 'Average Score'}
              value={
                kpiEvaluations.length > 0
                  ? (kpiEvaluations.reduce((s, k) => s + (k.weightedScore || 0), 0) / kpiEvaluations.length).toFixed(1)
                  : '—'
              }
              tone="success"
              icon={<TrendingUp className="w-4 h-4" />}
            />
            <KpiCard title={lang === 'lo' ? 'ອະນຸມັດສົມບູນແລ້ວ' : 'Final Approved'} value={kpiEvaluations.filter((k) => k.status === 'FINAL_APPROVED').length} tone="teal" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າການກວດສອບ' : 'In Review'} value={kpiEvaluations.filter((k) => k.status !== 'FINAL_APPROVED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະການປະເມີນ KPI' : 'KPI Evaluations by Status'}
              data={aggregateCounts(kpiEvaluations, (k) => k.status)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຄະແນນ KPI ສະເລ່ຍຕາມຮອບ' : 'Average Weighted Score by Cycle'}
              data={(() => {
                const groups = new Map<string, { sum: number; count: number }>();
                kpiEvaluations.forEach((k) => {
                  const key = k.cycleLabel || 'UNSPECIFIED';
                  const cur = groups.get(key) || { sum: 0, count: 0 };
                  cur.sum += k.weightedScore || 0;
                  cur.count += 1;
                  groups.set(key, cur);
                });
                return Array.from(groups.entries()).map(([name, g]) => ({
                  name,
                  value: Math.round((g.sum / g.count) * 10) / 10
                }));
              })()}
              color="#0755AD"
              allowDecimals
              accent="blue"
            />
          </div>

          <DataTable
            data={kpiEvaluations}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'cycle', header: 'Cycle', render: (r) => r.cycleLabel },
              { key: 'emp', header: 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
              { key: 'score', header: 'Weighted Score', align: 'right', render: (r) => <span className="font-mono-tabular font-bold">{r.weightedScore}</span> },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) =>
                  canManageHr && r.status !== 'FINAL_APPROVED' ? (
                    <Button size="sm" onClick={() => updateScopedDoc('kpi_evaluations', r.id, { status: 'FINAL_APPROVED', approvedBy: profile.uid })}>
                      Final Approve
                    </Button>
                  ) : (
                    '—'
                  )
              }
            ]}
          />
        </>
      )}

      {subTab === 'training' && (
        <>
          <ModuleBanner
            tone="blue"
            icon={<GraduationCap className="w-5 h-5" />}
            title={t('hrmSub.training')}
            subtitle={lang === 'lo' ? 'ການພັດທະນາບຸກຄະລາກອນ, ຫຼັກສູດຝຶກອົບຮົມ ແລະ ໃບຢັ້ງຢືນ' : 'Staff Training Nominations, Budgets & Certificates'}
            rightContent={
              <Button size="sm" onClick={() => { setTrnEmpId(employees[0]?.id || ''); setTrnOpen(true); }}>
                <Plus className="w-4 h-4" /> Nominate Training
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ການຝຶກອົບຮົມທັງໝົດ' : 'Total Enrollments'} value={trainingEnrollments.length} tone="primary" icon={<GraduationCap className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ສະເໜີຊື່ແລ້ວ' : 'Nominated'} value={trainingEnrollments.filter((tr) => tr.status === 'NOMINATED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ສຳເລັດການອົບຮົມ' : 'Completed'} value={trainingEnrollments.filter((tr) => tr.status === 'COMPLETED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ງົບປະມານຝຶກອົບຮົມລວມ' : 'Total Training Cost'} value={formatLak(trainingEnrollments.reduce((s, tr) => s + (tr.costLak || 0), 0))} tone="indigo" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ການຝຶກອົບຮົມຕາມສະຖານະ' : 'Training Enrollments by Status'}
              data={aggregateCounts(trainingEnrollments, (tr) => tr.status)}
              accent="blue"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຄ່າໃຊ້ຈ່າຍຝຶກອົບຮົມຕາມພະແນກ (LAK)' : 'Training Cost by Department (LAK)'}
              data={aggregateSums(trainingEnrollments, (tr) => tr.departmentId, (tr) => tr.costLak || 0)}
              valueFormatter={(v) => formatLak(v)}
              color="#2196D3"
              accent="indigo"
            />
          </div>

          <DataTable
            data={trainingEnrollments}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'course', header: 'Course', render: (r) => r.courseTitleLo },
              { key: 'emp', header: 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
              { key: 'cost', header: 'Cost (LAK)', align: 'right', render: (r) => formatLak(r.costLak) },
              { key: 'exp', header: 'Cert Expiry', render: (r) => formatVientianeDate(r.certificateExpiry) },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
            ]}
          />
        </>
      )}

      {subTab === 'welfare' && (
        <>
          <ModuleBanner
            tone="rose"
            icon={<HeartHandshake className="w-5 h-5" />}
            title={t('hrmSub.welfare')}
            subtitle={lang === 'lo' ? 'ຄຳຮ້ອງເບີກຈ່າຍສະຫວັດດີການ ແລະ ເງິນຊ່ວຍເຫຼືອພະນັກງານ' : 'Employee Benefit Claims, Medical & Welfare Support'}
            rightContent={
              <Button size="sm" onClick={() => setWelOpen(true)}>
                <Plus className="w-4 h-4" /> Submit Benefit Claim
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ຄຳຮ້ອງສະຫວັດດີການ' : 'Benefit Claims'} value={benefitRequests.length} tone="primary" icon={<HeartHandshake className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າອະນຸມັດ' : 'Pending Review'} value={benefitRequests.filter((b) => b.status === 'SUBMITTED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ອະນຸມັດແລ້ວ' : 'Approved'} value={benefitRequests.filter((b) => b.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ມູນຄ່າສະຫວັດດີການລວມ' : 'Total Claim Value'} value={formatLak(benefitRequests.reduce((s, b) => s + (b.amountLak || 0), 0))} tone="danger" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ຄຳຮ້ອງຕາມປະເພດສະຫວັດດີການ' : 'Claims by Benefit Type'}
              data={aggregateCounts(benefitRequests, (b) => b.benefitTypeCode)}
              accent="rose"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ມູນຄ່າຄຳຮ້ອງຕາມສະຖານະ (LAK)' : 'Claim Amount by Status (LAK)'}
              data={aggregateSums(benefitRequests, (b) => b.status, (b) => b.amountLak || 0)}
              valueFormatter={(v) => formatLak(v)}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable
            data={benefitRequests}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'type', header: 'Benefit Type', render: (r) => r.benefitTypeCode },
              { key: 'title', header: 'Claim Title', render: (r) => r.titleLo },
              { key: 'amount', header: 'Amount (LAK)', align: 'right', render: (r) => formatLak(r.amountLak) },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) =>
                  canManageHr && r.status === 'SUBMITTED' ? (
                    <Button size="sm" onClick={() => updateScopedDoc('benefit_requests', r.id, { status: 'APPROVED', approvedBy: profile.uid })}>Approve</Button>
                  ) : (
                    '—'
                  )
              }
            ]}
          />
        </>
      )}

      {subTab === 'business-travel' && (
        <>
          <ModuleBanner
            tone="amber"
            icon={<Briefcase className="w-5 h-5" />}
            title={t('hrmSub.business-travel')}
            subtitle={lang === 'lo' ? 'ແຜນເດີນທາງໄປວຽກ, ງົບປະມານ ແລະ ການຂໍລົດສຳນັກງານ' : 'Business Trip Authorizations, Budgets & Fleet Dispatch Links'}
            rightContent={
              <Button size="sm" onClick={() => setTripOpen(true)}>
                <Plus className="w-4 h-4" /> Request Business Trip
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ແຜນເດີນທາງທັງໝົດ' : 'Business Trips'} value={businessTrips.length} tone="primary" icon={<Briefcase className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າອະນຸມັດ' : 'Pending'} value={businessTrips.filter((b) => b.status === 'SUBMITTED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ຕ້ອງການລົດສຳນັກງານ' : 'Fleet Requested'} value={businessTrips.filter((b) => b.fleetRequestStatus && b.fleetRequestStatus !== 'NOT_NEEDED').length} tone="teal" icon={<FileCheck className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ງົບປະມານເດີນທາງລວມ' : 'Total Est. Budget'} value={formatLak(businessTrips.reduce((s, b) => s + (b.estimatedBudgetLak || 0), 0))} tone="indigo" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະການໄປວຽກຕ່າງແຂວງ/ປະເທດ' : 'Business Trips by Status'}
              data={aggregateCounts(businessTrips, (b) => b.status)}
              accent="amber"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ງົບປະມານຄາດຄະເນຕາມພະແນກ (LAK)' : 'Estimated Trip Budget by Dept (LAK)'}
              data={aggregateSums(businessTrips, (b) => b.departmentId, (b) => b.estimatedBudgetLak || 0)}
              valueFormatter={(v) => formatLak(v)}
              color="#E6A126"
              accent="blue"
            />
          </div>

          <DataTable
            data={businessTrips}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'dest', header: 'Destination', render: (r) => r.destination },
              { key: 'purpose', header: 'Purpose', render: (r) => r.purpose },
              { key: 'dates', header: 'Dates', render: (r) => `${formatVientianeDate(r.departureDate)} — ${formatVientianeDate(r.returnDate)}` },
              { key: 'budget', header: 'Budget (LAK)', align: 'right', render: (r) => formatLak(r.estimatedBudgetLak) },
              { key: 'fleet', header: 'Fleet Link', render: (r) => r.fleetRequestStatus || 'NOT_NEEDED' },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
            ]}
          />
        </>
      )}

      {/* Printable Payslip Modal */}
      <Modal open={Boolean(selectedPayslip)} onClose={() => setSelectedPayslip(null)} title={`Payslip · ${selectedPayslip?.periodCode || ''}`}>
        {selectedPayslip && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between border-b pb-2">
              <strong>LHSE — ລັດວິສາຫະກິດຖືຮຸ້ນລາວ</strong>
              <span className="font-mono-tabular">{selectedPayslip.periodCode}</span>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span>Base Salary</span><span className="font-mono-tabular">{formatLak(selectedPayslip.baseSalaryLak)}</span></div>
              <div className="flex justify-between"><span>Approved Overtime</span><span className="font-mono-tabular">{formatLak(selectedPayslip.approvedOtLak)}</span></div>
              <div className="flex justify-between font-semibold border-t pt-1"><span>Gross Earnings</span><span className="font-mono-tabular">{formatLak(selectedPayslip.grossEarningsLak)}</span></div>
              <div className="flex justify-between text-[#D64545]"><span>Income Tax</span><span className="font-mono-tabular">-{formatLak(selectedPayslip.taxLak)}</span></div>
              <div className="flex justify-between text-[#D64545]"><span>Social Security</span><span className="font-mono-tabular">-{formatLak(selectedPayslip.socialSecurityLak)}</span></div>
              <div className="flex justify-between text-sm font-bold border-t pt-2"><span>Net Pay (LAK)</span><span className="font-mono-tabular text-[#15966B]">{formatLak(selectedPayslip.netSalaryLak)}</span></div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <Button variant="outline" onClick={() => window.print()}><Printer className="w-4 h-4" /> Print Payslip</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={policyOpen} onClose={() => setPolicyOpen(false)} title="Configure LHSE Payroll Policy">
        <form onSubmit={handleCreatePolicy} className="space-y-3">
          <Input label="Policy Name (Lao)" value={pNameLo} onChange={(e) => setPNameLo(e.target.value)} required />
          <div className="grid grid-cols-3 gap-2">
            <Input label="Tax %" type="number" step="0.1" value={pTax} onChange={(e) => setPTax(e.target.value)} />
            <Input label="SSO %" type="number" step="0.1" value={pSso} onChange={(e) => setPSso(e.target.value)} />
            <Input label="OT Mult" type="number" step="0.1" value={pOtMult} onChange={(e) => setPOtMult(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setPolicyOpen(false)}>Cancel</Button><Button type="submit">Save for Approval</Button></div>
        </form>
      </Modal>

      <Modal open={kpiOpen} onClose={() => setKpiOpen(false)} title="Create KPI Evaluation (100% Weight)">
        <form onSubmit={handleSaveKpi} className="space-y-3">
          <Select label="Employee" value={kEmpId} onChange={(e) => setKEmpId(e.target.value)} options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} · ${e.fullNameLo}` }))} />
          <Input label="Cycle Label" value={kCycle} onChange={(e) => setKCycle(e.target.value)} required />
          <Input label="Operational Delivery (60% weight, 0-100)" type="number" min="0" max="100" value={kInd1Score} onChange={(e) => setKInd1Score(e.target.value)} />
          <Input label="Compliance & Attendance (40% weight, 0-100)" type="number" min="0" max="100" value={kInd2Score} onChange={(e) => setKInd2Score(e.target.value)} />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setKpiOpen(false)}>Cancel</Button><Button type="submit">Submit KPI</Button></div>
        </form>
      </Modal>

      <Modal open={trnOpen} onClose={() => setTrnOpen(false)} title="Training Nomination">
        <form onSubmit={handleSaveTraining} className="space-y-3">
          <Select label="Employee" value={trnEmpId} onChange={(e) => setTrnEmpId(e.target.value)} options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} · ${e.fullNameLo}` }))} />
          <Input label="Course Title (Lao)" value={trnTitleLo} onChange={(e) => setTrnTitleLo(e.target.value)} required />
          <Input label="Provider" value={trnProvider} onChange={(e) => setTrnProvider(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Cost (LAK)" type="number" value={trnCost} onChange={(e) => setTrnCost(e.target.value)} />
            <DatePicker label="Certificate Expiry" value={trnExpiry} onChange={(e) => setTrnExpiry(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setTrnOpen(false)}>Cancel</Button><Button type="submit">Submit</Button></div>
        </form>
      </Modal>

      <Modal open={welOpen} onClose={() => setWelOpen(false)} title="Submit Welfare Claim">
        <form onSubmit={handleSaveWelfare} className="space-y-3">
          <Select label="Benefit Type" value={welType} onChange={(e) => setWelType(e.target.value)} options={[{ value: 'MEDICAL', label: 'Medical Support' }, { value: 'BIRTH', label: 'Family / Birth' }, { value: 'FUNERAL', label: 'Compassionate' }, { value: 'EMERGENCY', label: 'Emergency Relief' }]} />
          <Input label="Title (Lao)" value={welTitleLo} onChange={(e) => setWelTitleLo(e.target.value)} required />
          <Input label="Requested Amount (LAK)" type="number" value={welAmount} onChange={(e) => setWelAmount(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setWelOpen(false)}>Cancel</Button><Button type="submit">Submit</Button></div>
        </form>
      </Modal>

      <Modal open={tripOpen} onClose={() => setTripOpen(false)} title="Business Travel Request">
        <form onSubmit={handleSaveTrip} className="space-y-3">
          <Input label="Destination" value={tripDest} onChange={(e) => setTripDest(e.target.value)} required />
          <Input label="Purpose" value={tripPurpose} onChange={(e) => setTripPurpose(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label="Departure" value={tripDep} onChange={(e) => setTripDep(e.target.value)} required />
            <DatePicker label="Return" value={tripRet} onChange={(e) => setTripRet(e.target.value)} required />
          </div>
          <Input label="Estimated Budget (LAK)" type="number" value={tripBudget} onChange={(e) => setTripBudget(e.target.value)} />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={tripNeedVehicle} onChange={(e) => setTripNeedVehicle(e.target.checked)} />
            Requires Corporate Vehicle (triggers Fleet Booking workflow)
          </label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setTripOpen(false)}>Cancel</Button><Button type="submit">Submit</Button></div>
        </form>
      </Modal>
    </div>
  );
};
