import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  authenticate,
  authorizeAction,
  authorizeDepartment,
  authorizeField,
  authorizeModule,
  type AuthenticatedRequest
} from '../../middleware/auth.ts';
import {
  generateSyntheticExcelFixtureBuffer,
  parseAndScrubWorkbookBuffer
} from '../../imports/excelParser.ts';
import {
  calculateDecimalSafePayroll,
  calculateScheduleAttendance,
  calculateStraightLineDepreciation,
  calculateWeightedKpiScore,
  evaluateDeviceSyncAttempt,
  hasVehicleBookingConflict,
  parseZktecoUsbLog,
  wouldCreateReportingCycle
} from '../../services/domainEngines.ts';
import {
  executiveDashboardExportSchema,
  generateExecutiveDashboardExcelBuffer
} from '../../services/executiveExcelExport.ts';
import { safeFetchGatewayBatch } from '../../security/gatewaySsrfGuard.ts';
import {
  issueAtomicQrSession,
  verifyAndConsumeQrSession
} from '../../security/qrSessionStore.ts';
import { verifyServerGpsAttendance } from '../../security/gpsGeofenceGuard.ts';
import {
  getRecentSecurityEvents,
  recordSecurityEvent
} from '../../security/securityAuditTrail.ts';
import { evaluateWorkflowTransition } from '../../services/workflowEngine.ts';

export const apiV1Router = express.Router();

const qrVerifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { valid: false, error: 'Too many QR verification attempts; retry shortly.' }
});

apiV1Router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'OK',
    service: 'smart-hr-time-flow-api',
    version: '3.1.1',
    timezone: 'Asia/Vientiane',
    noOvertimePolicy: true,
    timestampUtc: new Date().toISOString()
  });
});

// All routes below require verified Firebase authentication + trusted server-side user profile
apiV1Router.use(authenticate);

// LHSE No-Overtime Policy hard server block on any overtime API route
apiV1Router.all('/overtime*', (req: AuthenticatedRequest, res: Response) => {
  recordSecurityEvent({
    category: 'POLICY',
    action: 'OVERTIME_ENDPOINT_BLOCKED',
    outcome: 'BLOCKED',
    actorUid: req.authContext?.uid,
    departmentId: req.authContext?.departmentId,
    detail: `Blocked ${req.method} ${req.path} under LHSE No-Overtime Policy`
  });
  res.status(403).json({
    error: 'LHSE_NO_OVERTIME_POLICY: Overtime requests, approvals, and overtime payroll are prohibited.'
  });
});

// =========================================================================
// EXCEL IMPORTS
// =========================================================================
const parseExcelSchema = z.object({
  fileName: z.string().min(1).max(255),
  base64Content: z.string().min(10).max(16_000_000),
  existingEmployees: z
    .array(
      z.object({
        id: z.string(),
        email: z.string().optional(),
        fullNameLo: z.string(),
        departmentId: z.string()
      })
    )
    .optional()
});

apiV1Router.post(
  '/imports/parse',
  authorizeModule('imports'),
  authorizeAction('CREATE'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = parseExcelSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workbook payload', issues: parsed.error.issues });
      return;
    }
    try {
      const buf = Buffer.from(parsed.data.base64Content, 'base64');
      const analysis = await parseAndScrubWorkbookBuffer(
        buf,
        parsed.data.fileName,
        parsed.data.existingEmployees || []
      );
      res.json(analysis);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse workbook' });
    }
  }
);

apiV1Router.get(
  '/imports/synthetic-fixture',
  authorizeModule('imports'),
  authorizeAction('DOWNLOAD'),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const buffer = await generateSyntheticExcelFixtureBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="LHSE_Synthetic_Employee_Fixture.xlsx"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate synthetic Excel fixture' });
    }
  }
);

// =========================================================================
// QR ATTENDANCE (ATOMIC ONE-TIME CONSUMPTION & REPLAY PROTECTION)
// =========================================================================
const qrCreateSchema = z.object({
  departmentId: z.string().min(2).max(64),
  officeId: z.string().max(64).optional(),
  ttlMinutes: z.number().int().min(1).max(15).default(5)
});

apiV1Router.post(
  '/attendance/qr-sessions',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const parsed = qrCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid QR session request' });
      return;
    }
    if (!authorizeDepartment(parsed.data.departmentId, ctx)) {
      res.status(403).json({ error: 'Cross-department QR creation denied' });
      return;
    }
    const session = issueAtomicQrSession({
      departmentId: parsed.data.departmentId,
      officeId: parsed.data.officeId || 'VTE-HQ',
      ttlMinutes: parsed.data.ttlMinutes,
      createdBy: ctx.uid
    });
    res.json(session);
  }
);

