import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import {
  authenticate,
  authorizeAction,
  authorizeDepartment,
  authorizeField,
  authorizeModule,
  getServerFirebaseConfig,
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
  isQrSigningSecretConfigured,
  isValidIsoTimestamp,
  isValidTimeHHMM,
  parseZktecoUsbLog,
  QrSecretConfigurationError,
  wouldCreateReportingCycle
} from '../../services/domainEngines.ts';
import {
  executiveDashboardExportSchema,
  generateExecutiveDashboardExcelBuffer
} from '../../services/executiveExcelExport.ts';
import { safeFetchGatewayBatch } from '../../security/gatewaySsrfGuard.ts';
import {
  commitAtomicGpsAttendance,
  commitAtomicWebAttendance,
  issueDurableQrSession,
  QrStoreUnavailableError,
  verifyAndCommitAtomicQrAttendance,
  verifyAndConsumeDurableQrSession
} from '../../security/qrSessionStore.ts';
import { verifyServerGpsAttendance } from '../../security/gpsGeofenceGuard.ts';
import {
  getRecentSecurityEvents,
  isStructuredSecurityLoggingEnabled,
  recordSecurityEvent,
  verifySecurityAuditChain
} from '../../security/securityAuditTrail.ts';
import { reconcileAttendanceRecords } from '../../services/attendanceReconciler.ts';
import {
  evaluateWorkflowTransition,
  type ActiveDelegation
} from '../../services/workflowEngine.ts';
import {
  commitLeaveDecisionToFirestore,
  commitWorkflowTransitionToFirestore,
  computeWorkflowIdempotencyDigest,
  loadAuthoritativeDelegation,
  loadAuthoritativeWorkflowRecord,
  loadDurableWorkflowIdempotency,
  resolveAuthoritativeCollection
} from '../../services/workflowRecordLoader.ts';
import {
  hashCredentialPassword,
  issuePhoneVerificationChallenge,
  validateCredentialPasswordPolicy,
  verifyCredentialPassword,
  verifyPhoneVerificationChallenge
} from '../../security/credentialCrypto.ts';
import {
  clearLoginLockout,
  evaluateLoginPreCheck,
  issueStepUpChallenge,
  recordFailedLoginAttempt,
  verifyStepUpChallenge
} from '../../security/authLoginGuard.ts';
import { createWorkerSafeRateLimitStore } from '../../security/lazyRateLimitStore.ts';
import { APP_VERSION } from '../../config/env.ts';

export const apiV1Router = express.Router();

/**
 * V3.2.2 (322-05): Express 4 async route wrapper so rejected Promises are forwarded
 * cleanly to the centralized JSON error middleware instead of hanging or crashing.
 */
function asyncHandler<T extends Request = AuthenticatedRequest>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<void> | void
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };
}

const authenticatedRateLimitKey = (req: Request): string => {
  const authReq = req as AuthenticatedRequest;
  if (authReq.authContext?.uid) {
    return `uid:${authReq.authContext.uid}`;
  }
  return ipKeyGenerator(req.ip || req.socket?.remoteAddress || '127.0.0.1');
};

const qrVerifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  store: createWorkerSafeRateLimitStore(),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: authenticatedRateLimitKey,
  validate: {
    forwardedHeader: false,
    xForwardedForHeader: false
  },
  message: { valid: false, error: 'Too many QR verification attempts; retry shortly.' }
});

const exportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  store: createWorkerSafeRateLimitStore(),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: authenticatedRateLimitKey,
  validate: {
    forwardedHeader: false,
    xForwardedForHeader: false
  },
  message: { error: 'Too many export requests; retry shortly.' }
});

// Bounded idempotency response cache for workflow transitions (5-minute window)
const MAX_IDEMPOTENCY_ENTRIES = 1000;
const IDEMPOTENCY_TTL_MS = 5 * 60_000;
const workflowIdempotencyCache = new Map<string, { status: number; body: Record<string, unknown>; expiresAt: number }>();

function pruneIdempotencyCache(nowMs: number): void {
  for (const [k, entry] of workflowIdempotencyCache.entries()) {
    if (entry.expiresAt <= nowMs) workflowIdempotencyCache.delete(k);
  }
  if (workflowIdempotencyCache.size > MAX_IDEMPOTENCY_ENTRIES) {
    const overflow = workflowIdempotencyCache.size - MAX_IDEMPOTENCY_ENTRIES;
    let removed = 0;
    for (const k of workflowIdempotencyCache.keys()) {
      workflowIdempotencyCache.delete(k);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

apiV1Router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'OK',
    service: 'smart-hr-time-flow-api',
    version: APP_VERSION,
    timezone: 'Asia/Vientiane',
    noOvertimePolicy: true,
    timestampUtc: new Date().toISOString()
  });
});

apiV1Router.get('/ready', (_req: Request, res: Response) => {
  const cfg = getServerFirebaseConfig();
  const isProduction = process.env.NODE_ENV === 'production';
  const qrSecretReady = !isProduction || isQrSigningSecretConfigured();
  const firebaseReady = Boolean(cfg.projectId);
  const appUrlRaw = (process.env.APP_URL || '').trim();
  const appUrlHttpsReady = !isProduction || appUrlRaw.startsWith('https://');
  const revocationEnabled =
    process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK === 'true' ||
    (isProduction && process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK !== 'false');
  const gatewayConfigured = Boolean((process.env.LHSE_GATEWAY_ALLOWLIST || '').trim());
  const chainStatus = verifySecurityAuditChain();
  const ready = firebaseReady && qrSecretReady && appUrlHttpsReady && chainStatus.valid;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'READY' : 'DEGRADED',
    version: APP_VERSION,
    configLevelOnly: true,
    checks: {
      firebaseConfig: firebaseReady ? 'OK' : 'MISSING',
      namedDatabaseConfigured: Boolean(cfg.databaseId && cfg.databaseId !== '(default)'),
      appUrlHttps: !isProduction
        ? appUrlRaw
          ? 'CONFIGURED'
          : 'DEV_OPTIONAL'
        : appUrlHttpsReady
        ? 'CONFIGURED'
        : 'MISSING_REQUIRED_HTTPS',
      qrSigningSecret: isQrSigningSecretConfigured()
        ? 'CONFIGURED'
        : isProduction
        ? 'MISSING_REQUIRED'
        : 'EPHEMERAL_DEV',
      storageCustomClaims: 'NOT_CONFIGURED_STARTER_TIER',
      tokenRevocationCheck: revocationEnabled ? 'ENABLED' : 'DISABLED_STARTER_TIER',
      zktecoGatewayAllowlist: gatewayConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
      structuredAuditLogging: isStructuredSecurityLoggingEnabled() ? 'ENABLED' : 'DISABLED',
      auditChainIntegrity: chainStatus.valid ? 'VERIFIED' : 'BROKEN'
    },
    timestampUtc: new Date().toISOString()
  });
});

// =========================================================================
// PRE-AUTH SECURITY GUARD (STRICTLY RATE-LIMITED, ZERO USER ENUMERATION)
// =========================================================================
const authPreCheckLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  store: createWorkerSafeRateLimitStore(),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => ipKeyGenerator(req.ip || req.socket?.remoteAddress || '127.0.0.1'),
  validate: {
    forwardedHeader: false,
    xForwardedForHeader: false
  },
  message: {
    allowed: false,
    locked: true,
    error: 'Too many authentication security checks from this network; please wait 60 seconds.',
    code: 'AUTH_RATE_LIMITED'
  }
});

