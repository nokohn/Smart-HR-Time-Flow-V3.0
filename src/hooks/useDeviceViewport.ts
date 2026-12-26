import React from 'react';

export type DeviceClass = 'smartphone' | 'tablet' | 'notebook' | 'desktop';
export type DisplayLayoutMode = 'auto' | DeviceClass;

export interface DeviceViewportSpec {
  width: number;
  height: number;
  detectedDevice: DeviceClass;
  layoutMode: DisplayLayoutMode;
  effectiveDevice: DeviceClass;
  isTouchPointer: boolean;
  isPreviewOverride: boolean;
}

const STORAGE_KEY = 'lhse_display_layout_mode_v1';

export const DEVICE_BREAKPOINTS = {
  smartphoneMax: 639,
  tabletMax: 1023,
  notebookMax: 1365
} as const;

export const PREVIEW_FRAME_WIDTHS: Record<DeviceClass, number | null> = {
  smartphone: 412,
  tablet: 820,
  notebook: 1200,
  desktop: null
};

export function classifyDeviceWidth(width: number): DeviceClass {
  if (!Number.isFinite(width) || width <= DEVICE_BREAKPOINTS.smartphoneMax) {
    return 'smartphone';
  }
  if (width <= DEVICE_BREAKPOINTS.tabletMax) {
    return 'tablet';
  }
  if (width <= DEVICE_BREAKPOINTS.notebookMax) {
    return 'notebook';
  }
  return 'desktop';
}

export function readStoredDisplayLayoutMode(): DisplayLayoutMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (
      raw === 'auto' ||
      raw === 'smartphone' ||
      raw === 'tablet' ||
      raw === 'notebook' ||
      raw === 'desktop'
    ) {
      return raw;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return 'auto';
}

export function saveDisplayLayoutMode(mode: DisplayLayoutMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore restricted storage environments
  }
}

export function resolveEffectiveDevice(
  detectedDevice: DeviceClass,
  layoutMode: DisplayLayoutMode
): DeviceClass {
  return layoutMode === 'auto' ? detectedDevice : layoutMode;
}

export function useDeviceViewport(): DeviceViewportSpec & {
  setLayoutMode: (mode: DisplayLayoutMode) => void;
} {
  const [size, setSize] = React.useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900
  }));

  const [isTouchPointer, setIsTouchPointer] = React.useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });

  const [layoutMode, setLayoutModeState] = React.useState<DisplayLayoutMode>(() =>
    readStoredDisplayLayoutMode()
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    let frameId = 0;

    const handleResize = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        setSize({ width: window.innerWidth, height: window.innerHeight });
      });
    };

    const pointerMq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    const handlePointerChange = (e: MediaQueryListEvent) => setIsTouchPointer(e.matches);

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    pointerMq?.addEventListener?.('change', handlePointerChange);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      pointerMq?.removeEventListener?.('change', handlePointerChange);
    };
  }, []);

  const setLayoutMode = React.useCallback((next: DisplayLayoutMode) => {
    setLayoutModeState(next);
    saveDisplayLayoutMode(next);
  }, []);

  const detectedDevice = React.useMemo(() => classifyDeviceWidth(size.width), [size.width]);
  const effectiveDevice = React.useMemo(
    () => resolveEffectiveDevice(detectedDevice, layoutMode),
    [detectedDevice, layoutMode]
  );

  return {
    width: size.width,
    height: size.height,
    detectedDevice,
    layoutMode,
    effectiveDevice,
    isTouchPointer,
    isPreviewOverride: layoutMode !== 'auto',
    setLayoutMode
  };
}
