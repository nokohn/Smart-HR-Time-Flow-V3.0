import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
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
  calculateHaversineMeters,
  calculateScheduleAttendance,
  calculateStraightLineDepreciation,
  calculateWeightedKpiScore,
  evaluateDeviceSyncAttempt,
  hasVehicleBookingConflict,
  parseZktecoUsbLog,
  signQrPayload,
  verifyQrSignature,
  wouldCreateReportingCycle
} from '../../services/domainEngines.ts';
import {
  executiveDashboardExportSchema,
  generateExecutiveDashboardExcelBuffer
} from '../../services/executiveExcelExport.ts';

export const apiV1Router = express.Router();

apiV1Router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'OK',
    service: 'smart-hr-time-flow-api',
    version: '3.0.0',
    timezone: 'Asia/Vientiane',
    timestampUtc: new Date().toISOString()
  });
});

// All routes below require verified Firebase authentication
apiV1Router.use(authenticate);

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
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate synthetic Excel fixture' });
    }
  }
);

const qrCreateSchema = z.object({
  departmentId: z.string().min(2).max(64),
  officeId: z.string().max(64).optional(),
  ttlMinutes: z.number().int().min(1).max(30).default(5)
});

apiV1Router.post(
  '/attendance/qr-sessions',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = qrCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid QR session request' });
      return;
    }
    if (!authorizeDepartment(parsed.data.departmentId, req.authContext!)) {
      res.status(403).json({ error: 'Cross-department QR creation denied' });
      return;
    }
    const id = `qr-${crypto.randomUUID().slice(0, 8)}`;
    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + parsed.data.ttlMinutes * 60 * 1000).toISOString();
    const signature = signQrPayload(id, parsed.data.departmentId, nonce, expiresAt);
    res.json({
      id,
      departmentId: parsed.data.departmentId,
      officeId: parsed.data.officeId || 'HQ-VTE',
      nonce,
      expiresAt,
      signature,
      createdAt: new Date().toISOString()
    });
  }
);

const qrVerifySchema = z.object({
  id: z.string(),
  departmentId: z.string(),
  nonce: z.string(),
  expiresAt: z.string(),
  signature: z.string()
});

apiV1Router.post(
  '/attendance/qr-verify',
  authorizeModule('hrm'),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = qrVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Malformed QR token payload' });
      return;
    }
    const { id, departmentId, nonce, expiresAt, signature } = parsed.data;
    if (Date.now() > new Date(expiresAt).getTime()) {
      res.status(400).json({ valid: false, error: 'QR session expired' });
      return;
    }
    const valid = verifyQrSignature(id, departmentId, nonce, expiresAt, signature);
    if (!valid) {
      res.status(403).json({ valid: false, error: 'Invalid QR signature' });
      return;
    }
    res.json({ valid: true, serverTimestampUtc: new Date().toISOString() });
  }
);

const gpsCheckSchema = z.object({
  userLat: z.number().min(-90).max(90),
  userLon: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000),
  geofenceLat: z.number().min(-90).max(90),
  geofenceLon: z.number().min(-180).max(180),
  radiusMeters: z.number().min(10).max(5000)
});