const authPreCheckSchema = z.object({
  identifier: z.string().max(200).optional(),
  challengeToken: z.string().max(160).optional(),
  challengeAnswer: z.union([z.string().max(16), z.number()]).optional()
});

apiV1Router.post('/auth/pre-check', authPreCheckLimiter, (req: Request, res: Response) => {
  const parsed = authPreCheckSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ allowed: false, error: 'Invalid pre-check payload', code: 'INVALID_PAYLOAD' });
    return;
  }
  const clientIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  const result = evaluateLoginPreCheck({
    clientIp,
    identifier: parsed.data.identifier,
    challengeToken: parsed.data.challengeToken,
    challengeAnswer: parsed.data.challengeAnswer,
    correlationId: (req as Request & { correlationId?: string }).correlationId
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.locked ? 429 : 200).json(result);
});

const authRecordAttemptSchema = z.object({
  method: z.enum(['google', 'employee_email', 'contract_phone']),
  identifier: z.string().max(200).optional(),
  errorCode: z.string().max(64).optional()
});

apiV1Router.post('/auth/record-attempt', authPreCheckLimiter, (req: Request, res: Response) => {
  const parsed = authRecordAttemptSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ allowed: false, error: 'Invalid attempt payload', code: 'INVALID_PAYLOAD' });
    return;
  }
  const clientIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  const result = recordFailedLoginAttempt({
    clientIp,
    identifier: parsed.data.identifier,
    method: parsed.data.method,
    errorCode: parsed.data.errorCode,
    correlationId: (req as Request & { correlationId?: string }).correlationId
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.locked ? 429 : 200).json(result);
});

// All routes below require verified Firebase authentication + trusted server-side user profile
apiV1Router.use(asyncHandler(authenticate));

// =========================================================================
// AUTHENTICATED SESSION VERIFICATION & SYSTEM DATA LINKAGE HANDSHAKE
// =========================================================================
const authSessionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  store: createWorkerSafeRateLimitStore(),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: authenticatedRateLimitKey,
  validate: {
    forwardedHeader: false,
    xForwardedForHeader: false
  },
  message: { verified: false, error: 'Too many session verification requests; retry shortly.' }
});

function readFirestoreStringField(fields: Record<string, unknown> | undefined, key: string): string | undefined {
  const f = fields?.[key] as { stringValue?: string } | undefined;
  return typeof f?.stringValue === 'string' ? f.stringValue : undefined;
}

async function fetchCallerSessionPolicyAndEmployee(ctx: NonNullable<AuthenticatedRequest['authContext']>): Promise<{
  sessionTimeoutMinutes: number;
  requireMfaAdmins: boolean;
  linkedEmployee: {
    id: string;
    employeeCode: string;
    fullNameLo: string;
    fullNameEn?: string;
    jobPositionTitle?: string;
    departmentId: string;
  } | null;
}> {
  let sessionTimeoutMinutes = 60;
  let requireMfaAdmins = true;
  let linkedEmployee: {
    id: string;
    employeeCode: string;
    fullNameLo: string;
    fullNameEn?: string;
    jobPositionTitle?: string;
    departmentId: string;
  } | null = null;

  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId || !ctx.idToken || ctx.departmentId === 'UNASSIGNED') {
    return { sessionTimeoutMinutes, requireMfaAdmins, linkedEmployee };
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
  const headers = {
    Authorization: `Bearer ${ctx.idToken}`,
    Accept: 'application/json'
  };

  const fetchWithManualRedirect = async (url: string, init: RequestInit, timeoutMs = 4000): Promise<globalThis.Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        ...init,
        redirect: 'manual',
        signal: controller.signal
      });
      if (resp.status >= 300 && resp.status < 400) {
        throw new Error(`HTTP_${resp.status}_REDIRECT_REJECTED`);
      }
      return resp;
    } finally {
      clearTimeout(timer);
    }
  };

  // 1. Read authoritative security settings (sec_session_timeout_min, sec_require_mfa_admins) under caller's verified rules scope
  try {
    const [timeoutResp, mfaResp] = await Promise.all([
      fetchWithManualRedirect(`${baseUrl}/system_settings/sec_session_timeout_min`, {
        method: 'GET',
        headers
      }),
      fetchWithManualRedirect(`${baseUrl}/system_settings/sec_require_mfa_admins`, {
        method: 'GET',
        headers
      })
    ]);
    if (timeoutResp.ok) {
      const json = (await timeoutResp.json()) as { fields?: Record<string, unknown> };
      const rawVal = Number(readFirestoreStringField(json.fields, 'value'));
      if (Number.isFinite(rawVal)) {
        sessionTimeoutMinutes = Math.max(15, Math.min(1440, Math.round(rawVal)));
      }
    }
    if (mfaResp.ok) {
      const json = (await mfaResp.json()) as { fields?: Record<string, unknown> };
      const rawMfa = readFirestoreStringField(json.fields, 'value');
      if (rawMfa === 'OPTIONAL') {
        requireMfaAdmins = false;
      } else if (rawMfa === 'ENABLED') {
        requireMfaAdmins = true;
      }
    }
  } catch {
    // Keep secure defaults if settings docs have not been customized yet
  }

  // 2. Resolve caller's linked Employee Registry record (strictly governed by Firestore rules)
  try {
    const queryResp = await fetchWithManualRedirect(`${baseUrl}:runQuery`, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'employees' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'linkedUserId' },
              op: 'EQUAL',
              value: { stringValue: ctx.uid }
            }
          },
          limit: 1
        }
      })
    });
    if (queryResp.ok) {
      const rows = (await queryResp.json()) as Array<{
        document?: { name?: string; fields?: Record<string, unknown> };
      }>;
      const firstDoc = rows.find((r) => r.document?.fields)?.document;
      if (firstDoc?.fields) {
        const docId =
          readFirestoreStringField(firstDoc.fields, 'id') ||
          String(firstDoc.name || '').split('/').pop() ||
          '';
        if (docId) {
          linkedEmployee = {
            id: docId,
            employeeCode: readFirestoreStringField(firstDoc.fields, 'employeeCode') || '',
            fullNameLo: readFirestoreStringField(firstDoc.fields, 'fullNameLo') || '',
            fullNameEn: readFirestoreStringField(firstDoc.fields, 'fullNameEn'),
            jobPositionTitle: readFirestoreStringField(firstDoc.fields, 'jobPositionTitle'),
            departmentId: readFirestoreStringField(firstDoc.fields, 'departmentId') || ctx.departmentId
          };
        }
      }
    }
  } catch {
    // Non-fatal: client still links employee directory from scoped subscriptions
  }

  return { sessionTimeoutMinutes, requireMfaAdmins, linkedEmployee };
}

