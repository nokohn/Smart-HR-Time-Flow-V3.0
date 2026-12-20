import React from 'react';

const STORAGE_KEY = 'lhse_biometric_auto_sync_enabled';

export interface DeviceRuntimeAutoSyncState {
  syncing: boolean;
  lastAttemptMs?: number;
  lastOutcome?: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  lastCommitted?: number;
  lastError?: string;
  consecutiveFailures: number;
  cooldownUntilMs?: number;
}

export interface BiometricAutoSyncStoreSnapshot {
  enabled: boolean;
  runningNow: boolean;
  lastCycleAt: string | null;
  lastCycleSummary: string | null;
  totalAutoCycles: number;
  totalAutoCommitted: number;
  byDevice: Record<string, DeviceRuntimeAutoSyncState>;
}

function loadInitialEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

let state: BiometricAutoSyncStoreSnapshot = {
  enabled: loadInitialEnabled(),
  runningNow: false,
  lastCycleAt: null,
  lastCycleSummary: null,
  totalAutoCycles: 0,
  totalAutoCommitted: 0,
  byDevice: {}
};

const listeners = new Set<() => void>();
let triggerImmediateHandler: (() => Promise<void>) | null = null;

function emit() {
  listeners.forEach((fn) => fn());
}

export function getBiometricAutoSyncSnapshot(): BiometricAutoSyncStoreSnapshot {
  return state;
}

export function subscribeBiometricAutoSyncStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setBiometricAutoSyncEnabled(enabled: boolean): void {
  state = { ...state, enabled };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage quota errors
    }
  }
  emit();
}

export function updateBiometricAutoSyncState(
  updater: (prev: BiometricAutoSyncStoreSnapshot) => BiometricAutoSyncStoreSnapshot
): void {
  state = updater(state);
  emit();
}

export function registerAutoSyncTriggerHandler(handler: (() => Promise<void>) | null): void {
  triggerImmediateHandler = handler;
}

export async function triggerImmediateAutoSyncCycle(): Promise<void> {
  if (triggerImmediateHandler) {
    await triggerImmediateHandler();
  }
}

export function useBiometricAutoSyncState(): BiometricAutoSyncStoreSnapshot {
  return React.useSyncExternalStore(
    subscribeBiometricAutoSyncStore,
    getBiometricAutoSyncSnapshot,
    getBiometricAutoSyncSnapshot
  );
}
