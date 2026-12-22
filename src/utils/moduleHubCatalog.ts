import { formatDepartmentCode } from '../services/firestoreService';
import { formatCurrencyLak, formatDays, translateDomainEnum, translateStatus } from './laoLabels';
import { calculateProfileCompleteness } from './personalProfile';
import type {
  AssetRecord,
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  AuditLogRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeAccessPermissionRecord,
  EmployeeAppointment,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmployeeTransfer,
  EmploymentContract,
  HolidayRecord,
  HrmSubmoduleId,
  ImportJobRecord,
  ItEquipmentRecord,
  ItMaintenanceLogRecord,
  ItTicketRecord,
  JobPosition,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveRequestRecord,
  LhseMeetingDelegateRecord,
  LhseMeetingRecord,
  LhseMeetingResolutionRecord,
  MainModuleId,
  MeetingActionItemRecord,
  MeetingRecord,
  MeetingRoomRecord,
  NewYearEventRecord,
  NewYearGuestRecord,
  NewYearTaskRecord,
  OfficeRecord,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  ShiftTemplateRecord,
  SupplierRecord,
  SystemSettingRecord,
  TrainingEnrollmentRecord,
  UserAccessLogRecord,
  UserProfile,
  VehicleBookingRecord,
  VehicleRecord
} from '../types/enterprise';

export type HubCategory = 'ALL' | 'CORE_HRM' | 'OPERATIONS' | 'GOVERNANCE';

export type SelectableModuleId = Exclude<MainModuleId, 'hub'>;

export interface HubMetricStat {
  label: string;
  value: string | number;
  detail?: string;
}

export interface HubPreviewRecord {
  id: string;
  primary: string;
  secondary: string;
  departmentCode: string;
  status: string;
  statusLabel: string;
  metaRight: string;
  targetModule: SelectableModuleId;
  targetHrmSub?: HrmSubmoduleId;
}

export interface HubSubmenuLink {
  id: string;
  labelLo: string;
  labelEn: string;
  descriptionLo: string;
  descriptionEn: string;
  count: number;
  pendingCount: number;
  targetModule: SelectableModuleId;
  targetHrmSub?: HrmSubmoduleId;
  groupLo?: string;
  groupEn?: string;
}

export interface HubModuleSummary {
  id: SelectableModuleId;
  category: Exclude<HubCategory, 'ALL'>;
  descriptionLo: string;
  descriptionEn: string;
  totalCount: number;
  pendingCount: number;
  primaryMetricLabelLo: string;
  primaryMetricLabelEn: string;
  secondaryNoteLo: string;
  secondaryNoteEn: string;
  stats: HubMetricStat[];
  submenus: HubSubmenuLink[];
  previewRecords: HubPreviewRecord[];
}

export interface ModuleHubInput {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  units: OrganizationalUnit[];
  offices: OfficeRecord[];
  positions: JobPosition[];
  employees: EmployeeRecord[];
  employmentContracts: EmploymentContract[];
  transfers: EmployeeTransfer[];
  appointments: EmployeeAppointment[];
  attendanceEvents: AttendanceEventRecord[];
  devices: AttendanceDeviceRecord[];
  shifts: ShiftTemplateRecord[];
  holidays: HolidayRecord[];
  leaveRequests: LeaveRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  benefitRequests: BenefitRequestRecord[];
  businessTrips: BusinessTripRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  suppliers: SupplierRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  vehicleBookings: VehicleBookingRecord[];
  itTickets?: ItTicketRecord[];
  itEquipment?: ItEquipmentRecord[];
  itMaintenanceLogs?: ItMaintenanceLogRecord[];
  meetings?: MeetingRecord[];
  meetingRooms?: MeetingRoomRecord[];
  meetingActionItems?: MeetingActionItemRecord[];
  lhseMeetings?: LhseMeetingRecord[];
  lhseResolutions?: LhseMeetingResolutionRecord[];
  lhseDelegates?: LhseMeetingDelegateRecord[];
  newYearEvents?: NewYearEventRecord[];
  newYearTasks?: NewYearTaskRecord[];
  newYearGuests?: NewYearGuestRecord[];
  importJobs: ImportJobRecord[];
  users: UserProfile[];
  auditLogs: AuditLogRecord[];
  systemSettings: SystemSettingRecord[];
  userAccessLogs?: UserAccessLogRecord[];
  personalProfiles?: EmployeePersonalProfileRecord[];
  accessPermissions?: EmployeeAccessPermissionRecord[];
}

export const SELECTABLE_MODULE_ORDER: SelectableModuleId[] = [
  'dashboard',
  'hrm',
  'documents',
  'procurement',
  'contracts',
  'assets',
  'fleet',
  'it-office',
  'meetings',
  'lhse-meetings',
  'new-year-events',
  'approvals',
  'reports',
  'imports',
  'portal',
  'access-permissions',
  'user-access',
  'security-system',
  'system-settings',
  'audit',
  'admin'
];

const PENDING_STATUSES = new Set([
  'SUBMITTED',
  'IN_REVIEW',
  'PENDING',
  'PENDING_REVIEW',
  'DEPARTMENT_REVIEW',
  'HR_REVIEW',
  'FINANCE_REVIEW',
  'SUPERVISOR_REVIEW',
  'BUDGET_REVIEW',
  'FLEET_REVIEW',
  'FROM_DEPT_REVIEW',
  'TO_DEPT_REVIEW',
  'SELF_ASSESSED',
  'NEEDS_APPROVAL'
]);

function isPendingStatus(status?: string): boolean {
  if (!status) return false;
  return PENDING_STATUSES.has(status.toUpperCase());
}