apiV1Router.post(
  '/auth/verify-session',
  authSessionLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const clientIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
    const provider = String(ctx.token.firebase?.sign_in_provider || 'unknown');
    const phoneNumber = typeof ctx.token.phone_number === 'string' ? ctx.token.phone_number : '';

    // Clear prior IP/account failed-attempt counters upon verified authentication
    clearLoginLockout({
      clientIp,
      identifier: ctx.email || phoneNumber || undefined
    });

    const { sessionTimeoutMinutes, requireMfaAdmins, linkedEmployee } =
      await fetchCallerSessionPolicyAndEmployee(ctx);

    const isPrivilegedRole = ['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(
      ctx.roleTemplate
    );
    const stepUpRecommended = isPrivilegedRole && requireMfaAdmins && provider === 'password';

    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'AUTH',
      action: 'AUTH_SESSION_VERIFIED',
      outcome: 'ALLOWED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      detail: `Verified ${provider} session for role ${ctx.roleTemplate} (dept=${ctx.departmentId}, timeout=${sessionTimeoutMinutes}m, linkedEmp=${linkedEmployee?.employeeCode || 'NONE'})`
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      verified: true,
      serverVerifiedAtUtc: new Date().toISOString(),
      principal: {
        uid: ctx.uid,
        email: ctx.email,
        phoneNumber,
        signInProvider: provider,
        emailVerified: ctx.emailVerified,
        roleTemplate: ctx.roleTemplate,
        departmentId: ctx.departmentId,
        departmentScopes: ctx.departmentScopes,
        canViewSensitive: ctx.canViewSensitive,
        tokenVersion: ctx.tokenVersion ?? 1
      },
      policy: {
        sessionTimeoutMinutes,
        requireMfaAdmins,
        stepUpRecommended
      },
      linkedEmployee
    });
  })
);

apiV1Router.post(
  '/auth/step-up/issue',
  authSessionLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const challenge = await issueStepUpChallenge({
      uid: ctx.uid,
      tokenVersion: ctx.tokenVersion ?? 1
    });
    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'AUTH',
      action: 'AUTH_STEP_UP_ISSUED',
      outcome: 'ALLOWED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      detail: `Issued step-up verification challenge for role ${ctx.roleTemplate}`
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(challenge);
  })
);

const stepUpVerifySchema = z.object({
  challengeId: z.string().min(8).max(128),
  code: z.string().regex(/^\d{6}$/)
});

apiV1Router.post(
  '/auth/step-up/verify',
  authSessionLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const parsed = stepUpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ verified: false, error: 'Invalid 6-digit verification code payload' });
      return;
    }
    const ctx = req.authContext!;
    const result = await verifyStepUpChallenge({
      challengeId: parsed.data.challengeId,
      uid: ctx.uid,
      tokenVersion: ctx.tokenVersion ?? 1,
      code: parsed.data.code
    });
    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'AUTH',
      action: result.verified ? 'AUTH_STEP_UP_VERIFIED' : 'AUTH_STEP_UP_FAILED',
      outcome: result.verified ? 'ALLOWED' : 'DENIED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      detail: `Step-up verification ${result.verified ? 'succeeded' : `failed (${result.code})`}`
    });
    res.setHeader('Cache-Control', 'no-store');
    if (!result.verified) {
      res.status(400).json({
        verified: false,
        code: result.code,
        error: `Step-up verification failed (${result.code})`,
        remainingAttempts: result.remainingAttempts
      });
      return;
    }
    res.json(result);
  })
);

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
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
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
      // Enforce server-side department scope for non-cross-department roles (e.g. DEPARTMENT_ADMIN)
      const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN'].includes(ctx.roleTemplate);
      if (!isCrossDept) {
        analysis.candidates = analysis.candidates.filter((c) => authorizeDepartment(c.departmentId, ctx));
        analysis.totalCandidates = analysis.candidates.length;
        analysis.validRows = analysis.candidates.filter(
          (c) => c.validationStatus === 'VALID' || c.validationStatus === 'WARNING'
        ).length;
        analysis.invalidRows = analysis.candidates.filter((c) => c.validationStatus === 'INVALID').length;
        analysis.duplicateRows = analysis.candidates.filter((c) => c.validationStatus === 'DUPLICATE').length;
      }
      recordSecurityEvent({
        category: 'IMPORT',
        action: 'EXCEL_IMPORT_PARSED',
        outcome: 'ALLOWED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        correlationId: (req as Request & { correlationId?: string }).correlationId,
        detail: `Parsed ${parsed.data.fileName}: ${analysis.totalCandidates} candidates, ${analysis.restrictedColumnsDetected.length} restricted columns scrubbed`
      });
      res.json(analysis);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse workbook' });
    }
  })
);

apiV1Router.get(
  '/imports/synthetic-fixture',
  authorizeModule('imports'),
  authorizeAction('DOWNLOAD'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const buffer = await generateSyntheticExcelFixtureBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="LHSE_Synthetic_Employee_Fixture.xlsx"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate synthetic Excel fixture' });
    }
  })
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
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    if (!['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(ctx.roleTemplate)) {
      res.status(403).json({ error: 'Only HR/Department Admins may issue QR attendance sessions' });
      return;
    }
    const parsed = qrCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid QR session request' });
      return;
    }
    if (!authorizeDepartment(parsed.data.departmentId, ctx)) {
      res.status(403).json({ error: 'Cross-department QR creation denied' });
      return;
    }
    try {
      const session = await issueDurableQrSession({
        departmentId: parsed.data.departmentId,
        officeId: parsed.data.officeId || 'VTE-HQ',
        ttlMinutes: parsed.data.ttlMinutes,
        actor: ctx
      });
      res.json(session);
    } catch (err) {
      if (err instanceof QrSecretConfigurationError || err instanceof QrStoreUnavailableError) {
        res.status(503).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Failed to issue QR session' });
    }
  })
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
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // V3.2.2 (322-01): Deny obsolete standalone QR consume endpoint in production — use atomic /qr-checkin
    if (process.env.NODE_ENV === 'production') {
      res.status(410).json({
        valid: false,
        code: 'OBSOLETE_QR_ENDPOINT',
        error: 'Standalone /attendance/qr-verify is disabled in production; use atomic /attendance/qr-checkin'
      });
      return;
    }
    const ctx = req.authContext!;
    const parsed = qrVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, error: 'Malformed QR token payload' });
      return;
    }
    const result = await verifyAndConsumeDurableQrSession({
      ...parsed.data,
      actor: ctx
    });
    if (!result.valid) {
      const status =
        result.code === 'QR_REPLAY_DETECTED'
          ? 409
          : result.code === 'QR_EXPIRED'
          ? 400
          : result.code === 'QR_SECRET_NOT_CONFIGURED' || result.code === 'QR_STORE_UNAVAILABLE'
          ? 503
          : 403;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  })
);

const qrCheckInSchema = qrVerifySchema.extend({
  employeeId: z.string().min(1).max(128).optional(),
  eventType: z.enum(['CHECK_IN', 'CHECK_OUT']).default('CHECK_IN'),
  kioskDelegation: z.boolean().optional()
});

apiV1Router.post(
  '/attendance/qr-checkin',
  qrVerifyLimiter,
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const parsed = qrCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, code: 'INVALID_REQUEST', error: 'Malformed QR check-in payload' });
      return;
    }
    const result = await verifyAndCommitAtomicQrAttendance({
      id: parsed.data.id,
      departmentId: parsed.data.departmentId,
      nonce: parsed.data.nonce,
      expiresAt: parsed.data.expiresAt,
      signature: parsed.data.signature,
      employeeId: parsed.data.employeeId || ctx.uid,
      eventType: parsed.data.eventType,
      allowKioskDelegation: Boolean(parsed.data.kioskDelegation),
      actor: ctx
    });
    if (!result.valid) {
      const status =
        result.code === 'QR_REPLAY_DETECTED' || result.code === 'ATTENDANCE_DUPLICATE'
          ? 409
          : result.code === 'QR_EXPIRED'
          ? 400
          : result.code === 'QR_SECRET_NOT_CONFIGURED' || result.code === 'QR_STORE_UNAVAILABLE'
          ? 503
          : 403;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  })
);

const webCheckInSchema = z.object({
  employeeId: z.string().min(1).max(128).optional(),
  eventType: z.enum(['CHECK_IN', 'CHECK_OUT']).default('CHECK_IN')
});

