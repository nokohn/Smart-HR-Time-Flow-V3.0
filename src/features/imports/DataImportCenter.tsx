import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, FileSpreadsheet, Download, CheckCircle2, Database, Users, AlertTriangle, Mail } from 'lucide-react';
import {
  Button,
  ConfirmationDialog,
  DataTable,
  FileUploader,
  KpiCard,
  ModuleBanner,
  Select,
  StatusBadge,
  Tabs
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import {
  apiFetch,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  computeAgeYears,
  formatEmployeeEducation,
  formatGenderLabel,
  normalizeLaoText
} from '../../utils/demographics';
import { useToast } from '../../hooks/useToast';
import type {
  EmployeeRecord,
  ImportJobRecord,
  LanguageCode,
  RestrictedColumnReport,
  SanitizedImportCandidate,
  UserProfile
} from '../../types/enterprise';

interface ParseResponse {
  fileName: string;
  worksheetCount: number;
  sheetNames: string[];
  candidates: SanitizedImportCandidate[];
  restrictedColumnsDetected: RestrictedColumnReport[];
  unknownColumnsExcluded: RestrictedColumnReport[];
  totalCandidates: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  missingEmails: number;
  departmentMismatches: number;
  reconciliationSummary: ImportJobRecord['reconciliationSummary'];
}

export const DataImportCenter: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  existingEmployees: EmployeeRecord[];
  importJobs: ImportJobRecord[];
}> = ({ profile, lang, existingEmployees, importJobs }) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();

  const [importMode, setImportMode] = React.useState<ImportJobRecord['importMode']>('SKIP_DUPLICATES');
  const [parsing, setParsing] = React.useState(false);
  const [committing, setCommitting] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [analysis, setAnalysis] = React.useState<ParseResponse | null>(null);
  const [previewFilter, setPreviewFilter] = React.useState<string>('ALL');

  const canImport = ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  const handleFileUpload = async (file: File) => {
    setParsing(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Content = btoa(binary);

      const result = await apiFetch<ParseResponse>('/api/v1/imports/parse', profile, {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          base64Content,
          existingEmployees: existingEmployees.map((e) => ({
            id: e.id,
            email: e.email,
            fullNameLo: e.fullNameLo,
            departmentId: e.departmentId
          }))
        })
      });

      setAnalysis(result);
      await writeAuditLog(
        profile,
        'IMPORT_WORKBOOK_PARSED',
        'import_jobs',
        file.name,
        'SUCCESS',
        `Parsed ${result.totalCandidates} candidates; scrubbed ${result.restrictedColumnsDetected.length} restricted column definitions.`
      );
      pushToast('success', `${file.name}: ${result.totalCandidates} candidate rows inspected`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to parse workbook');
    } finally {
      setParsing(false);
    }
  };

  const handleDownloadSynthetic = async () => {
    try {
      const blob = await apiFetch<Blob>('/api/v1/imports/synthetic-fixture', profile);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LHSE_Synthetic_Employee_Fixture.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      pushToast('info', 'Downloaded 100% synthetic 8-sheet test fixture');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to download fixture');
    }
  };

  const handleCommitImport = async () => {
    if (!analysis || !canImport) return;
    setConfirmOpen(false);
    setCommitting(true);

    try {
      const now = new Date().toISOString();
      const jobId = `imp-${Date.now()}`;
      const jobRecord: ImportJobRecord = {
        id: jobId,
        organizationId: 'LHSE',
        departmentId: profile.departmentId,
        fileName: analysis.fileName,
        importMode,
        status: importMode === 'VALIDATE_ONLY' ? 'COMPLETED' : 'APPROVED',
        totalCandidates: analysis.totalCandidates,
        validRows: analysis.validRows,
        invalidRows: analysis.invalidRows,
        duplicateRows: analysis.duplicateRows,
        missingEmails: analysis.missingEmails,
        departmentMismatches: analysis.departmentMismatches,
        restrictedColumnsDetected: analysis.restrictedColumnsDetected,
        unknownColumnsExcluded: analysis.unknownColumnsExcluded,
        reconciliationSummary: analysis.reconciliationSummary,
        reviewedBy: profile.uid,
        approvedBy: profile.uid,
        createdAt: now,
        updatedAt: now,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('import_jobs', jobId, jobRecord as unknown as Record<string, unknown>);

      let committedCount = 0;
      if (importMode !== 'VALIDATE_ONLY') {
        const eligible = analysis.candidates.filter((row) => {
          if (row.validationStatus === 'INVALID') return false;
          if ((importMode === 'SKIP_DUPLICATES' || importMode === 'CREATE_NEW') && row.validationStatus === 'DUPLICATE') {
            return false;
          }
          return true;
        });

        const byEmail = new Map<string, EmployeeRecord>();
        const byNameDept = new Map<string, EmployeeRecord>();
        existingEmployees.forEach((emp) => {
          if (emp.email) byEmail.set(emp.email.trim().toLowerCase(), emp);
          byNameDept.set(`${normalizeLaoText(emp.fullNameLo)}|${emp.departmentId}`, emp);
        });

        for (let i = 0; i < eligible.length; i += 20) {
          const chunk = eligible.slice(i, i + 20);
          await Promise.all(
            chunk.map((row, offset) => {
              const seqIndex = i + offset + 1;
              const existingMatch =
                (row.email ? byEmail.get(row.email.trim().toLowerCase()) : undefined) ||
                byNameDept.get(`${normalizeLaoText(row.fullNameLo)}|${row.departmentId}`);

              if (importMode === 'APPROVED_UPDATE' && existingMatch) {
                const ageResolved = computeAgeYears(
                  row.birthDate || existingMatch.birthDate,
                  row.ageYears ?? existingMatch.ageYears
                );
                return updateScopedDoc('employees', existingMatch.id, {
                  gender: row.gender || existingMatch.gender || '',
                  birthDate: row.birthDate || existingMatch.birthDate || '',
                  ...(ageResolved !== null ? { ageYears: ageResolved } : {}),
                  educationLevel: row.educationLevel || existingMatch.educationLevel || '',
                  generalEducation: row.generalEducation || existingMatch.generalEducation || '',
                  jobPositionTitle: row.jobPositionTitle || existingMatch.jobPositionTitle || '',
                  sourceRefNo: row.sourceRefNo || existingMatch.sourceRefNo || '',
                  updatedAt: now,
                  updatedBy: profile.uid,
                  version: (existingMatch.version || 1) + 1
                });
              }

              const empId = `lhse-emp-${jobId.slice(-6)}-${seqIndex}`;
              const ageResolved = computeAgeYears(row.birthDate, row.ageYears);
              const employeePayload: EmployeeRecord = {
                id: empId,
                employeeCode: `LHSE-${String(existingEmployees.length + seqIndex).padStart(4, '0')}`,
                organizationId: 'LHSE',
                departmentId: row.departmentId,
                unitType: row.unitType,
                fullNameLo: row.fullNameLo,
                gender: row.gender || '',
                birthDate: row.birthDate || '',
                ...(ageResolved !== null ? { ageYears: ageResolved } : {}),
                educationLevel: row.educationLevel || '',
                generalEducation: row.generalEducation || '',
                email: row.email || '',
                jobPositionTitle: row.jobPositionTitle || '',
                employmentStatus: 'ACTIVE',
                accountStatus: row.email ? 'INVITED' : 'ACCOUNT_PENDING',
                sourceRefNo: row.sourceRefNo || '',
                sourceImportJobId: jobId,
                status: 'ACTIVE',
                createdAt: now,
                updatedAt: now,
                createdBy: profile.uid,
                updatedBy: profile.uid,
                version: 1
              };
              return saveScopedDoc('employees', empId, employeePayload as unknown as Record<string, unknown>);
            })
          );
          committedCount += chunk.length;
        }
      }

      await writeAuditLog(
        profile,
        'IMPORT_JOB_COMMITTED',
        'import_jobs',
        jobId,
        'SUCCESS',
        `Mode ${importMode}: committed ${committedCount} sanitized employee records.`
      );
      pushToast('success', `Import job ${jobId} completed (${committedCount} employees saved)`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setCommitting(false);
    }
  };

  if (!canImport) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
        <p className="text-sm text-[#D64545] font-semibold">
          Access Denied: Only HR_ADMIN or SUPER_ADMIN can operate the Data Import Center.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="indigo"
        icon={<FileSpreadsheet className="w-5 h-5" />}
        title={t('imports.title')}
        subtitle={t('imports.subtitle')}
        rightContent={
          <Button variant="outline" size="sm" className="bg-white/90 dark:bg-slate-900" onClick={handleDownloadSynthetic}>
            <Download className="w-4 h-4" />
            <span>{t('imports.downloadSynthetic')}</span>
          </Button>
        }
      />

      {/* Upload & Import Mode Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2">
          <FileUploader
            accept=".xlsx"
            label={parsing ? t('common.loading') : t('imports.uploadLabel')}
            helperText="Employ_Data_with_Email(1).xlsx · Header row 4 · Data row 5+ · Max 10 MB · Zero formula execution"
            disabled={parsing}
            onFileSelected={handleFileUpload}
          />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
          <Select
            label={lang === 'lo' ? 'ໂໝດການນຳເຂົ້າ' : 'Import Mode'}
            value={importMode}
            onChange={(e) => setImportMode(e.target.value as ImportJobRecord['importMode'])}
            options={[
              { value: 'VALIDATE_ONLY', label: 'VALIDATE_ONLY (Staging Audit)' },
              { value: 'SKIP_DUPLICATES', label: 'SKIP_DUPLICATES (Recommended)' },
              { value: 'CREATE_NEW', label: 'CREATE_NEW' },
              { value: 'APPROVED_UPDATE', label: 'APPROVED_UPDATE' }
            ]}
          />
          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
            <div>{t('imports.referenceTargets')}</div>
            <div>
              {lang === 'lo'
                ? 'APPROVED_UPDATE: ອັບເດດຂໍ້ມູນພະນັກງານທີ່ມີຢູ່ແລ້ວ (ເພດ, ອາຍຸ, ການສຶກສາ) ໂດຍບໍ່ສ້າງລາຍຊື່ຊ້ຳ.'
                : 'APPROVED_UPDATE: updates matched existing employees (gender, age, education) without creating duplicates.'}
            </div>
          </div>
        </div>
      </div>

      {analysis && (
        <div className="space-y-6">
          {/* Diagnostics KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <KpiCard title="Candidate Rows" value={analysis.totalCandidates} tone="primary" icon={<FileSpreadsheet className="w-4 h-4" />} />
            <KpiCard title="Valid Rows" value={analysis.validRows} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title="Invalid Rows" value={analysis.invalidRows} tone={analysis.invalidRows > 0 ? 'danger' : 'default'} icon={<ShieldAlert className="w-4 h-4" />} />
            <KpiCard title="Duplicates" value={analysis.duplicateRows} tone={analysis.duplicateRows > 0 ? 'warning' : 'default'} icon={<AlertTriangle className="w-4 h-4" />} />
            <KpiCard title="Missing Emails" value={analysis.missingEmails} subtitle="Remain ACCOUNT_PENDING" tone="info" icon={<Mail className="w-4 h-4" />} />
            <KpiCard title="Dept Mismatches" value={analysis.departmentMismatches} tone="indigo" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະການກວດສອບຂໍ້ມູນທີ່ນຳເຂົ້າ' : 'Candidate Validation Breakdown'}
              data={aggregateCounts(analysis.candidates, (c) => c.validationStatus)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຈຳນວນລາຍຊື່ທີ່ນຳເຂົ້າຕາມພະແນກ' : 'Parsed Candidates by Department'}
              data={aggregateCounts(analysis.candidates, (c) => c.departmentId)}
              color="#0755AD"
              accent="blue"
            />
          </div>

          {/* Mandatory Restricted Columns Heading (Lao required verbatim) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 text-[#D64545]">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h2 className="text-sm font-bold font-lao">{t('imports.restrictedHeading')}</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'lo'
                ? 'ສະແດງສະເພາະຊື່ຄໍລຳ, ອ້າງອີງແຫຼ່ງຂໍ້ມູນ, ຈຳນວນທີ່ພົບ ແລະ ສະຖານະການຕັດອອກເທົ່ານັ້ນ — ບໍ່ສະແດງຄ່າຂໍ້ມູນພາຍໃນເດັດຂາດ.'
                : 'Metadata, source references, counts, and exclusion policy only. Restricted cell values are never previewed, logged, or persisted.'}
            </p>
            <DataTable
              data={[...analysis.restrictedColumnsDetected, ...analysis.unknownColumnsExcluded]}
              keyExtractor={(r) => `${r.sourceColumnRef}-${r.normalizedHeader}`}
              columns={[
                { key: 'ref', header: 'Source Column', render: (r) => <span className="font-mono-tabular whitespace-nowrap">{r.sourceColumnRef}</span> },
                { key: 'header', header: 'Normalized Header', render: (r) => <span className="font-lao font-semibold">{r.normalizedHeader}</span> },
                { key: 'count', header: 'Cells Scrubbed', align: 'right', render: (r) => r.detectedCount },
                { key: 'reason', header: 'Exclusion Reason', render: (r) => r.exclusionReason },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status="LOCKED" label={r.status} /> }
              ]}
            />
          </div>

          {/* Reconciliation Box */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Reconciliation Diagnostics ({analysis.worksheetCount} sheets detected)
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
              <span>Unit Sheets Candidates: {analysis.reconciliationSummary.detectedDepartmentRows}</span>
              <span>Combined Sheet Rows: {analysis.reconciliationSummary.detectedCombinedRows}</span>
              <span>Summary Target: {analysis.reconciliationSummary.referenceTargetTotal}</span>
            </div>
            {analysis.reconciliationSummary.warnings.map((w, i) => (
              <div key={i} className="text-xs text-[#B7791F]">{w}</div>
            ))}
          </div>

          {/* Sanitized Staging Preview */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#0755AD]" />
                <span>{lang === 'lo' ? 'ຕົວຢ່າງຂໍ້ມູນທີ່ຜ່ານການກັ່ນຕອງແລ້ວ (Sanitized Staging Preview)' : 'Sanitized Staging Preview'}</span>
              </h2>
              <Button disabled={committing} onClick={() => setConfirmOpen(true)}>
                <CheckCircle2 className="w-4 h-4" />
                <span>{committing ? t('common.loading') : t('imports.commitImport')}</span>
              </Button>
            </div>

            <Tabs
              activeId={previewFilter}
              onChange={setPreviewFilter}
              items={[
                { id: 'ALL', label: `All (${analysis.candidates.length})` },
                { id: 'VALID', label: `Valid (${analysis.candidates.filter((c) => c.validationStatus === 'VALID').length})` },
                { id: 'WARNING', label: `Warnings (${analysis.candidates.filter((c) => c.validationStatus === 'WARNING').length})` },
                { id: 'DUPLICATE', label: `Duplicates (${analysis.candidates.filter((c) => c.validationStatus === 'DUPLICATE').length})` },
                { id: 'INVALID', label: `Invalid (${analysis.candidates.filter((c) => c.validationStatus === 'INVALID').length})` }
              ]}
            />

            <DataTable
              data={
                previewFilter === 'ALL'
                  ? analysis.candidates
                  : analysis.candidates.filter((c) => c.validationStatus === previewFilter)
              }
              keyExtractor={(c) => c.id}
              columns={[
                { key: 'sheet', header: 'Sheet', render: (c) => <span className="whitespace-nowrap">{c.sheetName}</span> },
                { key: 'no', header: 'No', render: (c) => <span className="font-mono-tabular">{c.sourceRefNo || '—'}</span> },
                { key: 'name', header: 'Full Name (Lao)', render: (c) => <span className="font-lao font-medium">{c.fullNameLo}</span> },
                {
                  key: 'gender',
                  header: lang === 'lo' ? 'ເພດ' : 'Gender',
                  render: (c) => <span className="whitespace-nowrap">{formatGenderLabel(c.gender, lang)}</span>
                },
                {
                  key: 'age',
                  header: lang === 'lo' ? 'ອາຍຸ' : 'Age',
                  align: 'right',
                  render: (c) => {
                    const age = computeAgeYears(c.birthDate, c.ageYears);
                    return <span className="font-mono-tabular">{age !== null ? age : '—'}</span>;
                  }
                },
                {
                  key: 'education',
                  header: lang === 'lo' ? 'ການສຶກສາ' : 'Education',
                  render: (c) => <span>{formatEmployeeEducation(c.educationLevel, c.generalEducation)}</span>
                },
                { key: 'email', header: 'Email', render: (c) => c.email || <StatusBadge status="ACCOUNT_PENDING" label="ACCOUNT_PENDING" /> },
                { key: 'pos', header: 'Position', render: (c) => c.jobPositionTitle || '—' },
                { key: 'dept', header: t('common.department'), render: (c) => <span className="font-mono-tabular font-semibold whitespace-nowrap">{c.departmentId}</span> },
                { key: 'status', header: t('common.status'), render: (c) => <StatusBadge status={c.validationStatus} /> },
                {
                  key: 'notes',
                  header: lang === 'lo' ? 'ໝາຍເຫດການກວດສອບ' : 'Validation Notes',
                  render: (c) => <span className="text-[11px] text-slate-500">{c.validationMessages.join(' · ') || 'OK'}</span>
                }
              ]}
            />
          </div>
        </div>
      )}

      {/* Historical Import Jobs Dashboard & Table */}
      <div className="space-y-4">
        <h2 className="text-sm font-semibold">{lang === 'lo' ? 'ປະຫວັດການນຳເຂົ້າຂໍ້ມູນ' : 'Import Job History'}</h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiCard title={lang === 'lo' ? 'ປະຫວັດການນຳເຂົ້າທັງໝົດ' : 'Total Import Jobs'} value={importJobs.length} tone="primary" icon={<Database className="w-4 h-4" />} />
          <KpiCard title={lang === 'lo' ? 'ອະນຸມັດບັນທຶກແລ້ວ' : 'Approved Commits'} value={importJobs.filter((j) => j.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
          <KpiCard title={lang === 'lo' ? 'ພະນັກງານໃນຖານຂໍ້ມູນປັດຈຸບັນ' : 'Current Registry Employees'} value={existingEmployees.length} tone="teal" icon={<Users className="w-4 h-4" />} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ModulePieChartCard
            title={lang === 'lo' ? 'ປະຫວັດການນຳເຂົ້າຕາມໂໝດ' : 'Import Jobs by Mode'}
            data={aggregateCounts(importJobs, (j) => j.importMode)}
            accent="indigo"
          />
          <ModuleBarChartCard
            title={lang === 'lo' ? 'ພະນັກງານໃນທະບຽນປັດຈຸບັນຕາມພະແນກ' : 'Current Employee Registry by Dept'}
            data={aggregateCounts(existingEmployees, (e) => e.departmentId)}
            color="#15966B"
            accent="emerald"
          />
        </div>

        <DataTable
          data={importJobs}
          keyExtractor={(j) => j.id}
          emptyTitle={t('common.noData')}
          columns={[
            { key: 'file', header: 'Workbook', render: (j) => j.fileName },
            { key: 'mode', header: 'Mode', render: (j) => <span className="font-mono-tabular">{j.importMode}</span> },
            { key: 'valid', header: 'Valid', align: 'right', render: (j) => j.validRows },
            { key: 'dup', header: 'Duplicates', align: 'right', render: (j) => j.duplicateRows },
            { key: 'status', header: t('common.status'), render: (j) => <StatusBadge status={j.status} /> }
          ]}
        />
      </div>

      <ConfirmationDialog
        open={confirmOpen}
        title={t('common.confirmAction')}
        message={`Confirm HR review and execute ${importMode} for ${analysis?.fileName || ''}? Missing emails will stay ACCOUNT_PENDING and restricted columns remain permanently excluded.`}
        confirmLabel={t('common.approve')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleCommitImport}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
