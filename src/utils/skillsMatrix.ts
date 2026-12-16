import type {
  EmployeeRecord,
  EmployeeSkillRecord,
  LanguageCode,
  SkillCategory,
  TrainingEnrollmentRecord
} from '../types/enterprise';

export type CertificationHealthStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_EXPIRY';

export type CertFilterMode = 'ALL' | 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'GAP';

export interface CertificationEvaluation {
  health: CertificationHealthStatus;
  daysRemaining: number | null;
}

export interface UnifiedCertificationItem {
  id: string;
  source: 'SKILL' | 'TRAINING';
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: string;
  title: string;
  category: SkillCategory | 'TRAINING';
  certificateNumber: string;
  issuedDate: string;
  expiryDate: string;
  health: CertificationHealthStatus;
  daysRemaining: number | null;
  verified: boolean;
  skillRecord?: EmployeeSkillRecord;
}

export interface SkillColumnMeta {
  skillKey: string;
  skillName: string;
  category: SkillCategory;
  assignedCount: number;
  certifiedCount: number;
  avgLevel: number;
  gapCount: number;
}

export interface EmployeeSkillMatrixCell {
  skillRecord: EmployeeSkillRecord;
  meetsTarget: boolean;
  gapDelta: number;
  certHealth: CertificationHealthStatus | null;
}

export interface EmployeeSkillsMatrixRow {
  employee: EmployeeRecord;
  cells: Record<string, EmployeeSkillMatrixCell | undefined>;
  skillCount: number;
  avgProficiency: number | null;
  certCount: number;
  expiringCount: number;
  expiredCount: number;
  gapCount: number;
}

export interface SkillsMatrixResult {
  skillColumns: SkillColumnMeta[];
  rows: EmployeeSkillsMatrixRow[];
  certifications: UnifiedCertificationItem[];
  suggestedSkillNames: string[];
  summary: {
    mappedEmployeesCount: number;
    totalEmployeesCount: number;
    uniqueSkillsCount: number;
    totalSkillAssignments: number;
    avgProficiency: number | null;
    activeCertsCount: number;
    expiringSoonCertsCount: number;
    expiredCertsCount: number;
    skillGapCount: number;
  };
}

export const SKILL_CATEGORIES: SkillCategory[] = [
  'TECHNICAL',
  'FINANCE_AUDIT',
  'LEADERSHIP',
  'SAFETY_COMPLIANCE',
  'LANGUAGE_IT',
  'OPERATIONS'
];

export function getSkillCategoryLabel(category: SkillCategory | 'TRAINING', lang: LanguageCode): string {
  switch (category) {
    case 'TECHNICAL':
      return lang === 'lo' ? 'ວິຊາການ / ວິສະວະກຳ' : 'Technical';
    case 'FINANCE_AUDIT':
      return lang === 'lo' ? 'ການເງິນ & ກວດສອບ' : 'Finance & Audit';
    case 'LEADERSHIP':
      return lang === 'lo' ? 'ການບໍລິຫານ & ນຳພາ' : 'Leadership';
    case 'SAFETY_COMPLIANCE':
      return lang === 'lo' ? 'ຄວາມປອດໄພ & ກົດລະບຽບ' : 'Safety & Compliance';
    case 'LANGUAGE_IT':
      return lang === 'lo' ? 'ພາສາ & ໄອທີ' : 'Language & IT';
    case 'OPERATIONS':
      return lang === 'lo' ? 'ປະຕິບັດງານ & ໂລຈິສຕິກ' : 'Operations';
    default:
      return lang === 'lo' ? 'ຫຼັກສູດຝຶກອົບຮົມ' : 'Training Cert';
  }
}

export function getProficiencyLabel(level: number, lang: LanguageCode): string {
  switch (level) {
    case 1:
      return lang === 'lo' ? '1 · ພື້ນຖານ' : '1 · Basic';
    case 2:
      return lang === 'lo' ? '2 · ປະຕິບັດໄດ້' : '2 · Working';
    case 3:
      return lang === 'lo' ? '3 · ຊຳນານ' : '3 · Proficient';
    case 4:
      return lang === 'lo' ? '4 · ຊ່ຽວຊານ' : '4 · Expert';
    default:
      return `${level}`;
  }
}