const qrVerifySchema = z.object({
  id: z.string().min(3).max(64),
  departmentId: z.string().min(2).max(64),
  nonce: z.string().min(16).max(128),
  expiresAt: z.string().min(10).max(64),
  signature: z.string().min(32).max(128)
});

apiV1Router.post(
  '/attendance/qr-verify',
  qrVerifyLimiter,
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const parsed = qrVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, error: 'Malformed QR token payload' });
      return;
    }
    const result = verifyAndConsumeQrSession({
      ...parsed.data,
      actorUid: ctx.uid
    });
    if (!result.valid) {
      const status =
        result.code === 'QR_REPLAY_DETECTED'
          ? 409
          : result.code === 'QR_EXPIRED'
          ? 400
          : 403;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  }
);

// =========================================================================
// GPS ATTENDANCE (SERVER-AUTHORITATIVE LHSE COORDINATES & 10M STRICT POLICY)
// =========================================================================
const gpsCheckSchema = z.object({
  userLat: z.number().min(-90).max(90),
  userLon: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000),
  officeId: z.string().max(64).optional()
  // Note: Any client-supplied geofenceLat, geofenceLon, or radiusMeters are strictly stripped and ignored by Zod
});

apiV1Router.post(
  '/attendance/gps-verify',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const parsed = gpsCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GPS coordinates' });
      return;
    }
    const result = verifyServerGpsAttendance({
      userLat: parsed.data.userLat,
      userLon: parsed.data.userLon,
      accuracyMeters: parsed.data.accuracyMeters,
      officeId: parsed.data.officeId,
      actorUid: ctx.uid,
      departmentId: ctx.departmentId
    });
    res.json(result);
  }
);

// =========================================================================
// ZKTECO USB PARSER & SSRF-PROTECTED BIOMETRIC GATEWAY SYNC
// =========================================================================
const usbParseSchema = z.object({
  rawText: z.string().min(1).max(2_000_000).optional(),
  content: z.string().min(1).max(2_000_000).optional()
});

apiV1Router.post(
  '/attendance/usb-parse',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = usbParseSchema.safeParse(req.body);
    const text = parsed.success ? (parsed.data.rawText ?? parsed.data.content ?? '') : '';
    if (!parsed.success || !text.trim()) {
      res.status(400).json({ error: 'Invalid USB attendance file content' });
      return;
    }
    const events = parseZktecoUsbLog(text);
    res.json({ count: events.length, totalParsed: events.length, events, biometricTemplatesCollected: 0 });
  }
);

const deviceSyncSchema = z.object({
  deviceId: z.string().min(1).max(64),
  departmentId: z.string().min(2).max(64),
  deviceIdentifier: z.string().min(1).max(64),
  deviceModel: z.string().min(1).max(64),
  modality: z.enum(['FINGERPRINT', 'FACE_RECOGNITION', 'MULTI_BIOMETRIC', 'USB_FALLBACK']).default('FINGERPRINT'),
  connectionStatus: z.enum(['NOT_CONFIGURED', 'DISCONNECTED', 'ONLINE']),
  gatewayEndpoint: z.string().max(200).optional(),
  syncTrigger: z.enum(['SCHEDULED', 'WEBHOOK', 'MANUAL_SYNC', 'MANUAL_RETRY', 'USB_FALLBACK']).default('MANUAL_SYNC'),
  retryCount: z.number().int().min(0).max(100).default(0),
  maxRetries: z.number().int().min(1).max(100).default(3),
  forceOverride: z.boolean().optional(),
  rawBatchText: z.string().max(2_000_000).optional(),
  existingIdempotencyKeys: z.array(z.string().max(128)).max(5000).optional()
});

