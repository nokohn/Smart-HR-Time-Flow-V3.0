import React from 'react';
import {
  Activity,
  ArrowRightLeft,
  Award,
  Banknote,
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarHeart,
  Clock,
  Contact,
  FileBadge,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FileUp,
  Fingerprint,
  GraduationCap,
  HeartHandshake,
  Inbox,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Monitor,
  Network,
  Package,
  PartyPopper,
  PieChart,
  Plane,
  Presentation,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  UserCheck,
  UserCog,
  Users
} from 'lucide-react';
import type { HrmSubmoduleId, MainModuleId } from '../types/enterprise';

export type CardGridTone =
  | 'blue'
  | 'sky'
  | 'cyan'
  | 'teal'
  | 'emerald'
  | 'amber'
  | 'orange'
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'pink'
  | 'slate';

export interface CardGridToneStyle {
  /** Single-elevation institutional card surface with top hairline accent (Light + Dark WCAG AA+) */
  surface: string;
  /** Highlighted active/selected state for interactive card grids */
  selected: string;
  /** Subtle inner divider matching the card tone */
  divider: string;
  /** High-contrast numeric/title text */
  valueText: string;
  /** Crisp eyebrow/code/scope accent text */
  accentText: string;
}

export const CARD_GRID_TONES: Record<CardGridTone, CardGridToneStyle> = {
  blue: {
    surface:
      'bg-gradient-to-br from-blue-50/85 via-white to-sky-50/45 dark:from-blue-950/40 dark:via-slate-900 dark:to-slate-900 border-blue-200/90 dark:border-blue-800/65 border-t-2 border-t-[#0755AD] dark:border-t-blue-400 hover:border-blue-400 dark:hover:border-blue-500',
    selected:
      'bg-gradient-to-br from-blue-100/80 via-blue-50/60 to-sky-50/70 dark:from-blue-950/65 dark:via-slate-900 dark:to-blue-950/40 border-[#0755AD] dark:border-blue-400 border-t-2 border-t-[#0755AD] dark:border-t-blue-400 ring-1 ring-[#0755AD]/30',
    divider: 'border-blue-100 dark:border-blue-900/50',
    valueText: 'text-[#064A96] dark:text-blue-200',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  },
  sky: {
    surface:
      'bg-gradient-to-br from-sky-50/85 via-white to-cyan-50/45 dark:from-sky-950/40 dark:via-slate-900 dark:to-slate-900 border-sky-200/90 dark:border-sky-800/65 border-t-2 border-t-[#0284C7] dark:border-t-sky-400 hover:border-sky-400 dark:hover:border-sky-500',
    selected:
      'bg-gradient-to-br from-sky-100/80 via-sky-50/60 to-cyan-50/70 dark:from-sky-950/65 dark:via-slate-900 dark:to-sky-950/40 border-[#0284C7] dark:border-sky-400 border-t-2 border-t-[#0284C7] dark:border-t-sky-400 ring-1 ring-[#0284C7]/30',
    divider: 'border-sky-100 dark:border-sky-900/50',
    valueText: 'text-[#035C8C] dark:text-sky-200',
    accentText: 'text-[#0284C7] dark:text-sky-400'
  },
  cyan: {
    surface:
      'bg-gradient-to-br from-cyan-50/85 via-white to-sky-50/45 dark:from-cyan-950/40 dark:via-slate-900 dark:to-slate-900 border-cyan-200/90 dark:border-cyan-800/65 border-t-2 border-t-[#0891B2] dark:border-t-cyan-400 hover:border-cyan-400 dark:hover:border-cyan-500',
    selected:
      'bg-gradient-to-br from-cyan-100/80 via-cyan-50/60 to-sky-50/70 dark:from-cyan-950/65 dark:via-slate-900 dark:to-cyan-950/40 border-[#0891B2] dark:border-cyan-400 border-t-2 border-t-[#0891B2] dark:border-t-cyan-400 ring-1 ring-[#0891B2]/30',
    divider: 'border-cyan-100 dark:border-cyan-900/50',
    valueText: 'text-[#0E7490] dark:text-cyan-200',
    accentText: 'text-[#0891B2] dark:text-cyan-400'
  },
  teal: {
    surface:
      'bg-gradient-to-br from-teal-50/85 via-white to-emerald-50/45 dark:from-teal-950/40 dark:via-slate-900 dark:to-slate-900 border-teal-200/90 dark:border-teal-800/65 border-t-2 border-t-[#0F766E] dark:border-t-teal-400 hover:border-teal-400 dark:hover:border-teal-500',
    selected:
      'bg-gradient-to-br from-teal-100/80 via-teal-50/60 to-emerald-50/70 dark:from-teal-950/65 dark:via-slate-900 dark:to-teal-950/40 border-[#0F766E] dark:border-teal-400 border-t-2 border-t-[#0F766E] dark:border-t-teal-400 ring-1 ring-[#0F766E]/30',
    divider: 'border-teal-100 dark:border-teal-900/50',
    valueText: 'text-[#0D625B] dark:text-teal-200',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  },
  emerald: {
    surface:
      'bg-gradient-to-br from-emerald-50/85 via-white to-teal-50/45 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900 border-emerald-200/90 dark:border-emerald-800/65 border-t-2 border-t-[#15966B] dark:border-t-emerald-400 hover:border-emerald-400 dark:hover:border-emerald-500',
    selected:
      'bg-gradient-to-br from-emerald-100/80 via-emerald-50/60 to-teal-50/70 dark:from-emerald-950/65 dark:via-slate-900 dark:to-emerald-950/40 border-[#15966B] dark:border-emerald-400 border-t-2 border-t-[#15966B] dark:border-t-emerald-400 ring-1 ring-[#15966B]/30',
    divider: 'border-emerald-100 dark:border-emerald-900/50',
    valueText: 'text-[#0D7A56] dark:text-emerald-200',
    accentText: 'text-[#15966B] dark:text-emerald-400'
  },
  amber: {
    surface:
      'bg-gradient-to-br from-amber-50/85 via-white to-orange-50/45 dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900 border-amber-200/90 dark:border-amber-800/65 border-t-2 border-t-[#D97706] dark:border-t-amber-400 hover:border-amber-400 dark:hover:border-amber-500',
    selected:
      'bg-gradient-to-br from-amber-100/80 via-amber-50/60 to-orange-50/70 dark:from-amber-950/60 dark:via-slate-900 dark:to-amber-950/40 border-[#D97706] dark:border-amber-400 border-t-2 border-t-[#D97706] dark:border-t-amber-400 ring-1 ring-[#D97706]/30',
    divider: 'border-amber-100 dark:border-amber-900/50',
    valueText: 'text-[#9A4B06] dark:text-amber-200',
    accentText: 'text-[#B45309] dark:text-amber-400'
  },
  orange: {
    surface:
      'bg-gradient-to-br from-orange-50/85 via-white to-amber-50/45 dark:from-orange-950/35 dark:via-slate-900 dark:to-slate-900 border-orange-200/90 dark:border-orange-800/65 border-t-2 border-t-[#EA580C] dark:border-t-orange-400 hover:border-orange-400 dark:hover:border-orange-500',
    selected:
      'bg-gradient-to-br from-orange-100/80 via-orange-50/60 to-amber-50/70 dark:from-orange-950/60 dark:via-slate-900 dark:to-orange-950/40 border-[#EA580C] dark:border-orange-400 border-t-2 border-t-[#EA580C] dark:border-t-orange-400 ring-1 ring-[#EA580C]/30',
    divider: 'border-orange-100 dark:border-orange-900/50',
    valueText: 'text-[#C2410C] dark:text-orange-200',
    accentText: 'text-[#EA580C] dark:text-orange-400'
  },
  indigo: {
    surface:
      'bg-gradient-to-br from-indigo-50/85 via-white to-violet-50/45 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 border-indigo-200/90 dark:border-indigo-800/65 border-t-2 border-t-[#4338CA] dark:border-t-indigo-400 hover:border-indigo-400 dark:hover:border-indigo-500',
    selected:
      'bg-gradient-to-br from-indigo-100/80 via-indigo-50/60 to-violet-50/70 dark:from-indigo-950/65 dark:via-slate-900 dark:to-indigo-950/40 border-[#4338CA] dark:border-indigo-400 border-t-2 border-t-[#4338CA] dark:border-t-indigo-400 ring-1 ring-[#4338CA]/30',
    divider: 'border-indigo-100 dark:border-indigo-900/50',
    valueText: 'text-[#3730A3] dark:text-indigo-200',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  },
  violet: {
    surface:
      'bg-gradient-to-br from-violet-50/85 via-white to-purple-50/45 dark:from-violet-950/40 dark:via-slate-900 dark:to-slate-900 border-violet-200/90 dark:border-violet-800/65 border-t-2 border-t-[#6D28D9] dark:border-t-violet-400 hover:border-violet-400 dark:hover:border-violet-500',
    selected:
      'bg-gradient-to-br from-violet-100/80 via-violet-50/60 to-purple-50/70 dark:from-violet-950/65 dark:via-slate-900 dark:to-violet-950/40 border-[#6D28D9] dark:border-violet-400 border-t-2 border-t-[#6D28D9] dark:border-t-violet-400 ring-1 ring-[#6D28D9]/30',
    divider: 'border-violet-100 dark:border-violet-900/50',
    valueText: 'text-[#5B21B6] dark:text-violet-200',
    accentText: 'text-[#6D28D9] dark:text-violet-400'
  },
  rose: {
    surface:
      'bg-gradient-to-br from-rose-50/85 via-white to-red-50/45 dark:from-rose-950/35 dark:via-slate-900 dark:to-slate-900 border-rose-200/90 dark:border-rose-800/65 border-t-2 border-t-[#BE123C] dark:border-t-rose-400 hover:border-rose-400 dark:hover:border-rose-500',
    selected:
      'bg-gradient-to-br from-rose-100/80 via-rose-50/60 to-red-50/70 dark:from-rose-950/60 dark:via-slate-900 dark:to-rose-950/40 border-[#BE123C] dark:border-rose-400 border-t-2 border-t-[#BE123C] dark:border-t-rose-400 ring-1 ring-[#BE123C]/30',
    divider: 'border-rose-100 dark:border-rose-900/50',
    valueText: 'text-[#BE123C] dark:text-rose-200',
    accentText: 'text-[#BE123C] dark:text-rose-400'
  },
  pink: {
    surface:
      'bg-gradient-to-br from-pink-50/85 via-white to-rose-50/45 dark:from-pink-950/35 dark:via-slate-900 dark:to-slate-900 border-pink-200/90 dark:border-pink-800/65 border-t-2 border-t-[#BE185D] dark:border-t-pink-400 hover:border-pink-400 dark:hover:border-pink-500',
    selected:
      'bg-gradient-to-br from-pink-100/80 via-pink-50/60 to-rose-50/70 dark:from-pink-950/60 dark:via-slate-900 dark:to-pink-950/40 border-[#BE185D] dark:border-pink-400 border-t-2 border-t-[#BE185D] dark:border-t-pink-400 ring-1 ring-[#BE185D]/30',
    divider: 'border-pink-100 dark:border-pink-900/50',
    valueText: 'text-[#9D174D] dark:text-pink-200',
    accentText: 'text-[#BE185D] dark:text-pink-400'
  },
  slate: {
    surface:
      'bg-gradient-to-br from-slate-100/80 via-white to-blue-50/35 dark:from-slate-800/60 dark:via-slate-900 dark:to-slate-900 border-slate-300/85 dark:border-slate-700 border-t-2 border-t-[#334155] dark:border-t-slate-400 hover:border-slate-400 dark:hover:border-slate-500',
    selected:
      'bg-gradient-to-br from-slate-200/75 via-slate-100/60 to-blue-50/60 dark:from-slate-800/85 dark:via-slate-900 dark:to-slate-800/70 border-[#334155] dark:border-slate-400 border-t-2 border-t-[#334155] dark:border-t-slate-400 ring-1 ring-slate-500/30',
    divider: 'border-slate-200/80 dark:border-slate-800',
    valueText: 'text-[#0B2447] dark:text-slate-100',
    accentText: 'text-[#334155] dark:text-slate-300'
  }
};

