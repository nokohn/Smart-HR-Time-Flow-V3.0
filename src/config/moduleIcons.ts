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

export interface ModuleIconMeta {
  icon: React.FC<{ className?: string }>;
  /** Badge classes on dark navy sidebar when inactive */
  sidebarBadge: string;
  /** Badge classes on dark navy sidebar when active */
  sidebarActiveBadge: string;
  /** Badge classes on light/dark app surfaces (breadcrumbs, tiles, headers) */
  surfaceBadge: string;
  /** Accent text color for subtle highlights */
  accentText: string;
}

export const MAIN_MODULE_ICONS: Record<MainModuleId, ModuleIconMeta> = {
  hub: {
    icon: LayoutGrid,
    sidebarBadge: 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] via-[#0755AD] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  },
  dashboard: {
    icon: LayoutDashboard,
    sidebarBadge: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] to-[#0755AD] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  },
  hrm: {
    icon: Users,
    sidebarBadge: 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#2196D3] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-blue-400'
  },
  documents: {
    icon: FileText,
    sidebarBadge: 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0284C7] to-[#06B6D4] text-white shadow-xs',
    accentText: 'text-[#0284C7] dark:text-cyan-400'
  },
  procurement: {
    icon: ShoppingCart,
    sidebarBadge: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#B45309] to-[#F59E0B] text-white shadow-xs',
    accentText: 'text-[#B45309] dark:text-amber-400'
  },
  contracts: {
    icon: FileSignature,
    sidebarBadge: 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  },
  assets: {
    icon: Package,
    sidebarBadge: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#3730A3] to-[#6366F1] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  },
  fleet: {
    icon: Truck,
    sidebarBadge: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0F5C44] to-[#15966B] text-white shadow-xs',
    accentText: 'text-[#15966B] dark:text-emerald-400'
  },
  'it-office': {
    icon: Monitor,
    sidebarBadge: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0369A1] to-[#0EA5E9] text-white shadow-xs',
    accentText: 'text-[#0284C7] dark:text-sky-400'
  },
  meetings: {
    icon: Presentation,
    sidebarBadge: 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] text-white shadow-xs',
    accentText: 'text-[#5B21B6] dark:text-violet-400'
  },
  'lhse-meetings': {
    icon: Landmark,
    sidebarBadge: 'bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/30',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] to-[#0755AD] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-300'
  },
  'new-year-events': {
    icon: PartyPopper,
    sidebarBadge: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#D97706] to-[#EA580C] text-white shadow-xs',
    accentText: 'text-[#C2410C] dark:text-amber-400'
  },
  imports: {
    icon: FileSpreadsheet,
    sidebarBadge: 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#5B21B6] to-[#8B5CF6] text-white shadow-xs',
    accentText: 'text-[#6D28D9] dark:text-violet-400'
  },
  reports: {
    icon: BarChart3,
    sidebarBadge: 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  },
  admin: {
    icon: Settings,
    sidebarBadge: 'bg-slate-400/20 text-slate-200 ring-1 ring-slate-300/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#334155] to-[#475569] text-white shadow-xs',
    accentText: 'text-slate-700 dark:text-slate-300'
  },
  audit: {
    icon: ShieldCheck,
    sidebarBadge: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#1E1B4B] to-[#4338CA] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  },
  'access-permissions': {
    icon: KeyRound,
    sidebarBadge: 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0B2447] to-[#4338CA] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  },
  'user-access': {
    icon: Activity,
    sidebarBadge: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0369A1] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0369A1] dark:text-sky-400'
  },
  'security-system': {
    icon: ShieldAlert,
    sidebarBadge: 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#9F1239] to-[#E11D48] text-white shadow-xs',
    accentText: 'text-[#BE123C] dark:text-rose-400'
  },
  'system-settings': {
    icon: SlidersHorizontal,
    sidebarBadge: 'bg-slate-400/20 text-slate-200 ring-1 ring-slate-300/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#1E293B] to-[#0B2447] text-white shadow-xs',
    accentText: 'text-[#0B2447] dark:text-slate-200'
  },
  approvals: {
    icon: Inbox,
    sidebarBadge: 'bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#C2410C] to-[#F97316] text-white shadow-xs',
    accentText: 'text-[#C2410C] dark:text-orange-400'
  },
  'personal-profile': {
    icon: Contact,
    sidebarBadge: 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  },
  portal: {
    icon: UserCheck,
    sidebarBadge: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/25',
    sidebarActiveBadge: 'bg-white/20 text-white ring-1 ring-white/30',
    surfaceBadge: 'bg-gradient-to-br from-[#0D9488] to-[#15966B] text-white shadow-xs',
    accentText: 'text-[#0D9488] dark:text-teal-400'
  }
};

export const HRM_SUBMODULE_ICONS: Record<HrmSubmoduleId, ModuleIconMeta> = {
  'hr-overview': {
    icon: Users,
    sidebarBadge: 'bg-blue-400/15 text-blue-300',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#2196D3] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  },
  employees: {
    icon: UserCog,
    sidebarBadge: 'bg-sky-400/15 text-sky-300',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0284C7] to-[#38BDF8] text-white shadow-xs',
    accentText: 'text-[#0284C7] dark:text-sky-400'
  },
  'personal-profile': {
    icon: Contact,
    sidebarBadge: 'bg-cyan-400/15 text-cyan-200',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0755AD] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0755AD] dark:text-sky-400'
  },
  'employee-import': {
    icon: FileUp,
    sidebarBadge: 'bg-violet-400/15 text-violet-300',
    sidebarActiveBadge: 'bg-violet-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#6D28D9] to-[#8B5CF6] text-white shadow-xs',
    accentText: 'text-[#6D28D9] dark:text-violet-400'
  },
  departments: {
    icon: Building2,
    sidebarBadge: 'bg-indigo-400/15 text-indigo-300',
    sidebarActiveBadge: 'bg-indigo-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#3730A3] to-[#6366F1] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  },
  'org-chart': {
    icon: Network,
    sidebarBadge: 'bg-cyan-400/15 text-cyan-300',
    sidebarActiveBadge: 'bg-cyan-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0E7490] to-[#06B6D4] text-white shadow-xs',
    accentText: 'text-[#0E7490] dark:text-cyan-400'
  },
  positions: {
    icon: Briefcase,
    sidebarBadge: 'bg-blue-400/15 text-blue-300',
    sidebarActiveBadge: 'bg-blue-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#1D4ED8] to-[#3B82F6] text-white shadow-xs',
    accentText: 'text-[#1D4ED8] dark:text-blue-400'
  },
  'employment-contracts': {
    icon: FileBadge,
    sidebarBadge: 'bg-teal-400/15 text-teal-300',
    sidebarActiveBadge: 'bg-teal-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  },
  'transfers-appointments': {
    icon: ArrowRightLeft,
    sidebarBadge: 'bg-indigo-400/15 text-indigo-300',
    sidebarActiveBadge: 'bg-indigo-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#4338CA] to-[#818CF8] text-white shadow-xs',
    accentText: 'text-[#4338CA] dark:text-indigo-400'
  },
  attendance: {
    icon: Fingerprint,
    sidebarBadge: 'bg-emerald-400/15 text-emerald-300',
    sidebarActiveBadge: 'bg-emerald-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0F5C44] to-[#15966B] text-white shadow-xs',
    accentText: 'text-[#15966B] dark:text-emerald-400'
  },
  'work-shifts': {
    icon: Clock,
    sidebarBadge: 'bg-sky-400/15 text-sky-300',
    sidebarActiveBadge: 'bg-sky-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0369A1] to-[#0EA5E9] text-white shadow-xs',
    accentText: 'text-[#0369A1] dark:text-sky-400'
  },
  holidays: {
    icon: CalendarHeart,
    sidebarBadge: 'bg-teal-400/15 text-teal-300',
    sidebarActiveBadge: 'bg-teal-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0D9488] to-[#2DD4BF] text-white shadow-xs',
    accentText: 'text-[#0D9488] dark:text-teal-400'
  },
  leave: {
    icon: CalendarDays,
    sidebarBadge: 'bg-indigo-400/15 text-indigo-300',
    sidebarActiveBadge: 'bg-indigo-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#4F46E5] to-[#6366F1] text-white shadow-xs',
    accentText: 'text-[#4F46E5] dark:text-indigo-400'
  },
  payroll: {
    icon: Banknote,
    sidebarBadge: 'bg-emerald-400/15 text-emerald-300',
    sidebarActiveBadge: 'bg-emerald-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#047857] to-[#10B981] text-white shadow-xs',
    accentText: 'text-[#047857] dark:text-emerald-400'
  },
  payslips: {
    icon: Receipt,
    sidebarBadge: 'bg-teal-400/15 text-teal-300',
    sidebarActiveBadge: 'bg-teal-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xs',
    accentText: 'text-[#0F766E] dark:text-teal-400'
  },
  kpi: {
    icon: Award,
    sidebarBadge: 'bg-rose-400/15 text-rose-300',
    sidebarActiveBadge: 'bg-rose-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#BE123C] to-[#F43F5E] text-white shadow-xs',
    accentText: 'text-[#BE123C] dark:text-rose-400'
  },
  training: {
    icon: GraduationCap,
    sidebarBadge: 'bg-blue-400/15 text-blue-300',
    sidebarActiveBadge: 'bg-blue-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#1D4ED8] to-[#0EA5E9] text-white shadow-xs',
    accentText: 'text-[#1D4ED8] dark:text-blue-400'
  },
  welfare: {
    icon: HeartHandshake,
    sidebarBadge: 'bg-pink-400/15 text-pink-300',
    sidebarActiveBadge: 'bg-pink-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#BE185D] to-[#EC4899] text-white shadow-xs',
    accentText: 'text-[#BE185D] dark:text-pink-400'
  },
  'business-travel': {
    icon: Plane,
    sidebarBadge: 'bg-amber-400/15 text-amber-300',
    sidebarActiveBadge: 'bg-amber-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#B45309] to-[#EA580C] text-white shadow-xs',
    accentText: 'text-[#B45309] dark:text-amber-400'
  },
  'hrm-reports': {
    icon: PieChart,
    sidebarBadge: 'bg-cyan-400/15 text-cyan-300',
    sidebarActiveBadge: 'bg-cyan-400/30 text-white',
    surfaceBadge: 'bg-gradient-to-br from-[#0E7490] to-[#0284C7] text-white shadow-xs',
    accentText: 'text-[#0E7490] dark:text-cyan-400'
  }
};
