import type {
  AssetRecord,
  AttendanceEventRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeRecord,
  LanguageCode,
  LeaveRequestRecord,
  PayrollRecordItem,
  PurchaseRequestRecord,
  VehicleBookingRecord,
  VehicleRecord
} from '../types/enterprise';
import { matchesDepartmentScope } from './departmentScope';

export interface KpiSparklinePoint {
  date: string;
  label: string;
  value: number;
}

export type SparklineTrendDirection = 'up' | 'down' | 'flat';

export interface KpiSparklineSeries {
  points: KpiSparklinePoint[];
  delta: number;
  deltaPercent: number | null;
  direction: SparklineTrendDirection;
  deltaLabel: string;
  metricLabel: string;
  periodLabel: string;
}

export interface ExecutiveKpiSparklineSet {
  activeEmployees: KpiSparklineSeries;
  attendance: KpiSparklineSeries;
  pendingLeaves: KpiSparklineSeries;
  payroll: KpiSparklineSeries | null;
  documents: KpiSparklineSeries;
  procurement: KpiSparklineSeries;
  contracts: KpiSparklineSeries;
  assetsFleet: KpiSparklineSeries;
}

export interface BuildExecutiveKpiSparklinesInput {
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  vehicleBookings?: VehicleBookingRecord[];
  selectedDepartment: string;
  canViewSensitive: boolean;
  lang: LanguageCode;
  anchorDateIso?: string;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PENDING_LEAVE_STATUSES = new Set<LeaveRequestRecord['status']>([
  'SUBMITTED',
  'DEPARTMENT_REVIEW',
  'HR_REVIEW'
]);
const CLOSED_PR_STATUSES = new Set<PurchaseRequestRecord['status']>(['CLOSED', 'CANCELLED']);
const ACTIVE_BOOKING_STATUSES = new Set<VehicleBookingRecord['status']>([
  'APPROVED',
  'VEHICLE_ASSIGNED',
  'DISPATCHED'
]);

export function toVientianeDateIso(input?: string | Date | null): string | null {
  if (!input) return null;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (DATE_ONLY_REGEX.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      const prefix = trimmed.slice(0, 10);
      return DATE_ONLY_REGEX.test(prefix) ? prefix : null;
    }
    return formatDateInVientiane(parsed);
  }
  if (Number.isNaN(input.getTime())) return null;
  return formatDateInVientiane(input);
}

function formatDateInVientiane(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC+7 manual shift
  }
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function buildLastSevenDays(anchorDateIso: string): string[] {
  const safeAnchor = DATE_ONLY_REGEX.test(anchorDateIso)
    ? anchorDateIso
    : formatDateInVientiane(new Date());
  const [year, month, day] = safeAnchor.split('-').map(Number);
  const anchorUtc = Date.UTC(year, (month || 1) - 1, day || 1);
  const days: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(anchorUtc - offset * 86_400_000);
    days.push(dt.toISOString().slice(0, 10));
  }
  return days;
}

function formatShortDayLabel(isoDate: string, lang: LanguageCode): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [, month, day] = parts;
  const monthNum = Number(month);
  const dayNum = Number(day);
  if (lang === 'lo') {
    return `${dayNum}/${monthNum}`;
  }
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${dayNum} ${shortMonths[(monthNum - 1) % 12] || month}`;
}

export function formatCompactLakDelta(delta: number, lang: LanguageCode): string {
  const unit = lang === 'lo' ? 'ກີບ' : 'LAK';
  if (delta === 0) return `0 ${unit}`;
  const sign = delta > 0 ? '+' : '-';
  const abs = Math.abs(delta);
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B ${unit}`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M ${unit}`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}K ${unit}`;
  }
  return `${sign}${Math.round(abs).toLocaleString('en-US')} ${unit}`;
}

function formatCountDelta(delta: number): string {
  if (delta === 0) return '0';
  return delta > 0 ? `+${delta.toLocaleString('en-US')}` : `${delta.toLocaleString('en-US')}`;
}