/** Ordered institutional tones for dynamic card grids (departments, leave types, security controls, reports) */
export const CARD_GRID_PALETTE: CardGridTone[] = [
  'blue',
  'emerald',
  'amber',
  'teal',
  'indigo',
  'sky',
  'violet',
  'rose'
];

export function getCardGridTone(index: number): CardGridToneStyle {
  const tone = CARD_GRID_PALETTE[Math.abs(index) % CARD_GRID_PALETTE.length];
  return CARD_GRID_TONES[tone];
}

export interface ModuleIconMeta {
  icon: React.FC<{ className?: string }>;
  /** Semantic card grid color tone matching this module */
  tone: CardGridTone;
  /** Badge classes on dark navy sidebar when inactive */
  sidebarBadge: string;
  /** Badge classes on dark navy sidebar when active */
  sidebarActiveBadge: string;
  /** Badge classes on light/dark app surfaces (breadcrumbs, tiles, headers) */
  surfaceBadge: string;
  /** Accent text color for subtle highlights */
  accentText: string;
  /** Colorized institutional card surface for module card grids */
  cardSurface: string;
  /** Selected state card surface for module card grids */
  cardSelectedSurface: string;
  /** Subtle divider class matching card surface */
  cardDivider: string;
  /** High-contrast numeric value color */
  cardValueText: string;
}

