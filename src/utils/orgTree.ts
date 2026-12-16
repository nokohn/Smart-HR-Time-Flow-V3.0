import type {
  EmployeeRecord,
  JobPosition,
  OfficeRecord,
  OrganizationalUnit,
  ReportingRelationship
} from '../types/enterprise';

export interface OrgTreeNode {
  id: string;
  code: string;
  nameLo: string;
  nameEn: string;
  unitType: 'ROOT' | 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT';
  approvalStatus: string;
  isProvisionalCode: boolean;
  parentId: string | null;
  departmentId: string;
  employeeCount: number;
  employees: EmployeeRecord[];
  positions: JobPosition[];
  offices: OfficeRecord[];
  children: OrgTreeNode[];
}

export interface OrgHierarchyResult {
  root: OrgTreeNode;
  nodeMap: Record<string, OrgTreeNode>;
  flatNodes: OrgTreeNode[];
}

export function buildOrgHierarchyTree(
  units: OrganizationalUnit[],
  relationships: ReportingRelationship[],
  employees: EmployeeRecord[],
  positions: JobPosition[],
  offices: OfficeRecord[]
): OrgHierarchyResult {
  const root: OrgTreeNode = {
    id: 'LHSE',
    code: 'LHSE',
    nameLo: 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ',
    nameEn: 'Lao State Enterprise Holding',
    unitType: 'ROOT',
    approvalStatus: 'APPROVED',
    isProvisionalCode: false,
    parentId: null,
    departmentId: 'LHSE',
    employeeCount: employees.length,
    employees: [],
    positions: [],
    offices: [],
    children: []
  };

  const nodeMap: Record<string, OrgTreeNode> = {
    LHSE: root
  };

  const execUnit = units.find((u) => u.unitType === 'EXECUTIVE_MANAGEMENT');

  // Sort active relationships newest first so the latest effective line wins
  const activeRelsByUnit = new Map<string, string>();
  [...relationships]
    .filter((r) => r.status === 'ACTIVE')
    .sort((a, b) => (b.effectiveDate || b.createdAt || '').localeCompare(a.effectiveDate || a.createdAt || ''))
    .forEach((rel) => {
      if (!activeRelsByUnit.has(rel.unitId) && rel.reportsToUnitId && rel.reportsToUnitId !== rel.unitId) {
        activeRelsByUnit.set(rel.unitId, rel.reportsToUnitId);
      }
    });

  // Create nodes first
  units.forEach((u) => {
    const unitEmployees = employees.filter((e) => e.departmentId === u.departmentId);
    const unitPositions = positions.filter((p) => p.departmentId === u.departmentId);
    const unitOffices = offices.filter((o) => o.departmentId === u.departmentId);

    nodeMap[u.id] = {
      id: u.id,
      code: u.code,
      nameLo: u.nameLo,
      nameEn: u.nameEn,
      unitType: u.unitType,
      approvalStatus: u.approvalStatus,
      isProvisionalCode: u.isProvisionalCode,
      parentId: null,
      departmentId: u.departmentId,
      employeeCount: unitEmployees.length,
      employees: unitEmployees,
      positions: unitPositions,
      offices: unitOffices,
      children: []
    };
  });

  // Determine tentative parent IDs
  const rawParent = new Map<string, string>();
  units.forEach((u) => {
    const fromRel = activeRelsByUnit.get(u.id);
    let candidate = fromRel || u.parentUnitId || '';
    if (!candidate) {
      candidate = u.unitType === 'EXECUTIVE_MANAGEMENT' ? 'LHSE' : execUnit && execUnit.id !== u.id ? execUnit.id : 'LHSE';
    }
    if (!nodeMap[candidate] || candidate === u.id) {
      candidate = 'LHSE';
    }
    rawParent.set(u.id, candidate);
  });

  // Break any cycle safely back to LHSE
  const createsCycle = (startId: string, proposedParentId: string): boolean => {
    let curr: string | undefined = proposedParentId;
    const seen = new Set<string>([startId]);
    while (curr && curr !== 'LHSE') {
      if (seen.has(curr)) return true;
      seen.add(curr);
      curr = rawParent.get(curr);
    }
    return false;
  };

  units.forEach((u) => {
    let parentId = rawParent.get(u.id) || 'LHSE';
    if (createsCycle(u.id, parentId)) {
      parentId = 'LHSE';
      rawParent.set(u.id, 'LHSE');
    }
    const node = nodeMap[u.id];
    node.parentId = parentId;
    nodeMap[parentId].children.push(node);
  });

  // Sort children consistently: Executive Management first, then alphabetical code
  const sortChildren = (node: OrgTreeNode) => {
    node.children.sort((a, b) => {
      if (a.unitType === 'EXECUTIVE_MANAGEMENT' && b.unitType !== 'EXECUTIVE_MANAGEMENT') return -1;
      if (b.unitType === 'EXECUTIVE_MANAGEMENT' && a.unitType !== 'EXECUTIVE_MANAGEMENT') return 1;
      return a.code.localeCompare(b.code);
    });
    node.children.forEach(sortChildren);
  };
  sortChildren(root);

  const flatNodes: OrgTreeNode[] = [];
  const collectFlat = (n: OrgTreeNode) => {
    flatNodes.push(n);
    n.children.forEach(collectFlat);
  };
  collectFlat(root);

  return { root, nodeMap, flatNodes };
}

export function countSubtreeEmployees(node: OrgTreeNode): number {
  if (node.unitType === 'ROOT') {
    return node.children.reduce((s, c) => s + countSubtreeEmployees(c), 0) || node.employeeCount;
  }
  return node.employeeCount + node.children.reduce((s, c) => s + countSubtreeEmployees(c), 0);
}