function finalizeSeries(
  days: string[],
  values: number[],
  lang: LanguageCode,
  metricLabel: string,
  formatDelta: (delta: number) => string
): KpiSparklineSeries {
  const points: KpiSparklinePoint[] = days.map((date, index) => ({
    date,
    label: formatShortDayLabel(date, lang),
    value: values[index] ?? 0
  }));
  const first = points[0]?.value ?? 0;
  const last = points[points.length - 1]?.value ?? 0;
  const delta = last - first;
  const deltaPercent =
    first !== 0 ? Math.round(((delta / Math.abs(first)) * 100) * 10) / 10 : last > 0 ? 100 : 0;
  const direction: SparklineTrendDirection = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';

  return {
    points,
    delta,
    deltaPercent,
    direction,
    deltaLabel: formatDelta(delta),
    metricLabel,
    periodLabel: lang === 'lo' ? '7 ມື້' : '7d'
  };
}

function isOnOrBeforeDay(recordDateIso: string | null, dayIso: string): boolean {
  if (!recordDateIso) return true;
  return recordDateIso <= dayIso;
}

export function buildExecutiveKpiSparklines(
  input: BuildExecutiveKpiSparklinesInput
): ExecutiveKpiSparklineSet {
  const {
    employees,
    attendanceEvents,
    leaveRequests,
    payrollRecords,
    documents,
    purchaseRequests,
    contracts,
    assets,
    vehicles,
    vehicleBookings = [],
    selectedDepartment,
    canViewSensitive,
    lang,
    anchorDateIso
  } = input;

  const anchor = toVientianeDateIso(anchorDateIso) || formatDateInVientiane(new Date());
  const days = buildLastSevenDays(anchor);

  const inScope = <T extends { departmentId: string }>(arr: T[]): T[] =>
    selectedDepartment === 'ALL'
      ? arr
      : arr.filter((item) => matchesDepartmentScope(item.departmentId, selectedDepartment));

  // 1. Active Employees — 7-day cumulative active headcount trajectory
  const activeEmps = inScope(employees).filter(
    (e) => e.employmentStatus === 'ACTIVE' && e.status === 'ACTIVE'
  );
  const empDateList = activeEmps.map((e) => toVientianeDateIso(e.hireDate || e.createdAt));
  const activeEmployeeValues = days.map((day) =>
    empDateList.reduce((acc, d) => acc + (isOnOrBeforeDay(d, day) ? 1 : 0), 0)
  );

  // 2. Attendance Events — 7-day daily check-in/out event volume
  const scopedAttendance = inScope(attendanceEvents);
  const attendanceByDay = new Map<string, number>();
  scopedAttendance.forEach((ev) => {
    const evDate = toVientianeDateIso(ev.workDate || ev.eventTimestamp || ev.createdAt);
    if (!evDate) return;
    attendanceByDay.set(evDate, (attendanceByDay.get(evDate) || 0) + 1);
  });
  const attendanceValues = days.map((day) => attendanceByDay.get(day) || 0);

  // 3. Pending Leave Approvals — 7-day pending approval queue trajectory
  const pendingLeaves = inScope(leaveRequests).filter((l) => PENDING_LEAVE_STATUSES.has(l.status));
  const pendingLeaveDates = pendingLeaves.map((l) => toVientianeDateIso(l.createdAt || l.startDate));
  const pendingLeaveValues = days.map((day) =>
    pendingLeaveDates.reduce((acc, d) => acc + (isOnOrBeforeDay(d, day) ? 1 : 0), 0)
  );

  // 4. Authorized Payroll Total — 7-day cumulative authorized net payroll (redacted if unauthorized)
  let payrollSeries: KpiSparklineSeries | null = null;
  if (canViewSensitive) {
    const scopedPayroll = inScope(payrollRecords);
    const payrollItems = scopedPayroll.map((p) => ({
      date: toVientianeDateIso(p.updatedAt || p.createdAt),
      amount: Number(p.netSalaryLak) || 0
    }));
    const payrollValues = days.map((day) =>
      payrollItems.reduce((acc, item) => acc + (isOnOrBeforeDay(item.date, day) ? item.amount : 0), 0)
    );
    payrollSeries = finalizeSeries(
      days,
      payrollValues,
      lang,
      lang === 'lo' ? 'ຍອດເງິນເດືອນສຸດທິ' : 'Authorized Payroll',
      (delta) => formatCompactLakDelta(delta, lang)
    );
  }

  // 5. Scoped Documents — 7-day cumulative document count
  const scopedDocs = inScope(documents);
  const docDates = scopedDocs.map((d) => toVientianeDateIso(d.createdAt || d.documentDate));
  const documentValues = days.map((day) =>
    docDates.reduce((acc, d) => acc + (isOnOrBeforeDay(d, day) ? 1 : 0), 0)
  );

  // 6. Open Procurement Total — 7-day cumulative open procurement value (LAK)
  const openPrs = inScope(purchaseRequests).filter((p) => !CLOSED_PR_STATUSES.has(p.status));
  const openPrItems = openPrs.map((p) => ({
    date: toVientianeDateIso(p.createdAt),
    amount: Number(p.estimatedTotalLak) || 0
  }));
  const procurementValues = days.map((day) =>
    openPrItems.reduce((acc, item) => acc + (isOnOrBeforeDay(item.date, day) ? item.amount : 0), 0)
  );

  // 7. Active Contracts — 7-day active contract trajectory
  const activeContracts = inScope(contracts).filter((c) => c.status === 'ACTIVE');
  const contractDates = activeContracts.map((c) => toVientianeDateIso(c.effectiveDate || c.createdAt));
  const contractValues = days.map((day) =>
    contractDates.reduce((acc, d) => acc + (isOnOrBeforeDay(d, day) ? 1 : 0), 0)
  );

  // 8. Assets & Available Fleet — 7-day scoped assets + daily available fleet readiness
  const scopedAssets = inScope(assets);
  const assetDates = scopedAssets.map((a) => toVientianeDateIso(a.createdAt || a.acquisitionDate));
  const activeBookings = vehicleBookings.filter((b) => ACTIVE_BOOKING_STATUSES.has(b.status));
  const baseAvailableFleetCount = vehicles.filter((v) => v.status === 'AVAILABLE').length;
  const totalFleetCount = vehicles.length;

  const assetsFleetValues = days.map((day, idx) => {
    const assetsOnDay = assetDates.reduce((acc, d) => acc + (isOnOrBeforeDay(d, day) ? 1 : 0), 0);
    if (idx === days.length - 1) {
      return assetsOnDay + baseAvailableFleetCount;
    }
    const bookedVehicleIds = new Set<string>();
    activeBookings.forEach((b) => {
      const start = toVientianeDateIso(b.startDate);
      const end = toVientianeDateIso(b.endDate) || start;
      if (start && end && start <= day && end >= day) {
        bookedVehicleIds.add(b.vehicleId);
      }
    });
    const fleetCreatedByDay = vehicles.filter((v) =>
      isOnOrBeforeDay(toVientianeDateIso(v.createdAt), day)
    );
    const nonMaintenanceCount = fleetCreatedByDay.filter(
      (v) => v.status !== 'MAINTENANCE' && v.status !== 'OUT_OF_SERVICE'
    ).length;
    const readyFleet = Math.max(
      0,
      Math.min(totalFleetCount, nonMaintenanceCount - bookedVehicleIds.size)
    );
    return assetsOnDay + readyFleet;
  });

  return {
    activeEmployees: finalizeSeries(
      days,
      activeEmployeeValues,
      lang,
      lang === 'lo' ? 'ພະນັກງານປະຈຳການ' : 'Active Employees',
      formatCountDelta
    ),
    attendance: finalizeSeries(
      days,
      attendanceValues,
      lang,
      lang === 'lo' ? 'ລົງເວລາປະຈຳວັນ' : 'Attendance Events',
      formatCountDelta
    ),
    pendingLeaves: finalizeSeries(
      days,
      pendingLeaveValues,
      lang,
      lang === 'lo' ? 'ຄຳຮ້ອງລໍຖ້າອະນຸມັດ' : 'Pending Leaves',
      formatCountDelta
    ),
    payroll: payrollSeries,
    documents: finalizeSeries(
      days,
      documentValues,
      lang,
      lang === 'lo' ? 'ເອກະສານໃນຂອບເຂດ' : 'Scoped Documents',
      formatCountDelta
    ),
    procurement: finalizeSeries(
      days,
      procurementValues,
      lang,
      lang === 'lo' ? 'ມູນຄ່າຈັດຊື້ເປີດຢູ່' : 'Open Procurement',
      (delta) => formatCompactLakDelta(delta, lang)
    ),
    contracts: finalizeSeries(
      days,
      contractValues,
      lang,
      lang === 'lo' ? 'ສັນຍາມີຜົນບັງຄັບໃຊ້' : 'Active Contracts',
      formatCountDelta
    ),
    assetsFleet: finalizeSeries(
      days,
      assetsFleetValues,
      lang,
      lang === 'lo' ? 'ຊັບສິນ & ພາຫະນະພ້ອມໃຊ້' : 'Assets + Ready Fleet',
      formatCountDelta
    )
  };
}