apiV1Router.post(
  '/attendance/web-checkin',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const parsed = webCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, code: 'INVALID_REQUEST', error: 'Invalid web check-in payload' });
      return;
    }
    const commitRes = await commitAtomicWebAttendance({
      actor: ctx,
      employeeId: parsed.data.employeeId || ctx.uid,
      eventType: parsed.data.eventType
    });
    if (!commitRes.ok) {
      res.status(commitRes.statusCode).json(commitRes);
      return;
    }
    res.json(commitRes);
  })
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

const gpsCheckInSchema = gpsCheckSchema.extend({
  employeeId: z.string().min(1).max(128).optional(),
  eventType: z.enum(['CHECK_IN', 'CHECK_OUT']).default('CHECK_IN'),
  manualProvisional: z.boolean().default(false)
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

apiV1Router.post(
  '/attendance/gps-checkin',
  authorizeModule('hrm'),
  authorizeAction('CREATE'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    const parsed = gpsCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, code: 'INVALID_REQUEST', error: 'Invalid GPS check-in payload' });
      return;
    }
    const gpsResult = verifyServerGpsAttendance({
      userLat: parsed.data.userLat,
      userLon: parsed.data.userLon,
      accuracyMeters: parsed.data.accuracyMeters,
      officeId: parsed.data.officeId,
      actorUid: ctx.uid,
      departmentId: ctx.departmentId
    });
    const commitRes = await commitAtomicGpsAttendance({
      actor: ctx,
      employeeId: parsed.data.employeeId || ctx.uid,
      eventType: parsed.data.eventType,
      geofenceVerified: gpsResult.geofenceVerified,
      distanceMeters: gpsResult.distanceMeters,
      officeCode: gpsResult.officeCode,
      manualProvisional: parsed.data.manualProvisional
    });
    if (!commitRes.ok) {
      res.status(commitRes.statusCode).json({
        ...gpsResult,
        ...commitRes
      });
      return;
    }
    res.json({
      ...gpsResult,
      ...commitRes
    });
  })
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
    const ctx = req.authContext!;
    if (!['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(ctx.roleTemplate)) {
      res.status(403).json({ error: 'Only HR/Department Admins may parse biometric USB attendance batches' });
      return;
    }
    const parsed = usbParseSchema.safeParse(req.body);
    const text = parsed.success ? (parsed.data.rawText ?? parsed.data.content ?? '') : '';
    if (!parsed.success || !text.trim()) {
      res.status(400).json({ error: 'Invalid USB attendance file content' });
      return;
    }
    const events = parseZktecoUsbLog(text);
    recordSecurityEvent({
      category: 'IMPORT',
      action: 'ZKTECO_USB_PARSED',
      outcome: 'ALLOWED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      detail: `Parsed ${events.length} ZKTeco USB attendance rows`
    });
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
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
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
  })
);

// =========================================================================
// SCHEDULE DURATION CALCULATOR (INDEPENDENT FROM OVERTIME COMPENSATION)
// =========================================================================
const strictTimeString = z.string().refine((v) => isValidTimeHHMM(v), {
  message: 'Expected valid HH:MM time between 00:00 and 23:59'
});

const optionalIsoTimestamp = z
  .string()
  .refine((v) => v === '' || isValidIsoTimestamp(v), {
    message: 'Expected valid ISO-8601 timestamp with timezone'
  })
  .optional();

const scheduleShiftObj = z.object({
  startTime: strictTimeString,
  endTime: strictTimeString,
  isOvernight: z.boolean(),
  breakMinutes: z.number().min(0).max(240),
  graceMinutes: z.number().min(0).max(120)
});

const scheduleCalcSchema = z.union([
  z.object({
    shift: scheduleShiftObj,
    checkInIso: optionalIsoTimestamp,
    checkOutIso: optionalIsoTimestamp
  }),
  scheduleShiftObj.extend({
    checkInIso: optionalIsoTimestamp,
    checkOutIso: optionalIsoTimestamp
  })
]);

function handleScheduleCalc(req: AuthenticatedRequest, res: Response) {
  const parsed = scheduleCalcSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule calculation input', issues: parsed.error.issues });
    return;
  }
  const shift = 'shift' in parsed.data ? parsed.data.shift : parsed.data;
  try {
    const result = calculateScheduleAttendance(
      shift,
      parsed.data.checkInIso || undefined,
      parsed.data.checkOutIso || undefined
    );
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
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid schedule calculation input' });
  }
}

apiV1Router.post('/attendance/schedule-calc', authorizeModule('hrm'), handleScheduleCalc);
apiV1Router.post('/schedules/calculate', authorizeModule('hrm'), handleScheduleCalc);

// =========================================================================
// PAYROLL ENGINE (LHSE NO-OVERTIME POLICY + FIELD-LEVEL AUTHORIZATION)
// =========================================================================
export interface AuthoritativePayrollPolicy {
  id: string;
  nameLo: string;
  nameEn: string;
  status: string;
  taxRatePercent: number;
  socialSecurityRatePercent: number;
  socialSecurityCeilingLak?: number | null;
  socialSecurityEmployerRatePercent?: number | null;
  overtimeMultiplier?: number;
}

type PayrollPolicyLoaderFn = (
  policyId: string,
  idToken: string
) => Promise<{ status: 'FOUND'; policy: AuthoritativePayrollPolicy } | { status: 'NOT_FOUND' } | { status: 'UNAVAILABLE'; reason: string }>;

let customPayrollPolicyLoader: PayrollPolicyLoaderFn | null = null;

export function setPayrollPolicyLoaderTestHook(loader: PayrollPolicyLoaderFn | null): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('SECURITY_VIOLATION: setPayrollPolicyLoaderTestHook is prohibited outside test runtimes');
  }
  customPayrollPolicyLoader = loader;
}

async function fetchAuthoritativePayrollPolicy(
  policyId: string,
  idToken: string
): Promise<{ status: 'FOUND'; policy: AuthoritativePayrollPolicy } | { status: 'NOT_FOUND' } | { status: 'UNAVAILABLE'; reason: string }> {
  if (customPayrollPolicyLoader && (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST))) {
    return customPayrollPolicyLoader(policyId, idToken);
  }
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { status: 'UNAVAILABLE', reason: 'FIREBASE_PROJECT_MISSING' };
  }
  const dbId = cfg.databaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/payroll_policies/${encodeURIComponent(policyId)}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (resp.status === 404) return { status: 'NOT_FOUND' };
    if (!resp.ok) return { status: 'UNAVAILABLE', reason: `FIRESTORE_HTTP_${resp.status}` };
    const doc = (await resp.json()) as { fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number }> };
    const f = doc.fields || {};
    const readStr = (k: string) => f[k]?.stringValue ?? '';
    const readNum = (k: string): number | undefined => {
      const v = f[k];
      if (!v) return undefined;
      if (typeof v.doubleValue === 'number') return v.doubleValue;
      if (typeof v.integerValue === 'string') return Number(v.integerValue);
      return undefined;
    };
    const taxRate = readNum('taxRatePercent');
    const ssRate = readNum('socialSecurityRatePercent');
    if (taxRate === undefined || ssRate === undefined) {
      return { status: 'UNAVAILABLE', reason: 'POLICY_RATES_INCOMPLETE' };
    }
    return {
      status: 'FOUND',
      policy: {
        id: policyId,
        nameLo: readStr('nameLo'),
        nameEn: readStr('nameEn'),
        status: readStr('status'),
        taxRatePercent: taxRate,
        socialSecurityRatePercent: ssRate,
        socialSecurityCeilingLak: readNum('socialSecurityCeilingLak') ?? null,
        socialSecurityEmployerRatePercent: readNum('socialSecurityEmployerRatePercent') ?? null,
        overtimeMultiplier: readNum('overtimeMultiplier') ?? 0
      }
    };
  } catch (err) {
    return { status: 'UNAVAILABLE', reason: err instanceof Error ? err.message : 'NETWORK_ERROR' };
  }
}

