/**
 * Single source of truth for the Smart-HR-Time Flow release version in the frontend bundle.
 * Synchronized with package.json and server/config/env.ts (APP_VERSION).
 */
export const APP_VERSION = '3.3.0' as const;
export const APP_VERSION_LABEL = `V${APP_VERSION}` as const;
