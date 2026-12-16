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
}

const DEPT_ACCENTS = [
  {
    surface: 'bg-gradient-to-br from-blue-50/90 via-white to-sky-50/50 dark:from-blue-950/40 dark:via-slate-900 dark:to-slate-900',
    border: 'border-blue-200 dark:border-blue-800 border-t-2 border-t-[#0755AD] dark:border-t-blue-400',
    code: 'text-[#0755AD] dark:text-sky-300 bg-blue-500/10'
  },
  {
    surface: 'bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/50 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900',
    border: 'border-emerald-200 dark:border-emerald-800 border-t-2 border-t-[#15966B] dark:border-t-emerald-400',
    code: 'text-[#15966B] dark:text-emerald-300 bg-emerald-500/10'
  },
  {
    surface: 'bg-gradient-to-br from-indigo-50/90 via-white to-violet-50/50 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900',
    border: 'border-indigo-200 dark:border-indigo-800 border-t-2 border-t-[#4F46E5] dark:border-t-indigo-400',
    code: 'text-[#4F46E5] dark:text-indigo-300 bg-indigo-500/10'
  },
  {
    surface: 'bg-gradient-to-br from-amber-50/90 via-white to-orange-50/50 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900',
    border: 'border-amber-200 dark:border-amber-800 border-t-2 border-t-[#D97706] dark:border-t-amber-400',
    code: 'text-[#B45309] dark:text-amber-300 bg-amber-500/10'
  },
  {
    surface: 'bg-gradient-to-br from-teal-50/90 via-white to-cyan-50/50 dark:from-teal-950/40 dark:via-slate-900 dark:to-slate-900',
    border: 'border-teal-200 dark:border-teal-800 border-t-2 border-t-[#0F766E] dark:border-t-teal-400',
    code: 'text-[#0F766E] dark:text-teal-300 bg-teal-500/10'
  }
];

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

      parent.children.forEach((child) => {
        const chEl = nodeRefs.current[child.id];
        if (chEl) {
          const chRect = chEl.getBoundingClientRect();
          const x2 = (chRect.left + chRect.width / 2 - cRect.left) / zoom;
          const y2 = (chRect.top - cRect.top) / zoom;
          const midY = y1 + (y2 - y1) * 0.5;
          const d = `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
          nextEdges.push({
            id: `${parent.id}->${child.id}`,
            d,
            highlighted: selectedId === parent.id || selectedId === child.id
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

  const renderTreeBranch = (node: OrgTreeNode, index: number): React.ReactNode => {
    const isCollapsed = Boolean(collapsedIds[node.id]);
    const isSelected = selectedId === node.id;
    const matched = isMatch(node);
    const totalStaff = countSubtreeEmployees(node);

    let cardStyle = '';
    let codeClass = '';
    if (node.unitType === 'ROOT') {
      cardStyle =
        'bg-gradient-to-br from-[#0B2447] via-[#0755AD] to-[#1D74C8] text-white border-[#0B2447] shadow-sm';
      codeClass = 'bg-white/20 text-white';
    } else if (node.unitType === 'EXECUTIVE_MANAGEMENT') {
      cardStyle =
        'bg-gradient-to-br from-indigo-50 via-white to-blue-50 dark:from-indigo-950/60 dark:via-slate-900 dark:to-slate-900 border-indigo-300 dark:border-indigo-700 border-t-2 border-t-[#4F46E5]';
      codeClass = 'bg-indigo-500/15 text-[#4338CA] dark:text-indigo-300';
    } else {
      const accent = DEPT_ACCENTS[index % DEPT_ACCENTS.length];
      cardStyle = `${accent.surface} ${accent.border}`;
      codeClass = accent.code;
    }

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
          className={`relative w-56 rounded-lg border p-3.5 text-left transition-all cursor-pointer select-none ${cardStyle} ${
            isSelected
              ? 'ring-2 ring-[#2196D3] ring-offset-2 dark:ring-offset-slate-950'
              : matched
              ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-950'
              : 'hover:border-[#0755AD]/70'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className={`px-1.5 py-0.5 rounded text-xs font-mono-tabular font-bold ${codeClass}`}>
              {node.code}
            </span>
            {node.unitType !== 'ROOT' ? (
              <StatusBadge status={node.approvalStatus} />
            ) : (
              <span className="text-xs font-mono-tabular text-sky-200">
                {lang === 'lo' ? 'ສູນກາງອົງກອນ' : 'Enterprise Root'}
              </span>
            )}
          </div>

          <div
            className={`text-xs font-bold leading-snug line-clamp-2 ${
              node.unitType === 'ROOT' ? 'text-white' : 'text-[#0B2447] dark:text-slate-100'
            }`}
          >
            {lang === 'lo' ? node.nameLo : node.nameEn}
          </div>
          <div
            className={`text-xs truncate mt-0.5 ${
              node.unitType === 'ROOT' ? 'text-sky-100/85' : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {lang === 'lo' ? node.nameEn : node.nameLo}
          </div>

          <div
            className={`mt-2.5 pt-2 border-t flex items-center justify-between text-xs font-mono-tabular ${
              node.unitType === 'ROOT'
                ? 'border-white/20 text-sky-100'
                : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Users className="w-3 h-3" />
              {node.unitType === 'ROOT'
                ? `${totalStaff} ${lang === 'lo' ? 'ຄົນລວມ' : 'total'}`
                : `${node.employeeCount} ${lang === 'lo' ? 'ຄົນ' : 'staff'}`}
            </span>
            {showPositions && node.unitType !== 'ROOT' && (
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
              className="mt-2 w-full flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10 dark:hover:bg-white/15 transition-colors"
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
                    stroke={edge.highlighted ? '#0755AD' : '#94A3B8'}
                    strokeWidth={edge.highlighted ? 2.25 : 1.5}
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            )}
            <div className="relative z-10 flex justify-center">{renderTreeBranch(root, 0)}</div>
          </div>
        </div>

        {/* Interactive Unit Detail Inspector */}
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0755AD] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-[#0755AD]/10 text-[#0755AD] dark:text-sky-300">
                  {selectedNode.code}
                </span>
                <StatusBadge status={selectedNode.approvalStatus} />
              </div>
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100 mt-1.5">{selectedNode.nameLo}</h3>
              <p className="text-xs text-slate-700 dark:text-slate-300">{selectedNode.nameEn}</p>
            </div>
          </div>

          {/* Parent & Direct Children Navigation */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ລາຍງານຕໍ່' : 'Reports To'}</div>
              {selectedNode.parentId && nodeMap[selectedNode.parentId] ? (
                <button
                  type="button"
                  onClick={() => setSelectedId(selectedNode.parentId!)}
                  className="font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-300 hover:underline mt-0.5 text-left"
                >
                  {nodeMap[selectedNode.parentId].code}
                </button>
              ) : (
                <div className="font-semibold mt-0.5">—</div>
              )}
            </div>
            <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ໜ່ວຍງານລຸ່ມ' : 'Direct Reports'}</div>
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
                {selectedNode.children.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedId(ch.id)}
                    className="px-2 py-1 rounded text-xs font-mono-tabular border border-slate-200 dark:border-slate-700 hover:border-[#0755AD] hover:bg-blue-50/50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {ch.code} ({ch.employeeCount})
                  </button>
                ))}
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
  );
};
