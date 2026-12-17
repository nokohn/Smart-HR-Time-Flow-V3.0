import type { LanguageCode, OrganizationalUnit, RoleTemplate, UserProfile } from '../types/enterprise';
import { formatDepartmentCode } from '../services/firestoreService';

export const CROSS_DEPARTMENT_ROLES: ReadonlyArray<RoleTemplate> = [
  'SUPER_ADMIN',
  'HR_ADMIN',
  'EXECUTIVE_USER',
  'AUDITOR'
];

export interface AuthorizedDepartmentScope {
  isCrossDepartment: boolean;
  canSelectAll: boolean;
  canSwitchContext: boolean;
  units: OrganizationalUnit[];
}

export interface DepartmentTriggerSummary {
  isFiltered: boolean;
  shortCode: string;
  label: string;
  fullLabel: string;
}

/**
 * Normalizes a department identifier so legacy aliases (e.g. BIZ-PLAN -> B-PLAN)
 * compare identically across Firestore collections and header filter state.
 */
export function normalizeDepartmentKey(departmentId?: string | null): string {
  if (!departmentId) return '';
  const trimmed = departmentId.trim();
  if (!trimmed || trimmed.toUpperCase() === 'ALL') return 'ALL';
  return formatDepartmentCode(trimmed).toUpperCase();
}

/**
 * Checks whether a record's departmentId belongs to the currently selected
 * department context. Always returns true when selectedDepartment is 'ALL' or empty.
 */
export function matchesDepartmentScope(
  recordDepartmentId: string | undefined | null,
  selectedDepartment?: string | null
): boolean {
  if (!selectedDepartment || selectedDepartment === 'ALL') return true;
  if (!recordDepartmentId) return false;
  if (recordDepartmentId === selectedDepartment) return true;
  return normalizeDepartmentKey(recordDepartmentId) === normalizeDepartmentKey(selectedDepartment);
}

/**
 * Filters any array of department-tagged records by the active department scope.
 */
export function filterRecordsByDepartment<T extends { departmentId?: string }>(
  records: ReadonlyArray<T>,
  selectedDepartment?: string | null
): T[] {
  if (!selectedDepartment || selectedDepartment === 'ALL') return [...records];
  return records.filter((item) => matchesDepartmentScope(item.departmentId, selectedDepartment));
}

/**
 * Computes which organizational units the signed-in user is authorized to switch between.
 */
export function resolveAuthorizedDepartments(
  profile: Pick<UserProfile, 'roleTemplate' | 'departmentId' | 'departmentScopes'>,
  units: ReadonlyArray<OrganizationalUnit>
): AuthorizedDepartmentScope {
  const isCrossDepartment = CROSS_DEPARTMENT_ROLES.includes(profile.roleTemplate);
  const allowedKeys = new Set<string>(
    [profile.departmentId, ...(profile.departmentScopes || [])]
      .filter(Boolean)
      .map((id) => normalizeDepartmentKey(id))
  );

  const scopedUnits = isCrossDepartment
    ? [...units]
    : units.filter((u) => allowedKeys.has(normalizeDepartmentKey(u.departmentId)));

  // Sort Executive Management (BOD) first, then departments alphabetically by code
  scopedUnits.sort((a, b) => {
    if (a.unitType !== b.unitType) {
      return a.unitType === 'EXECUTIVE_MANAGEMENT' ? -1 : 1;
    }
    return a.code.localeCompare(b.code);
  });

  return {
    isCrossDepartment,
    canSelectAll: isCrossDepartment,
    canSwitchContext: isCrossDepartment || scopedUnits.length > 1,
    units: scopedUnits
  };
}

/**
 * Filters authorized department options by code, Lao name, English name, or raw departmentId.
 */
export function filterDepartmentOptions(
  units: ReadonlyArray<OrganizationalUnit>,
  query: string
): OrganizationalUnit[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...units];
  return units.filter((u) => {
    const code = u.code.toLowerCase();
    const deptId = u.departmentId.toLowerCase();
    const nameLo = u.nameLo.toLowerCase();
    const nameEn = u.nameEn.toLowerCase();
    return (
      code.includes(trimmed) ||
      deptId.includes(trimmed) ||
      nameLo.includes(trimmed) ||
      nameEn.includes(trimmed)
    );
  });
}

/**
 * Builds concise trigger labels for the top navigation department dropdown.
 */
export function formatSelectedDepartmentTrigger(
  selectedDepartment: string,
  units: ReadonlyArray<OrganizationalUnit>,
  lang: LanguageCode
): DepartmentTriggerSummary {
  if (!selectedDepartment || selectedDepartment === 'ALL') {
    return {
      isFiltered: false,
      shortCode: lang === 'lo' ? 'ທຸກພະແນກ' : 'All Depts',
      label: lang === 'lo' ? 'ທຸກພະແນກໃນຂອບເຂດສິດ' : 'All Authorized Departments',
      fullLabel: lang === 'lo' ? 'ທຸກພະແນກໃນຂອບເຂດສິດ' : 'All Authorized Departments'
    };
  }

  const matched = units.find((u) => matchesDepartmentScope(u.departmentId, selectedDepartment));
  if (!matched) {
    const code = formatDepartmentCode(selectedDepartment);
    return {
      isFiltered: true,
      shortCode: code,
      label: code,
      fullLabel: code
    };
  }

  const localizedName = lang === 'lo' ? matched.nameLo : matched.nameEn;
  return {
    isFiltered: true,
    shortCode: matched.code,
    label: localizedName,
    fullLabel: `${matched.code} · ${localizedName}`
  };
}

/**
 * Aggregates active employee headcounts keyed by normalized department code.
 */
export function computeDepartmentHeadcounts(
  employees: ReadonlyArray<{ departmentId?: string; employmentStatus?: string }>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const emp of employees) {
    if (emp.employmentStatus === 'TERMINATED' || emp.employmentStatus === 'RESIGNED') continue;
    const key = normalizeDepartmentKey(emp.departmentId);
    if (!key || key === 'ALL') continue;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}