apiV1Router.post(
  '/attendance/devices/sync',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    if (!['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(ctx.roleTemplate)) {
      res.status(403).json({ error: 'Only HR/Department Admins may trigger biometric device synchronization' });
      return;
    }
    const parsed = deviceSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid device sync payload', issues: parsed.error.issues });
      return;
    }
    if (!authorizeDepartment(parsed.data.departmentId, ctx)) {
      res.status(403).json({ error: 'Cross-department device sync denied' });
      return;
    }

    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    let gatewayReachable: boolean | undefined;
    let gatewayErrorCode: string | undefined;
    let gatewayErrorMessage: string | undefined;
    let batchFromGateway = parsed.data.rawBatchText;

    const ep = (parsed.data.gatewayEndpoint || '').trim();
    if (
      parsed.data.connectionStatus === 'ONLINE' &&
      !batchFromGateway?.trim() &&
      ep.length > 0
    ) {
      const fetchRes = await safeFetchGatewayBatch(ep, {
        actorUid: ctx.uid,
        departmentId: parsed.data.departmentId
      });
      if (!fetchRes.ok) {
        // Return 403 immediately for SSRF/allowlist policy violations
        if (
          fetchRes.code.includes('BLOCKED') ||
          fetchRes.code.includes('DENIED') ||
          fetchRes.code.includes('NOT_ALLOWLISTED') ||
          fetchRes.code === 'GATEWAY_ALLOWLIST_EMPTY'
        ) {
          res.status(403).json({
            error: fetchRes.message,
            code: fetchRes.code
          });
          return;
        }
        gatewayReachable = false;
        gatewayErrorCode = fetchRes.code;
        gatewayErrorMessage = fetchRes.message;
      } else {
        gatewayReachable = true;
        if (fetchRes.contentType.includes('text/')) {
          batchFromGateway = fetchRes.text;
        }
      }
    }

    const evaluation = evaluateDeviceSyncAttempt({
      ...parsed.data,
      rawBatchText: batchFromGateway,
      gatewayReachable,
      gatewayErrorCode,
      gatewayErrorMessage
    });

    const completedAt = new Date().toISOString();
    const latencyMs = Math.max(1, Date.now() - startedMs);

    res.json({
      ...evaluation,
      startedAt,
      completedAt,
      latencyMs,
      serverTimestampUtc: completedAt
    });
  }
);

// =========================================================================
// SCHEDULE DURATION CALCULATOR (INDEPENDENT FROM OVERTIME COMPENSATION)
// =========================================================================
const scheduleShiftObj = z.object({
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  isOvernight: z.boolean(),
  breakMinutes: z.number().min(0).max(240),
  graceMinutes: z.number().min(0).max(120)
});

const scheduleCalcSchema = z.union([
  z.object({
    shift: scheduleShiftObj,
    checkInIso: z.string().optional(),
    checkOutIso: z.string().optional()
  }),
  scheduleShiftObj.extend({
    checkInIso: z.string().optional(),
    checkOutIso: z.string().optional()
  })
]);

function handleScheduleCalc(req: AuthenticatedRequest, res: Response) {
  const parsed = scheduleCalcSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule calculation input' });
    return;
  }
  const shift = 'shift' in parsed.data ? parsed.data.shift : parsed.data;
  const result = calculateScheduleAttendance(shift, parsed.data.checkInIso, parsed.data.checkOutIso);
  const status =
    result.missingEvents.length > 0
      ? 'MISSING_CHECKOUT'
      : result.lateMinutes > 0
      ? 'LATE'
      : 'PRESENT';
  res.json({
    ...result,
    workedMinutes: result.actualWorkedMinutes,
    status
  });
}

apiV1Router.post('/attendance/schedule-calc', authorizeModule('hrm'), handleScheduleCalc);
apiV1Router.post('/schedules/calculate', authorizeModule('hrm'), handleScheduleCalc);

// =========================================================================
// PAYROLL ENGINE (LHSE NO-OVERTIME POLICY + FIELD-LEVEL AUTHORIZATION)
// =========================================================================
const payrollCalcSchema = z.object({
  departmentId: z.string().min(2).max(64).default('ADM-FIN'),
  policyApproved: z.boolean().default(true),
  creatorUid: z.string().optional(),
  approverUid: z.string().optional(),
  baseSalaryLak: z.number().min(0),
  allowancesLak: z.number().min(0).default(0),
  approvedOtLak: z.number().min(0).default(0),
  bonusesLak: z.number().min(0).default(0),
  deductionsLak: z.number().min(0).default(0),
  taxRatePercent: z.number().min(0).max(100),
  socialSecurityRatePercent: z.number().min(0).max(100)
});

