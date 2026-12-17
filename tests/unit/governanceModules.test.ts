import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLE_MODULE_MATRIX } from '../../src/types/rbac';
import { parseClientDeviceMeta } from '../../src/services/firestoreService';
import { buildModuleHubCatalog, type ModuleHubInput } from '../../src/utils/moduleHubCatalog';
import { SILENT_INTERNAL_COLLECTIONS } from '../../src/utils/smartNotice';
import { translateModuleId, translateStatus } from '../../src/utils/laoLabels';
import type { UserProfile } from '../../src/types/enterprise';

const superAdminProfile: UserProfile = {
  uid: 'uid-super-1',
  organizationId: 'LHSE',
  departmentId: 'BOD',
  category: 'ADMIN',
  roleTemplate: 'SUPER_ADMIN',
  displayName: 'LHSE Super Admin',
  email: 'admin@lhse.la',
  departmentScopes: ['ADM-FIN', 'B-PLAN', 'FLY-ASH', 'DEV', 'AUDIT', 'BOD'],
  allowedModules: ROLE_MODULE_MATRIX.SUPER_ADMIN,
  canViewSensitive: true,
  status: 'ACTIVE',
  tokenVersion: 1,
  mfaEnforced: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  version: 1
};

describe('Enterprise Governance Modules (User Access, Security System, System Settings)', () => {
  it('enforces RBAC role permissions for the three governance modules', () => {
    expect(ROLE_MODULE_MATRIX.SUPER_ADMIN).toContain('user-access');
    expect(ROLE_MODULE_MATRIX.SUPER_ADMIN).toContain('security-system');
    expect(ROLE_MODULE_MATRIX.SUPER_ADMIN).toContain('system-settings');

    expect(ROLE_MODULE_MATRIX.HR_ADMIN).toContain('user-access');
    expect(ROLE_MODULE_MATRIX.HR_ADMIN).not.toContain('system-settings');

    expect(ROLE_MODULE_MATRIX.AUDITOR).toContain('user-access');
    expect(ROLE_MODULE_MATRIX.AUDITOR).toContain('security-system');
    expect(ROLE_MODULE_MATRIX.AUDITOR).not.toContain('system-settings');

    expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('user-access');
    expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('security-system');
    expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('system-settings');
  });

  it('parses client browser, OS platform, and device type safely', () => {
    const winChrome = parseClientDeviceMeta(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36'
    );
    expect(winChrome).toEqual({
      browser: 'Google Chrome',
      platform: 'Windows',
      deviceType: 'DESKTOP'
    });

    const iosSafari = parseClientDeviceMeta(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1'
    );
    expect(iosSafari).toEqual({
      browser: 'Apple Safari',
      platform: 'iOS',
      deviceType: 'MOBILE'
    });

    const macEdge = parseClientDeviceMeta(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36 Edg/134.0.0.0'
    );
    expect(macEdge).toEqual({
      browser: 'Microsoft Edge',
      platform: 'macOS',
      deviceType: 'DESKTOP'
    });
  });

  it('builds live Unified Module Hub summaries for user-access, security-system, and system-settings', () => {
    const input: ModuleHubInput = {
      profile: superAdminProfile,
      lang: 'lo',
      selectedDepartment: 'ALL',
      units: [],
      offices: [],
      positions: [],
      employees: [],
      employmentContracts: [],
      transfers: [],
      appointments: [],
      attendanceEvents: [],
      devices: [],
      shifts: [],
      holidays: [],
      leaveRequests: [],
      payrollRecords: [],
      kpiEvaluations: [],
      trainingEnrollments: [],
      benefitRequests: [],
      businessTrips: [],
      documents: [],
      purchaseRequests: [],
      suppliers: [],
      contracts: [],
      assets: [],
      vehicles: [],
      vehicleBookings: [],
      importJobs: [],
      users: [superAdminProfile],
      auditLogs: [
        {
          id: 'log-1',
          organizationId: 'LHSE',
          departmentId: 'BOD',
          actorUid: 'uid-super-1',
          actorEmail: 'admin@lhse.la',
          action: 'RBAC_CHECK',
          resourceType: 'API',
          outcome: 'DENIED',
          summary: 'Cross-department read denied',
          createdAt: '2026-04-01T08:00:00.000Z'
        }
      ],
      systemSettings: [
        {
          id: 'org_timezone',
          organizationId: 'LHSE',
          key: 'org_timezone',
          value: 'Asia/Vientiane',
          status: 'ACTIVE',
          updatedAt: '2026-04-01T08:00:00.000Z',
          updatedBy: 'uid-super-1'
        }
      ],
      userAccessLogs: [
        {
          id: 'sess-1',
          organizationId: 'LHSE',
          departmentId: 'BOD',
          actorUid: 'uid-super-1',
          actorEmail: 'admin@lhse.la',
          displayName: 'LHSE Super Admin',
          roleTemplate: 'SUPER_ADMIN',
          eventType: 'LOGIN',
          status: 'ACTIVE',
          browser: 'Google Chrome',
          platform: 'Windows',
          deviceType: 'DESKTOP',
          language: 'lo',
          loginAt: '2026-04-01T08:00:00.000Z',
          createdAt: '2026-04-01T08:00:00.000Z',
          createdBy: 'uid-super-1'
        }
      ]
    };

    const catalog = buildModuleHubCatalog(input);
    const userAccess = catalog.find((m) => m.id === 'user-access');
    const securitySys = catalog.find((m) => m.id === 'security-system');
    const sysSettings = catalog.find((m) => m.id === 'system-settings');

    expect(userAccess).toBeDefined();
    expect(userAccess?.totalCount).toBe(1);
    expect(securitySys).toBeDefined();
    expect(securitySys?.totalCount).toBe(1);
    expect(sysSettings).toBeDefined();
    expect(sysSettings?.totalCount).toBe(1);
  });

  it('keeps user_access_logs silent for local write chimes and translates Lao labels cleanly', () => {
    expect(SILENT_INTERNAL_COLLECTIONS.has('user_access_logs')).toBe(true);
    expect(translateModuleId('user-access', 'lo')).toContain('ຕິດຕາມຜູ້ເຂົ້າໃຊ້ລະບົບ');
    expect(translateModuleId('security-system', 'lo')).toContain('Security System');
    expect(translateModuleId('system-settings', 'lo')).toContain('ຕັ້ງຄ່າລະບົບ');
    expect(translateStatus('REVOKED', 'lo')).toBe('ຍົກເລີກເຊສຊັນແລ້ວ');
    expect(translateStatus('ENFORCED', 'lo')).toBe('ບັງຄັບໃຊ້');
  });

  it('enforces strict Firestore rules for user_access_logs and system_settings', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');

    expect(rules).toContain('function isValidUserAccessLog(data)');
    expect(rules).toContain('function isValidSystemSetting(data)');
    expect(rules).toContain('match /user_access_logs/{logId}');
    expect(rules).toContain("existing().status == 'ACTIVE'");
    expect(rules).toContain("incoming().status == 'REVOKED'");
    expect(rules).toMatch(/match \/user_access_logs\/\{logId\}[\s\S]*?allow delete:\s*if false;/);
  });
});