function sortRecent<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function buildModuleHubCatalog(input: ModuleHubInput): HubModuleSummary[] {
  const { profile, lang, selectedDepartment } = input;
  const isLo = lang === 'lo';

  const byDept = <T extends { departmentId?: string }>(arr: T[]): T[] =>
    selectedDepartment === 'ALL'
      ? arr
      : arr.filter((item) => !item.departmentId || item.departmentId === selectedDepartment);

  const empMap = new Map<string, EmployeeRecord>();
  input.employees.forEach((e) => empMap.set(e.id, e));
  const empName = (id?: string) => {
    if (!id) return '—';
    const rec = empMap.get(id);
    return rec ? rec.fullNameLo : id;
  };

  const scopedEmployees = byDept(input.employees);
  const activeEmployees = scopedEmployees.filter((e) => e.employmentStatus === 'ACTIVE' && e.status === 'ACTIVE');
  const scopedContractsEmp = byDept(input.employmentContracts);
  const scopedTransfers = byDept(input.transfers);
  const scopedAppointments = byDept(input.appointments);
  const scopedAttendance = byDept(input.attendanceEvents);
  const scopedLeaves = byDept(input.leaveRequests);
  const scopedPayroll = byDept(input.payrollRecords);
  const scopedKpi = byDept(input.kpiEvaluations);
  const scopedTraining = byDept(input.trainingEnrollments);
  const scopedWelfare = byDept(input.benefitRequests);
  const scopedTrips = byDept(input.businessTrips);
  const scopedDocs = byDept(input.documents);
  const scopedPrs = byDept(input.purchaseRequests);
  const scopedContracts = byDept(input.contracts);
  const scopedAssets = byDept(input.assets);
  const scopedVehicles = byDept(input.vehicles);
  const scopedBookings = byDept(input.vehicleBookings);
  const scopedItTickets = byDept(input.itTickets || []);
  const scopedItEquipment = byDept(input.itEquipment || []);
  const scopedItMaintenance = byDept(input.itMaintenanceLogs || []);
  const scopedMeetings = byDept(input.meetings || []);
  const scopedMeetingRooms = byDept(input.meetingRooms || []);
  const scopedMeetingActions = byDept(input.meetingActionItems || []);
  const scopedLhseMeetings = byDept(input.lhseMeetings || []);
  const scopedLhseResolutions = byDept(input.lhseResolutions || []);
  const scopedLhseDelegates = byDept(input.lhseDelegates || []);
  const scopedNewYearEvents = byDept(input.newYearEvents || []);
  const scopedNewYearTasks = byDept(input.newYearTasks || []);
  const scopedNewYearGuests = byDept(input.newYearGuests || []);
  const scopedAudit = byDept(input.auditLogs);
  const openItTickets = scopedItTickets.filter((t) => ['OPEN', 'IN_PROGRESS', 'WAITING_PARTS'].includes(t.status));
  const upcomingMeetings = scopedMeetings.filter((m) => ['SCHEDULED', 'IN_PROGRESS'].includes(m.status));
  const openMeetingActions = scopedMeetingActions.filter((a) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(a.status));
  const upcomingLhseMeetings = scopedLhseMeetings.filter((m) => ['SCHEDULED', 'IN_PROGRESS'].includes(m.status));
  const openLhseResolutions = scopedLhseResolutions.filter((r) => ['OPEN', 'IN_PROGRESS'].includes(r.status));
  const activeNewYearEvents = scopedNewYearEvents.filter((e) => ['PLANNING', 'APPROVED', 'IN_PROGRESS'].includes(e.status));
  const pendingNewYearTasks = scopedNewYearTasks.filter((t) => ['PENDING', 'IN_PROGRESS'].includes(t.status));

  const pendingLeaves = scopedLeaves.filter((l) => isPendingStatus(l.status));
  const pendingTransfers = scopedTransfers.filter((t) => isPendingStatus(t.status));
  const pendingDocs = scopedDocs.filter((d) => isPendingStatus(d.status));
  const pendingPrs = scopedPrs.filter((p) => isPendingStatus(p.status));
  const pendingBookings = scopedBookings.filter((b) => isPendingStatus(b.status));
  const pendingWelfare = scopedWelfare.filter((w) => isPendingStatus(w.status));
  const pendingTrips = scopedTrips.filter((t) => isPendingStatus(t.status));
  const pendingKpi = scopedKpi.filter((k) => isPendingStatus(k.status));
  const pendingContracts = scopedContracts.filter((c) => isPendingStatus(c.status));

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayAtt = scopedAttendance.filter((a) => a.workDate === todayIso);
  const totalNetPayroll = profile.canViewSensitive
    ? scopedPayroll.reduce((acc, p) => acc + (p.netSalaryLak || 0), 0)
    : null;
  const openPrValue = scopedPrs
    .filter((p) => !['CLOSED', 'CANCELLED'].includes(p.status))
    .reduce((acc, p) => acc + (p.estimatedTotalLak || 0), 0);
  const totalContractValue = scopedContracts.reduce((acc, c) => acc + (c.valueLak || 0), 0);
  const totalAssetValue = scopedAssets.reduce((acc, a) => acc + (a.acquisitionCostLak || 0), 0);
  const availableVehicles = scopedVehicles.filter((v) => v.status === 'AVAILABLE').length;
  const onlineDevices = input.devices.filter((d) => d.connectionStatus === 'ONLINE').length;

  const hrmSubmenus: HubSubmenuLink[] = [
    {
      id: 'hr-overview',
      labelLo: 'ພາບລວມຊັບພະຍາກອນມະນຸດ',
      labelEn: 'HR Overview',
      descriptionLo: 'ສະຖິຕິຫຼັກພະນັກງານ, ການລົງເວລາ ແລະ ການຊິ້ງເຄື່ອງສະແກນ',
      descriptionEn: 'Workforce KPIs, attendance mix, and biometric device sync',
      count: scopedEmployees.length,
      pendingCount: pendingLeaves.length,
      targetModule: 'hrm',
      targetHrmSub: 'hr-overview',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'employees',
      labelLo: 'ທະບຽນພະນັກງານ',
      labelEn: 'Employee Registry',
      descriptionLo: 'ຂໍ້ມູນປະຫວັດພະນັກງານ, ຕຳແໜ່ງ, ລະດັບການສຶກສາ ແລະ ທັກສະ',
      descriptionEn: 'Directory, profiles, education, and skills matrix',
      count: scopedEmployees.length,
      pendingCount: scopedEmployees.filter((e) => e.accountStatus === 'ACCOUNT_PENDING').length,
      targetModule: 'hrm',
      targetHrmSub: 'employees',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'personal-profile',
      labelLo: 'ຂໍ້ມູນສ່ວນຕົວພະນັກງານ',
      labelEn: 'Employee Personal Information',
      descriptionLo: 'ຮູບພາບ, ລະຫັດ, ຊື່-ນາມສະກຸນ, ທີ່ຢູ່, ຜູ້ຕິດຕໍ່ສຸກເສີນ ແລະ ຈັດການ CRUD',
      descriptionEn: 'Photo, code, full name, address, emergency contact, and full CRUD',
      count: (input.personalProfiles || []).filter((p) => p.status !== 'ARCHIVED').length || scopedEmployees.length,
      pendingCount: 0,
      targetModule: 'hrm',
      targetHrmSub: 'personal-profile',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'departments',
      labelLo: 'ພະແນກ & ຫ້ອງການ',
      labelEn: 'Departments & Offices',
      descriptionLo: 'ລາຍຊື່ໜ່ວຍງານ 5 ພະແນກ, ຄະນະອຳນວຍການ ແລະ ຫ້ອງການ',
      descriptionEn: 'Organizational units and registered office locations',
      count: input.units.length + input.offices.length,
      pendingCount: input.units.filter((u) => u.approvalStatus === 'NEEDS_APPROVAL').length,
      targetModule: 'hrm',
      targetHrmSub: 'departments',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'org-chart',
      labelLo: 'ໂຄງສ້າງ ແລະ ຜັງອົງກອນ',
      labelEn: 'Organization Structure',
      descriptionLo: 'ແຜນຜັງສາຍການລາຍງານແບບໂຕ້ຕອບຂອງ LHSE',
      descriptionEn: 'Interactive hierarchical reporting tree',
      count: input.units.length,
      pendingCount: 0,
      targetModule: 'hrm',
      targetHrmSub: 'org-chart',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'positions',
      labelLo: 'ຕຳແໜ່ງງານ',
      labelEn: 'Job Positions',
      descriptionLo: 'ກຳນົດຕຳແໜ່ງງານ, ລະດັບຂັ້ນ ແລະ ອັດຕາກຳລັງພົນ',
      descriptionEn: 'Job catalog, grade levels, and headcount caps',
      count: input.positions.length,
      pendingCount: 0,
      targetModule: 'hrm',
      targetHrmSub: 'positions',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'employment-contracts',
      labelLo: 'ສັນຍາຈ້າງງານ',
      labelEn: 'Employment Contracts',
      descriptionLo: 'ຕິດຕາມສັນຍາພະນັກງານປະຈຳ, ທົດລອງງານ ແລະ ວັນໝົດອາຍຸ',
      descriptionEn: 'Permanent, fixed-term, and probation contract lifecycle',
      count: scopedContractsEmp.length,
      pendingCount: scopedContractsEmp.filter((c) => c.status === 'EXPIRING_SOON').length,
      targetModule: 'hrm',
      targetHrmSub: 'employment-contracts',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'transfers-appointments',
      labelLo: 'ການໂອນຍ້າຍ ແລະ ແຕ່ງຕັ້ງ',
      labelEn: 'Transfers & Appointments',
      descriptionLo: 'ບັນທຶກການຍົກຍ້າຍພະແນກ ແລະ ຂໍ້ຕົກລົງແຕ່ງຕັ້ງຕຳແໜ່ງ',
      descriptionEn: 'Inter-department transfers and position appointments',
      count: scopedTransfers.length + scopedAppointments.length,
      pendingCount: pendingTransfers.length + scopedAppointments.filter((a) => isPendingStatus(a.status)).length,
      targetModule: 'hrm',
      targetHrmSub: 'transfers-appointments',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'employee-import',
      labelLo: 'ນຳເຂົ້າຂໍ້ມູນພະນັກງານ',
      labelEn: 'Employee Import',
      descriptionLo: 'ນຳເຂົ້າໄຟລ໌ Excel ພ້ອມຕົວກອງຂໍ້ມູນລັບອັດຕະໂນມັດ',
      descriptionEn: 'Validated Excel workbook import with privacy scrubbing',
      count: input.importJobs.length,
      pendingCount: input.importJobs.filter((j) => isPendingStatus(j.status)).length,
      targetModule: 'hrm',
      targetHrmSub: 'employee-import',
      groupLo: 'ບຸກຄະລາກອນ & ໂຄງສ້າງ',
      groupEn: 'People & Organization'
    },
    {
      id: 'attendance',
      labelLo: 'ການລົງເວລາ & ເຄື່ອງສະແກນ',
      labelEn: 'Attendance & Biometrics',
      descriptionLo: 'ລົງເວລາຜ່ານ GPS, QR, ເວັບ ແລະ ຕິດຕາມເຄື່ອງ ZKTeco',
      descriptionEn: 'GPS geofence, QR, web check-in, and biometric sync',
      count: scopedAttendance.length,
      pendingCount: todayAtt.filter((a) => a.attendanceStatus === 'LATE' || a.flaggedSuspicious).length,
      targetModule: 'hrm',
      targetHrmSub: 'attendance',
      groupLo: 'ເວລາເຮັດວຽກ & ການລາພັກ',
      groupEn: 'Time, Attendance & Leave'
    },
    {
      id: 'work-shifts',
      labelLo: 'ຕາຕະລາງກະເຮັດວຽກ',
      labelEn: 'Work Shifts',
      descriptionLo: 'ໂມງເຂົ້າ-ອອກວຽກ, ເວລາພັກທ່ຽງ ແລະ ໄລຍະຜ່ອນຜັນ',
      descriptionEn: 'Shift schedules, breaks, and grace periods',
      count: input.shifts.length,
      pendingCount: input.shifts.filter((s) => s.status === 'NEEDS_APPROVAL').length,
      targetModule: 'hrm',
      targetHrmSub: 'work-shifts',
      groupLo: 'ເວລາເຮັດວຽກ & ການລາພັກ',
      groupEn: 'Time, Attendance & Leave'
    },
    {
      id: 'holidays',
      labelLo: 'ປະຕິທິນວັນພັກ',
      labelEn: 'Holiday Calendar',
      descriptionLo: 'ວັນພັກລັດຖະການ ສປປ ລາວ ແລະ ວັນພັກອົງກອນ',
      descriptionEn: 'Public and organization holiday calendar',
      count: input.holidays.length,
      pendingCount: 0,
      targetModule: 'hrm',
      targetHrmSub: 'holidays',
      groupLo: 'ເວລາເຮັດວຽກ & ການລາພັກ',
      groupEn: 'Time, Attendance & Leave'
    },
    {
      id: 'leave',
      labelLo: 'ການລາພັກ & ຍອດຄົງເຫຼືອ',
      labelEn: 'Leave & Leave Balance',
      descriptionLo: 'ປະຕິທິນລາພັກ, ນະໂຍບາຍສິດລາພັກ ແລະ ການອະນຸມັດ',
      descriptionEn: 'Leave calendar, monthly trends, policy matrix, and requests',
      count: scopedLeaves.length,
      pendingCount: pendingLeaves.length,
      targetModule: 'hrm',
      targetHrmSub: 'leave',
      groupLo: 'ເວລາເຮັດວຽກ & ການລາພັກ',
      groupEn: 'Time, Attendance & Leave'
    },
    {
      id: 'payroll',
      labelLo: 'ລະບົບຄິດໄລ່ເງິນເດືອນ',
      labelEn: 'Payroll Engine',
      descriptionLo: 'ຄິດໄລ່ເງິນເດືອນ, ພາສີ, ປະກັນສັງຄົມ ແລະ ລັອກງວດ',
      descriptionEn: 'Salary runs, tax/SSO deductions, and period approval',
      count: scopedPayroll.length,
      pendingCount: scopedPayroll.filter((p) => ['DRAFT', 'CALCULATED', 'IN_REVIEW'].includes(p.status)).length,
      targetModule: 'hrm',
      targetHrmSub: 'payroll',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    },
    {
      id: 'payslips',
      labelLo: 'ໃບເງິນເດືອນສ່ວນຕົວ',
      labelEn: 'Personal Payslips',
      descriptionLo: 'ກວດສອບ ແລະ ພິມໃບເງິນເດືອນປະຈຳເດືອນ',
      descriptionEn: 'View and print released employee payslips',
      count: scopedPayroll.filter((p) => ['RELEASED', 'PAID', 'LOCKED', 'APPROVED'].includes(p.status)).length,
      pendingCount: 0,
      targetModule: 'hrm',
      targetHrmSub: 'payslips',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    },
    {
      id: 'kpi',
      labelLo: 'ປະເມີນຜົນງານ (KPI)',
      labelEn: 'KPI Evaluations',
      descriptionLo: 'ຕັ້ງຄ່ານ້ຳໜັກຄະແນນ KPI, ປະເມີນຜົນງານ ແລະ ສົ່ງອອກ CSV',
      descriptionEn: 'Weighted scoring matrix, quarterly reviews, and CSV export',
      count: scopedKpi.length,
      pendingCount: pendingKpi.length,
      targetModule: 'hrm',
      targetHrmSub: 'kpi',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    },
    {
      id: 'training',
      labelLo: 'ການຝຶກອົບຮົມ & ໃບຢັ້ງຢືນ',
      labelEn: 'Training & Certificates',
      descriptionLo: 'ຫຼັກສູດອົບຮົມ, ຄ່າໃຊ້ຈ່າຍ ແລະ ໃບຢັ້ງຢືນພະນັກງານ',
      descriptionEn: 'Course enrollments, costs, and certificate tracking',
      count: scopedTraining.length,
      pendingCount: scopedTraining.filter((tr) => tr.status === 'NOMINATED').length,
      targetModule: 'hrm',
      targetHrmSub: 'training',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    },
    {
      id: 'welfare',
      labelLo: 'ສະຫວັດດີການພະນັກງານ',
      labelEn: 'Employee Welfare',
      descriptionLo: 'ຄຳຮ້ອງເບີກຈ່າຍສະຫວັດດີການ ແລະ ເງິນຊ່ວຍເຫຼືອຕ່າງໆ',
      descriptionEn: 'Benefit claims and employee welfare disbursements',
      count: scopedWelfare.length,
      pendingCount: pendingWelfare.length,
      targetModule: 'hrm',
      targetHrmSub: 'welfare',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    },
    {
      id: 'business-travel',
      labelLo: 'ການເດີນທາງໄປວຽກ',
      labelEn: 'Business Travel',
      descriptionLo: 'ແຜນເດີນທາງໄປວຽກ, ງົບປະມານເບື້ອງຕົ້ນ ແລະ ການຂໍພາຫະນະ',
      descriptionEn: 'Trip plans, advances, and linked fleet requests',
      count: scopedTrips.length,
      pendingCount: pendingTrips.length,
      targetModule: 'hrm',
      targetHrmSub: 'business-travel',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    },
    {
      id: 'hrm-reports',
      labelLo: 'ລາຍງານບຸກຄະລາກອນ & ເງິນເດືອນ',
      labelEn: 'HRM & Payroll Reports',
      descriptionLo: 'ສົ່ງອອກລາຍງານ CSV ພະນັກງານ, ເວລາເຮັດວຽກ ແລະ ເງິນເດືອນ',
      descriptionEn: 'Scoped HR headcount, attendance, and payroll exports',
      count: 3,
      pendingCount: 0,
      targetModule: 'hrm',
      targetHrmSub: 'hrm-reports',
      groupLo: 'ເງິນເດືອນ, KPI & ສະຫວັດດີການ',
      groupEn: 'Payroll, Performance & Welfare'
    }
  ];

  // Unified pending approval queue preview
  const approvalPreview: HubPreviewRecord[] = [
    ...pendingLeaves.map((l) => ({
      id: `leave-${l.id}`,
      primary: `${empName(l.employeeId)} · ${formatDays(l.daysRequested, lang)}`,
      secondary: l.reason || (isLo ? 'ຄຳຮ້ອງລາພັກ' : 'Leave Request'),
      departmentCode: formatDepartmentCode(l.departmentId),
      status: l.status,
      statusLabel: translateStatus(l.status, lang),
      metaRight: l.startDate,
      targetModule: 'approvals' as const
    })),
    ...pendingPrs.map((p) => ({
      id: `pr-${p.id}`,
      primary: `${p.prNumber} · ${p.purpose}`,
      secondary: formatCurrencyLak(p.estimatedTotalLak, lang),
      departmentCode: formatDepartmentCode(p.departmentId),
      status: p.status,
      statusLabel: translateStatus(p.status, lang),
      metaRight: (p.createdAt || '').slice(0, 10),
      targetModule: 'approvals' as const
    })),
    ...pendingDocs.map((d) => ({
      id: `doc-${d.id}`,
      primary: `${d.registrationNumber} · ${d.title}`,
      secondary: translateDomainEnum(d.documentType, lang),
      departmentCode: formatDepartmentCode(d.departmentId),
      status: d.status,
      statusLabel: translateStatus(d.status, lang),
      metaRight: d.documentDate || (d.createdAt || '').slice(0, 10),
      targetModule: 'approvals' as const
    })),
    ...pendingBookings.map((b) => ({
      id: `veh-${b.id}`,
      primary: b.purpose || (isLo ? 'ຈອງພາຫະນະ' : 'Vehicle Booking'),
      secondary: `${b.startDate} → ${b.endDate}`,
      departmentCode: formatDepartmentCode(b.departmentId),
      status: b.status,
      statusLabel: translateStatus(b.status, lang),
      metaRight: `${b.passengerCount} ${isLo ? 'ຄົນ' : 'pax'}`,
      targetModule: 'approvals' as const
    })),
    ...pendingTransfers.map((tr) => ({
      id: `tr-${tr.id}`,
      primary: `${empName(tr.employeeId)} (${formatDepartmentCode(tr.fromDepartmentId)} → ${formatDepartmentCode(tr.toDepartmentId)})`,
      secondary: tr.reason || (isLo ? 'ການຍົກຍ້າຍພະແນກ' : 'Department Transfer'),
      departmentCode: formatDepartmentCode(tr.departmentId),
      status: tr.status,
      statusLabel: translateStatus(tr.status, lang),
      metaRight: tr.effectiveDate,
      targetModule: 'approvals' as const
    }))
  ];

  const myEmployee = input.employees.find((e) => e.linkedUserId === profile.uid);
  const myPersonalProfile = (input.personalProfiles || []).find(
    (p) => p.id === profile.uid || p.linkedUserId === profile.uid || (myEmployee && p.employeeId === myEmployee.id)
  );
  const myCompleteness = calculateProfileCompleteness(myEmployee, myPersonalProfile);
  const myLeaves = myEmployee ? input.leaveRequests.filter((l) => l.employeeId === myEmployee.id) : [];
  const myPayroll = input.payrollRecords.filter((p) => p.linkedUserId === profile.uid || (myEmployee && p.employeeId === myEmployee.id));
  const myKpi = input.kpiEvaluations.filter((k) => k.linkedUserId === profile.uid || (myEmployee && k.employeeId === myEmployee.id));
  const myAtt = myEmployee ? input.attendanceEvents.filter((a) => a.employeeId === myEmployee.id) : [];

  const allSummaries: Record<SelectableModuleId, HubModuleSummary> = {
    dashboard: {
      id: 'dashboard',
      category: 'CORE_HRM',
      descriptionLo: 'ສະຫຼຸບຕົວຊີ້ວັດຜູ້ບໍລິຫານ, ງົບປະມານພະແນກ, ຜົນ KPI, ສະຖິຕິພະນັກງານ ແລະ ບົດລາຍງານ PDF ກາປະທັບ LHSE',
      descriptionEn: 'Executive KPIs, department budget vs actual, KPI scorecards, demographics, and sealed LHSE PDF summary',
      totalCount: activeEmployees.length,
      pendingCount: pendingLeaves.length + pendingDocs.length,
      primaryMetricLabelLo: 'ພະນັກງານປະຈຳການ',
      primaryMetricLabelEn: 'Active Staff',
      secondaryNoteLo: `${input.units.length} ໜ່ວຍງານ · ລົງເວລາມື້ນີ້ ${todayAtt.length}`,
      secondaryNoteEn: `${input.units.length} units · ${todayAtt.length} check-ins today`,
      stats: [
        { label: isLo ? 'ພະນັກງານປະຈຳການ' : 'Active Employees', value: activeEmployees.length, detail: `${scopedEmployees.length} ${isLo ? 'ທັງໝົດ' : 'total'}` },
        { label: isLo ? 'ລົງເວລາມື້ນີ້' : "Today's Attendance", value: todayAtt.length, detail: todayIso },
        { label: isLo ? 'ຄຳຮ້ອງລາພັກລໍຖ້າ' : 'Pending Leaves', value: pendingLeaves.length, detail: `${scopedLeaves.length} ${isLo ? 'ທັງໝົດ' : 'total'}` },
        {
          label: isLo ? 'ຍອດເງິນເດືອນສຸດທິ' : 'Authorized Payroll',
          value: profile.canViewSensitive ? formatCurrencyLak(totalNetPayroll, lang) : isLo ? 'ຈຳກັດສິດ' : 'Masked',
          detail: `${scopedPayroll.length} ${isLo ? 'ລາຍການ' : 'records'}`
        }
      ],
      submenus: [
        {
          id: 'dash-exec',
          labelLo: 'ເປີດໜ້າພາບລວມອົງກອນ',
          labelEn: 'Open Executive Dashboard',
          descriptionLo: 'ເບິ່ງກຣາຟງົບປະມານ, KPI, ພະນັກງານ ແລະ ສົ່ງອອກ Excel/PDF',
          descriptionEn: 'Full charts, budgets, KPI scorecards, and Excel/PDF export',
          count: input.units.length,
          pendingCount: pendingLeaves.length,
          targetModule: 'dashboard'
        },
        {
          id: 'dash-biometric',
          labelLo: 'ຕິດຕາມເຄື່ອງສະແກນເຂົ້າ-ອອກ',
          labelEn: 'Biometric Sync Monitor',
          descriptionLo: 'ເບິ່ງສະຖານະການຊິ້ງເຄື່ອງສະແກນລາຍນິ້ວມື ແລະ ໃບໜ້າ',
          descriptionEn: 'Fingerprint and facial recognition sync status & logs',
          count: input.devices.length,
          pendingCount: input.devices.filter((d) => d.lastSyncStatus === 'FAILED').length,
          targetModule: 'hrm',
          targetHrmSub: 'attendance'
        }
      ],
      previewRecords: input.units.slice(0, 8).map((u) => {
        const count = input.employees.filter((e) => e.departmentId === u.departmentId && e.status === 'ACTIVE').length;
        const unitPendingLeaves = input.leaveRequests.filter((l) => l.departmentId === u.departmentId && isPendingStatus(l.status)).length;
        return {
          id: u.id,
          primary: `${u.code} · ${isLo ? u.nameLo : u.nameEn}`,
          secondary: isLo
            ? `ພະນັກງານ ${count} ຄົນ · ລໍຖ້າອະນຸມັດລາພັກ ${unitPendingLeaves}`
            : `${count} active staff · ${unitPendingLeaves} pending leaves`,
          departmentCode: u.code,
          status: u.status,
          statusLabel: translateStatus(u.status, lang),
          metaRight: `${count} ${isLo ? 'ຄົນ' : 'staff'}`,
          targetModule: 'dashboard'
        };
      })
    },

    hrm: {
      id: 'hrm',
      category: 'CORE_HRM',
      descriptionLo: 'ຄົບວົງຈອນ 19 ເມນູຍ່ອຍ: ທະບຽນພະນັກງານ, ໂຄງສ້າງອົງກອນ, ການລົງເວລາ, ລາພັກ, ເງິນເດືອນ, KPI, ຝຶກອົບຮົມ ແລະ ສະຫວັດດີການ',
      descriptionEn: 'Complete 19-submodule suite: directory, org chart, attendance, leave, payroll, KPI, training, and welfare',
      totalCount: scopedEmployees.length,
      pendingCount: pendingLeaves.length + pendingTransfers.length + pendingKpi.length + pendingWelfare.length + pendingTrips.length,
      primaryMetricLabelLo: 'ພະນັກງານໃນຂອບເຂດ',
      primaryMetricLabelEn: 'Scoped Employees',
      secondaryNoteLo: `19 ເມນູຍ່ອຍ · ເຄື່ອງສະແກນອອນລາຍ ${onlineDevices}/${input.devices.length}`,
      secondaryNoteEn: `19 sub-menus · ${onlineDevices}/${input.devices.length} devices online`,
      stats: [
        { label: isLo ? 'ພະນັກງານທັງໝົດ' : 'Employees', value: scopedEmployees.length, detail: `${activeEmployees.length} ${isLo ? 'ປະຈຳການ' : 'active'}` },
        { label: isLo ? 'ບັນທຶກລົງເວລາ' : 'Attendance Logs', value: scopedAttendance.length, detail: `${todayAtt.length} ${isLo ? 'ມື້ນີ້' : 'today'}` },
        { label: isLo ? 'ລາພັກລໍຖ້າ' : 'Pending Leaves', value: pendingLeaves.length, detail: `${scopedLeaves.length} ${isLo ? 'ທັງໝົດ' : 'total'}` },
        { label: isLo ? 'ການປະເມີນ KPI' : 'KPI Reviews', value: scopedKpi.length, detail: `${pendingKpi.length} ${isLo ? 'ລໍຖ້າ' : 'pending'}` }
      ],
      submenus: hrmSubmenus,
      previewRecords: sortRecent(scopedEmployees).slice(0, 8).map((e) => ({
        id: e.id,
        primary: `${e.employeeCode} · ${e.fullNameLo}`,
        secondary: e.jobPositionTitle || e.email || formatDepartmentCode(e.departmentId),
        departmentCode: formatDepartmentCode(e.departmentId),
        status: e.employmentStatus,
        statusLabel: translateStatus(e.employmentStatus, lang),
        metaRight: e.educationLevel || (e.hireDate || '—'),
        targetModule: 'hrm',
        targetHrmSub: 'employees'
      }))
    },

    documents: {
      id: 'documents',
      category: 'OPERATIONS',
      descriptionLo: 'ລົງທະບຽນເອກະສານຂາເຂົ້າ-ຂາອອກ, ຂໍ້ຕົກລົງ, ແຈ້ງການ ແລະ ການຈັດຊັ້ນຄວາມລັບເອກະສານ',
      descriptionEn: 'Incoming/outgoing correspondence register, decisions, policies, and security classification tracking',
      totalCount: scopedDocs.length,
      pendingCount: pendingDocs.length,
      primaryMetricLabelLo: 'ເອກະສານທັງໝົດ',
      primaryMetricLabelEn: 'Documents',
      secondaryNoteLo: `ລໍຖ້າກວດສອບ ${pendingDocs.length} · ອະນຸມັດແລ້ວ ${scopedDocs.filter((d) => d.status === 'APPROVED').length}`,
      secondaryNoteEn: `${pendingDocs.length} in review · ${scopedDocs.filter((d) => d.status === 'APPROVED').length} approved`,
      stats: [
        { label: isLo ? 'ເອກະສານທັງໝົດ' : 'Total Documents', value: scopedDocs.length },
        { label: isLo ? 'ລໍຖ້າກວດສອບ' : 'In Review', value: pendingDocs.length },
        { label: isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved', value: scopedDocs.filter((d) => d.status === 'APPROVED' || d.status === 'DISPATCHED').length },
        { label: isLo ? 'ຊັ້ນຄວາມລັບ' : 'Confidential/Restricted', value: scopedDocs.filter((d) => d.classification === 'CONFIDENTIAL' || d.classification === 'RESTRICTED').length }
      ],
      submenus: [
        {
          id: 'docs-register',
          labelLo: 'ທະບຽນເອກະສານທັງໝົດ',
          labelEn: 'Document Register',
          descriptionLo: 'ຄົ້ນຫາ, ສ້າງໃໝ່ ແລະ ອະນຸມັດເອກະສານຂາເຂົ້າ-ຂາອອກ',
          descriptionEn: 'Search, register, and approve official documents',
          count: scopedDocs.length,
          pendingCount: pendingDocs.length,
          targetModule: 'documents'
        }
      ],
      previewRecords: sortRecent(scopedDocs).slice(0, 8).map((d) => ({
        id: d.id,
        primary: `${d.registrationNumber} · ${d.title}`,
        secondary: `${translateDomainEnum(d.documentType, lang)} · ${translateDomainEnum(d.classification, lang)}`,
        departmentCode: formatDepartmentCode(d.departmentId),
        status: d.status,
        statusLabel: translateStatus(d.status, lang),
        metaRight: d.documentDate || (d.createdAt || '').slice(0, 10),
        targetModule: 'documents'
      }))
    },

    procurement: {
      id: 'procurement',
      category: 'OPERATIONS',
      descriptionLo: 'ຄຳຮ້ອງຈັດຊື້-ຈັດຈ້າງ (PR/PO), ການກວດສອບງົບປະມານ ແລະ ທະບຽນຜູ້ສະໜອງ',
      descriptionEn: 'Purchase requisitions (PR/PO), budget review workflow, and supplier directory',
      totalCount: scopedPrs.length,
      pendingCount: pendingPrs.length,
      primaryMetricLabelLo: 'ໃບສະເໜີຈັດຊື້ (PR)',
      primaryMetricLabelEn: 'Purchase Requests',
      secondaryNoteLo: `ມູນຄ່າເປີດຢູ່ ${formatCurrencyLak(openPrValue, lang)} · ຜູ້ສະໜອງ ${input.suppliers.length}`,
      secondaryNoteEn: `Open value ${formatCurrencyLak(openPrValue, lang)} · ${input.suppliers.length} suppliers`,
      stats: [
        { label: isLo ? 'ໃບສະເໜີຈັດຊື້' : 'Purchase Requests', value: scopedPrs.length },
        { label: isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Pending Approval', value: pendingPrs.length },
        { label: isLo ? 'ມູນຄ່າເປີດຢູ່' : 'Open Value', value: formatCurrencyLak(openPrValue, lang) },
        { label: isLo ? 'ຜູ້ສະໜອງທີ່ລົງທະບຽນ' : 'Suppliers', value: input.suppliers.length }
      ],
      submenus: [
        {
          id: 'proc-prs',
          labelLo: 'ຄຳຮ້ອງຈັດຊື້ (PR/PO)',
          labelEn: 'Purchase Requests (PR/PO)',
          descriptionLo: 'ສ້າງຄຳຮ້ອງ, ກວດງົບປະມານ ແລະ ອອກໃບສັ່ງຊື້',
          descriptionEn: 'Create requests, verify budgets, and issue POs',
          count: scopedPrs.length,
          pendingCount: pendingPrs.length,
          targetModule: 'procurement'
        },
        {
          id: 'proc-suppliers',
          labelLo: 'ທະບຽນຜູ້ສະໜອງ',
          labelEn: 'Supplier Directory',
          descriptionLo: 'ລາຍຊື່ຄູ່ຄ້າ ແລະ ຜູ້ສະໜອງທີ່ໄດ້ຮັບອະນຸມັດ',
          descriptionEn: 'Registered vendors and approved suppliers',
          count: input.suppliers.length,
          pendingCount: 0,
          targetModule: 'procurement'
        }
      ],
      previewRecords: sortRecent(scopedPrs).slice(0, 8).map((p) => ({
        id: p.id,
        primary: `${p.prNumber} · ${p.purpose}`,
        secondary: p.selectedSupplierName || (isLo ? 'ຍັງບໍ່ລະບຸຜູ້ສະໜອງ' : 'Supplier pending'),
        departmentCode: formatDepartmentCode(p.departmentId),
        status: p.status,
        statusLabel: translateStatus(p.status, lang),
        metaRight: formatCurrencyLak(p.estimatedTotalLak, lang),
        targetModule: 'procurement'
      }))
    },

    contracts: {
      id: 'contracts',
      category: 'OPERATIONS',
      descriptionLo: 'ຄຸ້ມຄອງສັນຍາທຸລະກິດ, ບໍລິການ, ຈັດຊື້, ມູນຄ່າສັນຍາ ແລະ ວັນໝົດອາຍຸ',
      descriptionEn: 'Business, procurement, service, and lease contract lifecycle & expiry tracking',
      totalCount: scopedContracts.length,
      pendingCount: pendingContracts.length,
      primaryMetricLabelLo: 'ສັນຍາທັງໝົດ',
      primaryMetricLabelEn: 'Contracts',
      secondaryNoteLo: `ມີຜົນບັງຄັບໃຊ້ ${scopedContracts.filter((c) => c.status === 'ACTIVE').length} · ມູນຄ່າລວມ ${formatCurrencyLak(totalContractValue, lang)}`,
      secondaryNoteEn: `${scopedContracts.filter((c) => c.status === 'ACTIVE').length} active · Total ${formatCurrencyLak(totalContractValue, lang)}`,
      stats: [
        { label: isLo ? 'ສັນຍາທັງໝົດ' : 'Total Contracts', value: scopedContracts.length },
        { label: isLo ? 'ມີຜົນບັງຄັບໃຊ້' : 'Active', value: scopedContracts.filter((c) => c.status === 'ACTIVE').length },
        { label: isLo ? 'ລໍຖ້າກວດສອບ' : 'In Review', value: pendingContracts.length },
        { label: isLo ? 'ມູນຄ່າສັນຍາລວມ' : 'Total Value', value: formatCurrencyLak(totalContractValue, lang) }
      ],
      submenus: [
        {
          id: 'contracts-main',
          labelLo: 'ທະບຽນສັນຍາທັງໝົດ',
          labelEn: 'Contract Register',
          descriptionLo: 'ກວດສອບມູນຄ່າ, ຄູ່ສັນຍາ ແລະ ວັນໝົດອາຍຸ',
          descriptionEn: 'Track counterparties, values, and renewal deadlines',
          count: scopedContracts.length,
          pendingCount: pendingContracts.length,
          targetModule: 'contracts'
        }
      ],
      previewRecords: sortRecent(scopedContracts).slice(0, 8).map((c) => ({
        id: c.id,
        primary: `${c.contractNumber} · ${c.title}`,
        secondary: `${c.counterpartyName} · ${translateDomainEnum(c.contractType, lang)}`,
        departmentCode: formatDepartmentCode(c.departmentId),
        status: c.status,
        statusLabel: translateStatus(c.status, lang),
        metaRight: formatCurrencyLak(c.valueLak, lang),
        targetModule: 'contracts'
      }))
    },

    assets: {
      id: 'assets',
      category: 'OPERATIONS',
      descriptionLo: 'ທະບຽນຊັບສິນຄົງທີ່, ອຸປະກອນ IT, ການມອບໝາຍຜູ້ຮັບຜິດຊອບ ແລະ ມູນຄ່າ',
      descriptionEn: 'Fixed asset register, IT & office equipment assignment, and valuation',
      totalCount: scopedAssets.length,
      pendingCount: scopedAssets.filter((a) => a.status === 'UNDER_MAINTENANCE' || a.status === 'DAMAGED').length,
      primaryMetricLabelLo: 'ຊັບສິນໃນທະບຽນ',
      primaryMetricLabelEn: 'Assets',
      secondaryNoteLo: `ກຳລັງໃຊ້ງານ ${scopedAssets.filter((a) => a.status === 'IN_USE' || a.status === 'ASSIGNED').length} · ມູນຄ່າ ${formatCurrencyLak(totalAssetValue, lang)}`,
      secondaryNoteEn: `${scopedAssets.filter((a) => a.status === 'IN_USE' || a.status === 'ASSIGNED').length} assigned · ${formatCurrencyLak(totalAssetValue, lang)}`,
      stats: [
        { label: isLo ? 'ຊັບສິນທັງໝົດ' : 'Total Assets', value: scopedAssets.length },
        { label: isLo ? 'ພ້ອມໃຊ້ງານ' : 'Available', value: scopedAssets.filter((a) => a.status === 'AVAILABLE').length },
        { label: isLo ? 'ກຳລັງນຳໃຊ້' : 'In Use / Assigned', value: scopedAssets.filter((a) => a.status === 'IN_USE' || a.status === 'ASSIGNED').length },
        { label: isLo ? 'ມູນຄ່າລວມ' : 'Acquisition Value', value: formatCurrencyLak(totalAssetValue, lang) }
      ],
      submenus: [
        {
          id: 'assets-main',
          labelLo: 'ທະບຽນຊັບສິນອົງກອນ',
          labelEn: 'Asset Registry',
          descriptionLo: 'ບັນທຶກຊັບສິນໃໝ່, ມອບໝາຍຜູ້ໃຊ້ ແລະ ຄິດໄລ່ຄ່າຫຼຸ້ຍຫ້ຽນ',
          descriptionEn: 'Register assets, assign custodians, and track condition',
          count: scopedAssets.length,
          pendingCount: scopedAssets.filter((a) => a.status === 'UNDER_MAINTENANCE').length,
          targetModule: 'assets'
        }
      ],
      previewRecords: sortRecent(scopedAssets).slice(0, 8).map((a) => ({
        id: a.id,
        primary: `${a.assetCode} · ${a.name}`,
        secondary: `${translateDomainEnum(a.category, lang)}${a.location ? ` · ${a.location}` : ''}`,
        departmentCode: formatDepartmentCode(a.departmentId),
        status: a.status,
        statusLabel: translateStatus(a.status, lang),
        metaRight: formatCurrencyLak(a.acquisitionCostLak, lang),
        targetModule: 'assets'
      }))
    },

    fleet: {
      id: 'fleet',
      category: 'OPERATIONS',
      descriptionLo: 'ທະບຽນພາຫະນະອົງກອນ, ການຈອງລົດໄປວຽກ, ການກວດສອບການຊ້ອນທັບ ແລະ ການບຳລຸງຮັກສາ',
      descriptionEn: 'Vehicle pool management, trip dispatch bookings, conflict checks, and maintenance',
      totalCount: scopedVehicles.length,
      pendingCount: pendingBookings.length,
      primaryMetricLabelLo: 'ພາຫະນະທັງໝົດ',
      primaryMetricLabelEn: 'Vehicles',
      secondaryNoteLo: `ພ້ອມໃຊ້ງານ ${availableVehicles} ຄັນ · ການຈອງລໍຖ້າ ${pendingBookings.length}`,
      secondaryNoteEn: `${availableVehicles} available · ${pendingBookings.length} pending bookings`,
      stats: [
        { label: isLo ? 'ພາຫະນະທັງໝົດ' : 'Total Fleet', value: scopedVehicles.length },
        { label: isLo ? 'ພ້ອມໃຊ້ງານ' : 'Available', value: availableVehicles },
        { label: isLo ? 'ລາຍການຈອງລົດ' : 'Total Bookings', value: scopedBookings.length },
        { label: isLo ? 'ຈອງລົດລໍຖ້າອະນຸມັດ' : 'Pending Bookings', value: pendingBookings.length }
      ],
      submenus: [
        {
          id: 'fleet-vehicles',
          labelLo: 'ທະບຽນພາຫະນະ & ການຈອງລົດ',
          labelEn: 'Vehicles & Bookings',
          descriptionLo: 'ຈັດການລາຍການພາຫະນະ ແລະ ອະນຸມັດການຈອງລົດ',
          descriptionEn: 'Manage fleet vehicles and approve dispatch bookings',
          count: scopedVehicles.length + scopedBookings.length,
          pendingCount: pendingBookings.length,
          targetModule: 'fleet'
        }
      ],
      previewRecords: [
        ...sortRecent(scopedVehicles).slice(0, 5).map((v) => ({
          id: v.id,
          primary: `${v.registrationPlate} · ${v.brand} ${v.model}`,
          secondary: `${v.seatCapacity} ${isLo ? 'ບ່ອນນັ່ງ' : 'seats'} · ${v.currentOdometerKm.toLocaleString()} km`,
          departmentCode: formatDepartmentCode(v.departmentId),
          status: v.status,
          statusLabel: translateStatus(v.status, lang),
          metaRight: v.fuelType || '—',
          targetModule: 'fleet' as const
        })),
        ...sortRecent(scopedBookings).slice(0, 3).map((b) => ({
          id: `bk-${b.id}`,
          primary: b.purpose || (isLo ? 'ຈອງພາຫະນະ' : 'Vehicle Booking'),
          secondary: `${b.startDate} → ${b.endDate}`,
          departmentCode: formatDepartmentCode(b.departmentId),
          status: b.status,
          statusLabel: translateStatus(b.status, lang),
          metaRight: `${b.passengerCount} ${isLo ? 'ຄົນ' : 'pax'}`,
          targetModule: 'fleet' as const
        }))
      ]
    },

    'it-office': {
      id: 'it-office',
      category: 'OPERATIONS',
      descriptionLo: 'ແຈ້ງບັນຫາໄອທີ (Helpdesk), ທະບຽນອຸປະກອນໄອທີ-ເຄືອຂ່າຍ ແລະ ບັນທຶກບຳລຸງຮັກສາລະບົບພາຍໃນສຳນັກງານ',
      descriptionEn: 'Internal office IT helpdesk tickets, hardware/software/network inventory, and preventive maintenance logs',
      totalCount: scopedItTickets.length + scopedItEquipment.length,
      pendingCount: openItTickets.length,
      primaryMetricLabelLo: 'ບັນຫາໄອທີເປີດຢູ່',
      primaryMetricLabelEn: 'Open IT Tickets',
      secondaryNoteLo: `ອຸປະກອນໄອທີ ${scopedItEquipment.length} · ບຳລຸງຮັກສາ ${scopedItMaintenance.length}`,
      secondaryNoteEn: `${scopedItEquipment.length} IT devices · ${scopedItMaintenance.length} maintenance logs`,
      stats: [
        { label: isLo ? 'ບັນຫາໄອທີເປີດຢູ່' : 'Open Tickets', value: openItTickets.length },
        { label: isLo ? 'ໃບແຈ້ງບັນຫາທັງໝົດ' : 'Total Tickets', value: scopedItTickets.length },
        { label: isLo ? 'ອຸປະກອນໄອທີ & ຊອບແວ' : 'IT Equipment', value: scopedItEquipment.length },
        { label: isLo ? 'ບັນທຶກບຳລຸງຮັກສາ' : 'Maintenance Logs', value: scopedItMaintenance.length }
      ],
      submenus: [
        {
          id: 'it-office-helpdesk',
          labelLo: 'ແຈ້ງບັນຫາ & ຊ່ວຍເຫຼືອໄອທີ',
          labelEn: 'IT Helpdesk & Support',
          descriptionLo: 'ຕິດຕາມການແຈ້ງສ້ອມ, ເຄືອຂ່າຍ, ອີເມວ ແລະ ເຄື່ອງສະແກນ',
          descriptionEn: 'Track support requests for workstations, Wi-Fi, email, and terminals',
          count: scopedItTickets.length,
          pendingCount: openItTickets.length,
          targetModule: 'it-office'
        },
        {
          id: 'it-office-inventory',
          labelLo: 'ອຸປະກອນໄອທີ & ບຳລຸງຮັກສາລະບົບ',
          labelEn: 'IT Inventory & Maintenance',
          descriptionLo: 'ທະບຽນຄອມພິວເຕີ, ເຄື່ອງພິມ, Router, Backup ແລະ ການກວດກາປະຈຳເດືອນ',
          descriptionEn: 'Manage office computers, printers, network gear, backups, and routine checks',
          count: scopedItEquipment.length + scopedItMaintenance.length,
          pendingCount: scopedItMaintenance.filter((m) => m.status === 'SCHEDULED' || m.status === 'ISSUE_FOUND').length,
          targetModule: 'it-office'
        }
      ],
      previewRecords: [
        ...sortRecent(scopedItTickets).slice(0, 5).map((tk) => ({
          id: tk.id,
          primary: `${tk.ticketCode} · ${tk.title}`,
          secondary: `${tk.requesterName}${tk.locationRoom ? ` · ${tk.locationRoom}` : ''}`,
          departmentCode: formatDepartmentCode(tk.departmentId),
          status: tk.status,
          statusLabel: translateStatus(tk.status, lang),
          metaRight: tk.priority,
          targetModule: 'it-office' as const
        })),
        ...sortRecent(scopedItEquipment).slice(0, 3).map((eq) => ({
          id: `eq-${eq.id}`,
          primary: `${eq.assetTag} · ${eq.deviceName}`,
          secondary: `${eq.brandModel}${eq.assignedEmployeeName ? ` · ${eq.assignedEmployeeName}` : ''}`,
          departmentCode: formatDepartmentCode(eq.departmentId),
          status: eq.status,
          statusLabel: translateStatus(eq.status, lang),
          metaRight: eq.ipAddress || eq.deviceType,
          targetModule: 'it-office' as const
        }))
      ]
    },

    meetings: {
      id: 'meetings',
      category: 'OPERATIONS',
      descriptionLo: 'ຕາຕະລາງກອງປະຊຸມ, ຈອງຫ້ອງປະຊຸມສຳນັກງານ, ວາລະກອງປະຊຸມ ແລະ ຕິດຕາມມະຕິ/ວຽກມອບໝາຍຫຼັງກອງປະຊຸມ',
      descriptionEn: 'Meeting schedule & agenda, office meeting rooms, and post-meeting minutes & action item tracking',
      totalCount: scopedMeetings.length,
      pendingCount: upcomingMeetings.length + openMeetingActions.length,
      primaryMetricLabelLo: 'ກອງປະຊຸມທັງໝົດ',
      primaryMetricLabelEn: 'Meetings',
      secondaryNoteLo: `ກຳລັງຈະມາເຖິງ ${upcomingMeetings.length} · ຫ້ອງປະຊຸມ ${scopedMeetingRooms.length} · ວຽກຄ້າງ ${openMeetingActions.length}`,
      secondaryNoteEn: `${upcomingMeetings.length} upcoming · ${scopedMeetingRooms.length} rooms · ${openMeetingActions.length} open actions`,
      stats: [
        { label: isLo ? 'ກອງປະຊຸມກຳລັງຈະມາ' : 'Upcoming Meetings', value: upcomingMeetings.length },
        { label: isLo ? 'ກອງປະຊຸມທັງໝົດ' : 'Total Meetings', value: scopedMeetings.length },
        { label: isLo ? 'ຫ້ອງປະຊຸມສຳນັກງານ' : 'Meeting Rooms', value: scopedMeetingRooms.length },
        { label: isLo ? 'ມະຕິ/ວຽກຕິດຕາມຄ້າງ' : 'Open Action Items', value: openMeetingActions.length }
      ],
      submenus: [
        {
          id: 'meetings-schedule',
          labelLo: 'ຕາຕະລາງ & ວາລະກອງປະຊຸມ',
          labelEn: 'Meeting Schedule & Agenda',
          descriptionLo: 'ຈັດຕາຕະລາງກອງປະຊຸມຄະນະບໍລິຫານ, ພະແນກ ແລະ ກອງປະຊຸມອອນລາຍ',
          descriptionEn: 'Plan executive, department, committee, and online meetings',
          count: scopedMeetings.length,
          pendingCount: upcomingMeetings.length,
          targetModule: 'meetings'
        },
        {
          id: 'meetings-rooms-actions',
          labelLo: 'ຫ້ອງປະຊຸມ & ມະຕິຕິດຕາມ',
          labelEn: 'Rooms & Action Items',
          descriptionLo: 'ຄຸ້ມຄອງຫ້ອງປະຊຸມ ແລະ ຕິດຕາມຜົນການປະຕິບັດມະຕິກອງປະຊຸມ',
          descriptionEn: 'Manage office meeting rooms and track assigned action items',
          count: scopedMeetingRooms.length + scopedMeetingActions.length,
          pendingCount: openMeetingActions.length,
          targetModule: 'meetings'
        }
      ],
      previewRecords: [
        ...sortRecent(scopedMeetings).slice(0, 5).map((m) => ({
          id: m.id,
          primary: `${m.meetingCode} · ${m.title}`,
          secondary: `${m.meetingDate} ${m.startTime}–${m.endTime} · ${m.roomName}`,
          departmentCode: formatDepartmentCode(m.departmentId),
          status: m.status,
          statusLabel: translateStatus(m.status, lang),
          metaRight: `${m.expectedAttendees} ${isLo ? 'ຄົນ' : 'pax'}`,
          targetModule: 'meetings' as const
        })),
        ...sortRecent(scopedMeetingActions).slice(0, 3).map((a) => ({
          id: `ma-${a.id}`,
          primary: `${a.actionCode} · ${a.title}`,
          secondary: `${a.assigneeName} · ${a.meetingTitle}`,
          departmentCode: formatDepartmentCode(a.departmentId),
          status: a.status,
          statusLabel: translateStatus(a.status, lang),
          metaRight: a.dueDate,
          targetModule: 'meetings' as const
        }))
      ]
    },

    'lhse-meetings': {
      id: 'lhse-meetings',
      category: 'OPERATIONS',
      descriptionLo: 'ກອງປະຊຸມສະພາບໍລິຫານ ລຮລ, ຄະນະອຳນວຍການ, ຜູ້ຖືຮຸ້ນ, ບັນທຶກມະຕິຕົກລົງ ລຮລ ແລະ ຄະນະຜູ້ແທນເຂົ້າຮ່ວມ',
      descriptionEn: 'LHSE Board of Directors, Executive Committee & AGM sessions, official binding resolutions, and delegate rosters',
      totalCount: scopedLhseMeetings.length,
      pendingCount: upcomingLhseMeetings.length + openLhseResolutions.length,
      primaryMetricLabelLo: 'ກອງປະຊຸມ ລຮລ',
      primaryMetricLabelEn: 'LHSE Sessions',
      secondaryNoteLo: `ກຳລັງຈະມາເຖິງ ${upcomingLhseMeetings.length} · ມະຕິກຳລັງປະຕິບັດ ${openLhseResolutions.length} · ຜູ້ແທນ ${scopedLhseDelegates.length}`,
      secondaryNoteEn: `${upcomingLhseMeetings.length} upcoming · ${openLhseResolutions.length} open resolutions · ${scopedLhseDelegates.length} delegates`,
      stats: [
        { label: isLo ? 'ກອງປະຊຸມ ລຮລ ທັງໝົດ' : 'LHSE Sessions', value: scopedLhseMeetings.length },
        { label: isLo ? 'ກຳລັງຈະມາເຖິງ' : 'Upcoming Sessions', value: upcomingLhseMeetings.length },
        { label: isLo ? 'ມະຕິຕົກລົງ ລຮລ' : 'Official Resolutions', value: scopedLhseResolutions.length, detail: `${openLhseResolutions.length} ${isLo ? 'ກຳລັງປະຕິບັດ' : 'open'}` },
        { label: isLo ? 'ຄະນະຜູ້ແທນ' : 'Delegates', value: scopedLhseDelegates.length }
      ],
      submenus: [
        {
          id: 'lhse-sessions',
          labelLo: 'ຕາຕະລາງກອງປະຊຸມ ລຮລ',
          labelEn: 'LHSE Governance Sessions',
          descriptionLo: 'ສະພາບໍລິຫານ, ຄະນະອຳນວຍການ, ຜູ້ຖືຮຸ້ນ, ສະຫຼຸບປະຈຳປີ ແລະ ບັນທຶກກອງປະຊຸມ',
          descriptionEn: 'Board, Executive, AGM, annual review sessions, quorum, and official minutes',
          count: scopedLhseMeetings.length,
          pendingCount: upcomingLhseMeetings.length,
          targetModule: 'lhse-meetings'
        },
        {
          id: 'lhse-resolutions-delegates',
          labelLo: 'ມະຕິກອງປະຊຸມ & ຄະນະຜູ້ແທນ',
          labelEn: 'Resolutions & Delegates',
          descriptionLo: 'ຕິດຕາມຜົນການປະຕິບັດມະຕິ ລຮລ ແລະ ການຈັດສົ່ງເອກະສານປະກອບກອງປະຊຸມ',
          descriptionEn: 'Track binding LHSE resolutions, deadlines, delegates, and briefing packs',
          count: scopedLhseResolutions.length + scopedLhseDelegates.length,
          pendingCount: openLhseResolutions.length,
          targetModule: 'lhse-meetings'
        }
      ],
      previewRecords: [
        ...sortRecent(scopedLhseMeetings).slice(0, 5).map((s) => ({
          id: s.id,
          primary: `${s.sessionCode} · ${s.title}`,
          secondary: `${s.sessionNumber} · ${s.meetingDate} · ${s.chairpersonName}`,
          departmentCode: formatDepartmentCode(s.departmentId),
          status: s.status,
          statusLabel: translateStatus(s.status, lang),
          metaRight: `${s.quorumPresent}/${s.quorumRequired}`,
          targetModule: 'lhse-meetings' as const
        })),
        ...sortRecent(scopedLhseResolutions).slice(0, 3).map((r) => ({
          id: `lr-${r.id}`,
          primary: `${r.resolutionNumber} · ${r.subject}`,
          secondary: `${r.responsiblePersonName} · ${r.meetingTitle}`,
          departmentCode: formatDepartmentCode(r.departmentId),
          status: r.status,
          statusLabel: translateStatus(r.status, lang),
          metaRight: r.targetDeadline,
          targetModule: 'lhse-meetings' as const
        }))
      ]
    },

    'new-year-events': {
      id: 'new-year-events',
      category: 'OPERATIONS',
      descriptionLo: 'ແຜນຈັດງານບຸນປີໃໝ່ລາວ (ບາສີສູ່ຂວັນ, ຫົດນ້ຳພະ) ແລະ ປີໃໝ່ສາກົນ, ງົບປະມານ, ການກະກຽມ ແລະ ລາຍຊື່ແຂກ',
      descriptionEn: 'Lao New Year (Pi Mai Lao) and International New Year celebration planning, budget checklists, and guest RSVP lists',
      totalCount: scopedNewYearEvents.length,
      pendingCount: pendingNewYearTasks.length,
      primaryMetricLabelLo: 'ງານປີໃໝ່ທັງໝົດ',
      primaryMetricLabelEn: 'New Year Events',
      secondaryNoteLo: `ກຳລັງກະກຽມ ${activeNewYearEvents.length} · ໜ້າວຽກຄ້າງ ${pendingNewYearTasks.length} · ແຂກ ${scopedNewYearGuests.length}`,
      secondaryNoteEn: `${activeNewYearEvents.length} active events · ${pendingNewYearTasks.length} open tasks · ${scopedNewYearGuests.length} guests`,
      stats: [
        { label: isLo ? 'ແຜນງານປີໃໝ່' : 'Event Plans', value: scopedNewYearEvents.length },
        { label: isLo ? 'ໜ້າວຽກກະກຽມຄ້າງ' : 'Open Tasks', value: pendingNewYearTasks.length },
        { label: isLo ? 'ລາຍຊື່ແຂກຖືກເຊີນ' : 'Invited Guests', value: scopedNewYearGuests.length },
        {
          label: isLo ? 'ແຂກຢືນຢັນ/ເຂົ້າຮ່ວມ' : 'Confirmed / Attended',
          value: scopedNewYearGuests.filter((g) => g.rsvpStatus === 'CONFIRMED' || g.rsvpStatus === 'ATTENDED').length
        }
      ],
      submenus: [
        {
          id: 'ny-events-plan',
          labelLo: 'ແຜນງານປີໃໝ່ລາວ & ປີໃໝ່ສາກົນ',
          labelEn: 'Lao & Intl New Year Programs',
          descriptionLo: 'ກຳນົດການ, ສະຖານທີ່, ງົບປະມານ ແລະ ຄະນະຮັບຜິດຊອບຈັດງານ',
          descriptionEn: 'Manage schedules, venues, budgets, and organizing leads',
          count: scopedNewYearEvents.length,
          pendingCount: activeNewYearEvents.length,
          targetModule: 'new-year-events'
        },
        {
          id: 'ny-tasks-guests',
          labelLo: 'ງົບປະມານ, ການກະກຽມ & ລາຍຊື່ແຂກ',
          labelEn: 'Checklist & Guest RSVP',
          descriptionLo: 'ພາຂວັນບາສີ, ອາຫານ-ເຄື່ອງດື່ມ, ຂອງຂວັນຈັບສະຫຼາກ ແລະ ເຊັກຊື່ແຂກ',
          descriptionEn: 'Track Baci trays, catering, gifts, and guest RSVP attendance',
          count: scopedNewYearTasks.length + scopedNewYearGuests.length,
          pendingCount: pendingNewYearTasks.length,
          targetModule: 'new-year-events'
        }
      ],
      previewRecords: [
        ...sortRecent(scopedNewYearEvents).slice(0, 5).map((ev) => ({
          id: ev.id,
          primary: `${ev.eventCode} · ${ev.title}`,
          secondary: `${ev.eventDate} · ${ev.venue}`,
          departmentCode: formatDepartmentCode(ev.departmentId),
          status: ev.status,
          statusLabel: translateStatus(ev.status, lang),
          metaRight: formatCurrencyLak(ev.budgetPlannedLak, lang),
          targetModule: 'new-year-events' as const
        })),
        ...sortRecent(scopedNewYearTasks).slice(0, 3).map((tk) => ({
          id: `nyt-${tk.id}`,
          primary: `${tk.taskCode} · ${tk.title}`,
          secondary: `${tk.assigneeName} · ${tk.eventTitle}`,
          departmentCode: formatDepartmentCode(tk.departmentId),
          status: tk.status,
          statusLabel: translateStatus(tk.status, lang),
          metaRight: tk.dueDate,
          targetModule: 'new-year-events' as const
        }))
      ]
    },

    approvals: {
      id: 'approvals',
      category: 'CORE_HRM',
      descriptionLo: 'ສູນລວມຄຳຮ້ອງທີ່ລໍຖ້າອະນຸມັດທຸກປະເພດ: ລາພັກ, ຍົກຍ້າຍ, ເອກະສານ, ຈັດຊື້ ແລະ ຈອງລົດ',
      descriptionEn: 'Unified inbox for pending leave, transfer, document, procurement, and fleet approvals',
      totalCount: approvalPreview.length,
      pendingCount: approvalPreview.length,
      primaryMetricLabelLo: 'ລໍຖ້າການອະນຸມັດ',
      primaryMetricLabelEn: 'Pending Approvals',
      secondaryNoteLo: `ລາພັກ ${pendingLeaves.length} · ຈັດຊື້ ${pendingPrs.length} · ເອກະສານ ${pendingDocs.length}`,
      secondaryNoteEn: `Leave ${pendingLeaves.length} · PR ${pendingPrs.length} · Docs ${pendingDocs.length}`,
      stats: [
        { label: isLo ? 'ລໍຖ້າທັງໝົດ' : 'Total Pending', value: approvalPreview.length },
        { label: isLo ? 'ລາພັກ' : 'Leaves', value: pendingLeaves.length },
        { label: isLo ? 'ເອກະສານ & ຈັດຊື້' : 'Docs & Procurement', value: pendingDocs.length + pendingPrs.length },
        { label: isLo ? 'ຍົກຍ້າຍ & ຈອງລົດ' : 'Transfers & Fleet', value: pendingTransfers.length + pendingBookings.length }
      ],
      submenus: [
        {
          id: 'approvals-inbox',
          labelLo: 'ເປີດກ່ອງອະນຸມັດລວມ',
          labelEn: 'Open Approval Inbox',
          descriptionLo: 'ກວດສອບ, ອະນຸມັດ ຫຼື ປະຕິເສດຄຳຮ້ອງທຸກໂມດູນໃນບ່ອນດຽວ',
          descriptionEn: 'Review, approve, or reject cross-module requests',
          count: approvalPreview.length,
          pendingCount: approvalPreview.length,
          targetModule: 'approvals'
        }
      ],
      previewRecords: approvalPreview.slice(0, 8)
    },

    reports: {
      id: 'reports',
      category: 'GOVERNANCE',
      descriptionLo: 'ສູນອອກບົດລາຍງານສະຫຼຸບພະແນກ PDF ພ້ອມກາປະທັບ LHSE & ລາຍເຊັນ ແລະ ສົ່ງອອກຂໍ້ມູນ CSV ທຸກດ້ານ',
      descriptionEn: 'Official LHSE-sealed Department Summary PDF reports with signature blocks and scoped CSV analytics exports',
      totalCount: 8,
      pendingCount: 0,
      primaryMetricLabelLo: 'ຊຸດລາຍງານມາດຕະຖານ',
      primaryMetricLabelEn: 'Report Suites',
      secondaryNoteLo: `PDF ທາງການ LHSE · 8 ຊຸດສົ່ງອອກ CSV`,
      secondaryNoteEn: `Official LHSE PDF · 8 CSV export suites`,
      stats: [
        { label: isLo ? 'ພະນັກງານໃນລາຍງານ' : 'Scoped Employees', value: scopedEmployees.length },
        { label: isLo ? 'ເອກະສານ' : 'Documents', value: scopedDocs.length },
        { label: isLo ? 'ຈັດຊື້ & ສັນຍາ' : 'PR & Contracts', value: scopedPrs.length + scopedContracts.length },
        { label: isLo ? 'ຊັບສິນ & ພາຫະນະ' : 'Assets & Fleet', value: scopedAssets.length + scopedVehicles.length }
      ],
      submenus: [
        {
          id: 'rep-center',
          labelLo: 'ສູນລາຍງານ PDF & CSV',
          labelEn: 'Reports & Official PDF Center',
          descriptionLo: 'ອອກ PDF ສະຫຼຸບພະແນກ (ກາປະທັບ LHSE) ແລະ CSV 8 ໝວດໝູ່',
          descriptionEn: 'Generate LHSE-sealed PDFs and 8 enterprise CSV reports',
          count: 8,
          pendingCount: 0,
          targetModule: 'reports'
        }
      ],
      previewRecords: [
        {
          id: 'rep-pdf',
          primary: isLo ? 'ບົດລາຍງານສະຫຼຸບພະແນກ (PDF ກາປະທັບ LHSE)' : 'Official Department Summary PDF (LHSE Seal)',
          secondary: isLo ? 'ລວມກາປະທັບທາງການ ແລະ ຊ່ອງລາຍເຊັນຜູ້ອະນຸມັດ' : 'Includes official seal header and approval signature blocks',
          departmentCode: selectedDepartment === 'ALL' ? 'LHSE' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'PDF',
          targetModule: 'reports'
        },
        {
          id: 'rep-emp',
          primary: isLo ? 'ລາຍງານທະບຽນພະນັກງານ' : 'Employee Directory Report',
          secondary: `${scopedEmployees.length} ${isLo ? 'ລາຍການໃນຂອບເຂດ' : 'scoped records'}`,
          departmentCode: selectedDepartment === 'ALL' ? 'ALL' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'CSV',
          targetModule: 'reports'
        },
        {
          id: 'rep-att',
          primary: isLo ? 'ລາຍງານການເຂົ້າ-ອອກວຽກ ແລະ ການລາພັກ' : 'Attendance & Leave Report',
          secondary: `${scopedAttendance.length + scopedLeaves.length} ${isLo ? 'ລາຍການ' : 'records'}`,
          departmentCode: selectedDepartment === 'ALL' ? 'ALL' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'CSV',
          targetModule: 'reports'
        },
        {
          id: 'rep-kpi',
          primary: isLo ? 'ລາຍງານຜົນການປະເມີນ KPI' : 'KPI Performance Evaluation Report',
          secondary: `${scopedKpi.length} ${isLo ? 'ແບບປະເມີນ' : 'evaluations'}`,
          departmentCode: selectedDepartment === 'ALL' ? 'ALL' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'CSV',
          targetModule: 'reports'
        }
      ]
    },

    imports: {
      id: 'imports',
      category: 'GOVERNANCE',
      descriptionLo: 'ນຳເຂົ້າໄຟລ໌ Excel ທະບຽນພະນັກງານ (8 ຊີດ), ກວດສອບຊ້ຳຊ້ອນ ແລະ ຕັດຄໍລຳຂໍ້ມູນລັບອັດຕະໂນມັດ',
      descriptionEn: 'Excel workbook import center with duplicate detection and automated restricted-column scrubbing',
      totalCount: input.importJobs.length,
      pendingCount: input.importJobs.filter((j) => isPendingStatus(j.status)).length,
      primaryMetricLabelLo: 'ປະຫວັດການນຳເຂົ້າ',
      primaryMetricLabelEn: 'Import Jobs',
      secondaryNoteLo: `ພະນັກງານໃນລະບົບ ${input.employees.length} ຄົນ`,
      secondaryNoteEn: `${input.employees.length} employees in registry`,
      stats: [
        { label: isLo ? 'ປະຫວັດການນຳເຂົ້າ' : 'Import Jobs', value: input.importJobs.length },
        { label: isLo ? 'ສຳເລັດ/ອະນຸມັດແລ້ວ' : 'Approved / Completed', value: input.importJobs.filter((j) => j.status === 'APPROVED' || j.status === 'COMPLETED').length },
        { label: isLo ? 'ແຖວຂໍ້ມູນຖືກຕ້ອງ' : 'Valid Rows Imported', value: input.importJobs.reduce((acc, j) => acc + (j.validRows || 0), 0) },
        { label: isLo ? 'ພະນັກງານປັດຈຸບັນ' : 'Current Employees', value: input.employees.length }
      ],
      submenus: [
        {
          id: 'imp-main',
          labelLo: 'ເປີດສູນນຳເຂົ້າຂໍ້ມູນ Excel',
          labelEn: 'Open Data Import Center',
          descriptionLo: 'ອັບໂຫຼດ .xlsx ຫຼື ດາວໂຫຼດໄຟລ໌ຕົວຢ່າງທົດສອບ',
          descriptionEn: 'Upload .xlsx workbook or download synthetic fixture',
          count: input.importJobs.length,
          pendingCount: input.importJobs.filter((j) => isPendingStatus(j.status)).length,
          targetModule: 'imports'
        }
      ],
      previewRecords: sortRecent(input.importJobs).slice(0, 8).map((j) => ({
        id: j.id,
        primary: j.fileName,
        secondary: isLo
          ? `ທັງໝົດ ${j.totalCandidates} · ຖືກຕ້ອງ ${j.validRows} · ຊ້ຳຊ້ອນ ${j.duplicateRows}`
          : `Total ${j.totalCandidates} · Valid ${j.validRows} · Duplicates ${j.duplicateRows}`,
        departmentCode: formatDepartmentCode(j.departmentId),
        status: j.status,
        statusLabel: translateStatus(j.status, lang),
        metaRight: (j.createdAt || '').slice(0, 10),
        targetModule: 'imports'
      }))
    },

    'personal-profile': {
      id: 'personal-profile',
      category: 'CORE_HRM',
      descriptionLo: 'ຂໍ້ມູນສ່ວນຕົວພະນັກງານ: ປະຫວັດປະຈຳຕົວ, ທີ່ຢູ່, ຜູ້ຕິດຕໍ່ສຸກເສີນ, ປະຫວັດສັງກັດ, ການສຶກສາ ແລະ ທັກສະ',
      descriptionEn: 'Employee personal information dossier: identity, residential address, emergency contact, career history, and qualifications',
      totalCount: (input.personalProfiles || []).length || (myEmployee ? 1 : 0),
      pendingCount: myCompleteness.missingFields.length,
      primaryMetricLabelLo: 'ຄວາມສົມບູນຂໍ້ມູນ',
      primaryMetricLabelEn: 'Profile Completeness',
      secondaryNoteLo: `ຄົບຖ້ວນ ${myCompleteness.percent}% (${myCompleteness.completedCount}/${myCompleteness.totalCount}) · ${myEmployee?.employeeCode || formatDepartmentCode(profile.departmentId)}`,
      secondaryNoteEn: `${myCompleteness.percent}% complete (${myCompleteness.completedCount}/${myCompleteness.totalCount}) · ${myEmployee?.employeeCode || formatDepartmentCode(profile.departmentId)}`,
      stats: [
        { label: isLo ? 'ຄວາມສົມບູນຂອງຂໍ້ມູນ' : 'Profile Completeness', value: `${myCompleteness.percent}%` },
        { label: isLo ? 'ຂໍ້ມູນທີ່ຄົບແລ້ວ' : 'Fields Completed', value: `${myCompleteness.completedCount}/${myCompleteness.totalCount}` },
        { label: isLo ? 'ພະນັກງານໃນຂອບເຂດ' : 'Authorized Profiles', value: scopedEmployees.length },
        { label: isLo ? 'ສັນຍາ/ການຝຶກອົບຮົມ' : 'Contracts / Training', value: scopedContractsEmp.length + scopedTraining.length }
      ],
      submenus: [
        {
          id: 'personal-profile-main',
          labelLo: 'ເປີດຂໍ້ມູນສ່ວນຕົວພະນັກງານ',
          labelEn: 'Open Employee Personal Information',
          descriptionLo: 'ກວດສອບ ຫຼື ແກ້ໄຂຂໍ້ມູນຕິດຕໍ່, ທີ່ຢູ່, ຜູ້ຕິດຕໍ່ສຸກເສີນ ແລະ ພິມໃບຂໍ້ມູນສ່ວນຕົວ',
          descriptionEn: 'View or update contact details, residential address, emergency contact, and print personal data sheet',
          count: myCompleteness.completedCount,
          pendingCount: myCompleteness.missingFields.length,
          targetModule: 'personal-profile'
        }
      ],
      previewRecords: [
        {
          id: 'pp-self',
          primary: myEmployee?.fullNameLo || profile.displayName,
          secondary: `${myEmployee?.employeeCode || '—'} · ${myEmployee?.jobPositionTitle || formatDepartmentCode(profile.departmentId)}`,
          departmentCode: formatDepartmentCode(myEmployee?.departmentId || profile.departmentId),
          status: myCompleteness.percent >= 80 ? 'ACTIVE' : 'IN_REVIEW',
          statusLabel: `${myCompleteness.percent}%`,
          metaRight: myPersonalProfile?.updatedAt?.slice(0, 10) || (myEmployee?.hireDate || '—'),
          targetModule: 'personal-profile' as const
        }
      ]
    },

    portal: {
      id: 'portal',
      category: 'CORE_HRM',
      descriptionLo: 'ພື້ນທີ່ສ່ວນຕົວຂອງພະນັກງານ: ປະຫວັດສ່ວນຕົວ, ການລົງເວລາ, ການລາພັກ, ໃບເງິນເດືອນ ແລະ ຜົນ KPI',
      descriptionEn: 'Personal workspace for employee profile, attendance log, leave history, payslips, and KPI results',
      totalCount: myAtt.length + myLeaves.length + myPayroll.length + myKpi.length,
      pendingCount: myLeaves.filter((l) => isPendingStatus(l.status)).length,
      primaryMetricLabelLo: 'ຂໍ້ມູນສ່ວນຕົວ',
      primaryMetricLabelEn: 'Personal Records',
      secondaryNoteLo: `ລາພັກ ${myLeaves.length} · ໃບເງິນເດືອນ ${myPayroll.length} · KPI ${myKpi.length}`,
      secondaryNoteEn: `Leaves ${myLeaves.length} · Payslips ${myPayroll.length} · KPI ${myKpi.length}`,
      stats: [
        { label: isLo ? 'ການລົງເວລາຂອງຂ້ອຍ' : 'My Attendance', value: myAtt.length },
        { label: isLo ? 'ຄຳຮ້ອງລາພັກຂອງຂ້ອຍ' : 'My Leave Requests', value: myLeaves.length },
        { label: isLo ? 'ໃບເງິນເດືອນ' : 'My Payslips', value: myPayroll.length },
        { label: isLo ? 'ຜົນການປະເມີນ KPI' : 'My KPI Reviews', value: myKpi.length }
      ],
      submenus: [
        {
          id: 'portal-self',
          labelLo: 'ເປີດໜ້າບໍລິການຕົນເອງ',
          labelEn: 'Open Self-Service Portal',
          descriptionLo: 'ກວດສອບຂໍ້ມູນສ່ວນຕົວ ແລະ ຕິດຕາມຄຳຮ້ອງຂອງທ່ານ',
          descriptionEn: 'View personal profile and track your submissions',
          count: myAtt.length + myLeaves.length,
          pendingCount: myLeaves.filter((l) => isPendingStatus(l.status)).length,
          targetModule: 'portal'
        }
      ],
      previewRecords: [
        ...sortRecent(myLeaves).slice(0, 4).map((l) => ({
          id: `ml-${l.id}`,
          primary: `${isLo ? 'ຄຳຮ້ອງລາພັກ' : 'Leave'} · ${formatDays(l.daysRequested, lang)}`,
          secondary: `${l.startDate} → ${l.endDate} · ${l.reason || '—'}`,
          departmentCode: formatDepartmentCode(l.departmentId),
          status: l.status,
          statusLabel: translateStatus(l.status, lang),
          metaRight: l.startDate,
          targetModule: 'portal' as const
        })),
        ...sortRecent(myPayroll).slice(0, 4).map((p) => ({
          id: `mp-${p.id}`,
          primary: `${isLo ? 'ໃບເງິນເດືອນງວດ' : 'Payslip'} ${p.periodCode}`,
          secondary: formatCurrencyLak(p.netSalaryLak, lang),
          departmentCode: formatDepartmentCode(p.departmentId),
          status: p.status,
          statusLabel: translateStatus(p.status, lang),
          metaRight: p.periodCode,
          targetModule: 'portal' as const
        }))
      ]
    },

    audit: {
      id: 'audit',
      category: 'GOVERNANCE',
      descriptionLo: 'ຕິດຕາມບັນທຶກການເຄື່ອນໄຫວຜູ້ໃຊ້, ການອະນຸມັດ, ການປ່ຽນແປງສິດ ແລະ ສົ່ງອອກລາຍງານກວດສອບ',
      descriptionEn: 'Immutable compliance trail of user actions, approvals, role changes, and audit exports',
      totalCount: scopedAudit.length,
      pendingCount: scopedAudit.filter((a) => a.outcome === 'DENIED' || a.outcome === 'FAILED').length,
      primaryMetricLabelLo: 'ບັນທຶກການກວດສອບ',
      primaryMetricLabelEn: 'Audit Entries',
      secondaryNoteLo: `ສຳເລັດ ${scopedAudit.filter((a) => a.outcome === 'SUCCESS').length} · ປະຕິເສດ/ຜິດພາດ ${scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length}`,
      secondaryNoteEn: `${scopedAudit.filter((a) => a.outcome === 'SUCCESS').length} success · ${scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length} issues`,
      stats: [
        { label: isLo ? 'ບັນທຶກທັງໝົດ' : 'Total Logs', value: scopedAudit.length },
        { label: isLo ? 'ດຳເນີນການສຳເລັດ' : 'Success', value: scopedAudit.filter((a) => a.outcome === 'SUCCESS').length },
        { label: isLo ? 'ຖືກປະຕິເສດ/ຜິດພາດ' : 'Denied / Failed', value: scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length },
        { label: isLo ? 'ຜູ້ດຳເນີນການ' : 'Unique Actors', value: new Set(scopedAudit.map((a) => a.actorEmail || a.actorUid)).size }
      ],
      submenus: [
        {
          id: 'audit-main',
          labelLo: 'ເປີດບັນທຶກການກວດສອບລະບົບ',
          labelEn: 'Open Audit Log & Compliance',
          descriptionLo: 'ກັ່ນຕອງຕາມວັນທີ, ພະແນກ, ຜົນລັບ ແລະ ສົ່ງອອກ CSV/PDF',
          descriptionEn: 'Filter by date, department, outcome, and export CSV/PDF',
          count: scopedAudit.length,
          pendingCount: scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length,
          targetModule: 'audit'
        }
      ],
      previewRecords: sortRecent(scopedAudit).slice(0, 8).map((a) => ({
        id: a.id,
        primary: `${a.action} · ${a.resourceType}`,
        secondary: a.summary || a.actorEmail || a.actorUid,
        departmentCode: a.departmentId ? formatDepartmentCode(a.departmentId) : 'LHSE',
        status: a.outcome,
        statusLabel: translateStatus(a.outcome, lang),
        metaRight: (a.createdAt || '').slice(0, 10),
        targetModule: 'audit'
      }))
    },

    admin: {
      id: 'admin',
      category: 'GOVERNANCE',
      descriptionLo: 'ຈັດການບັນຊີຜູ້ໃຊ້, ຕາຕະລາງສິດຕາມບົດບາດ (RBAC), ການເຊື່ອມຕໍ່ ແລະ ລາຍການກວດຮັບລະບົບ',
      descriptionEn: 'User accounts, RBAC role matrix, system settings, and production acceptance checklist',
      totalCount: input.users.length,
      pendingCount: input.users.filter((u) => u.status !== 'ACTIVE').length,
      primaryMetricLabelLo: 'ບັນຊີຜູ້ໃຊ້ລະບົບ',
      primaryMetricLabelEn: 'System Users',
      secondaryNoteLo: `ກຳລັງໃຊ້ງານ ${input.users.filter((u) => u.status === 'ACTIVE').length} · ຕັ້ງຄ່າ ${input.systemSettings.length}`,
      secondaryNoteEn: `${input.users.filter((u) => u.status === 'ACTIVE').length} active · ${input.systemSettings.length} settings`,
      stats: [
        { label: isLo ? 'ຜູ້ໃຊ້ທັງໝົດ' : 'Total Users', value: input.users.length },
        { label: isLo ? 'ກຳລັງໃຊ້ງານ' : 'Active Users', value: input.users.filter((u) => u.status === 'ACTIVE').length },
        { label: isLo ? 'ຜູ້ດູແລລະບົບ' : 'Admin Accounts', value: input.users.filter((u) => u.category === 'ADMIN').length },
        { label: isLo ? 'ລາຍການກວດຮັບຜ່ານ' : 'Passed Checks', value: input.systemSettings.filter((s) => s.value === 'PASSED').length }
      ],
      submenus: [
        {
          id: 'admin-main',
          labelLo: 'ເປີດໜ້າຄຸ້ມຄອງລະບົບ',
          labelEn: 'Open System Administration',
          descriptionLo: 'ກຳນົດສິດບົດບາດຜູ້ໃຊ້, ພະແນກ ແລະ ກວດສອບຄວາມພ້ອມລະບົບ',
          descriptionEn: 'Manage user roles, department scopes, and system checklist',
          count: input.users.length,
          pendingCount: input.users.filter((u) => u.status !== 'ACTIVE').length,
          targetModule: 'admin'
        }
      ],
      previewRecords: input.users.slice(0, 8).map((u) => ({
        id: u.uid,
        primary: `${u.displayName} · ${u.email}`,
        secondary: translateDomainEnum(u.roleTemplate, lang),
        departmentCode: formatDepartmentCode(u.departmentId),
        status: u.status,
        statusLabel: translateStatus(u.status, lang),
        metaRight: u.category,
        targetModule: 'admin'
      }))
    },

    'access-permissions': {
      id: 'access-permissions',
      category: 'GOVERNANCE',
      descriptionLo: 'ກຳນົດສິດນຳໃຊ້ໃຫ້ພະນັກງານຄົບທຸກຄົນອ້າງອີງຈາກທະບຽນພະນັກງານ, ແຍກສິດ User/Admin ຕາມຕຳແໜ່ງ ແລະ ບັງຄັບ HR ຢັ້ງຢືນວຽກ HR',
      descriptionEn: 'Employee Registry-backed RBAC separating User & Admin roles by position with mandatory HR verification for Leave & HR workflows',
      totalCount: input.employees.length,
      pendingCount: Math.max(0, input.employees.length - (input.accessPermissions || []).length),
      primaryMetricLabelLo: 'ພະນັກງານໃນທະບຽນ',
      primaryMetricLabelEn: 'Registry Employees',
      secondaryNoteLo: `ກຳນົດສິດແລ້ວ ${(input.accessPermissions || []).length}/${input.employees.length} · ລໍຖ້າ HR ຢັ້ງຢືນ ${input.leaveRequests.filter((l) => l.status === 'HR_REVIEW').length}`,
      secondaryNoteEn: `Configured ${(input.accessPermissions || []).length}/${input.employees.length} · HR review ${input.leaveRequests.filter((l) => l.status === 'HR_REVIEW').length}`,
      stats: [
        { label: isLo ? 'ພະນັກງານທັງໝົດ' : 'Registry Total', value: input.employees.length },
        { label: isLo ? 'ກຳນົດສິດແລ້ວ' : 'Configured', value: (input.accessPermissions || []).length },
        {
          label: isLo ? 'ກຸ່ມ Admin' : 'Admin Tier',
          value: (input.accessPermissions || []).filter((p) => p.accessTier === 'ADMIN').length
        },
        {
          label: isLo ? 'ລໍຖ້າ HR ຢັ້ງຢືນ' : 'Pending HR Review',
          value: input.leaveRequests.filter((l) => ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)).length
        }
      ],
      submenus: [
        {
          id: 'access-permissions-matrix',
          labelLo: 'ກຳນົດສິດຕາມທະບຽນພະນັກງານ',
          labelEn: 'Employee Access Matrix',
          descriptionLo: 'ແຍກສິດ User/Admin ຕາມຕຳແໜ່ງໃຫ້ພະນັກງານຄົບທຸກຄົນ',
          descriptionEn: 'Assign User/Admin roles by position for every employee',
          count: input.employees.length,
          pendingCount: Math.max(0, input.employees.length - (input.accessPermissions || []).length),
          targetModule: 'access-permissions'
        },
        {
          id: 'access-permissions-hr-queue',
          labelLo: 'ຄິວຢັ້ງຢືນວຽກ HR (ລາພັກ & HR)',
          labelEn: 'HR Verification Queue',
          descriptionLo: 'ຢັ້ງຢືນການລາພັກ, ການໂອນຍ້າຍ ແລະ ວຽກ HR ທີ່ຕ້ອງຜ່ານ HR',
          descriptionEn: 'Confirm leave requests, transfers, and HR-gated workflows',
          count: input.leaveRequests.filter((l) => ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)).length,
          pendingCount: input.leaveRequests.filter((l) => l.status === 'HR_REVIEW').length,
          targetModule: 'access-permissions'
        }
      ],
      previewRecords: (input.accessPermissions || []).slice(0, 8).map((p) => ({
        id: p.id,
        primary: `${p.employeeCode} · ${p.fullNameLo}`,
        secondary: `${p.accessTier} · ${translateDomainEnum(p.roleTemplate, lang)}`,
        departmentCode: formatDepartmentCode(p.departmentId),
        status: p.hrVerifiedStatus === 'HR_VERIFIED' ? 'APPROVED' : 'HR_REVIEW',
        statusLabel: p.hrVerifiedStatus === 'HR_VERIFIED' ? (isLo ? 'HR ຢັ້ງຢືນແລ້ວ' : 'HR Verified') : (isLo ? 'ລໍຖ້າ HR ຢັ້ງຢືນ' : 'Pending HR'),
        metaRight: p.accessTier,
        targetModule: 'access-permissions'
      }))
    },

    'user-access': {
      id: 'user-access',
      category: 'GOVERNANCE',
      descriptionLo: 'ຕິດຕາມຜູ້ເຂົ້າໃຊ້ລະບົບແບບ Real-Time, ປະຫວັດການເຂົ້າ-ອອກລະບົບ, ອຸປະກອນ/ບຣາວເຊີ ແລະ ການຍົກເລີກເຊສຊັນ',
      descriptionEn: 'Real-time user access tracking, sign-in/sign-out session history, browser/device telemetry, and session revocation',
      totalCount: (input.userAccessLogs || []).length,
      pendingCount: (input.userAccessLogs || []).filter((s) => s.status === 'ACTIVE').length,
      primaryMetricLabelLo: 'ປະຫວັດເຊສຊັນເຂົ້າໃຊ້',
      primaryMetricLabelEn: 'Access Sessions',
      secondaryNoteLo: `ອອນລາຍ ${(input.userAccessLogs || []).filter((s) => s.status === 'ACTIVE').length} · ຜູ້ໃຊ້ ${input.users.length}`,
      secondaryNoteEn: `${(input.userAccessLogs || []).filter((s) => s.status === 'ACTIVE').length} active · ${input.users.length} users`,
      stats: [
        { label: isLo ? 'ເຊສຊັນທັງໝົດ' : 'Total Sessions', value: (input.userAccessLogs || []).length },
        { label: isLo ? 'ກຳລັງໃຊ້ງານ' : 'Active Sessions', value: (input.userAccessLogs || []).filter((s) => s.status === 'ACTIVE').length },
        { label: isLo ? 'ຜູ້ໃຊ້ໃນລະບົບ' : 'Registered Users', value: input.users.length },
        { label: isLo ? 'ຍົກເລີກເຊສຊັນ' : 'Revoked', value: (input.userAccessLogs || []).filter((s) => s.status === 'REVOKED').length }
      ],
      submenus: [
        {
          id: 'user-access-sessions',
          labelLo: 'ຕິດຕາມຜູ້ເຂົ້າໃຊ້ & ເຊສຊັນ',
          labelEn: 'Live & Recent Sessions',
          descriptionLo: 'ເບິ່ງປະຫວັດການເຂົ້າ-ອອກລະບົບ, ອຸປະກອນ ແລະ ສົ່ງອອກ CSV',
          descriptionEn: 'Monitor sign-in/sign-out records, devices, and export CSV',
          count: (input.userAccessLogs || []).length,
          pendingCount: (input.userAccessLogs || []).filter((s) => s.status === 'ACTIVE').length,
          targetModule: 'user-access'
        }
      ],
      previewRecords: sortRecent(input.userAccessLogs || []).slice(0, 8).map((s) => ({
        id: s.id,
        primary: `${s.displayName} · ${s.actorEmail}`,
        secondary: `${s.browser} · ${s.platform} · ${translateDomainEnum(s.roleTemplate, lang)}`,
        departmentCode: formatDepartmentCode(s.departmentId),
        status: s.status,
        statusLabel: translateStatus(s.status, lang),
        metaRight: (s.loginAt || s.createdAt || '').slice(0, 10),
        targetModule: 'user-access'
      }))
    },

    'security-system': {
      id: 'security-system',
      category: 'GOVERNANCE',
      descriptionLo: 'ສູນຄວາມປອດໄພອົງກອນ: ມາດຕະການປ້ອງກັນ V3.1, ຕິດຕາມເຫດການຄວາມປອດໄພ, ຄວບຄຸມບັນຊີ MFA ແລະ ນະໂຍບາຍຄວາມປອດໄພ',
      descriptionEn: 'Enterprise security center: V3.1 active guards, live security event feed, MFA/account controls, and policy enforcement',
      totalCount: scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length,
      pendingCount: input.users.filter((u) => u.status === 'SUSPENDED' || u.status === 'DISABLED').length,
      primaryMetricLabelLo: 'ແຈ້ງເຕືອນຄວາມປອດໄພ',
      primaryMetricLabelEn: 'Security Alerts',
      secondaryNoteLo: `ມາດຕະການ V3.1 7/7 · MFA ${input.users.filter((u) => u.mfaEnforced).length}/${input.users.length}`,
      secondaryNoteEn: `7/7 V3.1 guards · MFA ${input.users.filter((u) => u.mfaEnforced).length}/${input.users.length}`,
      stats: [
        { label: isLo ? 'ມາດຕະການ V3.1' : 'V3.1 Controls', value: '7 / 7' },
        { label: isLo ? 'ເຫດການປະຕິເສດ' : 'Denied / Failed', value: scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length },
        { label: isLo ? 'ບັນຊີເປີດ MFA' : 'MFA Enforced', value: input.users.filter((u) => u.mfaEnforced).length },
        { label: isLo ? 'ບັນຊີຖືກລະງັບ/ພັກ' : 'Locked Accounts', value: input.users.filter((u) => u.status === 'SUSPENDED' || u.status === 'DISABLED').length }
      ],
      submenus: [
        {
          id: 'security-center-main',
          labelLo: 'ເປີດສູນຄວາມປອດໄພ (Security System)',
          labelEn: 'Open Security System Center',
          descriptionLo: 'ກວດສອບເຫດການຄວາມປອດໄພ, ຄວບຄຸມບັນຊີ ແລະ ນະໂຍບາຍຄວາມປອດໄພ',
          descriptionEn: 'Inspect live security events, manage account locks, and configure security policy',
          count: scopedAudit.filter((a) => a.outcome !== 'SUCCESS').length,
          pendingCount: input.users.filter((u) => u.status === 'SUSPENDED' || u.status === 'DISABLED').length,
          targetModule: 'security-system'
        }
      ],
      previewRecords: sortRecent(scopedAudit.filter((a) => a.outcome !== 'SUCCESS')).slice(0, 8).map((a) => ({
        id: a.id,
        primary: `${a.action} · ${a.resourceType}`,
        secondary: a.summary || a.actorEmail || a.actorUid,
        departmentCode: a.departmentId ? formatDepartmentCode(a.departmentId) : 'LHSE',
        status: a.outcome,
        statusLabel: translateStatus(a.outcome, lang),
        metaRight: (a.createdAt || '').slice(0, 10),
        targetModule: 'security-system'
      }))
    },

    'system-settings': {
      id: 'system-settings',
      category: 'GOVERNANCE',
      descriptionLo: 'ຕັ້ງຄ່າຂໍ້ມູນອົງກອນ LHSE, ໂມງເຮັດວຽກ, ຂອບເຂດ GPS, ສຽງແຈ້ງເຕືອນ Smart Notice ແລະ ລາຍການກວດຮັບລະບົບ',
      descriptionEn: 'Configure LHSE organization profile, work hours, GPS policies, Smart Notice preferences, and launch checklist',
      totalCount: input.systemSettings.length,
      pendingCount: input.systemSettings.filter((s) => s.status === 'NEEDS_APPROVAL' || s.status === 'NOT_CONFIGURED').length,
      primaryMetricLabelLo: 'ຄ່າຕັ້ງຄ່າທີ່ບັນທຶກ',
      primaryMetricLabelEn: 'Saved Settings',
      secondaryNoteLo: `Asia/Vientiane · LAK · ນະໂຍບາຍບໍ່ມີ OT`,
      secondaryNoteEn: `Asia/Vientiane · LAK · No-OT Enforced`,
      stats: [
        { label: isLo ? 'ການຕັ້ງຄ່າທັງໝົດ' : 'Stored Settings', value: input.systemSettings.length },
        { label: isLo ? 'ກຳລັງໃຊ້ງານ' : 'Active Configs', value: input.systemSettings.filter((s) => s.status === 'ACTIVE').length },
        { label: isLo ? 'ກວດຮັບຜ່ານແລ້ວ' : 'Checklist Passed', value: input.systemSettings.filter((s) => s.value === 'PASSED').length },
        { label: isLo ? 'ເວີຊັນລະບົບ' : 'System Version', value: 'V3.1' }
      ],
      submenus: [
        {
          id: 'sys-settings-main',
          labelLo: 'ເປີດໜ້າຕັ້ງຄ່າລະບົບ',
          labelEn: 'Open System Settings',
          descriptionLo: 'ປັບແຕ່ງຂໍ້ມູນອົງກອນ, ໂມງເຮັດວຽກ, Smart Notice ແລະ ຄວາມພ້ອມລະບົບ',
          descriptionEn: 'Configure organization settings, work schedules, Smart Notice, and checklist',
          count: input.systemSettings.length,
          pendingCount: input.systemSettings.filter((s) => s.status !== 'ACTIVE').length,
          targetModule: 'system-settings'
        }
      ],
      previewRecords: input.systemSettings.slice(0, 8).map((s) => ({
        id: s.id,
        primary: s.key,
        secondary: s.value,
        departmentCode: 'LHSE',
        status: s.status,
        statusLabel: translateStatus(s.status, lang),
        metaRight: (s.updatedAt || '').slice(0, 10),
        targetModule: 'system-settings'
      }))
    }
  };

  return SELECTABLE_MODULE_ORDER.filter((id) => profile.allowedModules.includes(id)).map(
    (id) => allSummaries[id]
  );
}