apiV1Router.post('/payroll/calculate', authorizeModule('hrm'), (req: AuthenticatedRequest, res: Response) => {
  const ctx = req.authContext!;
  if (!authorizeField('SENSITIVE_SALARY', ctx)) {
    res.status(403).json({ error: 'Field-level authorization denied: VIEW_SENSITIVE required for payroll engine' });
    return;
  }
  const parsed = payrollCalcSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payroll calculation input', issues: parsed.error.issues });
    return;
  }
  if (!authorizeDepartment(parsed.data.departmentId, ctx) && !['PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(ctx.roleTemplate)) {
    res.status(403).json({ error: 'Cross-department payroll calculation denied' });
    return;
  }
  if (parsed.data.approvedOtLak > 0) {
    recordSecurityEvent({
      category: 'PAYROLL',
      action: 'PAYROLL_OT_REJECTED',
      outcome: 'BLOCKED',
      actorUid: ctx.uid,
      departmentId: parsed.data.departmentId,
      detail: `Rejected non-zero approvedOtLak (${parsed.data.approvedOtLak}) under LHSE No-Overtime Policy`
    });
    res.status(403).json({
      error: 'LHSE_NO_OVERTIME_POLICY: Overtime compensation is prohibited in payroll calculations.'
    });
    return;
  }
  if (parsed.data.creatorUid && parsed.data.approverUid && parsed.data.creatorUid === parsed.data.approverUid) {
    res.status(403).json({ error: 'Maker-checker violation: creator cannot approve own payroll record' });
    return;
  }
  const output = calculateDecimalSafePayroll({
    ...parsed.data,
    approvedOtLak: 0
  });
  res.json({
    ...output,
    canFinalize: parsed.data.policyApproved,
    blockingReason: parsed.data.policyApproved ? null : 'Policy configuration requires HR/Finance approval before finalization'
  });
});

// =========================================================================
// WORKFLOW TRANSITION ENGINE (SERVER-SIDE VALIDATION)
// =========================================================================
const workflowTransitionSchema = z.object({
  module: z.enum([
    'LEAVE',
    'TRANSFER',
    'DOCUMENT',
    'PROCUREMENT',
    'CONTRACT',
    'FLEET',
    'PAYROLL',
    'BUSINESS_TRIP',
    'BENEFIT',
    'KPI',
    'ATTENDANCE_CORRECTION',
    'OVERTIME'
  ]),
  recordId: z.string().min(1).max(128),
  departmentId: z.string().min(2).max(64),
  currentStatus: z.string().min(1).max(64),
  action: z.enum([
    'SUBMIT',
    'REVIEW',
    'APPROVE',
    'REJECT',
    'RETURN',
    'RESUBMIT',
    'CANCEL',
    'DELEGATE',
    'ESCALATE',
    'COMPLETE',
    'ARCHIVE'
  ]),
  creatorUid: z.string().min(1).max(128),
  approvedByUids: z.array(z.string().max(128)).max(20).optional(),
  requiredApprovers: z.number().int().min(1).max(5).optional(),
  delegation: z
    .object({
      id: z.string(),
      delegatorUid: z.string(),
      delegateUid: z.string(),
      departmentId: z.string(),
      startsAt: z.string(),
      endsAt: z.string(),
      status: z.enum(['ACTIVE', 'REVOKED', 'EXPIRED'])
    })
    .nullable()
    .optional(),
  delegateTargetUid: z.string().max(128).optional(),
  escalateToRole: z.string().max(64).optional(),
  reason: z.string().max(500).optional()
});

apiV1Router.post(
  '/workflows/transition',
  authorizeModule('approvals'),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = workflowTransitionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ allowed: false, error: 'Invalid workflow transition request', issues: parsed.error.issues });
      return;
    }
    const result = evaluateWorkflowTransition({
      ...parsed.data,
      actor: req.authContext!
    });
    if (!result.allowed) {
      res.status(403).json(result);
      return;
    }
    res.json(result);
  }
);

// =========================================================================
// ORGANIZATION, KPI, ASSETS, FLEET, EXPORTS, SECURITY AUDIT
// =========================================================================
const reportingCheckSchema = z.object({
  existingEdges: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      departmentId: z.string(),
      unitId: z.string(),
      reportsToUnitId: z.string(),
      effectiveDate: z.string(),
      approvalStatus: z.enum(['DRAFT', 'APPROVED', 'ARCHIVED']),
      status: z.enum(['ACTIVE', 'ARCHIVED']),
      createdAt: z.string(),
      createdBy: z.string(),
      version: z.number()
    })
  ),
  unitId: z.string(),
  reportsToUnitId: z.string()
});

apiV1Router.post('/organization/validate-reporting', authorizeModule('hrm'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = reportingCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reporting relationship payload' });
    return;
  }
  const hasCycle = wouldCreateReportingCycle(parsed.data.existingEdges, parsed.data.unitId, parsed.data.reportsToUnitId);
  res.json({ valid: !hasCycle, hasCycle });
});

const kpiCalcSchema = z.object({
  indicators: z.array(
    z.object({
      name: z.string(),
      weightPercent: z.number().min(0).max(100),
      targetValue: z.string(),
      selfScore: z.number().min(0).max(100),
      supervisorScore: z.number().min(0).max(100)
    })
  )
});

