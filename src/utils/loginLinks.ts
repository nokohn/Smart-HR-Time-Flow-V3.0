import { isValidReferenceEmail, normalizeLaoPhone } from './employeeCredentials';

export type LoginTestMethod = 'google' | 'employee_email' | 'contract_phone';

export interface ParsedLoginLinkState {
  isLoginRoute: boolean;
  isTestMode: boolean;
  method: LoginTestMethod;
  prefillEmail: string;
  prefillPhone: string;
}

const VALID_METHODS: ReadonlySet<string> = new Set(['google', 'employee_email', 'contract_phone']);

export function parseLoginLinkFromLocation(loc?: { pathname?: string; search?: string }): ParsedLoginLinkState {
  const pathname = (loc?.pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')).toLowerCase();
  const search = loc?.search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const params = new URLSearchParams(search);

  const isLoginRoute = pathname === '/login' || pathname === '/login/';
  const loginParam = (params.get('login') || '').trim().toLowerCase();
  const isTestMode = isLoginRoute || loginParam === 'test' || loginParam === '1' || loginParam === 'true';

  const rawMethod = (params.get('method') || '').trim().toLowerCase();
  const method: LoginTestMethod = VALID_METHODS.has(rawMethod) ? (rawMethod as LoginTestMethod) : 'google';

  const rawEmail = (params.get('email') || '').trim().toLowerCase();
  const prefillEmail = rawEmail && isValidReferenceEmail(rawEmail) ? rawEmail : '';

  const rawPhone = (params.get('phone') || '').trim();
  const normalizedPhone = rawPhone ? normalizeLaoPhone(rawPhone) : '';
  const prefillPhone = normalizedPhone || '';

  return {
    isLoginRoute,
    isTestMode,
    method,
    prefillEmail,
    prefillPhone
  };
}

export function buildLoginTestUrl(options: {
  origin?: string;
  method: LoginTestMethod;
  email?: string;
  phone?: string;
}): string {
  const baseOrigin = (options.origin ?? (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('login', 'test');
  params.set('method', options.method);

  if (options.method === 'employee_email' && options.email) {
    const cleanEmail = options.email.trim().toLowerCase();
    if (isValidReferenceEmail(cleanEmail)) {
      params.set('email', cleanEmail);
    }
  } else if (options.method === 'contract_phone' && options.phone) {
    const normalized = normalizeLaoPhone(options.phone.trim());
    if (normalized) {
      params.set('phone', normalized);
    }
  }

  return `${baseOrigin}/login?${params.toString()}`;
}
