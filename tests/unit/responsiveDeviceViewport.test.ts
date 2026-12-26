import { describe, expect, it } from 'vitest';
import {
  classifyDeviceWidth,
  PREVIEW_FRAME_WIDTHS,
  resolveEffectiveDevice
} from '../../src/hooks/useDeviceViewport.ts';
import { resolveMobileBottomTabs } from '../../src/layouts/MobileBottomNav.tsx';

describe('Multi-Device Responsive Viewport Classification & Mobile Navigation', () => {
  it('classifies smartphone, tablet, notebook, and desktop PC viewport widths accurately', () => {
    // Smartphone (< 640px)
    expect(classifyDeviceWidth(320)).toBe('smartphone');
    expect(classifyDeviceWidth(360)).toBe('smartphone');
    expect(classifyDeviceWidth(390)).toBe('smartphone');
    expect(classifyDeviceWidth(430)).toBe('smartphone');
    expect(classifyDeviceWidth(639)).toBe('smartphone');

    // Tablet (640px - 1023px)
    expect(classifyDeviceWidth(640)).toBe('tablet');
    expect(classifyDeviceWidth(768)).toBe('tablet');
    expect(classifyDeviceWidth(820)).toBe('tablet');
    expect(classifyDeviceWidth(1023)).toBe('tablet');

    // Notebook (1024px - 1365px)
    expect(classifyDeviceWidth(1024)).toBe('notebook');
    expect(classifyDeviceWidth(1280)).toBe('notebook');
    expect(classifyDeviceWidth(1365)).toBe('notebook');

    // Desktop PC (>= 1366px)
    expect(classifyDeviceWidth(1366)).toBe('desktop');
    expect(classifyDeviceWidth(1440)).toBe('desktop');
    expect(classifyDeviceWidth(1920)).toBe('desktop');
    expect(classifyDeviceWidth(2560)).toBe('desktop');

    // Edge cases
    expect(classifyDeviceWidth(Number.NaN)).toBe('smartphone');
    expect(classifyDeviceWidth(0)).toBe('smartphone');
  });

  it('resolves effective device layout in Auto and explicit override modes', () => {
    expect(resolveEffectiveDevice('desktop', 'auto')).toBe('desktop');
    expect(resolveEffectiveDevice('smartphone', 'auto')).toBe('smartphone');
    expect(resolveEffectiveDevice('desktop', 'smartphone')).toBe('smartphone');
    expect(resolveEffectiveDevice('desktop', 'tablet')).toBe('tablet');
    expect(resolveEffectiveDevice('desktop', 'notebook')).toBe('notebook');
    expect(resolveEffectiveDevice('smartphone', 'desktop')).toBe('desktop');

    expect(PREVIEW_FRAME_WIDTHS.smartphone).toBe(412);
    expect(PREVIEW_FRAME_WIDTHS.tablet).toBe(820);
    expect(PREVIEW_FRAME_WIDTHS.notebook).toBe(1200);
    expect(PREVIEW_FRAME_WIDTHS.desktop).toBeNull();
  });

  it('builds role-authorized smartphone bottom navigation tabs without duplicates and max 4 module tabs', () => {
    const adminTabs = resolveMobileBottomTabs([
      'hub',
      'dashboard',
      'hrm',
      'approvals',
      'reports',
      'portal'
    ]);
    expect(adminTabs).toEqual(['hub', 'hrm', 'approvals', 'dashboard']);
    expect(adminTabs.length).toBeLessThanOrEqual(4);

    const employeeTabs = resolveMobileBottomTabs(['personal-profile', 'portal']);
    expect(employeeTabs).toEqual(['hub', 'personal-profile', 'portal']);
    expect(new Set(employeeTabs).size).toBe(employeeTabs.length);

    const minimalTabs = resolveMobileBottomTabs([]);
    expect(minimalTabs).toEqual(['hub']);
  });
});