const payrollTaxBracketSchema = z.object({
  upToLak: z.number().positive().nullable(),
  ratePercent: z.number().min(0).max(100)
});

const payrollCalcSchema = z.object({
  departmentId: z.string().min(2).max(64).default('ADM-FIN'),
  policyId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  policyApproved: z.boolean().default(true),
  creatorUid: z.string().optional(),
  approverUid: z.string().optional(),
  baseSalaryLak: z.number().int().min(0),
  allowancesLak: z.number().int().min(0).default(0),
  approvedOtLak: z.number().min(0).default(0),
  bonusesLak: z.number().int().min(0).default(0),
  deductionsLak: z.number().int().min(0).default(0),
  taxRatePercent: z.number().min(0).max(100).optional(),
  socialSecurityRatePercent: z.number().min(0).max(100).optional(),
  socialSecurityCeilingLak: z.number().int().min(0).nullable().optional(),
  socialSecurityEmployerRatePercent: z.number().min(0).max(100).nullable().optional(),
  taxBrackets: z.array(payrollTaxBracketSchema).max(15).optional()
});

apiV1Router.post(
  '/payroll/calculate',
  authorizeModule('hrm'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    if (ctx.roleTemplate === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only AUDITOR role cannot execute payroll calculations', code: 'AUDITOR_READ_ONLY' });
      return;
    }
    if (!authorizeField('SENSITIVE_SALARY', ctx)) {
      res.status(403).json({ error: 'Field-level authorization denied: VIEW_SENSITIVE required for payroll engine', code: 'SENSITIVE_FIELD_DENIED' });
      return;
    }
    const parsed = payrollCalcSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payroll calculation input', code: 'INVALID_PAYROLL_INPUT', issues: parsed.error.issues });
      return;
    }
    if (!authorizeDepartment(parsed.data.departmentId, ctx) && !['PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(ctx.roleTemplate)) {
      res.status(403).json({ error: 'Cross-department payroll calculation denied', code: 'CROSS_DEPARTMENT_DENIED' });
      return;
    }
    if (parsed.data.approvedOtLak > 0) {
      recordSecurityEvent({
        correlationId: (req as Request & { correlationId?: string }).correlationId,
        category: 'PAYROLL',
        action: 'PAYROLL_OT_REJECTED',
        outcome: 'BLOCKED',
        actorUid: ctx.uid,
        departmentId: parsed.data.departmentId,
        detail: `Rejected non-zero approvedOtLak (${parsed.data.approvedOtLak}) under LHSE No-Overtime Policy`
      });
      res.status(403).json({
        error: 'LHSE_NO_OVERTIME_POLICY: Overtime compensation is prohibited in payroll calculations.',
        code: 'LHSE_NO_OVERTIME_POLICY'
      });
      return;
    }

    // Maker is ALWAYS the authenticated caller — never trust a spoofed creatorUid from the request body
    const makerUid = ctx.uid;
    if (parsed.data.creatorUid && parsed.data.creatorUid !== makerUid) {
      recordSecurityEvent({
        correlationId: (req as Request & { correlationId?: string }).correlationId,
        category: 'PAYROLL',
        action: 'PAYROLL_MAKER_SPOOF_BLOCKED',
        outcome: 'BLOCKED',
        actorUid: ctx.uid,
        departmentId: parsed.data.departmentId,
        detail: `Blocked payroll calculation with spoofed creatorUid (${parsed.data.creatorUid}) != authenticated caller (${makerUid})`
      });
      res.status(403).json({
        error: 'Maker identity mismatch: creatorUid must match the authenticated user',
        code: 'MAKER_IDENTITY_MISMATCH'
      });
      return;
    }
    if (parsed.data.approverUid && parsed.data.approverUid === makerUid) {
      recordSecurityEvent({
        correlationId: (req as Request & { correlationId?: string }).correlationId,
        category: 'PAYROLL',
        action: 'PAYROLL_SELF_APPROVAL_BLOCKED',
        outcome: 'BLOCKED',
        actorUid: ctx.uid,
        departmentId: parsed.data.departmentId,
        detail: `Blocked maker-checker self-approval attempt by ${makerUid}`
      });
      res.status(403).json({
        error: 'Maker-checker violation: authenticated creator cannot approve own payroll record',
        code: 'MAKER_CHECKER_SELF_APPROVAL'
      });
      return;
    }

    let effectiveTaxRate = parsed.data.taxRatePercent;
    let effectiveSsRate = parsed.data.socialSecurityRatePercent;
    let effectiveSsCeiling = parsed.data.socialSecurityCeilingLak ?? null;
    let effectiveEmployerSsRate = parsed.data.socialSecurityEmployerRatePercent ?? null;
    let authoritativePolicy: AuthoritativePayrollPolicy | null = null;
    let isPolicyApproved = parsed.data.policyApproved;

    if (parsed.data.policyId) {
      const loaded = await fetchAuthoritativePayrollPolicy(parsed.data.policyId, ctx.idToken ?? '');
      if (loaded.status === 'NOT_FOUND') {
        res.status(404).json({
          error: `Payroll policy "${parsed.data.policyId}" was not found`,
          code: 'PAYROLL_POLICY_NOT_FOUND'
        });
        return;
      }
      if (loaded.status === 'UNAVAILABLE') {
        res.status(503).json({
          error: 'Unable to verify authoritative payroll policy right now; calculation denied fail-closed',
          code: 'PAYROLL_POLICY_UNAVAILABLE'
        });
        return;
      }
      authoritativePolicy = loaded.policy;
      if (authoritativePolicy.status !== 'APPROVED') {
        res.status(403).json({
          error: `Payroll policy "${authoritativePolicy.id}" has status "${authoritativePolicy.status}" and must be APPROVED before calculation`,
          code: 'PAYROLL_POLICY_NOT_APPROVED'
        });
        return;
      }
      if ((authoritativePolicy.overtimeMultiplier ?? 0) !== 0) {
        res.status(403).json({
          error: 'LHSE_NO_OVERTIME_POLICY: Payroll policy overtime multiplier must be 0',
          code: 'LHSE_NO_OVERTIME_POLICY'
        });
        return;
      }
      // Bind rates strictly from the authoritative approved policy record (ignore client-supplied overrides)
      effectiveTaxRate = authoritativePolicy.taxRatePercent;
      effectiveSsRate = authoritativePolicy.socialSecurityRatePercent;
      effectiveSsCeiling = authoritativePolicy.socialSecurityCeilingLak ?? effectiveSsCeiling;
      effectiveEmployerSsRate = authoritativePolicy.socialSecurityEmployerRatePercent ?? effectiveEmployerSsRate;
      isPolicyApproved = true;
    }

    if (effectiveTaxRate === undefined || effectiveSsRate === undefined) {
      res.status(400).json({
        error: 'Both taxRatePercent and socialSecurityRatePercent are required (or specify an APPROVED policyId)',
        code: 'MISSING_PAYROLL_RATES'
      });
      return;
    }

    const output = calculateDecimalSafePayroll({
      baseSalaryLak: parsed.data.baseSalaryLak,
      allowancesLak: parsed.data.allowancesLak,
      bonusesLak: parsed.data.bonusesLak,
      deductionsLak: parsed.data.deductionsLak,
      approvedOtLak: 0,
      taxRatePercent: effectiveTaxRate,
      socialSecurityRatePercent: effectiveSsRate,
      socialSecurityCeilingLak: effectiveSsCeiling,
      socialSecurityEmployerRatePercent: effectiveEmployerSsRate,
      taxBrackets: parsed.data.taxBrackets
    });

    res.json({
      ...output,
      makerUid,
      policyId: authoritativePolicy?.id ?? parsed.data.policyId ?? null,
      policyNameLo: authoritativePolicy?.nameLo ?? null,
      policyNameEn: authoritativePolicy?.nameEn ?? null,
      appliedTaxRatePercent: effectiveTaxRate,
      appliedSocialSecurityRatePercent: effectiveSsRate,
      canFinalize: isPolicyApproved,
      blockingReason: isPolicyApproved ? null : 'Policy configuration requires HR/Finance approval before finalization'
    });
  })
);