function buildModuleMeta(
  tone: CardGridTone,
  base: Omit<
    ModuleIconMeta,
    'tone' | 'cardSurface' | 'cardSelectedSurface' | 'cardDivider' | 'cardValueText'
  >
): ModuleIconMeta {
  const style = CARD_GRID_TONES[tone];
  return {
    ...base,
    tone,
    cardSurface: style.surface,
    cardSelectedSurface: style.selected,
    cardDivider: style.divider,
    cardValueText: style.valueText
  };
}

export const MAIN_MODULE_ICONS: Record<MainModuleId, ModuleIconMeta> = {
  hub: buildModuleMeta('sky', {
    icon: LayoutGrid,
    sidebarBadge: 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] via-[#0755AD] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  }),
  dashboard: buildModuleMeta('blue', {
    icon: LayoutDashboard,
    sidebarBadge: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] to-[#0755AD] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  }),
  hrm: buildModuleMeta('blue', {
    icon: Users,
    sidebarBadge: 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#2196D3] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-blue-400'
  }),
  documents: buildModuleMeta('cyan', {
    icon: FileText,
    sidebarBadge: 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0284C7] to-[#06B6D4] text-white shadow-xs',
    accentText: 'text-[#0284C7] dark:text-cyan-400'
  }),
  procurement: buildModuleMeta('amber', {
    icon: ShoppingCart,
    sidebarBadge: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#B45309] to-[#F59E0B] text-white shadow-xs',
    accentText: 'text-[#B45309] dark:text-amber-400'
  }),
  contracts: buildModuleMeta('teal', {
    icon: FileSignature,
    sidebarBadge: 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  }),
  assets: buildModuleMeta('indigo', {
    icon: Package,
    sidebarBadge: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#3730A3] to-[#6366F1] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  }),
  fleet: buildModuleMeta('emerald', {
    icon: Truck,
    sidebarBadge: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0F5C44] to-[#15966B] text-white shadow-xs',
    accentText: 'text-[#15966B] dark:text-emerald-400'
  }),
  'it-office': buildModuleMeta('sky', {
    icon: Monitor,
    sidebarBadge: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0369A1] to-[#0EA5E9] text-white shadow-xs',
    accentText: 'text-[#0284C7] dark:text-sky-400'
  }),
  meetings: buildModuleMeta('violet', {
    icon: Presentation,
    sidebarBadge: 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] text-white shadow-xs',
    accentText: 'text-[#5B21B6] dark:text-violet-400'
  }),
  'lhse-meetings': buildModuleMeta('blue', {
    icon: Landmark,
    sidebarBadge: 'bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/30',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] to-[#0755AD] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-300'
  }),
  'new-year-events': buildModuleMeta('orange', {
    icon: PartyPopper,
    sidebarBadge: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#D97706] to-[#EA580C] text-white shadow-xs',
    accentText: 'text-[#C2410C] dark:text-amber-400'
  }),
  imports: buildModuleMeta('violet', {
    icon: FileSpreadsheet,
    sidebarBadge: 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#5B21B6] to-[#8B5CF6] text-white shadow-xs',
    accentText: 'text-[#6D28D9] dark:text-violet-400'
  }),
  reports: buildModuleMeta('teal', {
    icon: BarChart3,
    sidebarBadge: 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  }),
  admin: buildModuleMeta('slate', {
    icon: Settings,
    sidebarBadge: 'bg-slate-400/20 text-slate-200 ring-1 ring-slate-300/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#334155] to-[#475569] text-white shadow-xs',
    accentText: 'text-slate-700 dark:text-slate-300'
  }),
  audit: buildModuleMeta('indigo', {
    icon: ShieldCheck,
    sidebarBadge: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#1E1B4B] to-[#4338CA] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  }),
  'access-permissions': buildModuleMeta('indigo', {
    icon: KeyRound,
    sidebarBadge: 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] to-[#4338CA] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  }),
  'user-access': buildModuleMeta('sky', {
    icon: Activity,
    sidebarBadge: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0369A1] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0369A1] dark:text-sky-400'
  }),
  'security-system': buildModuleMeta('rose', {
    icon: ShieldAlert,
    sidebarBadge: 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#9F1239] to-[#E11D48] text-white shadow-xs',
    accentText: 'text-[#BE123C] dark:text-rose-400'
  }),
  'system-settings': buildModuleMeta('slate', {
    icon: SlidersHorizontal,
    sidebarBadge: 'bg-slate-400/20 text-slate-200 ring-1 ring-slate-300/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#1E293B] to-[#0B2447] text-white shadow-xs',
    accentText: 'text-[#0B2447] dark:text-slate-200'
  }),
  approvals: buildModuleMeta('orange', {
    icon: Inbox,
    sidebarBadge: 'bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#C2410C] to-[#F97316] text-white shadow-xs',
    accentText: 'text-[#C2410C] dark:text-orange-400'
  }),
  'personal-profile': buildModuleMeta('sky', {
    icon: Contact,
    sidebarBadge: 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  }),
  portal: buildModuleMeta('emerald', {
    icon: UserCheck,
    sidebarBadge: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0D9488] to-[#15966B] text-white shadow-xs',
    accentText: 'text-[#0D9488] dark:text-teal-400'
  })
};

export const HRM_SUBMODULE_ICONS: Record<HrmSubmoduleId, ModuleIconMeta> = {
  'hr-overview': buildModuleMeta('blue', {
    icon: Users,
    sidebarBadge: 'bg-blue-400/15 text-blue-300',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#2196D3] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  }),
  employees: buildModuleMeta('sky', {
    icon: UserCog,
    sidebarBadge: 'bg-sky-400/15 text-sky-300',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0284C7] to-[#38BDF8] text-white shadow-xs',
    accentText: 'text-[#0284C7] dark:text-sky-400'
  }),
  'personal-profile': buildModuleMeta('cyan', {
    icon: Contact,
    sidebarBadge: 'bg-cyan-400/15 text-cyan-200',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  }),
  'employee-import': buildModuleMeta('violet', {
    icon: FileUp,
    sidebarBadge: 'bg-violet-400/15 text-violet-300',
    sidebarActiveBadge: 'bg-violet-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#6D28D9] to-[#8B5CF6] text-white shadow-xs',
    accentText: 'text-[#6D28D9] dark:text-violet-400'
  }),
  departments: buildModuleMeta('indigo', {
    icon: Building2,
    sidebarBadge: 'bg-indigo-400/15 text-indigo-300',
    sidebarActiveBadge: 'bg-indigo-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#3730A3] to-[#6366F1] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  }),
  'org-chart': buildModuleMeta('cyan', {
    icon: Network,
    sidebarBadge: 'bg-cyan-400/15 text-cyan-300',
    sidebarActiveBadge: 'bg-cyan-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0E7490] to-[#06B6D4] text-white shadow-xs',
    accentText: 'text-[#0E7490] dark:text-cyan-400'
  }),
  positions: buildModuleMeta('blue', {
    icon: Briefcase,
    sidebarBadge: 'bg-blue-400/15 text-blue-300',
    sidebarActiveBadge: 'bg-blue-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#1D4ED8] to-[#3B82F6] text-white shadow-xs',
    accentText: 'text-[#1D4ED8] dark:text-blue-400'
  }),
  'employment-contracts': buildModuleMeta('teal', {
    icon: FileBadge,
    sidebarBadge: 'bg-teal-400/15 text-teal-300',
    sidebarActiveBadge: 'bg-teal-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  }),
  'transfers-appointments': buildModuleMeta('indigo', {
    icon: ArrowRightLeft,
    sidebarBadge: 'bg-indigo-400/15 text-indigo-300',
    sidebarActiveBadge: 'bg-indigo-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#4338CA] to-[#818CF8] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  }),
  attendance: buildModuleMeta('emerald', {
    icon: Fingerprint,
    sidebarBadge: 'bg-emerald-400/15 text-emerald-300',
    sidebarActiveBadge: 'bg-emerald-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0F5C44] to-[#15966B] text-white shadow-xs',
    accentText: 'text-[#15966B] dark:text-emerald-400'
  }),
  'work-shifts': buildModuleMeta('sky', {
    icon: Clock,
    sidebarBadge: 'bg-sky-400/15 text-sky-300',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0369A1] to-[#0EA5E9] text-white shadow-xs',
    accentText: 'text-[#0369A1] dark:text-sky-400'
  }),
  holidays: buildModuleMeta('teal', {
    icon: CalendarHeart,
    sidebarBadge: 'bg-teal-400/15 text-teal-300',
    sidebarActiveBadge: 'bg-teal-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0D9488] to-[#2DD4BF] text-white shadow-xs',
    accentText: 'text-[#0D9488] dark:text-teal-400'
  }),
  leave: buildModuleMeta('indigo', {
    icon: CalendarDays,
    sidebarBadge: 'bg-indigo-400/15 text-indigo-300',
    sidebarActiveBadge: 'bg-indigo-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#4F46E5] to-[#6366F1] text-white shadow-xs',
    accentText: 'text-[#4F46E5] dark:text-indigo-400'
  }),
  payroll: buildModuleMeta('emerald', {
    icon: Banknote,
    sidebarBadge: 'bg-emerald-400/15 text-emerald-300',
    sidebarActiveBadge: 'bg-emerald-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#047857] to-[#10B981] text-white shadow-xs',
    accentText: 'text-[#047857] dark:text-emerald-400'
  }),
  payslips: buildModuleMeta('teal', {
    icon: Receipt,
    sidebarBadge: 'bg-teal-400/15 text-teal-300',
    sidebarActiveBadge: 'bg-teal-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  }),
  kpi: buildModuleMeta('rose', {
    icon: Award,
    sidebarBadge: 'bg-rose-400/15 text-rose-300',
    sidebarActiveBadge: 'bg-rose-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#BE123C] to-[#F43F5E] text-white shadow-xs',
    accentText: 'text-[#BE123C] dark:text-rose-400'
  }),
  training: buildModuleMeta('blue', {
    icon: GraduationCap,
    sidebarBadge: 'bg-blue-400/15 text-blue-300',
    sidebarActiveBadge: 'bg-blue-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#1D4ED8] to-[#0EA5E9] text-white shadow-xs',
    accentText: 'text-[#1D4ED8] dark:text-blue-400'
  }),
  welfare: buildModuleMeta('pink', {
    icon: HeartHandshake,
    sidebarBadge: 'bg-pink-400/15 text-pink-300',
    sidebarActiveBadge: 'bg-pink-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#BE185D] to-[#EC4899] text-white shadow-xs',
    accentText: 'text-[#BE185D] dark:text-pink-400'
  }),
  'business-travel': buildModuleMeta('amber', {
    icon: Plane,
    sidebarBadge: 'bg-amber-400/15 text-amber-300',
    sidebarActiveBadge: 'bg-amber-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#B45309] to-[#EA580C] text-white shadow-xs',
    accentText: 'text-[#B45309] dark:text-amber-400'
  }),
  'hrm-reports': buildModuleMeta('cyan', {
    icon: PieChart,
    sidebarBadge: 'bg-cyan-400/15 text-cyan-300',
    sidebarActiveBadge: 'bg-cyan-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0E7490] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0E7490] dark:text-cyan-400'
  })
};
