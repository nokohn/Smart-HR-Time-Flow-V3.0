import React from 'react';
import { createNotification } from '../services/firestoreService';
import {
  buildMilestoneAlertIdempotencyKey,
  buildMilestoneAlertNotificationCopy,
  buildMilestoneNotificationDocId,
  findApproachingMonthlyKpiMilestones,
  resolveKpiMilestoneAlertConfig
} from '../utils/kpiMilestoneAlerts';
import type {
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  NotificationRecord,
  SystemSettingRecord,
  UserProfile
} from '../types/enterprise';

const MAX_AUTO_ALERTS_PER_PASS = 5;
const SENT_CACHE_PREFIX = 'lhse_kpi_ms_alert_sent_v1:';
const MAX_CACHED_KEYS = 120;

function readSentCache(uid: string): Set<string> {
  if (typeof window === 'undefined' || !uid) return new Set();
  try {
    const raw = window.localStorage.getItem(`${SENT_CACHE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeSentCache(uid: string, keys: Set<string>): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const trimmed = Array.from(keys).slice(-MAX_CACHED_KEYS);
    window.localStorage.setItem(`${SENT_CACHE_PREFIX}${uid}`, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export interface UseKpiMilestoneDeadlineMonitorParams {
  profile: UserProfile | null;
  employeeKpiTargets: EmployeeKpiTargetRecord[];
  employees: EmployeeRecord[];
  notifications: NotificationRecord[];
  systemSettings: SystemSettingRecord[];
  suspended?: boolean;
}

/**
 * Automatically creates idempotent Firestore in-app notifications when an
 * employee's monthly KPI target milestone deadline is approaching, due today,
 * or overdue. Runs strictly for active, non-auditor sessions and caps writes
 * per pass for Firestore quota efficiency.
 */
export function useKpiMilestoneDeadlineMonitor({
  profile,
  employeeKpiTargets,
  employees,
  notifications,
  systemSettings,
  suspended = false
}: UseKpiMilestoneDeadlineMonitorParams): void {
  const attemptedDocIdsRef = React.useRef<Set<string>>(new Set());
  const runningRef = React.useRef(false);

  React.useEffect(() => {
    attemptedDocIdsRef.current.clear();
  }, [profile?.uid]);

  React.useEffect(() => {
    if (suspended || !profile || profile.status !== 'ACTIVE') return;
    if (profile.departmentId === 'UNASSIGNED') return;
    if (profile.roleTemplate === 'AUDITOR') return;
    if (employeeKpiTargets.length === 0) return;

    const config = resolveKpiMilestoneAlertConfig(systemSettings);
    if (!config.enabled) return;

    const isManager = ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
    const departmentFilter =
      profile.roleTemplate === 'DEPARTMENT_ADMIN' ? profile.departmentId : 'ALL';

    const allAlerts = findApproachingMonthlyKpiMilestones({
      targetPlans: employeeKpiTargets,
      employees,
      leadDays: config.leadDays,
      departmentFilter
    });

    const relevantAlerts = isManager
      ? allAlerts
      : allAlerts.filter((alert) => alert.linkedUserId === profile.uid);

    if (relevantAlerts.length === 0) return;

    const existingDocIds = new Set<string>();
    const existingKeys = new Set<string>();
    notifications.forEach((n) => {
      if (n.id) existingDocIds.add(n.id);
      if (n.idempotencyKey) existingKeys.add(n.idempotencyKey);
    });

    const cachedDocIds = readSentCache(profile.uid);

    const pending = relevantAlerts
      .map((alert) => {
        const idempotencyKey = buildMilestoneAlertIdempotencyKey(alert, profile.uid);
        const docId = buildMilestoneNotificationDocId(idempotencyKey);
        return { alert, idempotencyKey, docId };
      })
      .filter(
        ({ idempotencyKey, docId }) =>
          !existingDocIds.has(docId) &&
          !existingKeys.has(idempotencyKey) &&
          !cachedDocIds.has(docId) &&
          !attemptedDocIdsRef.current.has(docId)
      )
      .slice(0, MAX_AUTO_ALERTS_PER_PASS);

    if (pending.length === 0 || runningRef.current) return;

    let cancelled = false;
    runningRef.current = true;

    const timer = window.setTimeout(async () => {
      try {
        for (const item of pending) {
          if (cancelled) break;
          attemptedDocIdsRef.current.add(item.docId);
          cachedDocIds.add(item.docId);

          const isSelf = item.alert.linkedUserId === profile.uid;
          const copy = buildMilestoneAlertNotificationCopy(item.alert, isSelf);
          const targetRoute = isSelf && !isManager ? 'portal' : 'hrm:kpi';

          try {
            await createNotification(
              profile,
              profile.uid,
              item.alert.departmentId || profile.departmentId,
              'KPI_MILESTONE_DEADLINE',
              copy.titleLo,
              copy.titleEn,
              targetRoute,
              item.idempotencyKey
            );
          } catch {
            // Non-blocking: if the deterministic notification already exists on server or client is offline, skip quietly
          }
        }
        writeSentCache(profile.uid, cachedDocIds);
      } finally {
        runningRef.current = false;
      }
    }, 3200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      runningRef.current = false;
    };
  }, [profile, employeeKpiTargets, employees, notifications, systemSettings, suspended]);
}