// =========================================================================
// WORKFLOW TRANSITION ENGINE (V3.2 V32-001: SERVER-AUTHORITATIVE RECORD LOOKUP)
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
  recordId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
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
  collection: z.string().min(2).max(64).optional(),
  expectedVersion: z.number().int().min(1).max(1_000_000).optional(),
  delegationId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/).optional(),
  delegateTargetUid: z.string().max(128).optional(),
  escalateToRole: z.string().max(64).optional(),
  reason: z.string().max(500).optional(),
  idempotencyKey: z.string().min(4).max(160).optional(),
  commit: z.boolean().optional(),
  // Optional diagnostic hints from legacy callers — NEVER trusted; verified against persisted Firestore record!
  departmentId: z.string().min(2).max(64).optional(),
  currentStatus: z.string().min(1).max(64).optional(),
  creatorUid: z.string().min(1).max(128).optional()
});

async function handleAuthoritativeWorkflowTransition(
  req: AuthenticatedRequest,
  res: Response,
  forceCommit: boolean
): Promise<void> {
  const ctx = req.authContext!;
  const correlationId = (req as Request & { correlationId?: string }).correlationId;
  const parsed = workflowTransitionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ allowed: false, code: 'INVALID_REQUEST', error: 'Invalid workflow transition request', issues: parsed.error.issues });
    return;
  }

  const data = parsed.data;

  // V3.2.1 (V321-006): Dry-run /workflows/transition must NEVER accept commit=true; force callers onto /workflows/commit
  if (!forceCommit && data.commit === true) {
    res.status(400).json({
      allowed: false,
      code: 'USE_COMMIT_ENDPOINT',
      error: 'POST /api/v1/workflows/transition is strictly dry-run; use POST /api/v1/workflows/commit to persist transitions'
    });
    return;
  }

  // V3.2.1 (V321-006): Reject unpersisted DELEGATE/ESCALATE mutations explicitly with 501 on /workflows/commit
  if (forceCommit && (data.action === 'DELEGATE' || data.action === 'ESCALATE')) {
    res.status(501).json({
      allowed: false,
      code: 'WORKFLOW_ACTION_NOT_PERSISTED',
      error: `Workflow action ${data.action} requires dedicated delegation/escalation records and cannot be committed via /workflows/commit`
    });
    return;
  }

  // V3.2.1 (V321-006): KPI check-in approvals require coupled employee_kpi_targets transaction;
  // kpi_evaluations can be finalized via /workflows/commit while kpi_checkins must use the atomic target sync flow
  if (forceCommit && data.module === 'KPI' && data.collection !== 'kpi_evaluations') {
    res.status(409).json({
      allowed: false,
      code: 'MODULE_SPECIFIC_ATOMIC_COMMIT_REQUIRED',
      error: 'KPI check-in approvals must be finalized through the KPI atomic review transaction so target plans stay synchronized'
    });
    return;
  }

  // Hard LHSE No-Overtime policy check before any DB lookup
  if (data.module === 'OVERTIME') {
    const denied = evaluateWorkflowTransition({
      module: 'OVERTIME',
      recordId: data.recordId,
      departmentId: ctx.departmentId,
      currentStatus: 'SUBMITTED',
      action: data.action,
      creatorUid: 'policy-blocked',
      actor: ctx
    });
    res.status(403).json(denied);
    return;
  }

  // V3.2.1 (V321-006): Digest-bound durable idempotency check (keyed by actor + idempotencyKey; verifies full request digest)
  const resolvedCollection = resolveAuthoritativeCollection(data.module, data.collection) || data.collection || '';
  const rawIdemKey =
    (typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '') ||
    (data.idempotencyKey || '').trim();
  const idemInfo = rawIdemKey
    ? computeWorkflowIdempotencyDigest({
        actorUid: ctx.uid,
        module: data.module,
        collection: resolvedCollection,
        recordId: data.recordId,
        action: data.action,
        expectedVersion: data.expectedVersion,
        reason: data.reason,
        idempotencyKey: rawIdemKey
      })
    : null;
  const idemCacheKey = idemInfo ? `${forceCommit ? 'commit' : 'eval'}:${idemInfo.docId}` : '';
  const nowMs = Date.now();
  pruneIdempotencyCache(nowMs);
  if (idemCacheKey && idemInfo) {
    const cached = workflowIdempotencyCache.get(idemCacheKey);
    if (cached && cached.expiresAt > nowMs) {
      const cachedDigest = (cached.body as { requestDigest?: string } | null)?.requestDigest;
      if (cachedDigest && cachedDigest !== idemInfo.digestHex) {
        res.status(409).json({
          allowed: false,
          code: 'IDEMPOTENCY_CONFLICT',
          error: 'Idempotency-Key was already used with a different workflow payload'
        });
        return;
      }
      res.setHeader('X-Idempotent-Replay', 'true');
      res.status(cached.status).json(cached.body);
      return;
    }

    // Check durable Firestore workflow_idempotency record on commit so retries survive server restarts
    if (forceCommit) {
      const durableIdem = await loadDurableWorkflowIdempotency(idemInfo.docId, ctx);
      if (durableIdem.status === 'FOUND') {
        if (durableIdem.record.actorUid !== ctx.uid || durableIdem.record.digest !== idemInfo.digestHex) {
          res.status(409).json({
            allowed: false,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Idempotency-Key was already committed for a different workflow request'
          });
          return;
        }
        const replayedBody = {
          allowed: true,
          committed: true,
          replayedFromDurableStore: true,
          nextStatus: durableIdem.record.nextStatus,
          nextVersion: durableIdem.record.nextVersion,
          auditLogId: durableIdem.record.auditLogId,
          ...(durableIdem.record.balanceDocId ? { balanceDocId: durableIdem.record.balanceDocId } : {}),
          ...(durableIdem.record.remainingDays !== undefined ? { remainingDays: durableIdem.record.remainingDays } : {}),
          idempotencyDocId: durableIdem.record.docId,
          requestDigest: durableIdem.record.digest,
          serverTimestampUtc: durableIdem.record.createdAt || new Date().toISOString()
        };
        workflowIdempotencyCache.set(idemCacheKey, {
          status: 200,
          body: replayedBody,
          expiresAt: nowMs + IDEMPOTENCY_TTL_MS
        });
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(200).json(replayedBody);
        return;
      }
    }
  }

  // Load authoritative persisted record from Firestore (never trust client-supplied status/creator/department!)
  const recordLookup = await loadAuthoritativeWorkflowRecord(
    data.module,
    data.recordId,
    ctx,
    data.collection
  );
  if (recordLookup.status === 'NOT_FOUND') {
    res.status(404).json({
      allowed: false,
      code: 'WORKFLOW_RECORD_NOT_FOUND',
      error: `Persisted ${data.module} record (${data.recordId}) was not found`
    });
    return;
  }
  if (recordLookup.status === 'FORBIDDEN' || recordLookup.status === 'INVALID') {
    res.status(403).json({
      allowed: false,
      code: recordLookup.status === 'FORBIDDEN' ? 'WORKFLOW_RECORD_FORBIDDEN' : 'WORKFLOW_RECORD_INVALID',
      error: recordLookup.message
    });
    return;
  }
  if (recordLookup.status === 'UNAVAILABLE') {
    res.status(503).json({
      allowed: false,
      code: 'WORKFLOW_STORE_UNAVAILABLE',
      error: recordLookup.message
    });
    return;
  }

  const record = recordLookup.record;

  // Detect and block tampered client hints that contradict the authoritative Firestore document
  const tamperMismatches: string[] = [];
  if (data.creatorUid && data.creatorUid !== record.creatorUid) {
    tamperMismatches.push('creatorUid');
  }
  if (data.departmentId && data.departmentId !== record.departmentId) {
    tamperMismatches.push('departmentId');
  }
  if (data.currentStatus && data.currentStatus !== record.currentStatus) {
    tamperMismatches.push('currentStatus');
  }
  if (tamperMismatches.length > 0) {
    recordSecurityEvent({
      category: 'WORKFLOW',
      action: 'WORKFLOW_CLIENT_TAMPER_DETECTED',
      outcome: 'BLOCKED',
      actorUid: ctx.uid,
      departmentId: record.departmentId,
      targetId: record.recordId,
      reasonCode: 'CLIENT_PAYLOAD_MISMATCH',
      correlationId,
      detail: `Client supplied mismatched workflow fields (${tamperMismatches.join(', ')}) for ${data.module}/${record.recordId}`
    });
    res.status(409).json({
      allowed: false,
      code: 'CLIENT_PAYLOAD_MISMATCH',
      error: `Workflow request payload does not match persisted record state (${tamperMismatches.join(', ')}); please refresh and retry`
    });
    return;
  }

  // Optimistic concurrency check on expectedVersion
  if (data.expectedVersion !== undefined && data.expectedVersion !== record.version) {
    res.status(409).json({
      allowed: false,
      code: 'VERSION_CONFLICT',
      error: `Expected version ${data.expectedVersion}, but persisted record is at version ${record.version}`,
      currentVersion: record.version
    });
    return;
  }

  // Load authoritative delegation record if delegationId was provided (never trust client delegation objects!)
  let authoritativeDelegation: ActiveDelegation | null = null;
  if (data.delegationId) {
    const delLookup = await loadAuthoritativeDelegation(data.delegationId, ctx);
    if (delLookup.status === 'UNAVAILABLE') {
      res.status(503).json({
        allowed: false,
        code: 'DELEGATION_STORE_UNAVAILABLE',
        error: delLookup.message
      });
      return;
    }
    if (delLookup.status === 'FOUND') {
      authoritativeDelegation = delLookup.delegation;
    }
  }

  const result = evaluateWorkflowTransition({
    module: data.module,
    recordId: record.recordId,
    departmentId: record.departmentId,
    currentStatus: record.currentStatus,
    action: data.action,
    creatorUid: record.creatorUid,
    actor: ctx,
    approvedByUids: record.approvedByUids,
    requiredApprovers: record.requiredApprovers,
    delegation: authoritativeDelegation,
    delegateTargetUid: data.delegateTargetUid,
    escalateToRole: data.escalateToRole,
    reason: data.reason
  });

  if (!result.allowed) {
    res.status(403).json(result);
    return;
  }

  if (forceCommit && result.nextStatus) {
    const commitParams = {
      record,
      module: data.module,
      action: data.action,
      nextStatus: result.nextStatus,
      actor: ctx,
      serverTimestampUtc: result.serverTimestampUtc,
      reason: data.reason,
      nextApprovedByUids: result.nextApprovedByUids,
      idempotencyKey: rawIdemKey || undefined,
      expectedVersion: data.expectedVersion
    };

    const commitRes =
      data.module === 'LEAVE'
        ? await commitLeaveDecisionToFirestore(commitParams)
        : await commitWorkflowTransitionToFirestore(commitParams);

    if (!commitRes.ok) {
      res.status(commitRes.statusCode).json({
        allowed: false,
        code: commitRes.code,
        error: commitRes.message,
        ...(commitRes.availableDays !== undefined ? { availableDays: commitRes.availableDays } : {}),
        ...(commitRes.requestedDays !== undefined ? { requestedDays: commitRes.requestedDays } : {})
      });
      return;
    }
    const responseBody = {
      ...result,
      nextStatus: commitRes.persistedStatus || result.nextStatus,
      committed: true,
      nextVersion: commitRes.nextVersion,
      auditLogId: commitRes.auditLogId,
      ...(commitRes.balanceDocId ? { balanceDocId: commitRes.balanceDocId } : {}),
      ...(commitRes.remainingDays !== undefined ? { remainingDays: commitRes.remainingDays } : {}),
      ...(commitRes.idempotencyDocId ? { idempotencyDocId: commitRes.idempotencyDocId } : {}),
      ...(idemInfo ? { requestDigest: idemInfo.digestHex } : {})
    };
    if (idemCacheKey) {
      workflowIdempotencyCache.set(idemCacheKey, {
        status: 200,
        body: responseBody,
        expiresAt: nowMs + IDEMPOTENCY_TTL_MS
      });
    }
    res.json(responseBody);
    return;
  }

  const responseBody = {
    ...result,
    committed: false,
    expectedNextVersion: record.version + 1,
    ...(idemInfo ? { requestDigest: idemInfo.digestHex } : {}),
    authoritativeRecord: {
      collection: record.collection,
      version: record.version,
      status: record.currentStatus,
      departmentId: record.departmentId
    }
  };
  if (idemCacheKey) {
    workflowIdempotencyCache.set(idemCacheKey, {
      status: 200,
      body: responseBody,
      expiresAt: nowMs + IDEMPOTENCY_TTL_MS
    });
  }
  res.json(responseBody);
}

