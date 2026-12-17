import type { MainModuleId, PermissionAction, RoleTemplate } from './enterprise';

export const ROLE_MODULE_MATRIX: Record<RoleTemplate, MainModuleId[]> = {
  SUPER_ADMIN: [
    'hub',
    'dashboard',
    'hrm',
    'documents',
    'procurement',
    'contracts',
    'assets',
    'fleet',
    'imports',
    'reports',
    'admin',
    'audit',
    'user-access',
    'security-system',
    'system-settings',
    'approvals',
    'portal'
  ],
  HR_ADMIN: ['hub', 'dashboard', 'hrm', 'documents', 'imports', 'reports', 'audit', 'user-access', 'approvals', 'portal'],
  DEPARTMENT_ADMIN: [
    'hub',
    'dashboard',
    'hrm',
    'documents',
    'procurement',
    'contracts',
    'assets',
    'fleet',
    'reports',
    'approvals',
    'portal'
  ],
  PAYROLL_ADMIN: ['hub', 'dashboard', 'hrm', 'reports', 'approvals', 'portal'],
  DOCUMENT_ADMIN: ['hub', 'dashboard', 'documents', 'reports', 'approvals', 'portal'],
  PROCUREMENT_ADMIN: ['hub', 'dashboard', 'procurement', 'contracts', 'assets', 'reports', 'approvals', 'portal'],
  CONTRACT_ADMIN: ['hub', 'dashboard', 'contracts', 'procurement', 'reports', 'approvals', 'portal'],
  ASSET_ADMIN: ['hub', 'dashboard', 'assets', 'fleet', 'procurement', 'reports', 'approvals', 'portal'],
  FLEET_ADMIN: ['hub', 'dashboard', 'fleet', 'assets', 'hrm', 'reports', 'approvals', 'portal'],
  FINANCE_REVIEWER: ['hub', 'dashboard', 'hrm', 'procurement', 'contracts', 'reports', 'approvals', 'portal'],
  EXECUTIVE_USER: [
    'hub',
    'dashboard',
    'hrm',
    'documents',
    'procurement',
    'contracts',
    'assets',
    'fleet',
    'reports',
    'approvals',
    'portal'
  ],
  AUDITOR: ['hub', 'dashboard', 'hrm', 'documents', 'procurement', 'contracts', 'assets', 'fleet', 'imports', 'reports', 'admin', 'audit', 'user-access', 'security-system', 'portal'],
  EMPLOYEE_USER: ['hub', 'dashboard', 'hrm', 'documents', 'portal', 'approvals']
};

export const ROLE_ACTION_MATRIX: Record<RoleTemplate, PermissionAction[]> = {
  SUPER_ADMIN: [
    'VIEW',
    'CREATE',
    'UPDATE',
    'ARCHIVE',
    'SUBMIT',
    'REVIEW',
    'APPROVE',
    'REJECT',
    'EXPORT',
    'DOWNLOAD',
    'MANAGE',
    'VIEW_SENSITIVE'
  ],
  HR_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'DOWNLOAD', 'VIEW_SENSITIVE'],
  DEPARTMENT_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'DOWNLOAD'],
  PAYROLL_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'SUBMIT', 'REVIEW', 'APPROVE', 'EXPORT', 'DOWNLOAD', 'VIEW_SENSITIVE'],
  DOCUMENT_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'DOWNLOAD'],
  PROCUREMENT_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'DOWNLOAD'],
  CONTRACT_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'DOWNLOAD'],
  ASSET_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT', 'REVIEW', 'APPROVE', 'EXPORT', 'DOWNLOAD'],
  FLEET_ADMIN: ['VIEW', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'DOWNLOAD'],
  FINANCE_REVIEWER: ['VIEW', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT', 'VIEW_SENSITIVE'],
  EXECUTIVE_USER: ['VIEW', 'REVIEW', 'APPROVE', 'REJECT', 'EXPORT'],
  AUDITOR: ['VIEW', 'EXPORT'],
  EMPLOYEE_USER: ['VIEW', 'CREATE', 'SUBMIT', 'DOWNLOAD']
};
