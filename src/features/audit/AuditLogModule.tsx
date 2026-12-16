import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Download,
  FileText,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Users,
  Activity
} from 'lucide-react';
import {
  Button,
  DataTable,
  DatePicker,
  ErrorState,
  FilterPanel,
  KpiCard,
  Modal,
  ModuleBanner,
  SearchBox,
  Select,
  StatusBadge,
  type ColumnDef
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { useToast } from '../../hooks/useToast';
import {
  exportRowsToCsv,
  formatVientianeDateTime,
  writeAuditLog
} from '../../services/firestoreService';
import type {
  AuditLogRecord,
  LanguageCode,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

export const AuditLogModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  auditLogs: AuditLogRecord[];
  selectedDepartment: string;
}> = ({ profile, lang, units, auditLogs, selectedDepartment }) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();

  const canViewAudit = ['SUPER_ADMIN', 'HR_ADMIN', 'AUDITOR'].includes(profile.roleTemplate);

  const [search, setSearch] = React.useState('');
  const [outcomeFilter, setOutcomeFilter] = React.useState<'ALL' | 'SUCCESS' | 'DENIED' | 'FAILED'>('ALL');
  const [deptFilter, setDeptFilter] = React.useState<string>('ALL');
  const [resourceFilter, setResourceFilter] = React.useState<string>('ALL');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');

  const [selectedEvent, setSelectedEvent] = React.useState<AuditLogRecord | null>(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = React.useState(false);

  const effectiveDept = deptFilter !== 'ALL' ? deptFilter : selectedDepartment;

  const resourceTypes = React.useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((l) => {
      if (l.resourceType) set.add(l.resourceType);
    });
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...auditLogs]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .filter((log) => {
        if (effectiveDept !== 'ALL' && log.departmentId !== effectiveDept) return false;
        if (outcomeFilter !== 'ALL' && log.outcome !== outcomeFilter) return false;
        if (resourceFilter !== 'ALL' && log.resourceType !== resourceFilter) return false;

        const isoDay = (log.createdAt || '').slice(0, 10);
        if (dateFrom && isoDay && isoDay < dateFrom) return false;
        if (dateTo && isoDay && isoDay > dateTo) return false;

        if (q) {
          const hay = [
            log.actorEmail || '',
            log.actorUid || '',
            log.action || '',
            log.resourceType || '',
            log.resourceId || '',
            log.summary || '',
            log.departmentId || ''
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [auditLogs, effectiveDept, outcomeFilter, resourceFilter, dateFrom, dateTo, search]);

  if (!canViewAudit) {
    return (
      <ErrorState
        title={lang === 'lo' ? 'ບໍ່ມີສິດເຂົ້າເຖິງບັນທຶກການກວດສອບ' : 'Access Denied'}
        message={
          lang === 'lo'
            ? 'ສະເພາະ SUPER_ADMIN, HR_ADMIN ຫຼື AUDITOR ເທົ່ານັ້ນທີ່ສາມາດເບິ່ງ ແລະ ສົ່ງອອກ Audit Log.'
            : 'Only SUPER_ADMIN, HR_ADMIN, or AUDITOR can inspect and export compliance audit logs.'
        }
      />
    );
  }

  const successCount = filteredLogs.filter((l) => l.outcome === 'SUCCESS').length;
  const issueCount = filteredLogs.filter((l) => l.outcome === 'DENIED' || l.outcome === 'FAILED').length;
  const uniqueActors = new Set(filteredLogs.map((l) => l.actorEmail || l.actorUid).filter(Boolean)).size;

  const topActions = React.useMemo(() => {
    return aggregateCounts(filteredLogs, (l) => l.action)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [filteredLogs]);

  const handleExportCsv = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const filename = `lhse-audit-logs-${today}.csv`;
    exportRowsToCsv(
      filename,
      ['Timestamp (Asia/Vientiane)', 'Actor Email', 'Actor UID', 'Department', 'Action', 'Resource Type', 'Resource ID', 'Outcome', 'Summary'],
      filteredLogs.map((l) => [
        formatVientianeDateTime(l.createdAt),
        l.actorEmail || '',
        l.actorUid || '',
        l.departmentId || '',
        l.action || '',
        l.resourceType || '',
        l.resourceId || '',
        l.outcome || '',
        l.summary || ''
      ])
    );
    await writeAuditLog(
      profile,
      'AUDIT_LOG_EXPORTED_CSV',
      'audit_logs',
      filename,
      'SUCCESS',
      `Exported ${filteredLogs.length} audit log records to CSV (dept=${effectiveDept}, outcome=${outcomeFilter}).`
    ).catch(() => {});
    pushToast('success', lang === 'lo' ? `ສົ່ງອອກ CSV ແລ້ວ (${filteredLogs.length} ລາຍການ)` : `Exported ${filteredLogs.length} records to CSV`);
  };

  const handleTriggerPdfPrint = async () => {
    await writeAuditLog(
      profile,
      'AUDIT_LOG_EXPORTED_PDF',
      'audit_logs',
      `compliance-pdf-${new Date().toISOString().slice(0, 10)}`,
      'SUCCESS',
      `Prepared PDF compliance report for ${filteredLogs.length} audit records (dept=${effectiveDept}, outcome=${outcomeFilter}).`
    ).catch(() => {});
    setPdfPreviewOpen(false);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const columns: Array<ColumnDef<AuditLogRecord>> = [
    {
      key: 'time',
      header: lang === 'lo' ? 'ວັນທີ / ເວລາ' : 'Timestamp',
      sortValue: (r) => r.createdAt || '',
      render: (r) => <span className="font-mono-tabular whitespace-nowrap">{formatVientianeDateTime(r.createdAt)}</span>
    },
    {
      key: 'actor',
      header: lang === 'lo' ? 'ຜູ້ດຳເນີນການ' : 'Actor',
      sortValue: (r) => r.actorEmail || r.actorUid || '',
      render: (r) => (
        <div>
          <div className="font-medium text-xs">{r.actorEmail || r.actorUid}</div>
          {r.actorUid && <div className="text-[11px] font-mono-tabular text-slate-500 truncate max-w-[180px]">{r.actorUid}</div>}
        </div>
      )
    },
    {
      key: 'action',
      header: lang === 'lo' ? 'ກິດຈະກຳ (Action)' : 'Action',
      sortValue: (r) => r.action,
      render: (r) => <span className="font-mono-tabular font-semibold text-xs text-[#0B2447] dark:text-sky-300">{r.action}</span>
    },
    {
      key: 'dept',
      header: t('common.department'),
      sortValue: (r) => r.departmentId,
      render: (r) => <span className="font-mono-tabular whitespace-nowrap">{r.departmentId || 'LHSE'}</span>
    },
    {
      key: 'resource',
      header: lang === 'lo' ? 'ຊັບພະຍາກອນ' : 'Resource',
      sortValue: (r) => `${r.resourceType}:${r.resourceId || ''}`,
      render: (r) => (
        <span className="font-mono-tabular text-xs">
          {r.resourceType}
          {r.resourceId ? `:${r.resourceId}` : ''}
        </span>
      )
    },
    {
      key: 'outcome',
      header: lang === 'lo' ? 'ຜົນລັບ' : 'Outcome',
      sortValue: (r) => r.outcome,
      render: (r) => (
        <StatusBadge
          status={r.outcome === 'SUCCESS' ? 'APPROVED' : r.outcome === 'DENIED' ? 'LOCKED' : 'FAILED'}
          label={r.outcome}
        />
      )
    },
    {
      key: 'summary',
      header: lang === 'lo' ? 'ລາຍລະອຽດ' : 'Summary',
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 max-w-xs">{r.summary || '—'}</span>
    }
  ];

  const generatedAtLabel = formatVientianeDateTime(new Date().toISOString());

  return (
    <>
      {/* Interactive Screen Dashboard & Modals */}
      <div className="no-print space-y-6">
        <ModuleBanner
          tone="indigo"
          icon={<ShieldCheck className="w-5 h-5" />}
          title={t('modules.audit')}
          subtitle={
            lang === 'lo'
              ? 'ບັນທຶກການກວດສອບຄວາມປອດໄພແບບບໍ່ສາມາດແກ້ໄຂໄດ້ ແລະ ລາຍງານເພື່ອການກວດສອບ (Compliance CSV / PDF)'
              : 'Immutable Enterprise Audit Trail & Compliance Reporting (CSV / PDF)'
          }
          rightContent={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="bg-white/95 dark:bg-slate-900"
                onClick={handleExportCsv}
                disabled={filteredLogs.length === 0}
              >
                <Download className="w-4 h-4" />
                {lang === 'lo' ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
              </Button>
              <Button
                size="sm"
                className="bg-white text-[#1E1B4B] hover:bg-indigo-50 border border-white/40"
                onClick={() => setPdfPreviewOpen(true)}
                disabled={filteredLogs.length === 0}
              >
                <Printer className="w-4 h-4" />
                {lang === 'lo' ? 'ລາຍງານ PDF' : 'Export PDF Report'}
              </Button>
            </div>
          }
        />

        {/* Audit KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title={lang === 'lo' ? 'ເຫດການໃນຂອບເຂດ' : 'Total Events'}
            value={filteredLogs.length}
            subtitle={lang === 'lo' ? `ຈາກທັງໝົດ ${auditLogs.length} ລາຍການ` : `Out of ${auditLogs.length} logged`}
            tone="indigo"
            icon={<Activity className="w-4 h-4" />}
          />
          <KpiCard
            title={lang === 'lo' ? 'ດຳເນີນການສຳເລັດ' : 'Successful Events'}
            value={successCount}
            subtitle={filteredLogs.length ? `${Math.round((successCount / filteredLogs.length) * 100)}% success rate` : '0%'}
            tone="success"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
          <KpiCard
            title={lang === 'lo' ? 'ຖືກປະຕິເສດ / ລົ້ມເຫຼວ' : 'Denied / Failed'}
            value={issueCount}
            subtitle={lang === 'lo' ? 'ເຫດການຄວບຄຸມສິດ ແລະ ຂໍ້ຜິດພາດ' : 'Access denials & errors'}
            tone={issueCount > 0 ? 'danger' : 'teal'}
            icon={<ShieldAlert className="w-4 h-4" />}
          />
          <KpiCard
            title={lang === 'lo' ? 'ຜູ້ດຳເນີນການທີ່ແຕກຕ່າງ' : 'Unique Actors'}
            value={uniqueActors}
            subtitle={lang === 'lo' ? 'ບັນຊີທີ່ມີການເຄື່ອນໄຫວ' : 'Distinct user accounts'}
            tone="primary"
            icon={<Users className="w-4 h-4" />}
          />
        </div>

        {/* Analytics Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <ModuleBarChartCard
            title={lang === 'lo' ? 'ກິດຈະກຳທີ່ເກີດຂຶ້ນສູງສຸດ' : 'Top Audit Actions'}
            subtitle={lang === 'lo' ? '8 ອັນດັບກິດຈະກຳຫຼັກ' : 'Top 8 actions in filtered scope'}
            data={topActions}
            color="#4F46E5"
            accent="indigo"
          />
          <ModulePieChartCard
            title={lang === 'lo' ? 'ສັດສ່ວນຜົນລັບເຫດການ' : 'Outcome Distribution'}
            subtitle="SUCCESS / DENIED / FAILED"
            data={aggregateCounts(filteredLogs, (l) => l.outcome)}
            accent="emerald"
          />
          <ModuleBarChartCard
            title={lang === 'lo' ? 'ບັນທຶກການກວດສອບຕາມພະແນກ' : 'Audit Events by Department'}
            subtitle={lang === 'lo' ? 'ແຈກຢາຍຕາມພະແນກ' : 'Scoped department volume'}
            data={aggregateCounts(filteredLogs, (l) => l.departmentId)}
            color="#0755AD"
            accent="blue"
          />
        </div>

        {/* Multi-criteria Compliance Filters */}
        <FilterPanel
          onReset={() => {
            setSearch('');
            setOutcomeFilter('ALL');
            setDeptFilter('ALL');
            setResourceFilter('ALL');
            setDateFrom('');
            setDateTo('');
          }}
        >
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder={lang === 'lo' ? 'ຄົ້ນຫາ Actor, Action, Resource, ລາຍລະອຽດ...' : 'Search actor, action, resource, summary...'}
            className="w-64"
          />
          <Select
            label={lang === 'lo' ? 'ຜົນລັບ' : 'Outcome'}
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value as 'ALL' | 'SUCCESS' | 'DENIED' | 'FAILED')}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທຸກຜົນລັບ' : 'All Outcomes' },
              { value: 'SUCCESS', label: 'SUCCESS' },
              { value: 'DENIED', label: 'DENIED' },
              { value: 'FAILED', label: 'FAILED' }
            ]}
          />
          <Select
            label={t('common.department')}
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            options={[
              { value: 'ALL', label: t('common.allDepartments') },
              ...units.map((u) => ({ value: u.departmentId, label: `${u.code} · ${u.nameLo}` }))
            ]}
          />
          <Select
            label={lang === 'lo' ? 'ຊັບພະຍາກອນ' : 'Resource Type'}
            value={resourceFilter}
            onChange={(e) => setResourceFilter(e.target.value)}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທຸກປະເພດ' : 'All Resources' },
              ...resourceTypes.map((rt) => ({ value: rt, label: rt }))
            ]}
          />
          <DatePicker
            label={lang === 'lo' ? 'ແຕ່ວັນທີ' : 'From'}
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <DatePicker
            label={lang === 'lo' ? 'ເຖິງວັນທີ' : 'To'}
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </FilterPanel>

        {/* Immutable Audit Ledger Table */}
        <DataTable
          data={filteredLogs}
          columns={columns}
          keyExtractor={(r) => r.id}
          emptyTitle={lang === 'lo' ? 'ບໍ່ພົບບັນທຶກການກວດສອບຕາມເງື່ອນໄຂ' : 'No matching audit events'}
          onRowClick={(r) => setSelectedEvent(r)}
        />

        {/* Immutable Event Detail Modal */}
        <Modal
          open={Boolean(selectedEvent)}
          onClose={() => setSelectedEvent(null)}
          title={lang === 'lo' ? 'ລາຍລະອຽດບັນທຶກການກວດສອບ (Immutable)' : 'Audit Event Detail (Immutable)'}
        >
          {selectedEvent && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="font-mono-tabular font-bold text-sm text-[#0B2447] dark:text-sky-300">
                    {selectedEvent.action}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                    ID: {selectedEvent.id}
                  </div>
                </div>
                <StatusBadge
                  status={selectedEvent.outcome === 'SUCCESS' ? 'APPROVED' : selectedEvent.outcome === 'DENIED' ? 'LOCKED' : 'FAILED'}
                  label={selectedEvent.outcome}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                <div>
                  <div className="text-slate-500">{lang === 'lo' ? 'ວັນທີ/ເວລາ (Vientiane)' : 'Timestamp (Vientiane)'}</div>
                  <div className="font-mono-tabular font-semibold mt-0.5">{formatVientianeDateTime(selectedEvent.createdAt)}</div>
                </div>
                <div>
                  <div className="text-slate-500">{lang === 'lo' ? 'ພະແນກ' : 'Department Scope'}</div>
                  <div className="font-mono-tabular font-semibold mt-0.5">{selectedEvent.departmentId || 'LHSE'}</div>
                </div>
                <div>
                  <div className="text-slate-500">{lang === 'lo' ? 'ຜູ້ດຳເນີນການ' : 'Actor Email'}</div>
                  <div className="font-semibold mt-0.5 break-all">{selectedEvent.actorEmail || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">{lang === 'lo' ? 'ລະຫັດຜູ້ໃຊ້ (UID)' : 'Actor UID'}</div>
                  <div className="font-mono-tabular mt-0.5 break-all">
                    {selectedEvent.actorUid}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{lang === 'lo' ? 'ຊັບພະຍາກອນ' : 'Resource Target'}</div>
                  <div className="font-mono-tabular font-semibold mt-0.5">
                    {selectedEvent.resourceType}
                    {selectedEvent.resourceId ? `:${selectedEvent.resourceId}` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{lang === 'lo' ? 'ອົງກອນ' : 'Organization'}</div>
                  <div className="font-mono-tabular font-semibold mt-0.5">{selectedEvent.organizationId}</div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'lo' ? 'ສະຫຼຸບເຫດການ (Summary)' : 'Event Summary'}
                </div>
                <div className="p-3 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 leading-relaxed">
                  {selectedEvent.summary || '—'}
                </div>
              </div>

              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => setSelectedEvent(null)}>
                  {t('common.close')}
                </Button>
              </div>
            </div>
          )}
        </Modal>

        {/* Compliance PDF Preview Modal */}
        <Modal
          open={pdfPreviewOpen}
          onClose={() => setPdfPreviewOpen(false)}
          title={lang === 'lo' ? 'ຕົວຢ່າງລາຍງານການກວດສອບ PDF (Compliance Report)' : 'Compliance Audit PDF Report Preview'}
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2">
              <div className="flex items-center gap-2 font-bold text-[#0B2447] dark:text-slate-100 text-sm">
                <FileText className="w-4 h-4 text-[#4F46E5]" />
                <span>LHSE Enterprise Compliance Audit Report</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <div>Exporter: <strong>{profile.email}</strong> ({profile.roleTemplate})</div>
                <div>Generated: <span className="font-mono-tabular">{generatedAtLabel}</span></div>
                <div>Department Filter: <strong className="font-mono-tabular">{effectiveDept}</strong></div>
                <div>Outcome Filter: <strong className="font-mono-tabular">{outcomeFilter}</strong></div>
                <div>Date Window: <span className="font-mono-tabular">{dateFrom || 'Start'} → {dateTo || 'Latest'}</span></div>
                <div>Records Included: <strong className="font-mono-tabular">{filteredLogs.length}</strong></div>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
              <table className="w-full text-[11px] text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">Timestamp</th>
                    <th className="px-2.5 py-2 font-semibold">Actor</th>
                    <th className="px-2.5 py-2 font-semibold">Action</th>
                    <th className="px-2.5 py-2 font-semibold">Resource</th>
                    <th className="px-2.5 py-2 font-semibold">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLogs.slice(0, 15).map((l) => (
                    <tr key={l.id}>
                      <td className="px-2.5 py-1.5 font-mono-tabular whitespace-nowrap">{formatVientianeDateTime(l.createdAt)}</td>
                      <td className="px-2.5 py-1.5 truncate max-w-[140px]">{l.actorEmail || l.actorUid}</td>
                      <td className="px-2.5 py-1.5 font-mono-tabular font-semibold">{l.action}</td>
                      <td className="px-2.5 py-1.5 font-mono-tabular">{l.resourceType}</td>
                      <td className="px-2.5 py-1.5 font-semibold">{l.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredLogs.length > 15 && (
                <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800">
                  + {filteredLogs.length - 15} additional records will be printed in the full A4 Landscape PDF compliance report.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setPdfPreviewOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" onClick={handleTriggerPdfPrint}>
                <Printer className="w-4 h-4" />
                {lang === 'lo' ? 'ພິມ / ບັນທຶກເປັນ PDF' : 'Print / Save as PDF'}
              </Button>
            </div>
          </div>
        </Modal>
      </div>

      {/* Dedicated A4 Landscape Printable Compliance Sheet (hidden on screen, active on print / Save-as-PDF) */}
      <div className="hidden print-only text-slate-900 space-y-4">
        <div className="border-b-2 border-[#0B2447] pb-3 flex items-start justify-between gap-4">
          <div>
            <div className="text-base font-bold text-[#0B2447]">
              ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE) — Lao State Enterprise Holding
            </div>
            <div className="text-sm font-semibold text-[#0755AD] mt-0.5">
              Immutable Compliance Audit Trail Report
            </div>
          </div>
          <div className="text-right text-[11px] font-mono-tabular space-y-0.5">
            <div>Generated: {generatedAtLabel} (Asia/Vientiane)</div>
            <div>Exporter: {profile.email} ({profile.roleTemplate})</div>
            <div>Scope: Dept={effectiveDept} · Outcome={outcomeFilter} · Records={filteredLogs.length}</div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 text-xs border border-slate-300 rounded p-2.5 bg-slate-50">
          <div>Total Filtered Events: <strong className="font-mono-tabular">{filteredLogs.length}</strong></div>
          <div>Successful: <strong className="font-mono-tabular text-emerald-700">{successCount}</strong></div>
          <div>Denied / Failed: <strong className="font-mono-tabular text-rose-700">{issueCount}</strong></div>
          <div>Unique Actors: <strong className="font-mono-tabular">{uniqueActors}</strong></div>
        </div>

        <table className="w-full text-[10px] text-left border-collapse border border-slate-300">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300">
              <th className="p-1.5 border border-slate-300">Timestamp</th>
              <th className="p-1.5 border border-slate-300">Actor</th>
              <th className="p-1.5 border border-slate-300">Actor UID</th>
              <th className="p-1.5 border border-slate-300">Dept</th>
              <th className="p-1.5 border border-slate-300">Action</th>
              <th className="p-1.5 border border-slate-300">Resource</th>
              <th className="p-1.5 border border-slate-300">Outcome</th>
              <th className="p-1.5 border border-slate-300">Summary</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.map((l) => (
              <tr key={l.id} className="break-inside-avoid border-b border-slate-200">
                <td className="p-1.5 border border-slate-300 font-mono-tabular whitespace-nowrap">
                  {formatVientianeDateTime(l.createdAt)}
                </td>
                <td className="p-1.5 border border-slate-300">{l.actorEmail || l.actorUid}</td>
                <td className="p-1.5 border border-slate-300 font-mono-tabular">{l.actorUid}</td>
                <td className="p-1.5 border border-slate-300 font-mono-tabular">{l.departmentId || 'LHSE'}</td>
                <td className="p-1.5 border border-slate-300 font-mono-tabular font-semibold">{l.action}</td>
                <td className="p-1.5 border border-slate-300 font-mono-tabular">
                  {l.resourceType}{l.resourceId ? `:${l.resourceId}` : ''}
                </td>
                <td className="p-1.5 border border-slate-300 font-semibold">{l.outcome}</td>
                <td className="p-1.5 border border-slate-300">{l.summary || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="pt-4 border-t border-slate-300 flex justify-between text-[10px] text-slate-600">
          <span>LHSE Smart-HR-Time Flow V3.0 · Append-Only Firestore Compliance Ledger</span>
          <span>Authorized Verification Signature: __________________________</span>
        </div>
      </div>
    </>
  );
};