apiV1Router.post(
  '/workflows/transition',
  authorizeModule('approvals'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await handleAuthoritativeWorkflowTransition(req, res, false);
  })
);

apiV1Router.post(
  '/workflows/commit',
  authorizeModule('approvals'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await handleAuthoritativeWorkflowTransition(req, res, true);
  })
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
  exportLimiter,
  authorizeModule('dashboard'),
  authorizeAction('EXPORT'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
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
        correlationId: (req as Request & { correlationId?: string }).correlationId,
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
      res.setHeader('X-LHSE-Export-Mode', 'CLIENT_SUPPLIED_FORMATTER');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate executive dashboard Excel workbook' });
    }
  })
);

apiV1Router.get(
  '/security/audit-events',
  authorizeModule('audit'),
  (req: AuthenticatedRequest, res: Response) => {
    const limitParam = Number(req.query.limit || 50);
    res.json({
      events: getRecentSecurityEvents(Number.isFinite(limitParam) ? limitParam : 50),
      chainIntegrity: verifySecurityAuditChain()
    });
  }
);

const reconcileAttendanceSchema = z.object({
  events: z
    .array(
      z.object({
        id: z.string().min(1).max(160),
        employeeId: z.string().min(1).max(128),
        departmentId: z.string().min(1).max(64),
        workDate: z.string().min(8).max(32),
        eventType: z.enum(['CHECK_IN', 'CHECK_OUT']),
        eventTimestamp: z.string().min(10).max(64),
        sourceMethod: z.enum(['WEB', 'QR', 'GPS', 'USB_IMPORT', 'ZKTECO_K50', 'CORRECTION']),
        attendanceStatus: z.string().max(40).optional(),
        isProvisional: z.boolean().optional(),
        geofenceVerified: z.boolean().optional()
      })
    )
    .max(5000),
  employees: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        employeeCode: z.string().max(64).optional(),
        linkedUserId: z.string().max(128).optional(),
        departmentId: z.string().min(1).max(64),
        employmentStatus: z.string().max(40).optional(),
        accountStatus: z.string().max(40).optional()
      })
    )
    .max(2000)
    .default([])
});