/**
 * Returns live preview records for a specific HRM sub-module when inspected inside UnifiedModuleHub.
 */
export function buildHrmSubmenuPreviewRecords(
  subId: HrmSubmoduleId,
  input: ModuleHubInput
): HubPreviewRecord[] {
  const { profile, lang, selectedDepartment } = input;
  const isLo = lang === 'lo';

  const byDept = <T extends { departmentId?: string }>(arr: T[]): T[] =>
    selectedDepartment === 'ALL'
      ? arr
      : arr.filter((item) => !item.departmentId || item.departmentId === selectedDepartment);

  const empMap = new Map<string, EmployeeRecord>();
  input.employees.forEach((e) => empMap.set(e.id, e));
  const empName = (id?: string) => (id ? empMap.get(id)?.fullNameLo || id : '—');

  switch (subId) {
    case 'hr-overview':
    case 'employees':
      return sortRecent(byDept(input.employees)).slice(0, 8).map((e) => ({
        id: e.id,
        primary: `${e.employeeCode} · ${e.fullNameLo}`,
        secondary: e.jobPositionTitle || e.email || formatDepartmentCode(e.departmentId),
        departmentCode: formatDepartmentCode(e.departmentId),
        status: e.employmentStatus,
        statusLabel: translateStatus(e.employmentStatus, lang),
        metaRight: e.hireDate || '—',
        targetModule: 'hrm',
        targetHrmSub: subId
      }));

    case 'personal-profile': {
      const activeProfiles = byDept(
        (input.personalProfiles || []).filter((p) => p.status !== 'ARCHIVED')
      );
      if (activeProfiles.length > 0) {
        return sortRecent(activeProfiles).slice(0, 8).map((p) => ({
          id: p.id,
          primary: `${p.employeeCode || '—'} · ${p.fullNameLo || empName(p.employeeId)}`,
          secondary: p.phone || p.personalEmail || formatDepartmentCode(p.departmentId),
          departmentCode: formatDepartmentCode(p.departmentId),
          status: p.status,
          statusLabel: translateStatus(p.status, lang),
          metaRight: (p.updatedAt || p.createdAt || '').slice(0, 10),
          targetModule: 'hrm',
          targetHrmSub: 'personal-profile'
        }));
      }
      return sortRecent(byDept(input.employees)).slice(0, 8).map((e) => ({
        id: e.id,
        primary: `${e.employeeCode} · ${e.fullNameLo}`,
        secondary: e.phone || e.email || formatDepartmentCode(e.departmentId),
        departmentCode: formatDepartmentCode(e.departmentId),
        status: e.employmentStatus,
        statusLabel: translateStatus(e.employmentStatus, lang),
        metaRight: e.hireDate || '—',
        targetModule: 'hrm',
        targetHrmSub: 'personal-profile'
      }));
    }

    case 'departments':
    case 'org-chart':
      return input.units.slice(0, 8).map((u) => {
        const count = input.employees.filter((e) => e.departmentId === u.departmentId && e.status === 'ACTIVE').length;
        return {
          id: u.id,
          primary: `${u.code} · ${isLo ? u.nameLo : u.nameEn}`,
          secondary: u.officeLocation || (isLo ? 'ສຳນັກງານໃຫຍ່ LHSE' : 'LHSE Headquarters'),
          departmentCode: u.code,
          status: u.status,
          statusLabel: translateStatus(u.status, lang),
          metaRight: `${count} ${isLo ? 'ຄົນ' : 'staff'}`,
          targetModule: 'hrm',
          targetHrmSub: subId
        };
      });

    case 'positions':
      return byDept(input.positions).slice(0, 8).map((p) => ({
        id: p.id,
        primary: `${p.code} · ${isLo ? p.titleLo : p.titleEn}`,
        secondary: `${isLo ? 'ລະດັບ' : 'Level'} ${p.levelCode}`,
        departmentCode: formatDepartmentCode(p.departmentId),
        status: p.status,
        statusLabel: translateStatus(p.status, lang),
        metaRight: p.headcountCap ? `${isLo ? 'ອັດຕາ' : 'Cap'} ${p.headcountCap}` : '—',
        targetModule: 'hrm',
        targetHrmSub: 'positions'
      }));

    case 'employment-contracts':
      return sortRecent(byDept(input.employmentContracts)).slice(0, 8).map((c) => ({
        id: c.id,
        primary: `${c.contractNumber} · ${empName(c.employeeId)}`,
        secondary: `${c.positionTitle} · ${translateDomainEnum(c.contractType, lang)}`,
        departmentCode: formatDepartmentCode(c.departmentId),
        status: c.status,
        statusLabel: translateStatus(c.status, lang),
        metaRight: c.endDate ? `${c.startDate} → ${c.endDate}` : c.startDate,
        targetModule: 'hrm',
        targetHrmSub: 'employment-contracts'
      }));

    case 'transfers-appointments':
      return [
        ...sortRecent(byDept(input.transfers)).slice(0, 4).map((tr) => ({
          id: `tr-${tr.id}`,
          primary: `${empName(tr.employeeId)} · ${formatDepartmentCode(tr.fromDepartmentId)} → ${formatDepartmentCode(tr.toDepartmentId)}`,
          secondary: tr.reason || (isLo ? 'ໂອນຍ້າຍພະແນກ' : 'Transfer'),
          departmentCode: formatDepartmentCode(tr.departmentId),
          status: tr.status,
          statusLabel: translateStatus(tr.status, lang),
          metaRight: tr.effectiveDate,
          targetModule: 'hrm' as const,
          targetHrmSub: 'transfers-appointments' as const
        })),
        ...sortRecent(byDept(input.appointments)).slice(0, 4).map((ap) => ({
          id: `ap-${ap.id}`,
          primary: `${empName(ap.employeeId)} · ${ap.targetPositionTitle}`,
          secondary: ap.documentRef || (isLo ? 'ແຕ່ງຕັ້ງຕຳແໜ່ງ' : 'Appointment'),
          departmentCode: formatDepartmentCode(ap.departmentId),
          status: ap.status,
          statusLabel: translateStatus(ap.status, lang),
          metaRight: ap.effectiveDate,
          targetModule: 'hrm' as const,
          targetHrmSub: 'transfers-appointments' as const
        }))
      ];

    case 'employee-import':
      return sortRecent(input.importJobs).slice(0, 8).map((j) => ({
        id: j.id,
        primary: j.fileName,
        secondary: `${j.validRows}/${j.totalCandidates} ${isLo ? 'ຖືກຕ້ອງ' : 'valid'}`,
        departmentCode: formatDepartmentCode(j.departmentId),
        status: j.status,
        statusLabel: translateStatus(j.status, lang),
        metaRight: (j.createdAt || '').slice(0, 10),
        targetModule: 'hrm',
        targetHrmSub: 'employee-import'
      }));

    case 'attendance':
      return sortRecent(byDept(input.attendanceEvents)).slice(0, 8).map((a) => ({
        id: a.id,
        primary: `${empName(a.employeeId)} · ${translateDomainEnum(a.eventType, lang)}`,
        secondary: `${a.workDate} · ${translateDomainEnum(a.sourceMethod, lang)}`,
        departmentCode: formatDepartmentCode(a.departmentId),
        status: a.attendanceStatus,
        statusLabel: translateStatus(a.attendanceStatus, lang),
        metaRight: (a.eventTimestamp || '').slice(11, 16) || a.workDate,
        targetModule: 'hrm',
        targetHrmSub: 'attendance'
      }));

    case 'work-shifts':
      return input.shifts.slice(0, 8).map((s) => ({
        id: s.id,
        primary: `${s.code} · ${isLo ? s.nameLo : s.nameEn}`,
        secondary: `${s.startTime} – ${s.endTime} · ${isLo ? 'ຜ່ອນຜັນ' : 'Grace'} ${s.graceMinutes}m`,
        departmentCode: formatDepartmentCode(s.departmentId),
        status: s.status,
        statusLabel: translateStatus(s.status, lang),
        metaRight: `${s.breakMinutes}m`,
        targetModule: 'hrm',
        targetHrmSub: 'work-shifts'
      }));

    case 'holidays':
      return [...input.holidays]
        .sort((a, b) => a.holidayDate.localeCompare(b.holidayDate))
        .slice(0, 8)
        .map((h) => ({
          id: h.id,
          primary: isLo ? h.nameLo : h.nameEn,
          secondary: h.calendarScope === 'PUBLIC' ? (isLo ? 'ວັນພັກລັດຖະການ' : 'Public Holiday') : (isLo ? 'ວັນພັກອົງກອນ' : 'Org Holiday'),
          departmentCode: 'LHSE',
          status: h.status,
          statusLabel: translateStatus(h.status, lang),
          metaRight: h.holidayDate,
          targetModule: 'hrm',
          targetHrmSub: 'holidays'
        }));

    case 'leave':
      return sortRecent(byDept(input.leaveRequests)).slice(0, 8).map((l) => ({
        id: l.id,
        primary: `${empName(l.employeeId)} · ${formatDays(l.daysRequested, lang)}`,
        secondary: `${l.startDate} → ${l.endDate}${l.reason ? ` · ${l.reason}` : ''}`,
        departmentCode: formatDepartmentCode(l.departmentId),
        status: l.status,
        statusLabel: translateStatus(l.status, lang),
        metaRight: l.startDate,
        targetModule: 'hrm',
        targetHrmSub: 'leave'
      }));

    case 'payroll':
    case 'payslips':
      return sortRecent(byDept(input.payrollRecords)).slice(0, 8).map((p) => ({
        id: p.id,
        primary: `${p.periodCode} · ${empName(p.employeeId)}`,
        secondary: profile.canViewSensitive
          ? `${isLo ? 'ສຸດທິ' : 'Net'} ${formatCurrencyLak(p.netSalaryLak, lang)}`
          : isLo
          ? 'ຖືກປິດບັງ (ຈຳກັດສິດຂໍ້ມູນລັບ)'
          : 'Masked (VIEW_SENSITIVE)',
        departmentCode: formatDepartmentCode(p.departmentId),
        status: p.status,
        statusLabel: translateStatus(p.status, lang),
        metaRight: p.periodCode,
        targetModule: 'hrm',
        targetHrmSub: subId
      }));

    case 'kpi':
      return sortRecent(byDept(input.kpiEvaluations)).slice(0, 8).map((k) => ({
        id: k.id,
        primary: `${k.cycleLabel} · ${empName(k.employeeId)}`,
        secondary: `${k.indicators.length} ${isLo ? 'ຕົວຊີ້ວັດ' : 'indicators'}`,
        departmentCode: formatDepartmentCode(k.departmentId),
        status: k.status,
        statusLabel: translateStatus(k.status, lang),
        metaRight: `${Math.round(k.weightedScore * 10) / 10}%`,
        targetModule: 'hrm',
        targetHrmSub: 'kpi'
      }));

    case 'training':
      return sortRecent(byDept(input.trainingEnrollments)).slice(0, 8).map((tr) => ({
        id: tr.id,
        primary: `${isLo ? tr.courseTitleLo : tr.courseTitleEn} · ${empName(tr.employeeId)}`,
        secondary: tr.providerName || (isLo ? 'ອົບຮົມພາຍໃນ' : 'Internal Training'),
        departmentCode: formatDepartmentCode(tr.departmentId),
        status: tr.status,
        statusLabel: translateStatus(tr.status, lang),
        metaRight: tr.completionDate || (tr.createdAt || '').slice(0, 10),
        targetModule: 'hrm',
        targetHrmSub: 'training'
      }));

    case 'welfare':
      return sortRecent(byDept(input.benefitRequests)).slice(0, 8).map((w) => ({
        id: w.id,
        primary: `${isLo ? w.titleLo : w.titleEn} · ${empName(w.employeeId)}`,
        secondary: w.reason || w.benefitTypeCode,
        departmentCode: formatDepartmentCode(w.departmentId),
        status: w.status,
        statusLabel: translateStatus(w.status, lang),
        metaRight: formatCurrencyLak(w.amountLak, lang),
        targetModule: 'hrm',
        targetHrmSub: 'welfare'
      }));

    case 'business-travel':
      return sortRecent(byDept(input.businessTrips)).slice(0, 8).map((bt) => ({
        id: bt.id,
        primary: `${bt.destination} · ${empName(bt.leadEmployeeId)}`,
        secondary: `${bt.departureDate} → ${bt.returnDate} · ${bt.purpose}`,
        departmentCode: formatDepartmentCode(bt.departmentId),
        status: bt.status,
        statusLabel: translateStatus(bt.status, lang),
        metaRight: formatCurrencyLak(bt.estimatedBudgetLak, lang),
        targetModule: 'hrm',
        targetHrmSub: 'business-travel'
      }));

    case 'hrm-reports':
      return [
        {
          id: 'hrm-rep-headcount',
          primary: isLo ? 'ລາຍງານຈຳນວນພະນັກງານ (CSV)' : 'Headcount Report (CSV)',
          secondary: `${byDept(input.employees).length} ${isLo ? 'ພະນັກງານໃນຂອບເຂດ' : 'scoped employees'}`,
          departmentCode: selectedDepartment === 'ALL' ? 'ALL' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'CSV',
          targetModule: 'hrm',
          targetHrmSub: 'hrm-reports'
        },
        {
          id: 'hrm-rep-att',
          primary: isLo ? 'ສະຫຼຸບການລົງເວລາ & ການລາພັກ (CSV)' : 'Attendance & Leave Summary (CSV)',
          secondary: `${byDept(input.attendanceEvents).length} ${isLo ? 'ເວລາ' : 'events'} · ${byDept(input.leaveRequests).length} ${isLo ? 'ລາພັກ' : 'leaves'}`,
          departmentCode: selectedDepartment === 'ALL' ? 'ALL' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'CSV',
          targetModule: 'hrm',
          targetHrmSub: 'hrm-reports'
        },
        {
          id: 'hrm-rep-payroll',
          primary: isLo ? 'ສະຫຼຸບເງິນເດືອນຕາມສິດ (CSV)' : 'Authorized Payroll Summary (CSV)',
          secondary: profile.canViewSensitive
            ? `${byDept(input.payrollRecords).length} ${isLo ? 'ລາຍການ' : 'records'}`
            : isLo
            ? 'ຈຳກັດສິດ'
            : 'Restricted',
          departmentCode: selectedDepartment === 'ALL' ? 'ALL' : formatDepartmentCode(selectedDepartment),
          status: 'ACTIVE',
          statusLabel: isLo ? 'ພ້ອມສົ່ງອອກ' : 'Ready',
          metaRight: 'CSV',
          targetModule: 'hrm',
          targetHrmSub: 'hrm-reports'
        }
      ];
  }
}