apiV1Router.post(
  '/attendance/gps-verify',
  authorizeModule('hrm'),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = gpsCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GPS coordinates' });
      return;
    }
    const distanceMeters = calculateHaversineMeters(
      parsed.data.userLat,
      parsed.data.userLon,
      parsed.data.geofenceLat,
      parsed.data.geofenceLon
    );
    const flaggedSuspicious = parsed.data.accuracyMeters > 300;
    const geofenceVerified = distanceMeters <= parsed.data.radiusMeters && !flaggedSuspicious;
    res.json({
      distanceMeters,
      geofenceVerified,
      flaggedSuspicious,
      serverTimestampUtc: new Date().toISOString()
    });
  }
);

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
      /^https?:\/\//i.test(ep)
    ) {
      try {
        const resp = await fetch(ep, {
          method: 'GET',
          signal: AbortSignal.timeout(1500)
        });
        if (!resp.ok) {
          gatewayReachable = false;
          gatewayErrorCode = `HTTP_${resp.status}`;
          gatewayErrorMessage = `Gateway responded with HTTP ${resp.status} ${resp.statusText}`;
        } else {
          gatewayReachable = true;
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('text/')) {
            batchFromGateway = await resp.text();
          }
        }
      } catch (err) {
        gatewayReachable = false;
        gatewayErrorCode = err instanceof Error && err.name === 'TimeoutError' ? 'GATEWAY_TIMEOUT' : 'GATEWAY_CONNECTION_FAILED';
        gatewayErrorMessage =
          err instanceof Error
            ? `On-premise gateway unreachable (${err.message})`
            : 'On-premise gateway unreachable';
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

const scheduleCalcSchema = z.object({
  shift: z.object({
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    isOvernight: z.boolean(),
    breakMinutes: z.number().min(0).max(240),
    graceMinutes: z.number().min(0).max(120)
  }),
  checkInIso: z.string().optional(),
  checkOutIso: z.string().optional()
});

apiV1Router.post('/attendance/schedule-calc', authorizeModule('hrm'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = scheduleCalcSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule calculation input' });
    return;
  }
  const result = calculateScheduleAttendance(parsed.data.shift, parsed.data.checkInIso, parsed.data.checkOutIso);
  res.json(result);
});

const payrollCalcSchema = z.object({
  departmentId: z.string(),
  policyApproved: z.boolean(),
  creatorUid: z.string().optional(),
  approverUid: z.string().optional(),
  baseSalaryLak: z.number().min(0),
  allowancesLak: z.number().min(0),
  approvedOtLak: z.number().min(0),
  bonusesLak: z.number().min(0),
  deductionsLak: z.number().min(0),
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
    res.status(400).json({ error: 'Invalid payroll calculation input' });
    return;
  }
  if (parsed.data.creatorUid && parsed.data.approverUid && parsed.data.creatorUid === parsed.data.approverUid) {
    res.status(403).json({ error: 'Maker-checker violation: creator cannot approve own payroll record' });
    return;
  }
  const output = calculateDecimalSafePayroll(parsed.data);
  res.json({
    ...output,
    canFinalize: parsed.data.policyApproved,
    blockingReason: parsed.data.policyApproved ? null : 'Policy configuration requires HR/Finance approval before finalization'
  });
});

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
  residualValueLak: z.number().min(0),
  usefulLifeYears: z.number().min(1).max(100),
  monthsElapsed: z.number().min(0).max(1200)
});

apiV1Router.post('/assets/depreciation', authorizeModule('assets'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = depreciationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid depreciation parameters' });
    return;
  }
  res.json(
    calculateStraightLineDepreciation(
      parsed.data.acquisitionCostLak,
      parsed.data.residualValueLak,
      parsed.data.usefulLifeYears,
      parsed.data.monthsElapsed
    )
  );
});

const bookingCheckSchema = z.object({
  existingBookings: z.array(z.any()),
  vehicleId: z.string(),
  startDate: z.string(),
  endDate: z.string()
});

apiV1Router.post('/fleet/check-conflict', authorizeModule('fleet'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = bookingCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid booking check parameters' });
    return;
  }
  const conflict = hasVehicleBookingConflict(
    parsed.data.existingBookings,
    parsed.data.vehicleId,
    parsed.data.startDate,
    parsed.data.endDate
  );
  res.json({ available: !conflict, conflict });
});

apiV1Router.post(
  '/exports/executive-dashboard',
  authorizeModule('dashboard'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = executiveDashboardExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid executive dashboard export payload', issues: parsed.error.issues });
      return;
    }
    const ctx = req.authContext!;
    try {
      const buffer = await generateExecutiveDashboardExcelBuffer(parsed.data, {
        canViewSensitive: authorizeField('SENSITIVE_SALARY', ctx)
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
