import React from 'react';
import {
  Briefcase,
  Building2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  MapPin,
  Maximize2,
  Minimize2,
  Search,
  Users,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import { buildOrgHierarchyTree, countSubtreeEmployees, type OrgTreeNode } from '../../utils/orgTree';
import { formatGenderLabel, computeAgeYears } from '../../utils/demographics';
import type {
  EmployeeRecord,
  JobPosition,
  LanguageCode,
  OfficeRecord,
  OrganizationalUnit,
  ReportingRelationship
} from '../../types/enterprise';

interface ConnectorEdge {
  id: string;
  d: string;
  highlighted: boolean;
  stroke: string;
}

export interface OrgNodeColorTheme {
  id: string;
  headerBg: string;
  headerText: string;
  surface: string;
  border: string;
  ring: string;
  codeChip: string;
  swatchHex: string;
  edgeHex: string;
  subUnitBtn: string;
}

const ROOT_THEME: OrgNodeColorTheme = {
  id: 'root-navy',
  headerBg: 'bg-[#0B2447] dark:bg-[#0F2F5E]',
  headerText: 'text-white',
  surface: 'bg-gradient-to-br from-[#0B2447] via-[#0755AD] to-[#1D74C8] text-white',
  border: 'border-[#0B2447] dark:border-sky-700',
  ring: 'ring-[#0755AD]',
  codeChip: 'bg-white/20 text-white',
  swatchHex: '#0B2447',
  edgeHex: '#0755AD',
  subUnitBtn: 'border-[#0B2447]/30 bg-[#0B2447]/5 text-[#0B2447] dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200'
};

const EXECUTIVE_THEME: OrgNodeColorTheme = {
  id: 'exec-violet',
  headerBg: 'bg-[#6D28D9] dark:bg-[#7C3AED]',
  headerText: 'text-white',
  surface: 'bg-violet-50/75 dark:bg-violet-950/35',
  border: 'border-violet-300 dark:border-violet-700',
  ring: 'ring-[#7C3AED]',
  codeChip: 'bg-violet-600/12 text-[#6D28D9] dark:bg-violet-400/20 dark:text-violet-200',
  swatchHex: '#6D28D9',
  edgeHex: '#7C3AED',
  subUnitBtn: 'border-violet-300 bg-violet-50/80 text-violet-900 hover:bg-violet-100 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200 dark:hover:bg-violet-900/60'
};

const DEPARTMENT_THEMES: ReadonlyArray<OrgNodeColorTheme> = [
  {
    id: 'cobalt-blue',
    headerBg: 'bg-[#0755AD] dark:bg-[#1D74C8]',
    headerText: 'text-white',
    surface: 'bg-blue-50/70 dark:bg-blue-950/35',
    border: 'border-blue-300 dark:border-blue-700',
    ring: 'ring-[#0755AD]',
    codeChip: 'bg-[#0755AD]/12 text-[#0755AD] dark:bg-sky-400/20 dark:text-sky-200',
    swatchHex: '#0755AD',
    edgeHex: '#0755AD',
    subUnitBtn: 'border-blue-300 bg-blue-50/80 text-blue-900 hover:bg-blue-100 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-200 dark:hover:bg-blue-900/60'
  },
  {
    id: 'emerald-green',
    headerBg: 'bg-[#0F8A5F] dark:bg-[#10B981]',
    headerText: 'text-white',
    surface: 'bg-emerald-50/70 dark:bg-emerald-950/35',
    border: 'border-emerald-300 dark:border-emerald-700',
    ring: 'ring-[#0F8A5F]',
    codeChip: 'bg-[#0F8A5F]/12 text-[#0D7A56] dark:bg-emerald-400/20 dark:text-emerald-200',
    swatchHex: '#0F8A5F',
    edgeHex: '#0F8A5F',
    subUnitBtn: 'border-emerald-300 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60'
  },
  {
    id: 'amber-gold',
    headerBg: 'bg-[#D97706] dark:bg-[#F59E0B]',
    headerText: 'text-white',
    surface: 'bg-amber-50/75 dark:bg-amber-950/35',
    border: 'border-amber-300 dark:border-amber-700',
    ring: 'ring-[#D97706]',
    codeChip: 'bg-[#D97706]/12 text-[#B45309] dark:bg-amber-400/20 dark:text-amber-200',
    swatchHex: '#D97706',
    edgeHex: '#D97706',
    subUnitBtn: 'border-amber-300 bg-amber-50/80 text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60'
  },
  {
    id: 'crimson-rose',
    headerBg: 'bg-[#DC2626] dark:bg-[#EF4444]',
    headerText: 'text-white',
    surface: 'bg-rose-50/70 dark:bg-rose-950/35',
    border: 'border-rose-300 dark:border-rose-700',
    ring: 'ring-[#DC2626]',
    codeChip: 'bg-[#DC2626]/12 text-[#B91C1C] dark:bg-rose-400/20 dark:text-rose-200',
    swatchHex: '#DC2626',
    edgeHex: '#DC2626',
    subUnitBtn: 'border-rose-300 bg-rose-50/80 text-rose-900 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60'
  },
  {
    id: 'teal-cyan',
    headerBg: 'bg-[#0E7490] dark:bg-[#06B6D4]',
    headerText: 'text-white',
    surface: 'bg-cyan-50/70 dark:bg-cyan-950/35',
    border: 'border-cyan-300 dark:border-cyan-700',
    ring: 'ring-[#0E7490]',
    codeChip: 'bg-[#0E7490]/12 text-[#0E7490] dark:bg-cyan-400/20 dark:text-cyan-200',
    swatchHex: '#0E7490',
    edgeHex: '#0E7490',
    subUnitBtn: 'border-cyan-300 bg-cyan-50/80 text-cyan-950 hover:bg-cyan-100 dark:border-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-200 dark:hover:bg-cyan-900/60'
  },
  {
    id: 'fuchsia-magenta',
    headerBg: 'bg-[#C026D3] dark:bg-[#D946EF]',
    headerText: 'text-white',
    surface: 'bg-fuchsia-50/70 dark:bg-fuchsia-950/35',
    border: 'border-fuchsia-300 dark:border-fuchsia-700',
    ring: 'ring-[#C026D3]',
    codeChip: 'bg-[#C026D3]/12 text-[#A21CAF] dark:bg-fuchsia-400/20 dark:text-fuchsia-200',
    swatchHex: '#C026D3',
    edgeHex: '#C026D3',
    subUnitBtn: 'border-fuchsia-300 bg-fuchsia-50/80 text-fuchsia-950 hover:bg-fuchsia-100 dark:border-fuchsia-700 dark:bg-fuchsia-950/50 dark:text-fuchsia-200 dark:hover:bg-fuchsia-900/60'
  },
  {
    id: 'burnt-orange',
    headerBg: 'bg-[#EA580C] dark:bg-[#F97316]',
    headerText: 'text-white',
    surface: 'bg-orange-50/70 dark:bg-orange-950/35',
    border: 'border-orange-300 dark:border-orange-700',
    ring: 'ring-[#EA580C]',
    codeChip: 'bg-[#EA580C]/12 text-[#C2410C] dark:bg-orange-400/20 dark:text-orange-200',
    swatchHex: '#EA580C',
    edgeHex: '#EA580C',
    subUnitBtn: 'border-orange-300 bg-orange-50/80 text-orange-950 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950/50 dark:text-orange-200 dark:hover:bg-orange-900/60'
  },
  {
    id: 'royal-indigo',
    headerBg: 'bg-[#4338CA] dark:bg-[#6366F1]',
    headerText: 'text-white',
    surface: 'bg-indigo-50/70 dark:bg-indigo-950/35',
    border: 'border-indigo-300 dark:border-indigo-700',
    ring: 'ring-[#4338CA]',
    codeChip: 'bg-[#4338CA]/12 text-[#3730A3] dark:bg-indigo-400/20 dark:text-indigo-200',
    swatchHex: '#4338CA',
    edgeHex: '#4338CA',
    subUnitBtn: 'border-indigo-300 bg-indigo-50/80 text-indigo-950 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-900/60'
  }
];

const KNOWN_CODE_THEME_INDEX: Record<string, number> = {
  'ADM-FIN': 0,
  'FLY-ASH': 1,
  'INT-AUD': 2,
  'INV-MGMT': 3,
  'PLAN-DEV': 4
};

function stableHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Resolves a distinct, consistent color theme for every organizational unit
 * across the Org Chart tree, reporting connectors, inspector panel, and tables.
 */
export function getOrgNodeTheme(
  codeOrId: string,
  unitType?: 'ROOT' | 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT',
  fallbackIndex?: number
): OrgNodeColorTheme {
  const normalized = (codeOrId || '').trim().toUpperCase();
  if (unitType === 'ROOT' || normalized === 'LHSE') return ROOT_THEME;
  if (unitType === 'EXECUTIVE_MANAGEMENT' || normalized === 'BOD') return EXECUTIVE_THEME;

  if (normalized in KNOWN_CODE_THEME_INDEX) {
    return DEPARTMENT_THEMES[KNOWN_CODE_THEME_INDEX[normalized]];
  }
  const idx =
    typeof fallbackIndex === 'number'
      ? fallbackIndex % DEPARTMENT_THEMES.length
      : stableHash(normalized || 'DEPT') % DEPARTMENT_THEMES.length;
  return DEPARTMENT_THEMES[idx];
}

export const OrgHierarchyTree: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  relationships: ReportingRelationship[];
  employees: EmployeeRecord[];
  positions: JobPosition[];
  offices: OfficeRecord[];
  canManageOrg: boolean;
  onConfigureReporting?: (unitId: string) => void;
  onApproveUnit?: (unit: OrganizationalUnit) => void;
}> = ({
  lang,
  units,
  relationships,
  employees,
  positions,
  offices,
  canManageOrg,
  onConfigureReporting,
  onApproveUnit
}) => {
  const { root, nodeMap, flatNodes } = React.useMemo(
    () => buildOrgHierarchyTree(units, relationships, employees, positions, offices),
    [units, relationships, employees, positions, offices]
  );

  const [selectedId, setSelectedId] = React.useState<string>('BOD');
  const [collapsedIds, setCollapsedIds] = React.useState<Record<string, boolean>>({});
  const [zoom, setZoom] = React.useState<number>(1);
  const [treeSearch, setTreeSearch] = React.useState('');
  const [showPositions, setShowPositions] = React.useState(true);

  const canvasRef = React.useRef<HTMLDivElement | null>(null);
  const nodeRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const [edges, setEdges] = React.useState<ConnectorEdge[]>([]);
  const [svgSize, setSvgSize] = React.useState<{ w: number; h: number }>({ w: 0, h: 0 });

  React.useEffect(() => {
    if (!nodeMap[selectedId]) {
      setSelectedId(nodeMap['BOD'] ? 'BOD' : 'LHSE');
    }
  }, [nodeMap, selectedId]);

  const computeEdges = React.useCallback(() => {
    const container = canvasRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const nextEdges: ConnectorEdge[] = [];

    const walk = (parent: OrgTreeNode) => {
      if (collapsedIds[parent.id]) return;
      const pEl = nodeRefs.current[parent.id];
      if (!pEl) return;
      const pRect = pEl.getBoundingClientRect();
      const x1 = (pRect.left + pRect.width / 2 - cRect.left) / zoom;
      const y1 = (pRect.bottom - cRect.top) / zoom;

      parent.children.forEach((child, idx) => {
        const chEl = nodeRefs.current[child.id];
        if (chEl) {
          const chRect = chEl.getBoundingClientRect();
          const x2 = (chRect.left + chRect.width / 2 - cRect.left) / zoom;
          const y2 = (chRect.top - cRect.top) / zoom;
          const midY = y1 + (y2 - y1) * 0.5;
          const d = `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
          const childTheme = getOrgNodeTheme(child.code || child.id, child.unitType, idx);
          nextEdges.push({
            id: `${parent.id}->${child.id}`,
            d,
            highlighted: selectedId === parent.id || selectedId === child.id,
            stroke: childTheme.edgeHex
          });
        }
        walk(child);
      });
    };

    walk(root);
    setSvgSize({
      w: container.scrollWidth / zoom,
      h: container.scrollHeight / zoom
    });
    setEdges(nextEdges);
  }, [root, collapsedIds, zoom, selectedId]);

  React.useLayoutEffect(() => {
    computeEdges();
    const container = canvasRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => computeEdges());
    observer.observe(container);
    window.addEventListener('resize', computeEdges);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', computeEdges);
    };
  }, [computeEdges]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => setCollapsedIds({});
  const collapseDepartments = () => {
    const next: Record<string, boolean> = {};
    flatNodes.forEach((n) => {
      if (n.unitType !== 'ROOT' && n.children.length > 0) {
        next[n.id] = true;
      }
    });
    setCollapsedIds(next);
  };

  const q = treeSearch.trim().toLowerCase();
  const isMatch = (node: OrgTreeNode): boolean => {
    if (!q) return false;
    return (
      node.code.toLowerCase().includes(q) ||
      node.nameLo.toLowerCase().includes(q) ||
      node.nameEn.toLowerCase().includes(q) ||
      node.employees.some((e) => e.fullNameLo.toLowerCase().includes(q) || e.employeeCode.toLowerCase().includes(q))
    );
  };

  const selectedNode = nodeMap[selectedId] || root;
  const selectedRawUnit = units.find((u) => u.id === selectedNode.id);
  const selectedTheme = getOrgNodeTheme(selectedNode.code || selectedNode.id, selectedNode.unitType);

  const renderTreeBranch = (node: OrgTreeNode, index: number): React.ReactNode => {
    const isCollapsed = Boolean(collapsedIds[node.id]);
    const isSelected = selectedId === node.id;
    const matched = isMatch(node);
    const totalStaff = countSubtreeEmployees(node);
    const theme = getOrgNodeTheme(node.code || node.id, node.unitType, index);
    const isRoot = node.unitType === 'ROOT';

    return (
      <div key={node.id} className="flex flex-col items-center">
        <div
          ref={(el) => {
            nodeRefs.current[node.id] = el;
          }}
          role="button"
          tabIndex={0}
          onClick={() => setSelectedId(node.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedId(node.id);
            }
          }}
          className={`relative w-56 rounded-lg border overflow-hidden text-left transition-all cursor-pointer select-none shadow-xs ${theme.surface} ${theme.border} ${
            isSelected
              ? `ring-2 ${theme.ring} ring-offset-2 dark:ring-offset-slate-950 shadow-md`
              : matched
              ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-950'
              : 'hover:shadow-md'
          }`}
        >
          {/* Distinct Colored Header Band for each Org Unit */}
          <div className={`px-3 py-2 flex items-center justify-between gap-2 ${theme.headerBg} ${theme.headerText}`}>
            <span className="text-xs font-mono-tabular font-bold tracking-wide">
              {node.code}
            </span>
            {!isRoot ? (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/20 text-white truncate max-w-[115px]">
                {node.unitType === 'EXECUTIVE_MANAGEMENT'
                  ? lang === 'lo'
                    ? 'ຄະນະບໍລິຫານ'
                    : 'Executive'
                  : lang === 'lo'
                  ? 'ພະແນກ'
                  : 'Department'}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-sky-100">
                {lang === 'lo' ? 'ສູນກາງອົງກອນ' : 'Enterprise Root'}
              </span>
            )}
          </div>

          {/* Card Body */}
          <div className="p-3">
            <div
              className={`text-xs font-bold leading-snug line-clamp-2 ${
                isRoot ? 'text-white' : 'text-[#0B2447] dark:text-slate-100'
              }`}
            >
              {lang === 'lo' ? node.nameLo : node.nameEn}
            </div>
            <div
              className={`text-[11px] truncate mt-0.5 ${
                isRoot ? 'text-sky-100/85' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'lo' ? node.nameEn : node.nameLo}
            </div>

            {!isRoot && (
              <div className="mt-2">
                <StatusBadge status={node.approvalStatus} />
              </div>
            )}

            <div
              className={`mt-2.5 pt-2 border-t flex items-center justify-between text-xs font-mono-tabular ${
                isRoot
                  ? 'border-white/20 text-sky-100'
                  : 'border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <Users className="w-3 h-3" />
                {isRoot
                  ? `${totalStaff} ${lang === 'lo' ? 'ຄົນລວມ' : 'total'}`
                  : `${node.employeeCount} ${lang === 'lo' ? 'ຄົນ' : 'staff'}`}
              </span>
              {showPositions && !isRoot && (
                <span className="inline-flex items-center gap-1">
                  <Briefcase className="w-3 h-3" />
                  {node.positions.length} {lang === 'lo' ? 'ຕຳແໜ່ງ' : 'pos'}
                </span>
              )}
            </div>

            {node.children.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(node.id);
                }}
                aria-label={isCollapsed ? 'Expand sub-units' : 'Collapse sub-units'}
                className={`mt-2 w-full flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-colors ${
                  isRoot
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : 'bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100'
                }`}
              >
                {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                <span>
                  {isCollapsed
                    ? `${lang === 'lo' ? 'ຂະຫຍາຍ' : 'Expand'} (${node.children.length})`
                    : `${lang === 'lo' ? 'ຫຍໍ້ລົງ' : 'Collapse'} (${node.children.length})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {!isCollapsed && node.children.length > 0 && (
          <div className="flex items-start justify-center gap-5 pt-10">
            {node.children.map((child, idx) => renderTreeBranch(child, idx))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Interactive Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={treeSearch}
              onChange={(e) => setTreeSearch(e.target.value)}
              placeholder={lang === 'lo' ? 'ຄົ້ນຫາໜ່ວຍງານ ຫຼື ຊື່ພະນັກງານ...' : 'Highlight unit or staff...'}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#0755AD]"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showPositions}
              onChange={(e) => setShowPositions(e.target.checked)}
              className="accent-[#0755AD]"
            />
            <span>{lang === 'lo' ? 'ສະແດງຕຳແໜ່ງງານ' : 'Show Positions'}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={expandAll}>
            <Maximize2 className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ຂະຫຍາຍທັງໝົດ' : 'Expand All'}
          </Button>
          <Button size="sm" variant="outline" onClick={collapseDepartments}>
            <Minimize2 className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ຫຍໍ້ລະດັບລຸ່ມ' : 'Collapse'}
          </Button>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
          <Button size="sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}>
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <span className="text-xs font-mono-tabular w-12 text-center">{Math.round(zoom * 100)}%</span>
          <Button size="sm" variant="ghost" onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}>
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setZoom(1)}>
            <RotateCcw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Color-Coded Unit Legend Strip for Quick Jump */}
      <div className="flex flex-wrap items-center gap-1.5">
        {flatNodes.map((n, idx) => {
          const t = getOrgNodeTheme(n.code || n.id, n.unitType, idx);
          const isSel = selectedId === n.id;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => setSelectedId(n.id)}
              aria-pressed={isSel}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isSel
                  ? `${t.headerBg} ${t.headerText} border-transparent shadow-xs`
                  : `${t.subUnitBtn}`
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: isSel ? '#FFFFFF' : t.swatchHex }}
              />
              <span className="font-mono-tabular font-semibold">{n.code}</span>
              <span className="hidden sm:inline max-w-[140px] truncate">
                {lang === 'lo' ? n.nameLo : n.nameEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Split: Visual Interactive Hierarchy Diagram + Unit Detail Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Visual SVG + Card Hierarchy Tree Canvas */}
        <div className="xl:col-span-8 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0F766E] rounded-lg p-5 overflow-x-auto">
          <div
            ref={canvasRef}
            className="relative inline-block min-w-full pb-4 origin-top-left transition-transform"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
          >
            {svgSize.w > 0 && svgSize.h > 0 && (
              <svg
                width={svgSize.w}
                height={svgSize.h}
                className="absolute inset-0 pointer-events-none"
                aria-hidden="true"
              >
                {edges.map((edge) => (
                  <path
                    key={edge.id}
                    d={edge.d}
                    fill="none"
                    stroke={edge.stroke}
                    strokeOpacity={edge.highlighted ? 1 : 0.6}
                    strokeWidth={edge.highlighted ? 2.5 : 1.75}
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            )}
            <div className="relative z-10 flex justify-center">{renderTreeBranch(root, 0)}</div>
          </div>
        </div>

        {/* Interactive Unit Detail Inspector (Color-Synced with Selected Node) */}
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className={`px-5 py-3.5 ${selectedTheme.headerBg} ${selectedTheme.headerText}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-white/20 text-white">
                {selectedNode.code}
              </span>
              <span className="text-[11px] font-medium text-white/90">
                {selectedNode.unitType === 'ROOT'
                  ? lang === 'lo'
                    ? 'ສູນກາງອົງກອນ'
                    : 'Enterprise Root'
                  : selectedNode.unitType === 'EXECUTIVE_MANAGEMENT'
                  ? lang === 'lo'
                    ? 'ຄະນະບໍລິຫານ'
                    : 'Executive Management'
                  : lang === 'lo'
                  ? 'ພະແນກ'
                  : 'Department'}
              </span>
            </div>
            <h3 className="text-sm font-bold text-white mt-1.5">{selectedNode.nameLo}</h3>
            <p className="text-xs text-white/85">{selectedNode.nameEn}</p>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {lang === 'lo' ? 'ສະຖານະໜ່ວຍງານ' : 'Unit Status'}
              </span>
              <StatusBadge status={selectedNode.approvalStatus} />
            </div>

            {/* Parent & Direct Children Navigation */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-xs text-slate-600 dark:text-slate-300">{lang === 'lo' ? 'ລາຍງານຕໍ່' : 'Reports To'}</div>
                {selectedNode.parentId && nodeMap[selectedNode.parentId] ? (
                  <button
                    type="button"
                    onClick={() => setSelectedId(selectedNode.parentId!)}
                    className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-300 hover:underline mt-0.5 text-left cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{
                        backgroundColor: getOrgNodeTheme(
                          nodeMap[selectedNode.parentId].code,
                          nodeMap[selectedNode.parentId].unitType
                        ).swatchHex
                      }}
                    />
                    {nodeMap[selectedNode.parentId].code}
                  </button>
                ) : (
                  <div className="font-semibold mt-0.5">—</div>
                )}
              </div>
              <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-xs text-slate-600 dark:text-slate-300">{lang === 'lo' ? 'ໜ່ວຍງານລຸ່ມ' : 'Direct Reports'}</div>
                <div className="font-mono-tabular font-semibold mt-0.5">
                  {selectedNode.children.length} {lang === 'lo' ? 'ໜ່ວຍງານ' : 'units'}
                </div>
              </div>
            </div>

            {canManageOrg && selectedNode.unitType !== 'ROOT' && (
              <div className="flex flex-wrap gap-2">
                {onConfigureReporting && (
                  <Button size="sm" variant="outline" onClick={() => onConfigureReporting(selectedNode.id)}>
                    <GitBranch className="w-3.5 h-3.5" />
                    {lang === 'lo' ? 'ແກ້ໄຂສາຍລາຍງານ' : 'Edit Reporting Line'}
                  </Button>
                )}
                {onApproveUnit && selectedRawUnit && selectedRawUnit.approvalStatus === 'NEEDS_APPROVAL' && (
                  <Button size="sm" onClick={() => onApproveUnit(selectedRawUnit)}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {lang === 'lo' ? 'ອະນຸມັດລະຫັດ BOD' : 'Approve BOD Code'}
                  </Button>
                )}
              </div>
            )}

            {/* Direct Child Units */}
            {selectedNode.children.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#0F766E]" />
                  {lang === 'lo' ? 'ໜ່ວຍງານໃນສັງກັດ' : 'Subordinate Units'} ({selectedNode.children.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedNode.children.map((ch, idx) => {
                    const chTheme = getOrgNodeTheme(ch.code || ch.id, ch.unitType, idx);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSelectedId(ch.id)}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-mono-tabular font-semibold border transition-colors cursor-pointer ${chTheme.subUnitBtn}`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: chTheme.swatchHex }}
                        />
                        {ch.code} ({ch.employeeCount})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live DB Staff Roster in Unit */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#0755AD]" />
                {lang === 'lo' ? 'ພະນັກງານໃນໜ່ວຍງານ' : 'Unit Staff Roster (Live DB)'} ({selectedNode.employeeCount})
              </div>
              {selectedNode.employees.length === 0 ? (
                <div className="text-xs text-slate-700 dark:text-slate-300 py-2">
                  {selectedNode.unitType === 'ROOT'
                    ? lang === 'lo'
                      ? `ພະນັກງານທັງໝົດໃນລະບົບ: ${employees.length} ຄົນ (ເລືອກພະແນກເພື່ອເບິ່ງລາຍຊື່)`
                      : `Total enterprise staff: ${employees.length} (select a department card to inspect roster)`
                    : lang === 'lo'
                    ? 'ຍັງບໍ່ມີພະນັກງານໃນໜ່ວຍງານນີ້'
                    : 'No employees assigned to this unit yet.'}
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                  {selectedNode.employees.map((emp) => {
                    const age = computeAgeYears(emp.birthDate, emp.ageYears);
                    return (
                      <div key={emp.id} className="px-3 py-2 text-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{emp.fullNameLo}</div>
                          <div className="text-xs text-slate-700 dark:text-slate-300 truncate">
                            <span className="font-mono-tabular">{emp.employeeCode}</span> · {emp.jobPositionTitle || '—'}
                          </div>
                        </div>
                        <div className="text-right text-xs text-slate-700 dark:text-slate-300 shrink-0 font-mono-tabular">
                          <div>{formatGenderLabel(emp.gender, lang)}</div>
                          <div>{age !== null ? `${age} ${lang === 'lo' ? 'ປີ' : 'y'}` : '—'}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Job Positions & Offices Summary */}
            {selectedNode.unitType !== 'ROOT' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                <div className="space-y-1">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5 text-[#4F46E5]" />
                    {lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Positions'} ({selectedNode.positions.length})
                  </div>
                  {selectedNode.positions.length === 0 ? (
                    <div className="text-xs text-slate-600 dark:text-slate-300">—</div>
                  ) : (
                    <ul className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {selectedNode.positions.slice(0, 4).map((p) => (
                        <li key={p.id} className="truncate">
                          <span className="font-mono-tabular font-semibold">{p.code}</span> · {lang === 'lo' ? p.titleLo : p.titleEn}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#15966B]" />
                    {lang === 'lo' ? 'ຫ້ອງການ' : 'Offices'} ({selectedNode.offices.length})
                  </div>
                  {selectedNode.offices.length === 0 ? (
                    <div className="text-xs text-slate-600 dark:text-slate-300">—</div>
                  ) : (
                    <ul className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {selectedNode.offices.slice(0, 4).map((o) => (
                        <li key={o.id} className="truncate">
                          <span className="font-mono-tabular font-semibold">{o.code}</span> · {lang === 'lo' ? o.nameLo : o.nameEn}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