apiV1Router.post('/kpi/calculate', authorizeModule('hrm'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = kpiCalcSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid KPI payload' });
    return;
  }
  res.json(calculateWeightedKpiScore(parsed.data.indicators));
});

const depreciationSchema = z.object({
  acquisitionCostLak: z.number().min(0),
  residualValueLak: z.number().min(0).default(0),
  usefulLifeYears: z.number().min(1).max(100),
  monthsElapsed: z.number().min(0).max(1200).optional(),
  elapsedMonths: z.number().min(0).max(1200).optional()
});

apiV1Router.post('/assets/depreciation', authorizeModule('assets'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = depreciationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid depreciation parameters' });
    return;
  }
  const months = parsed.data.monthsElapsed ?? parsed.data.elapsedMonths ?? 12;
  const result = calculateStraightLineDepreciation(
    parsed.data.acquisitionCostLak,
    parsed.data.residualValueLak,
    parsed.data.usefulLifeYears,
    months
  );
  res.json({
    ...result,
    annualDepreciation: result.annualDepreciationLak,
    currentBookValue: result.bookValueLak
  });
});

const bookingCheckSchema = z.object({
  existingBookings: z.array(
    z.object({
      id: z.string().optional(),
      vehicleId: z.string().optional(),
      startDate: z.string(),
      endDate: z.string(),
      status: z.string()
    })
  ),
  vehicleId: z.string().optional(),
  vehicleStatus: z.string().optional(),
  seatCapacity: z.number().int().min(1).max(100).optional(),
  passengerCount: z.number().int().min(1).max(100).optional(),
  startDate: z.string(),
  endDate: z.string()
});

apiV1Router.post('/fleet/check-conflict', authorizeModule('fleet'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = bookingCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid booking check parameters' });
    return;
  }
  const { vehicleStatus, seatCapacity, passengerCount, startDate, endDate } = parsed.data;
  if (endDate < startDate) {
    res.json({ available: false, valid: false, conflict: true, reason: 'End date must be on or after start date' });
    return;
  }
  if (vehicleStatus && ['MAINTENANCE', 'OUT_OF_SERVICE'].includes(vehicleStatus)) {
    res.json({ available: false, valid: false, conflict: true, reason: `Vehicle is currently ${vehicleStatus}` });
    return;
  }
  if (seatCapacity && passengerCount && passengerCount > seatCapacity) {
    res.json({
      available: false,
      valid: false,
      conflict: true,
      reason: `Passenger count (${passengerCount}) exceeds seat capacity (${seatCapacity})`
    });
    return;
  }
  const targetVehicleId = parsed.data.vehicleId || 'TARGET';
  const normalizedBookings = parsed.data.existingBookings.map((b, idx) => ({
    id: b.id || `bk-${idx}`,
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    vehicleId: b.vehicleId || targetVehicleId,
    startDate: b.startDate,
    endDate: b.endDate,
    passengerCount: 1,
    status: b.status as 'SUBMITTED',
    createdAt: '',
    createdBy: '',
    version: 1
  }));
  const conflict = hasVehicleBookingConflict(
    normalizedBookings,
    targetVehicleId,
    startDate,
    endDate
  );
  res.json({
    available: !conflict,
    valid: !conflict,
    conflict,
    reason: conflict ? 'Overlapping active vehicle booking detected' : undefined
  });
});

apiV1Router.post(
  '/exports/executive-dashboard',
  authorizeModule('dashboard'),
  authorizeAction('EXPORT'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = executiveDashboardExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid executive dashboard export payload', issues: parsed.error.issues });
      return;
    }
    const ctx = req.authContext!;
    const canViewSensitive = authorizeField('SENSITIVE_SALARY', ctx);
    try {
      const buffer = await generateExecutiveDashboardExcelBuffer(parsed.data, {
        canViewSensitive
      });
      recordSecurityEvent({
        category: 'EXPORT',
        action: 'EXECUTIVE_DASHBOARD_XLSX_EXPORT',
        outcome: 'ALLOWED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Exported executive dashboard workbook (sensitive=${canViewSensitive})`
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="LHSE_Executive_Summary_${dateStr}.xlsx"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate executive dashboard Excel workbook' });
    }
  }
);

apiV1Router.get(
  '/security/audit-events',
  authorizeModule('audit'),
  (req: AuthenticatedRequest, res: Response) => {
    const limitParam = Number(req.query.limit || 50);
    res.json({ events: getRecentSecurityEvents(Number.isFinite(limitParam) ? limitParam : 50) });
  }
);