export function getCurrentVientianeIsoDate(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function parseIsoDayUtc(iso?: string): number | null {
  if (!iso) return null;
  const clean = iso.trim().slice(0, 10);
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const yr = Number(match[1]);
  const mo = Number(match[2]);
  const dy = Number(match[3]);
  const ts = Date.UTC(yr, mo - 1, dy);
  return Number.isFinite(ts) ? ts : null;
}

export function evaluateCertificationStatus(
  expiryDate?: string,
  todayIso: string = getCurrentVientianeIsoDate()
): CertificationEvaluation {
  const expiryTs = parseIsoDayUtc(expiryDate);
  const todayTs = parseIsoDayUtc(todayIso);
  if (expiryTs === null || todayTs === null) {
    return { health: 'NO_EXPIRY', daysRemaining: null };
  }
  const daysRemaining = Math.round((expiryTs - todayTs) / 86_400_000);
  if (daysRemaining < 0) {
    return { health: 'EXPIRED', daysRemaining };
  }
  if (daysRemaining <= 60) {
    return { health: 'EXPIRING_SOON', daysRemaining };
  }
  return { health: 'VALID', daysRemaining };
}

export function buildSkillsMatrixData(params: {
  employees: EmployeeRecord[];
  skills: EmployeeSkillRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  categoryFilter?: SkillCategory | 'ALL';
  certFilter?: CertFilterMode;
  search?: string;
  todayIso?: string;
}): SkillsMatrixResult {
  const {
    employees,
    skills,
    trainingEnrollments,
    categoryFilter = 'ALL',
    certFilter = 'ALL',
    search = '',
    todayIso = getCurrentVientianeIsoDate()
  } = params;

  const q = search.trim().toLowerCase();
  const scopedEmpIds = new Set(employees.map((e) => e.id));
  const empById = new Map(employees.map((e) => [e.id, e]));

  const activeSkills = skills.filter(
    (s) => s.status !== 'ARCHIVED' && scopedEmpIds.has(s.employeeId)
  );

  // Collect all known skill names for quick datalist suggestions
  const suggestedSkillNames = Array.from(
    new Set(activeSkills.map((s) => s.skillName.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  // Filter skills by category + search + cert/gap filter
  const filteredSkills = activeSkills.filter((s) => {
    if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
    if (certFilter === 'GAP') {
      const tgt = s.targetLevel ?? 3;
      if (s.proficiencyLevel >= tgt) return false;
    } else if (certFilter !== 'ALL') {
      if (!s.certified) return false;
      const evalRes = evaluateCertificationStatus(s.expiryDate, todayIso);
      if (certFilter === 'VALID' && evalRes.health !== 'VALID' && evalRes.health !== 'NO_EXPIRY') {
        return false;
      }
      if (certFilter === 'EXPIRING_SOON' && evalRes.health !== 'EXPIRING_SOON') {
        return false;
      }
      if (certFilter === 'EXPIRED' && evalRes.health !== 'EXPIRED') {
        return false;
      }
    }
    if (q) {
      const emp = empById.get(s.employeeId);
      const hit =
        s.skillName.toLowerCase().includes(q) ||
        (s.certificationName || '').toLowerCase().includes(q) ||
        (s.certificateNumber || '').toLowerCase().includes(q) ||
        (emp?.fullNameLo || '').toLowerCase().includes(q) ||
        (emp?.fullNameEn || '').toLowerCase().includes(q) ||
        (emp?.employeeCode || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  // Build unique skill columns keyed by normalized lowercase skill name
  const colAcc = new Map<
    string,
    {
      skillName: string;
      category: SkillCategory;
      assignedCount: number;
      certifiedCount: number;
      levelSum: number;
      gapCount: number;
    }
  >();

  for (const s of filteredSkills) {
    const key = s.skillName.trim().toLowerCase();
    if (!key) continue;
    const cur = colAcc.get(key) || {
      skillName: s.skillName.trim(),
      category: s.category,
      assignedCount: 0,
      certifiedCount: 0,
      levelSum: 0,
      gapCount: 0
    };
    cur.assignedCount += 1;
    cur.levelSum += s.proficiencyLevel;
    if (s.certified) cur.certifiedCount += 1;
    if (s.targetLevel && s.proficiencyLevel < s.targetLevel) cur.gapCount += 1;
    colAcc.set(key, cur);
  }

  const skillColumns: SkillColumnMeta[] = Array.from(colAcc.entries())
    .map(([skillKey, acc]) => ({
      skillKey,
      skillName: acc.skillName,
      category: acc.category,
      assignedCount: acc.assignedCount,
      certifiedCount: acc.certifiedCount,
      avgLevel: Math.round((acc.levelSum / acc.assignedCount) * 10) / 10,
      gapCount: acc.gapCount
    }))
    .sort((a, b) => b.assignedCount - a.assignedCount || a.skillName.localeCompare(b.skillName));

  // Index skills by employee
  const skillsByEmp = new Map<string, EmployeeSkillRecord[]>();
  for (const s of filteredSkills) {
    const arr = skillsByEmp.get(s.employeeId) || [];
    arr.push(s);
    skillsByEmp.set(s.employeeId, arr);
  }

  // Build unified certification list (from employee_skills + training_enrollments with certificates)
  const certItems: UnifiedCertificationItem[] = [];
  const seenCertNums = new Set<string>();

  for (const s of activeSkills) {
    if (!s.certified) continue;
    if (categoryFilter !== 'ALL' && s.category !== categoryFilter) continue;
    const emp = empById.get(s.employeeId);
    if (!emp) continue;
    const evalRes = evaluateCertificationStatus(s.expiryDate, todayIso);
    const certNum = (s.certificateNumber || '').trim();
    if (certNum) seenCertNums.add(`${s.employeeId}::${certNum.toLowerCase()}`);

    certItems.push({
      id: `skcert-${s.id}`,
      source: 'SKILL',
      employeeId: s.employeeId,
      employeeCode: emp.employeeCode,
      employeeName: emp.fullNameLo,
      departmentId: emp.departmentId,
      title: s.certificationName?.trim() || s.skillName,
      category: s.category,
      certificateNumber: certNum || '—',
      issuedDate: s.issuedDate || '',
      expiryDate: s.expiryDate || '',
      health: evalRes.health,
      daysRemaining: evalRes.daysRemaining,
      verified: Boolean(s.verifiedBy),
      skillRecord: s
    });
  }

  if (categoryFilter === 'ALL') {
    for (const tr of trainingEnrollments) {
      if (!scopedEmpIds.has(tr.employeeId)) continue;
      if (tr.status === 'CANCELLED') continue;
      const certNum = (tr.certificateNumber || '').trim();
      const expiry = (tr.certificateExpiry || '').trim();
      if (!certNum && !expiry) continue;
      if (certNum && seenCertNums.has(`${tr.employeeId}::${certNum.toLowerCase()}`)) continue;
      const emp = empById.get(tr.employeeId);
      if (!emp) continue;

      const evalRes = evaluateCertificationStatus(expiry, todayIso);
      certItems.push({
        id: `trcert-${tr.id}`,
        source: 'TRAINING',
        employeeId: tr.employeeId,
        employeeCode: emp.employeeCode,
        employeeName: emp.fullNameLo,
        departmentId: emp.departmentId,
        title: tr.courseTitleLo || tr.courseTitleEn,
        category: 'TRAINING',
        certificateNumber: certNum || '—',
        issuedDate: tr.completionDate || '',
        expiryDate: expiry,
        health: evalRes.health,
        daysRemaining: evalRes.daysRemaining,
        verified: tr.status === 'COMPLETED'
      });
    }
  }

  const filteredCertItems = certItems
    .filter((c) => {
      if (certFilter === 'VALID' && c.health !== 'VALID' && c.health !== 'NO_EXPIRY') return false;
      if (certFilter === 'EXPIRING_SOON' && c.health !== 'EXPIRING_SOON') return false;
      if (certFilter === 'EXPIRED' && c.health !== 'EXPIRED') return false;
      if (certFilter === 'GAP') return false;
      if (q) {
        const hit =
          c.title.toLowerCase().includes(q) ||
          c.certificateNumber.toLowerCase().includes(q) ||
          c.employeeName.toLowerCase().includes(q) ||
          c.employeeCode.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const order = { EXPIRED: 0, EXPIRING_SOON: 1, VALID: 2, NO_EXPIRY: 3 };
      const diff = order[a.health] - order[b.health];
      if (diff !== 0) return diff;
      return (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999);
    });

  // Build rows for employees matching search or filter
  const rows: EmployeeSkillsMatrixRow[] = [];
  for (const emp of employees) {
    const empSkills = skillsByEmp.get(emp.id) || [];
    const hasScopedFilter = categoryFilter !== 'ALL' || certFilter !== 'ALL' || Boolean(q);
    if (hasScopedFilter && empSkills.length === 0) {
      if (!q) continue;
      const empMatch =
        emp.fullNameLo.toLowerCase().includes(q) ||
        (emp.fullNameEn || '').toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q);
      if (!empMatch || categoryFilter !== 'ALL' || certFilter !== 'ALL') continue;
    }

    const cells: Record<string, EmployeeSkillMatrixCell | undefined> = {};
    let levelSum = 0;
    let certCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let gapCount = 0;

    for (const s of empSkills) {
      const key = s.skillName.trim().toLowerCase();
      const target = s.targetLevel ?? s.proficiencyLevel;
      const gapDelta = s.proficiencyLevel - target;
      const meetsTarget = gapDelta >= 0;
      const certHealth = s.certified
        ? evaluateCertificationStatus(s.expiryDate, todayIso).health
        : null;

      cells[key] = {
        skillRecord: s,
        meetsTarget,
        gapDelta,
        certHealth
      };

      levelSum += s.proficiencyLevel;
      if (s.certified) certCount += 1;
      if (certHealth === 'EXPIRING_SOON') expiringCount += 1;
      if (certHealth === 'EXPIRED') expiredCount += 1;
      if (s.targetLevel && s.proficiencyLevel < s.targetLevel) gapCount += 1;
    }

    rows.push({
      employee: emp,
      cells,
      skillCount: empSkills.length,
      avgProficiency:
        empSkills.length > 0 ? Math.round((levelSum / empSkills.length) * 10) / 10 : null,
      certCount,
      expiringCount,
      expiredCount,
      gapCount
    });
  }

  rows.sort(
    (a, b) =>
      b.skillCount - a.skillCount ||
      (b.avgProficiency ?? 0) - (a.avgProficiency ?? 0) ||
      a.employee.employeeCode.localeCompare(b.employee.employeeCode)
  );

  const allLevelSum = filteredSkills.reduce((s, r) => s + r.proficiencyLevel, 0);
  const mappedEmployeesCount = new Set(activeSkills.map((s) => s.employeeId)).size;

  return {
    skillColumns,
    rows,
    certifications: filteredCertItems,
    suggestedSkillNames,
    summary: {
      mappedEmployeesCount,
      totalEmployeesCount: employees.length,
      uniqueSkillsCount: skillColumns.length,
      totalSkillAssignments: filteredSkills.length,
      avgProficiency:
        filteredSkills.length > 0
          ? Math.round((allLevelSum / filteredSkills.length) * 10) / 10
          : null,
      activeCertsCount: certItems.filter(
        (c) => c.health === 'VALID' || c.health === 'NO_EXPIRY'
      ).length,
      expiringSoonCertsCount: certItems.filter((c) => c.health === 'EXPIRING_SOON').length,
      expiredCertsCount: certItems.filter((c) => c.health === 'EXPIRED').length,
      skillGapCount: filteredSkills.filter(
        (s) => s.targetLevel && s.proficiencyLevel < s.targetLevel
      ).length
    }
  };
}
