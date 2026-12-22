import crypto from 'node:crypto';
import type {
  KpiIndicatorScore,
  ReportingRelationship,
  ShiftTemplateRecord,
  VehicleBookingRecord,
  EmploymentStatus
} from '../../src/types/enterprise.ts';

/**
 * PHASE 03: Acyclic Reporting Relationship Guard
 */
export function wouldCreateReportingCycle(
  existingEdges: ReportingRelationship[],
  unitId: string,
  reportsToUnitId: string
): boolean {
  if (unitId === reportsToUnitId) return true;
  const activeEdges = existingEdges.filter((e) => e.status === 'ACTIVE');
  const adjacency = new Map<string, string>();
  for (const edge of activeEdges) {
    adjacency.set(edge.unitId, edge.reportsToUnitId);
  }
  adjacency.set(unitId, reportsToUnitId);

  const visited = new Set<string>();
  let current: string | undefined = unitId;
  while (current) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = adjacency.get(current);
  }
  return false;
}

/**
 * PHASE 05: Approved Employee Lifecycle State Transitions
 */
const ALLOWED_STATUS_TRANSITIONS: Record<EmploymentStatus, EmploymentStatus[]> = {
  ACTIVE: ['ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'RETIRED', 'TERMINATED'],
  ON_LEAVE: ['ACTIVE', 'SUSPENDED', 'RESIGNED', 'RETIRED', 'TERMINATED'],
  SUSPENDED: ['ACTIVE', 'RESIGNED', 'TERMINATED'],
  RESIGNED: [],
  RETIRED: [],
  TERMINATED: []
};

export function isAllowedEmploymentTransition(from: EmploymentStatus, to: EmploymentStatus): boolean {
  if (from === to) return true;
  return ALLOWED_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * PHASE 06 / V3.2 (V32-005): Signed QR Attendance Sessions + Haversine Geofence + ZKTeco USB Log Parser
 * In production, QR_SESSION_SECRET (>= 32 chars) is mandatory so signatures remain verifiable
 * across restarts and multi-instance deployments. Non-production runtimes use a random dev secret.
 */
let devEphemeralQrSecret: string | null = null;

export class QrSecretConfigurationError extends Error {
  public readonly code = 'QR_SECRET_NOT_CONFIGURED';
  constructor(message: string) {
    super(message);
    this.name = 'QrSecretConfigurationError';
  }
}

export function isQrSigningSecretConfigured(): boolean {
  const configured = (process.env.QR_SESSION_SECRET || '').trim();
  return configured.length >= 32;
}

function resolveQrSigningSecret(): string {
  const configured = (process.env.QR_SESSION_SECRET || '').trim();
  if (configured.length >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new QrSecretConfigurationError(
      'QR_SESSION_SECRET (>= 32 characters) must be configured in production before issuing or verifying QR sessions'
    );
  }
  if (!devEphemeralQrSecret) {
    devEphemeralQrSecret = crypto.randomBytes(32).toString('hex');
  }
  return devEphemeralQrSecret;
}

export function signQrPayload(sessionId: string, departmentId: string, nonce: string, expiresAt: string): string {
  const secret = resolveQrSigningSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${sessionId}|${departmentId}|${nonce}|${expiresAt}`)
    .digest('hex');
}

export function verifyQrSignature(
  sessionId: string,
  departmentId: string,
  nonce: string,
  expiresAt: string,
  signature: string
): boolean {
  const expected = signQrPayload(sessionId, departmentId, nonce, expiresAt);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature || '', 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function calculateHaversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export interface ParsedUsbAttendanceRow {
  devicePin: string;
  timestampIso: string;
  workDate: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
}

export function parseZktecoUsbLog(rawText: string): ParsedUsbAttendanceRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const results: ParsedUsbAttendanceRow[] = [];

  for (const line of lines) {
    // Support standard ZKTeco attlog.dat (tab-separated) or CSV: pin, datetime, state
    const parts = line.includes('\t') ? line.split('\t') : line.split(',');
    if (parts.length < 2) continue;
    const devicePin = parts[0].trim();
    const rawTime = parts[1].trim();
    if (!devicePin || !/^\d{4}-\d{2}-\d{2}/.test(rawTime)) continue;
    const stateCode = (parts[3] ?? parts[2] ?? '0').trim();
    const parsedDate = new Date(rawTime.includes('T') ? rawTime : `${rawTime.replace(' ', 'T')}+07:00`);
    if (Number.isNaN(parsedDate.getTime())) continue;
    results.push({
      devicePin,
      timestampIso: parsedDate.toISOString(),
      workDate: rawTime.slice(0, 10),
      eventType: stateCode === '1' || stateCode.toUpperCase() === 'OUT' ? 'CHECK_OUT' : 'CHECK_IN'
    });
  }
  return results;
}

export interface DeviceSyncEvaluationInput {
  deviceId: string;
  deviceIdentifier: string;
  deviceModel: string;
  modality: 'FINGERPRINT' | 'FACE_RECOGNITION' | 'MULTI_BIOMETRIC' | 'USB_FALLBACK';
  connectionStatus: 'NOT_CONFIGURED' | 'DISCONNECTED' | 'ONLINE';
  gatewayEndpoint?: string;
  syncTrigger: 'SCHEDULED' | 'WEBHOOK' | 'MANUAL_SYNC' | 'MANUAL_RETRY' | 'USB_FALLBACK';
  retryCount: number;
  maxRetries: number;
  forceOverride?: boolean;
  rawBatchText?: string;
  existingIdempotencyKeys?: string[];
  gatewayReachable?: boolean;
  gatewayErrorCode?: string;
  gatewayErrorMessage?: string;
}

export interface DeviceSyncEvaluationResult {
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  recordsFetched: number;
  recordsCommitted: number;
  duplicatesSkipped: number;
  nextRetryCount: number;
  biometricTemplatesCollected: 0;
  errorCode?: string;
  errorMessage?: string;
  parsedEvents: ParsedUsbAttendanceRow[];
}

export function evaluateDeviceSyncAttempt(
  input: DeviceSyncEvaluationInput
): DeviceSyncEvaluationResult {
  const nextRetryCount =
    input.syncTrigger === 'MANUAL_RETRY' ? input.retryCount + 1 : input.retryCount;

  if (
    input.syncTrigger === 'MANUAL_RETRY' &&
    input.retryCount >= input.maxRetries &&
    !input.forceOverride
  ) {
    return {
      status: 'FAILED',
      recordsFetched: 0,
      recordsCommitted: 0,
      duplicatesSkipped: 0,
      nextRetryCount: input.retryCount,
      biometricTemplatesCollected: 0,
      errorCode: 'MAX_RETRIES_EXCEEDED',
      errorMessage: `Retry limit (${input.maxRetries}) reached for ${input.deviceIdentifier}. Use Force Retry or inspect local gateway connection.`,
      parsedEvents: []
    };
  }

  if (input.connectionStatus === 'NOT_CONFIGURED' && !input.rawBatchText?.trim()) {
    return {
      status: 'FAILED',
      recordsFetched: 0,
      recordsCommitted: 0,
      duplicatesSkipped: 0,
      nextRetryCount,
      biometricTemplatesCollected: 0,
      errorCode: 'GATEWAY_NOT_CONFIGURED',
      errorMessage: `Terminal ${input.deviceIdentifier} (${input.deviceModel}) is marked NOT_CONFIGURED. Set Gateway Endpoint & ONLINE status or attach buffered punch log.`,
      parsedEvents: []
    };
  }

  if (input.connectionStatus === 'DISCONNECTED' && !input.rawBatchText?.trim()) {
    return {
      status: 'FAILED',
      recordsFetched: 0,
      recordsCommitted: 0,
      duplicatesSkipped: 0,
      nextRetryCount,
      biometricTemplatesCollected: 0,
      errorCode: 'DEVICE_UNREACHABLE',
      errorMessage: `Terminal ${input.deviceIdentifier} heartbeat is DISCONNECTED. Verify LAN/ADMS gateway reachability and retry.`,
      parsedEvents: []
    };
  }

  if (input.gatewayReachable === false) {
    return {
      status: 'FAILED',
      recordsFetched: 0,
      recordsCommitted: 0,
      duplicatesSkipped: 0,
      nextRetryCount,
      biometricTemplatesCollected: 0,
      errorCode: input.gatewayErrorCode || 'GATEWAY_UNREACHABLE',
      errorMessage:
        input.gatewayErrorMessage ||
        `Gateway endpoint for ${input.deviceIdentifier} did not respond.`,
      parsedEvents: []
    };
  }

  if (input.rawBatchText && input.rawBatchText.trim()) {
    const rawLines = input.rawBatchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = parseZktecoUsbLog(input.rawBatchText);
    const existingSet = new Set(input.existingIdempotencyKeys || []);
    const newEvents: ParsedUsbAttendanceRow[] = [];
    let duplicatesSkipped = 0;

    for (const row of parsed) {
      const key = `${row.devicePin}_${row.workDate}_${row.eventType}_${row.timestampIso}`;
      if (existingSet.has(key)) {
        duplicatesSkipped++;
      } else {
        existingSet.add(key);
        newEvents.push(row);
      }
    }

    const hadMalformedLines = rawLines.length > parsed.length;
    return {
      status: parsed.length === 0 ? 'FAILED' : hadMalformedLines ? 'PARTIAL' : 'SUCCESS',
      recordsFetched: parsed.length,
      recordsCommitted: newEvents.length,
      duplicatesSkipped,
      nextRetryCount,
      biometricTemplatesCollected: 0,
      errorCode:
        parsed.length === 0
          ? 'EMPTY_OR_MALFORMED_BATCH'
          : hadMalformedLines
          ? 'PARTIAL_PARSE_SKIPPED'
          : undefined,
      errorMessage:
        parsed.length === 0
          ? 'No valid timestamp/PIN attendance rows detected in terminal batch payload.'
          : hadMalformedLines
          ? `Skipped ${rawLines.length - parsed.length} malformed line(s) while keeping valid punches.`
          : undefined,
      parsedEvents: newEvents
    };
  }

  if (!input.gatewayEndpoint?.trim()) {
    return {
      status: 'FAILED',
      recordsFetched: 0,
      recordsCommitted: 0,
      duplicatesSkipped: 0,
      nextRetryCount,
      biometricTemplatesCollected: 0,
      errorCode: 'MISSING_GATEWAY_ENDPOINT',
      errorMessage: `Terminal ${input.deviceIdentifier} is ONLINE but has no gateway endpoint configured.`,
      parsedEvents: []
    };
  }

  return {
    status: 'SUCCESS',
    recordsFetched: 0,
    recordsCommitted: 0,
    duplicatesSkipped: 0,
    nextRetryCount,
    biometricTemplatesCollected: 0,
    parsedEvents: []
  };
}

/**
 * PHASE 07 / V3.2.2 (322-11): Strict HH:MM (00:00..23:59) & ISO timestamp validation
 */
const STRICT_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTimeHHMM(hhmm: string): boolean {
  return typeof hhmm === 'string' && STRICT_HHMM_REGEX.test(hhmm.trim());
}

export function isValidIsoTimestamp(iso: string): boolean {
  if (typeof iso !== 'string') return false;
  const trimmed = iso.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    return false;
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return false;
  // Reject calendar rollovers such as 2026-02-31T08:00:00Z
  const datePart = trimmed.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

function parseTimeToMinutes(hhmm: string): number {
  const match = STRICT_HHMM_REGEX.exec((hhmm || '').trim());
  if (!match) {
    throw new Error(`Invalid shift time "${hhmm}": expected HH:MM between 00:00 and 23:59`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export interface AttendanceScheduleCalculation {
  scheduledMinutes: number;
  actualWorkedMinutes: number;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  breakMinutes: number;
  excessDurationMinutes: number;
  potentialOvertimeMinutes: 0;
  missingEvents: string[];
}

export function calculateScheduleAttendance(
  shift: Pick<ShiftTemplateRecord, 'startTime' | 'endTime' | 'isOvernight' | 'breakMinutes' | 'graceMinutes'>,
  checkInIso?: string,
  checkOutIso?: string
): AttendanceScheduleCalculation {
  const startMins = parseTimeToMinutes(shift.startTime);
  let endMins = parseTimeToMinutes(shift.endTime);
  if (shift.isOvernight || endMins <= startMins) {
    endMins += 24 * 60;
  }
  const scheduledGross = endMins - startMins;
  const scheduledMinutes = Math.max(0, scheduledGross - shift.breakMinutes);

  if (checkInIso !== undefined && checkInIso !== '' && !isValidIsoTimestamp(checkInIso)) {
    throw new Error('Invalid checkInIso timestamp');
  }
  if (checkOutIso !== undefined && checkOutIso !== '' && !isValidIsoTimestamp(checkOutIso)) {
    throw new Error('Invalid checkOutIso timestamp');
  }

  const missingEvents: string[] = [];
  if (!checkInIso) missingEvents.push('MISSING_CHECK_IN');
  if (!checkOutIso) missingEvents.push('MISSING_CHECK_OUT');

  if (!checkInIso || !checkOutIso) {
    return {
      scheduledMinutes,
      actualWorkedMinutes: 0,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      breakMinutes: shift.breakMinutes,
      excessDurationMinutes: 0,
      potentialOvertimeMinutes: 0,
      missingEvents
    };
  }

  const inDate = new Date(checkInIso);
  const outDate = new Date(checkOutIso);
  if (Number.isNaN(inDate.getTime()) || Number.isNaN(outDate.getTime())) {
    throw new Error('Malformed check-in or check-out timestamp');
  }
  // Convert UTC date to Asia/Vientiane (+07:00) minutes of day
  const toVientianeMins = (d: Date) => {
    const shifted = new Date(d.getTime() + 7 * 3600 * 1000);
    return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  };

  const inMins = toVientianeMins(inDate);
  let outMins = toVientianeMins(outDate);
  if (outDate.getTime() < inDate.getTime()) {
    outMins = inMins;
  } else if (outMins < inMins || shift.isOvernight) {
    const dayDiff = Math.round((outDate.getTime() - inDate.getTime()) / 60000);
    outMins = inMins + dayDiff;
  }

  const grossWorked = Math.max(0, outMins - inMins);
  const actualWorkedMinutes = Math.max(0, grossWorked - shift.breakMinutes);
  const lateMinutes = Math.max(0, inMins - (startMins + shift.graceMinutes));
  const earlyDepartureMinutes = Math.max(0, endMins - outMins);
  // Attendance duration remains strictly informational and independent from overtime compensation (LHSE No-Overtime Policy)
  const excessDurationMinutes = Math.max(0, actualWorkedMinutes - scheduledMinutes);

  return {
    scheduledMinutes,
    actualWorkedMinutes,
    lateMinutes,
    earlyDepartureMinutes,
    breakMinutes: shift.breakMinutes,
    excessDurationMinutes,
    potentialOvertimeMinutes: 0,
    missingEvents
  };
}

/**
 * PHASE 09: Exact BigInt LAK Payroll Engine (LHSE No-Overtime Policy enforced: OT pay is always 0)
 * - Uses exact BigInt decimal scaling (up to 6 fractional digits on percentage rates)
 * - Rounds HALF_UP to whole kip (LAK) in a single step — zero floating-point drift
 * - Supports optional progressive tax brackets and social security salary ceiling & employer share
 */
export interface PayrollTaxBracket {
  upToLak: number | null; // null = no upper cap (top bracket)
  ratePercent: number;
}

export interface PayrollInput {
  baseSalaryLak: number;
  allowancesLak: number;
  approvedOtLak?: number;
  bonusesLak: number;
  deductionsLak: number;
  taxRatePercent: number;
  socialSecurityRatePercent: number;
  socialSecurityCeilingLak?: number | null;
  socialSecurityEmployerRatePercent?: number | null;
  taxBrackets?: PayrollTaxBracket[];
}

export interface PayrollCalculationStep {
  code: string;
  label: string;
  amountLak: number;
  formula: string;
}

export interface PayrollOutput {
  grossEarningsLak: number;
  taxableBaseLak: number;
  socialSecurityBaseLak: number;
  taxLak: number;
  socialSecurityLak: number;
  employerSocialSecurityLak: number;
  netSalaryLak: number;
  approvedOtLak: 0;
  calculationSteps: PayrollCalculationStep[];
}

const RATE_DECIMAL_PLACES = 6;
const RATE_SCALE = 10n ** BigInt(RATE_DECIMAL_PLACES); // 1_000_000n
const PERCENT_DENOMINATOR = 100n * RATE_SCALE; // 100_000_000n

/**
 * Parses a non-negative percentage (0..100, up to 6 decimals) into an exact scaled BigInt
 * without multiplying floats (avoids `1.005 * 100 = 100.49999999999999`).
 */
function parseRateToScaledBigInt(ratePercent: number): bigint {
  if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) {
    throw new Error(`Invalid payroll ratePercent "${ratePercent}": expected finite value between 0 and 100`);
  }
  // Format with fixed precision, strip trailing noise only beyond 6 decimals via string parsing
  const rawStr = ratePercent.toFixed(RATE_DECIMAL_PLACES);
  const [intPart, fracPart = ''] = rawStr.split('.');
  const normalizedFrac = fracPart.padEnd(RATE_DECIMAL_PLACES, '0').slice(0, RATE_DECIMAL_PLACES);
  return BigInt(intPart) * RATE_SCALE + BigInt(normalizedFrac);
}

/**
 * Exact BigInt percentage calculation with HALF_UP rounding to whole kip (LAK).
 * Example: percentOfLakHalfUp(10_000_000, 1.005) === 100_500
 * Example: percentOfLakHalfUp(10_000_000, 0.125) === 12_500
 */
export function percentOfLakHalfUp(amountLak: number, ratePercent: number): number {
  if (!Number.isFinite(amountLak) || amountLak <= 0 || ratePercent <= 0) {
    return 0;
  }
  const wholeAmount = BigInt(Math.round(amountLak));
  const scaledRate = parseRateToScaledBigInt(ratePercent);
  const numerator = wholeAmount * scaledRate;
  const quotient = numerator / PERCENT_DENOMINATOR;
  const remainder = numerator % PERCENT_DENOMINATOR;
  const rounded = remainder * 2n >= PERCENT_DENOMINATOR ? quotient + 1n : quotient;
  return Number(rounded);
}

export function calculateProgressiveTaxLak(taxableBaseLak: number, brackets: PayrollTaxBracket[]): number {
  if (taxableBaseLak <= 0 || brackets.length === 0) return 0;
  const sorted = [...brackets].sort((a, b) => {
    if (a.upToLak === null && b.upToLak === null) return 0;
    if (a.upToLak === null) return 1;
    if (b.upToLak === null) return -1;
    return a.upToLak - b.upToLak;
  });

  let prevCap = 0;
  let totalTax = 0;
  for (const bracket of sorted) {
    if (taxableBaseLak <= prevCap) break;
    const upper = bracket.upToLak === null ? taxableBaseLak : Math.min(taxableBaseLak, Math.max(prevCap, Math.round(bracket.upToLak)));
    const slice = Math.max(0, upper - prevCap);
    if (slice > 0) {
      totalTax += percentOfLakHalfUp(slice, bracket.ratePercent);
    }
    if (bracket.upToLak === null) break;
    prevCap = Math.max(prevCap, Math.round(bracket.upToLak));
  }
  return totalTax;
}

export function calculateDecimalSafePayroll(input: PayrollInput): PayrollOutput {
  const base = Math.max(0, Math.round(input.baseSalaryLak));
  const allow = Math.max(0, Math.round(input.allowancesLak));
  // LHSE No-Overtime Policy: overtime compensation is permanently excluded from payroll calculations
  const bonus = Math.max(0, Math.round(input.bonusesLak));
  const deductions = Math.max(0, Math.round(input.deductionsLak));

  const grossEarningsLak = base + allow + bonus;
  const ssCeiling =
    typeof input.socialSecurityCeilingLak === 'number' && Number.isFinite(input.socialSecurityCeilingLak) && input.socialSecurityCeilingLak > 0
      ? Math.round(input.socialSecurityCeilingLak)
      : null;
  const socialSecurityBaseLak = ssCeiling !== null ? Math.min(grossEarningsLak, ssCeiling) : grossEarningsLak;
  const socialSecurityLak = percentOfLakHalfUp(socialSecurityBaseLak, input.socialSecurityRatePercent);
  const employerSsRate =
    typeof input.socialSecurityEmployerRatePercent === 'number' && Number.isFinite(input.socialSecurityEmployerRatePercent) && input.socialSecurityEmployerRatePercent > 0
      ? input.socialSecurityEmployerRatePercent
      : 0;
  const employerSocialSecurityLak = percentOfLakHalfUp(socialSecurityBaseLak, employerSsRate);

  const taxableBaseLak = grossEarningsLak;
  const useBrackets = Array.isArray(input.taxBrackets) && input.taxBrackets.length > 0;
  const taxLak = useBrackets
    ? calculateProgressiveTaxLak(taxableBaseLak, input.taxBrackets!)
    : percentOfLakHalfUp(taxableBaseLak, input.taxRatePercent);

  const netSalaryLak = Math.max(0, grossEarningsLak - deductions - taxLak - socialSecurityLak);

  const calculationSteps: PayrollCalculationStep[] = [
    {
      code: 'GROSS',
      label: 'Gross Earnings (Base + Allowances + Bonuses; OT = 0)',
      amountLak: grossEarningsLak,
      formula: `${base} + ${allow} + ${bonus} + 0 (OT)`
    },
    {
      code: 'SOCIAL_SECURITY',
      label: ssCeiling !== null ? `Social Security (Capped at ${ssCeiling} LAK)` : 'Social Security (Employee)',
      amountLak: socialSecurityLak,
      formula: `${socialSecurityBaseLak} × ${input.socialSecurityRatePercent}% (HALF_UP)`
    },
    {
      code: 'INCOME_TAX',
      label: useBrackets ? 'Personal Income Tax (Progressive Brackets)' : 'Personal Income Tax',
      amountLak: taxLak,
      formula: useBrackets ? `${taxableBaseLak} across ${input.taxBrackets!.length} bracket(s)` : `${taxableBaseLak} × ${input.taxRatePercent}% (HALF_UP)`
    },
    {
      code: 'DEDUCTIONS',
      label: 'Other Deductions',
      amountLak: deductions,
      formula: `${deductions}`
    },
    {
      code: 'NET_PAY',
      label: 'Net Salary Payable (LAK)',
      amountLak: netSalaryLak,
      formula: `${grossEarningsLak} - ${deductions} - ${taxLak} - ${socialSecurityLak}`
    }
  ];

  return {
    grossEarningsLak,
    taxableBaseLak,
    socialSecurityBaseLak,
    taxLak,
    socialSecurityLak,
    employerSocialSecurityLak,
    netSalaryLak,
    approvedOtLak: 0,
    calculationSteps
  };
}

/**
 * PHASE 10: Weighted KPI Validator & Calculator
 */
export function calculateWeightedKpiScore(indicators: KpiIndicatorScore[]): {
  validWeightSum: boolean;
  totalWeight: number;
  weightedScore: number;
} {
  const totalWeight = indicators.reduce((acc, item) => acc + Number(item.weightPercent || 0), 0);
  const validWeightSum = Math.abs(totalWeight - 100) < 0.001;
  const weightedScore = Number(
    indicators
      .reduce((acc, item) => acc + (Number(item.supervisorScore || 0) * Number(item.weightPercent || 0)) / 100, 0)
      .toFixed(2)
  );
  return { validWeightSum, totalWeight, weightedScore };
}

/**
 * PHASE 16: Reproducible Asset Depreciation Calculator (non-posting)
 */
export function calculateStraightLineDepreciation(
  acquisitionCostLak: number,
  residualValueLak: number,
  usefulLifeYears: number,
  monthsElapsed: number
): { annualDepreciationLak: number; monthlyDepreciationLak: number; bookValueLak: number } {
  if (usefulLifeYears <= 0) {
    return { annualDepreciationLak: 0, monthlyDepreciationLak: 0, bookValueLak: acquisitionCostLak };
  }
  const depreciable = Math.max(0, Math.round(acquisitionCostLak - residualValueLak));
  const annualDepreciationLak = Math.round(depreciable / usefulLifeYears);
  const monthlyDepreciationLak = Math.round(depreciable / (usefulLifeYears * 12));
  const accumulated = Math.min(depreciable, monthlyDepreciationLak * Math.max(0, monthsElapsed));
  return {
    annualDepreciationLak,
    monthlyDepreciationLak,
    bookValueLak: Math.max(residualValueLak, Math.round(acquisitionCostLak - accumulated))
  };
}

/**
 * PHASE 17: Fleet Booking Conflict Guard
 */
export function hasVehicleBookingConflict(
  existingBookings: VehicleBookingRecord[],
  vehicleId: string,
  startDate: string,
  endDate: string,
  excludeBookingId?: string
): boolean {
  return existingBookings.some((b) => {
    if (b.id === excludeBookingId) return false;
    if (b.vehicleId !== vehicleId) return false;
    if (b.status === 'REJECTED' || b.status === 'COMPLETED' || b.status === 'RETURNED') return false;
    return !(endDate < b.startDate || startDate > b.endDate);
  });
}