apiV1Router.post(
  '/attendance/reconcile-report',
  exportLimiter,
  authorizeModule('hrm'),
  (req: AuthenticatedRequest, res: Response) => {
    const ctx = req.authContext!;
    if (!['SUPER_ADMIN', 'HR_ADMIN', 'AUDITOR', 'DEPARTMENT_ADMIN'].includes(ctx.roleTemplate)) {
      res.status(403).json({
        error: 'Only SUPER_ADMIN, HR_ADMIN, AUDITOR, or DEPARTMENT_ADMIN may run attendance reconciliation reports'
      });
      return;
    }
    const parsed = reconcileAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid attendance reconciliation payload', issues: parsed.error.issues });
      return;
    }

    const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN', 'AUDITOR'].includes(ctx.roleTemplate);
    const scopedEvents = isCrossDept
      ? parsed.data.events
      : parsed.data.events.filter((ev) => authorizeDepartment(ev.departmentId, ctx));
    const scopedEmployees = isCrossDept
      ? parsed.data.employees
      : parsed.data.employees.filter((emp) => authorizeDepartment(emp.departmentId, ctx));

    const report = reconcileAttendanceRecords(scopedEvents, scopedEmployees);
    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'WORKFLOW',
      action: 'ATTENDANCE_RECONCILE_REPORT',
      outcome: 'ALLOWED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      detail: `Scanned ${report.totalEventsScanned} events: duplicates=${report.duplicateGroups.length}, dateDrift=${report.dateDriftAnomalies.length}, unmatchedEmp=${report.unmatchedEmployeeAnomalies.length}`
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(report);
  }
);

const credentialAdminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  store: createWorkerSafeRateLimitStore(),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: authenticatedRateLimitKey,
  validate: {
    forwardedHeader: false,
    xForwardedForHeader: false
  },
  message: { error: 'Too many credential management requests; retry shortly.' }
});

function requireCredentialAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const ctx = req.authContext;
  if (!ctx || !['SUPER_ADMIN', 'HR_ADMIN'].includes(ctx.roleTemplate)) {
    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'RBAC',
      action: 'CREDENTIAL_ADMIN_DENIED',
      outcome: 'DENIED',
      actorUid: ctx?.uid,
      departmentId: ctx?.departmentId,
      detail: 'Non-privileged role attempted employee credential management API'
    });
    res.status(403).json({ error: 'Only SUPER_ADMIN or HR_ADMIN can manage employee credentials', code: 'CREDENTIAL_ADMIN_REQUIRED' });
    return;
  }
  next();
}

const hashPasswordSchema = z.object({
  employeeId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  password: z.string().min(8).max(128)
});

apiV1Router.post(
  '/admin/credentials/hash-password',
  credentialAdminLimiter,
  requireCredentialAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const parsed = hashPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid password payload', issues: parsed.error.issues });
      return;
    }
    const policy = validateCredentialPasswordPolicy(parsed.data.password);
    if (!policy.valid) {
      res.status(400).json({ error: policy.reason || 'Password does not satisfy security policy' });
      return;
    }
    const passwordHash = await hashCredentialPassword(parsed.data.password);
    const ctx = req.authContext!;
    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'AUTH',
      action: 'EMPLOYEE_CREDENTIAL_PASSWORD_HASHED',
      outcome: 'ALLOWED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      detail: `Derived scrypt password digest for employee ${parsed.data.employeeId}`
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      passwordHash,
      algorithm: 'scrypt-v1',
      hashedAt: new Date().toISOString()
    });
  })
);

const verifyPasswordSchema = z.object({
  password: z.string().min(1).max(128),
  passwordHash: z.string().min(32).max(300)
});

apiV1Router.post(
  '/admin/credentials/verify-password',
  credentialAdminLimiter,
  requireCredentialAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const parsed = verifyPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, error: 'Invalid verification payload' });
      return;
    }
    const valid = await verifyCredentialPassword(parsed.data.password, parsed.data.passwordHash);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ valid });
  })
);

const phoneOtpIssueSchema = z.object({
  employeeId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  phone: z.string().min(7).max(40)
});

apiV1Router.post(
  '/admin/credentials/phone-otp/issue',
  credentialAdminLimiter,
  requireCredentialAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const parsed = phoneOtpIssueSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid phone verification request', issues: parsed.error.issues });
      return;
    }
    const ctx = req.authContext!;
    try {
      const challenge = await issuePhoneVerificationChallenge({
        employeeId: parsed.data.employeeId,
        phone: parsed.data.phone,
        issuedByUid: ctx.uid
      });
      recordSecurityEvent({
        correlationId: (req as Request & { correlationId?: string }).correlationId,
        category: 'AUTH',
        action: 'CONTRACT_PHONE_OTP_ISSUED',
        outcome: 'ALLOWED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Issued 6-digit phone verification challenge for contract employee ${parsed.data.employeeId} (${challenge.maskedPhone})`
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(challenge);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to issue phone verification challenge' });
    }
  })
);

const phoneOtpVerifySchema = z.object({
  challengeId: z.string().min(8).max(128),
  employeeId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  phone: z.string().min(7).max(40),
  code: z.string().min(6).max(6).regex(/^\d{6}$/)
});

apiV1Router.post(
  '/admin/credentials/phone-otp/verify',
  credentialAdminLimiter,
  requireCredentialAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const parsed = phoneOtpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ verified: false, error: 'Invalid 6-digit OTP verification payload' });
      return;
    }
    const ctx = req.authContext!;
    const result = await verifyPhoneVerificationChallenge(parsed.data);
    recordSecurityEvent({
      correlationId: (req as Request & { correlationId?: string }).correlationId,
      category: 'AUTH',
      action: result.verified ? 'CONTRACT_PHONE_OTP_VERIFIED' : 'CONTRACT_PHONE_OTP_FAILED',
      outcome: result.verified ? 'ALLOWED' : 'DENIED',
      actorUid: ctx.uid,
      departmentId: ctx.departmentId,
      detail: `Phone verification for employee ${parsed.data.employeeId}: ${result.verified ? 'VERIFIED' : result.code}`
    });
    res.setHeader('Cache-Control', 'no-store');
    if (!result.verified) {
      res.status(400).json({
        verified: false,
        code: result.code,
        error: `Phone verification failed (${result.code})`,
        remainingAttempts: result.remainingAttempts
      });
      return;
    }
    res.json(result);
  })
);

