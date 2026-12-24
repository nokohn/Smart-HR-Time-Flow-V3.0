import ExcelJS from 'exceljs';
import { z } from 'zod';

const kpiScoreStatusSchema = z.enum([
  'EXCELLENT',
  'ON_TARGET',
  'NEEDS_ATTENTION',
  'CRITICAL',
  'NO_DATA'
]);

const budgetStatusSchema = z.enum([
  'ON_TRACK',
  'NEAR_LIMIT',
  'OVER_BUDGET',
  'NO_BUDGET'
]);

export const executiveDashboardExportSchema = z.object({
  lang: z.enum(['lo', 'en']).default('lo'),
  organizationName: z.string().min(1).max(200),
  scopeLabel: z.string().min(1).max(200),
  fiscalYear: z.number().int().min(2020).max(2100),
  generatedAtLabel: z.string().min(1).max(100),
  preparedBy: z.string().min(1).max(160),
  preparedRoleLabel: z.string().min(1).max(120),
  summary: z.object({
    activeEmployees: z.number().int().min(0),
    totalEmployees: z.number().int().min(0),
    todayAttendanceEvents: z.number().int().min(0),
    pendingLeaves: z.number().int().min(0),
    approvedOtHours: z.number().min(0).optional().default(0),
    totalNetPayrollLak: z.number().nullable(),
    payrollRecordCount: z.number().int().min(0),
    scopedDocuments: z.number().int().min(0),
    inReviewDocuments: z.number().int().min(0),
    openProcurementLak: z.number().min(0),
    procurementCount: z.number().int().min(0),
    activeContracts: z.number().int().min(0),
    totalContracts: z.number().int().min(0),
    scopedAssets: z.number().int().min(0),
    availableVehicles: z.number().int().min(0),
    totalVehicles: z.number().int().min(0),
    overallKpiScore: z.number().min(0).max(100).nullable(),
    overallKpiDelta: z.number().min(-100).max(100).nullable(),
    totalKpiEvaluations: z.number().int().min(0),
    approvedKpiEvaluations: z.number().int().min(0),
    latestKpiCycle: z.string().max(64).nullable()
  }),
  workforceByDepartment: z
    .array(
      z.object({
        code: z.string().max(64),
        name: z.string().max(200),
        employees: z.number().int().min(0)
      })
    )
    .max(200),
  kpiScorecards: z
    .array(
      z.object({
        code: z.string().max(64),
        name: z.string().max(200),
        latestScore: z.number().min(0).max(100).nullable(),
        previousScore: z.number().min(0).max(100).nullable(),
        delta: z.number().min(-100).max(100).nullable(),
        avgScore: z.number().min(0).max(100).nullable(),
        status: kpiScoreStatusSchema,
        evalCount: z.number().int().min(0),
        approvedCount: z.number().int().min(0),
        approvedRatePct: z.number().min(0).max(100),
        latestCycleLabel: z.string().max(64).nullable()
      })
    )
    .max(200),
  kpiTrends: z.object({
    departments: z
      .array(
        z.object({
          departmentId: z.string().max(64),
          code: z.string().max(64),
          name: z.string().max(200)
        })
      )
      .max(100),
    points: z
      .array(
        z.object({
          quarterLabel: z.string().max(64),
          orgAvg: z.number().min(0).max(100).nullable(),
          evalCount: z.number().int().min(0),
          scoresByDept: z.record(z.string().max(64), z.number().min(0).max(100).nullable())
        })
      )
      .max(120)
  }),
  budgetTracking: z.object({
    includePayroll: z.boolean(),
    includeCommitted: z.boolean(),
    totalAllocatedLak: z.number(),
    totalActualLak: z.number(),
    totalCommittedLak: z.number(),
    totalTrackedSpendLak: z.number(),
    netVarianceLak: z.number(),
    overallUtilizationPct: z.number(),
    rows: z
      .array(
        z.object({
          departmentCode: z.string().max(64),
          departmentName: z.string().max(200),
          allocatedBudgetLak: z.number(),
          procurementActualLak: z.number(),
          travelOpsAssetsActualLak: z.number(),
          payrollActualLak: z.number(),
          committedLak: z.number(),
          trackedSpendLak: z.number(),
          varianceLak: z.number(),
          utilizationPct: z.number(),
          status: budgetStatusSchema
        })
      )
      .max(200)
  })
});

export type ExecutiveDashboardExportPayload = z.infer<typeof executiveDashboardExportSchema>;

const FONT_NAME = 'Phetsarath OT';
const NAVY_FILL = 'FF0B2447';
const SUB_HEADER_FILL = 'FF1E3A5F';
const TABLE_HEADER_FILL = 'FF15345B';
const ZEBRA_FILL = 'FFF8FAFC';
const TOTAL_FILL = 'FFEFF6FF';
const BORDER_COLOR = 'FFCBD5E1';

/** Prevent spreadsheet formula injection on string cells (including leading whitespace/newline/pipe bypasses). */
export function sanitizeExcelText(value: string | null | undefined): string {
  const str = value ?? '';
  if (/^[\s\u00A0]*[=+\-@|]|^[\t\r\n]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

const safeText = sanitizeExcelText;

function translateKpiStatus(status: z.infer<typeof kpiScoreStatusSchema>, isLo: boolean): string {
  switch (status) {
    case 'EXCELLENT':
      return isLo ? 'ດີເລີດ (≥85)' : 'Excellent (≥85)';
    case 'ON_TARGET':
      return isLo ? 'ຕາມເປົ້າໝາຍ (75–84)' : 'On Target (75–84)';
    case 'NEEDS_ATTENTION':
      return isLo ? 'ຄວນປັບປຸງ (60–74)' : 'Needs Attention (60–74)';
    case 'CRITICAL':
      return isLo ? 'ຕ່ຳກວ່າເກນ (<60)' : 'Critical (<60)';
    default:
      return isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນ' : 'No Data';
  }
}

function kpiStatusFill(status: z.infer<typeof kpiScoreStatusSchema>): { bg: string; fg: string } {
  switch (status) {
    case 'EXCELLENT':
      return { bg: 'FFD1FAE5', fg: 'FF065F46' };
    case 'ON_TARGET':
      return { bg: 'FFDBEAFE', fg: 'FF1E40AF' };
    case 'NEEDS_ATTENTION':
      return { bg: 'FFFEF3C7', fg: 'FF92400E' };
    case 'CRITICAL':
      return { bg: 'FFFEE2E2', fg: 'FF991B1B' };
    default:
      return { bg: 'FFF1F5F9', fg: 'FF475569' };
  }
}

function translateBudgetStatus(status: z.infer<typeof budgetStatusSchema>, isLo: boolean): string {
  switch (status) {
    case 'ON_TRACK':
      return isLo ? 'ຢູ່ໃນແຜນ' : 'On Track';
    case 'NEAR_LIMIT':
      return isLo ? 'ໃກ້ເກີນງົບ' : 'Near Limit';
    case 'OVER_BUDGET':
      return isLo ? 'ເກີນງົບປະມານ' : 'Over Budget';
    default:
      return isLo ? 'ຍັງບໍ່ໄດ້ຕັ້ງງົບ' : 'No Budget';
  }
}

function budgetStatusFill(status: z.infer<typeof budgetStatusSchema>): { bg: string; fg: string } {
  switch (status) {
    case 'ON_TRACK':
      return { bg: 'FFD1FAE5', fg: 'FF065F46' };
    case 'NEAR_LIMIT':
      return { bg: 'FFFEF3C7', fg: 'FF92400E' };
    case 'OVER_BUDGET':
      return { bg: 'FFFEE2E2', fg: 'FF991B1B' };
    default:
      return { bg: 'FFF1F5F9', fg: 'FF475569' };
  }
}

function applyThinBorders(row: ExcelJS.Row, colCount: number) {
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.border = {
      top: { style: 'thin', color: { argb: BORDER_COLOR } },
      bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
      left: { style: 'thin', color: { argb: BORDER_COLOR } },
      right: { style: 'thin', color: { argb: BORDER_COLOR } }
    };
  }
}

function styleBanner(
  sheet: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string
) {
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = safeText(title);
  titleCell.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 30;

  sheet.mergeCells(2, 1, 2, colCount);
  const subCell = sheet.getCell(2, 1);
  subCell.value = safeText(subtitle);
  subCell.font = { name: FONT_NAME, size: 10, italic: false, color: { argb: 'FFE2E8F0' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_HEADER_FILL } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 22;
}

function styleTableHeader(row: ExcelJS.Row, colCount: number) {
  row.height = 24;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TABLE_HEADER_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'right', wrapText: true };
  }
  applyThinBorders(row, colCount);
}

export async function generateExecutiveDashboardExcelBuffer(
  payload: ExecutiveDashboardExportPayload,
  options: { canViewSensitive: boolean }
): Promise<Buffer> {
  const isLo = payload.lang === 'lo';
  const allowSensitive = options.canViewSensitive;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LHSE Smart-HR-Time Flow';
  workbook.created = new Date();
  workbook.modified = new Date();

  const subtitleText = `${payload.organizationName} · ${payload.scopeLabel} · ${isLo ? 'ປີງົບປະມານ' : 'FY'} ${payload.fiscalYear} · ${payload.generatedAtLabel}`;

  // =========================================================================
  // SHEET 1: EXECUTIVE SUMMARY
  // =========================================================================
  const summarySheet = workbook.addWorksheet(isLo ? 'ສະຫຼຸບຜູ້ບໍລິຫານ' : 'Executive Summary', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 }
  });
  summarySheet.columns = [
    { width: 36 },
    { width: 26 },
    { width: 34 },
    { width: 18 }
  ];

  styleBanner(
    summarySheet,
    4,
    isLo ? 'ລາຍງານສະຫຼຸບສຳລັບຜູ້ບໍລິຫານ (Executive Dashboard)' : 'Executive Dashboard Summary Report',
    subtitleText
  );

  // Report Metadata
  const metaRows: Array<[string, string, string, string]> = [
    [
      isLo ? 'ອົງກອນ' : 'Organization',
      payload.organizationName,
      isLo ? 'ຜູ້ສ້າງລາຍງານ' : 'Prepared By',
      `${payload.preparedBy} (${payload.preparedRoleLabel})`
    ],
    [
      isLo ? 'ຂອບເຂດຂໍ້ມູນ' : 'Data Scope',
      payload.scopeLabel,
      isLo ? 'ວັນເວລາສ້າງ (Asia/Vientiane)' : 'Generated At (Asia/Vientiane)',
      payload.generatedAtLabel
    ]
  ];

  let rowIdx = 4;
  for (const m of metaRows) {
    const r = summarySheet.getRow(rowIdx++);
    r.height = 20;
    r.values = [safeText(m[0]), safeText(m[1]), safeText(m[2]), safeText(m[3])];
    r.getCell(1).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F172A' } };
    r.getCell(2).font = { name: FONT_NAME, size: 10, color: { argb: 'FF334155' } };
    r.getCell(3).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F172A' } };
    r.getCell(4).font = { name: FONT_NAME, size: 10, color: { argb: 'FF334155' } };
    applyThinBorders(r, 4);
  }

  rowIdx += 1;
  const kpiSecHeader = summarySheet.getRow(rowIdx++);
  kpiSecHeader.values = [
    isLo ? 'ຕົວຊີ້ວັດຫຼັກຂອງຜູ້ບໍລິຫານ' : 'Executive Key Indicator',
    isLo ? 'ຄ່າປັດຈຸບັນ' : 'Current Value',
    isLo ? 'ລາຍລະອຽດເພີ່ມເຕີມ' : 'Additional Details',
    isLo ? 'ຫົວໜ່ວຍ' : 'Unit'
  ];
  styleTableHeader(kpiSecHeader, 4);
  kpiSecHeader.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
  kpiSecHeader.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };

  const s = payload.summary;
  const redactedLabel = isLo ? 'ຈຳກັດສິດການເຂົ້າເຖິງ' : 'Restricted (RBAC)';
  const kpiRows: Array<[string, string | number, string, string, string?]> = [
    [
      isLo ? 'ພະນັກງານທີ່ຍັງປະຈຳການ' : 'Active Employees',
      s.activeEmployees,
      `${s.totalEmployees} ${isLo ? 'ລາຍການທັງໝົດໃນຖານຂໍ້ມູນ' : 'total records'}`,
      isLo ? 'ຄົນ' : 'People',
      '#,##0'
    ],
    [
      isLo ? 'ລົງເວລາເຮັດວຽກມື້ນີ້' : "Today's Attendance Events",
      s.todayAttendanceEvents,
      isLo ? 'ບັນທຶກການເຂົ້າ-ອອກວຽກ' : 'Recorded check-ins/outs',
      isLo ? 'ຄັ້ງ' : 'Events',
      '#,##0'
    ],
    [
      isLo ? 'ຄຳຮ້ອງລາພັກລໍຖ້າອະນຸມັດ' : 'Pending Leave Approvals',
      s.pendingLeaves,
      isLo ? 'ນະໂຍບາຍ LHSE: ບໍ່ມີ OT' : 'LHSE No-Overtime Policy active',
      isLo ? 'ລາຍການ' : 'Requests',
      '#,##0'
    ],
    [
      isLo ? 'ຍອດເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Net Payroll Total',
      allowSensitive && s.totalNetPayrollLak !== null ? Math.round(s.totalNetPayrollLak) : redactedLabel,
      `${s.payrollRecordCount} ${isLo ? 'ລາຍການເງິນເດືອນ' : 'payroll records'}`,
      allowSensitive && s.totalNetPayrollLak !== null ? (isLo ? 'ກີບ (LAK)' : 'LAK') : '—',
      allowSensitive && s.totalNetPayrollLak !== null ? '#,##0' : undefined
    ],
    [
      isLo ? 'ຄະແນນ KPI ສະເລ່ຍລວມອົງກອນ' : 'Overall Organization KPI Score',
      s.overallKpiScore !== null ? s.overallKpiScore : (isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນ' : 'N/A'),
      `${s.approvedKpiEvaluations}/${s.totalKpiEvaluations} ${isLo ? 'ອະນຸມັດແລ້ວ' : 'final approved'}${s.latestKpiCycle ? ` · ${s.latestKpiCycle}` : ''}`,
      s.overallKpiScore !== null ? '/ 100' : '—',
      s.overallKpiScore !== null ? '0.0' : undefined
    ],
    [
      isLo ? 'ການໃຊ້ງົບປະມານລວມ' : 'Overall Budget Utilization',
      payload.budgetTracking.overallUtilizationPct / 100,
      `${Math.round(payload.budgetTracking.totalTrackedSpendLak).toLocaleString('en-US')} / ${Math.round(payload.budgetTracking.totalAllocatedLak).toLocaleString('en-US')} LAK`,
      '%',
      '0.0%'
    ],
    [
      isLo ? 'ເອກະສານໃນຂອບເຂດສິດ' : 'Scoped Documents',
      s.scopedDocuments,
      `${s.inReviewDocuments} ${isLo ? 'ລໍຖ້າກວດສອບ' : 'in review'}`,
      isLo ? 'ສະບັບ' : 'Docs',
      '#,##0'
    ],
    [
      isLo ? 'ມູນຄ່າຄຳຮ້ອງຈັດຊື້ທີ່ເປີດຢູ່' : 'Open Procurement Total',
      Math.round(s.openProcurementLak),
      `${s.procurementCount} ${isLo ? 'ໃບສະເໜີຈັດຊື້' : 'PRs'}`,
      isLo ? 'ກີບ (LAK)' : 'LAK',
      '#,##0'
    ],
    [
      isLo ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts',
      s.activeContracts,
      `${s.totalContracts} ${isLo ? 'ສັນຍາທັງໝົດ' : 'total contracts'}`,
      isLo ? 'ສະບັບ' : 'Contracts',
      '#,##0'
    ],
    [
      isLo ? 'ຊັບສິນ & ພາຫະນະພ້ອມໃຊ້' : 'Assets & Available Fleet',
      `${s.scopedAssets} / ${s.availableVehicles}`,
      `${s.totalVehicles} ${isLo ? 'ພາຫະນະທັງໝົດ' : 'total vehicles'}`,
      isLo ? 'ລາຍການ / ຄັນ' : 'Items / Fleet'
    ]
  ];

  kpiRows.forEach((kr, idx) => {
    const r = summarySheet.getRow(rowIdx++);
    r.height = 21;
    r.values = [
      safeText(kr[0]),
      typeof kr[1] === 'string' ? safeText(kr[1]) : kr[1],
      safeText(kr[2]),
      safeText(kr[3])
    ];
    for (let c = 1; c <= 4; c += 1) {
      const cell = r.getCell(c);
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: c === 2,
        color: { argb: c === 2 ? 'FF0B2447' : 'FF1E293B' }
      };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 2 ? 'right' : c === 4 ? 'center' : 'left'
      };
    }
    if (kr[4] && typeof kr[1] === 'number') {
      r.getCell(2).numFmt = kr[4];
    }
    applyThinBorders(r, 4);
  });

  // Workforce by department section on Sheet 1
  rowIdx += 1;
  const wfHeader = summarySheet.getRow(rowIdx++);
  wfHeader.values = [
    isLo ? 'ລະຫັດພະແນກ' : 'Dept Code',
    isLo ? 'ຊື່ພະແນກ / ໜ່ວຍງານ' : 'Department / Unit',
    isLo ? 'ພະນັກງານທີ່ຍັງປະຈຳການ' : 'Active Employees',
    isLo ? 'ສັດສ່ວນ (%)' : 'Share (%)'
  ];
  styleTableHeader(wfHeader, 4);

  const totalDeptEmp = payload.workforceByDepartment.reduce((acc, d) => acc + d.employees, 0);
  payload.workforceByDepartment.forEach((d, idx) => {
    const r = summarySheet.getRow(rowIdx++);
    r.height = 20;
    const share = totalDeptEmp > 0 ? d.employees / totalDeptEmp : 0;
    r.values = [safeText(d.code), safeText(d.name), d.employees, share];
    for (let c = 1; c <= 4; c += 1) {
      const cell = r.getCell(c);
      cell.font = { name: FONT_NAME, size: 10, bold: c === 1, color: { argb: 'FF1E293B' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'right' };
    }
    r.getCell(3).numFmt = '#,##0';
    r.getCell(4).numFmt = '0.0%';
    applyThinBorders(r, 4);
  });

  // =========================================================================
  // SHEET 2: DEPARTMENTAL KPI SCORECARDS
  // =========================================================================
  const kpiSheet = workbook.addWorksheet(isLo ? 'KPI ຕາມພະແນກ' : 'Departmental KPIs', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 }
  });
  kpiSheet.columns = [
    { width: 14 },
    { width: 34 },
    { width: 15 },
    { width: 15 },
    { width: 14 },
    { width: 15 },
    { width: 22 },
    { width: 14 },
    { width: 15 },
    { width: 15 },
    { width: 16 }
  ];

  styleBanner(
    kpiSheet,
    11,
    isLo ? 'ຄະແນນການປະເມີນ KPI ແຍກຕາມພະແນກ' : 'Departmental KPI Evaluation Scorecards',
    subtitleText
  );

  const kpiHeadRow = kpiSheet.getRow(4);
  kpiHeadRow.values = [
    isLo ? 'ລະຫັດ' : 'Code',
    isLo ? 'ຊື່ພະແນກ' : 'Department',
    isLo ? 'ຄະແນນລ່າສຸດ' : 'Latest Score',
    isLo ? 'ຄະແນນກ່ອນໜ້າ' : 'Prev Score',
    isLo ? 'ປ່ຽນແປງ (QoQ)' : 'QoQ Delta',
    isLo ? 'ຄະແນນສະເລ່ຍ' : 'Avg Score',
    isLo ? 'ສະຖານະຜົນງານ' : 'Status',
    isLo ? 'ຈຳນວນປະເມີນ' : 'Evaluations',
    isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved',
    isLo ? 'ອັດຕາອະນຸມັດ' : 'Approval %',
    isLo ? 'ຮອບລ່າສຸດ' : 'Latest Cycle'
  ];
  styleTableHeader(kpiHeadRow, 11);
  kpiHeadRow.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
  kpiHeadRow.getCell(11).alignment = { vertical: 'middle', horizontal: 'center' };

  let kRowIdx = 5;
  if (payload.kpiScorecards.length === 0) {
    kpiSheet.mergeCells(kRowIdx, 1, kRowIdx, 11);
    const emptyCell = kpiSheet.getCell(kRowIdx, 1);
    emptyCell.value = isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນການປະເມີນ KPI' : 'No KPI evaluation records available';
    emptyCell.font = { name: FONT_NAME, size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    kpiSheet.getRow(kRowIdx).height = 24;
  } else {
    payload.kpiScorecards.forEach((sc, idx) => {
      const r = kpiSheet.getRow(kRowIdx++);
      r.height = 22;
      r.values = [
        safeText(sc.code),
        safeText(sc.name),
        sc.latestScore !== null ? sc.latestScore : '—',
        sc.previousScore !== null ? sc.previousScore : '—',
        sc.delta !== null ? sc.delta : '—',
        sc.avgScore !== null ? sc.avgScore : '—',
        safeText(translateKpiStatus(sc.status, isLo)),
        sc.evalCount,
        sc.approvedCount,
        sc.approvedRatePct / 100,
        safeText(sc.latestCycleLabel || '—')
      ];
      for (let c = 1; c <= 11; c += 1) {
        const cell = r.getCell(c);
        cell.font = {
          name: FONT_NAME,
          size: 10,
          bold: c === 1 || c === 3 || c === 7,
          color: { argb: 'FF1E293B' }
        };
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal: c <= 2 ? 'left' : c === 7 || c === 11 ? 'center' : 'right'
        };
      }
      if (typeof sc.latestScore === 'number') r.getCell(3).numFmt = '0.0';
      if (typeof sc.previousScore === 'number') r.getCell(4).numFmt = '0.0';
      if (typeof sc.delta === 'number') {
        r.getCell(5).numFmt = '+0.0;-0.0;0.0';
        r.getCell(5).font = {
          name: FONT_NAME,
          size: 10,
          bold: true,
          color: { argb: sc.delta >= 0 ? 'FF047857' : 'FFB91C1C' }
        };
      }
      if (typeof sc.avgScore === 'number') r.getCell(6).numFmt = '0.0';
      const statusColors = kpiStatusFill(sc.status);
      r.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusColors.bg } };
      r.getCell(7).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: statusColors.fg } };
      r.getCell(8).numFmt = '#,##0';
      r.getCell(9).numFmt = '#,##0';
      r.getCell(10).numFmt = '0.0%';
      applyThinBorders(r, 11);
    });
  }

  // =========================================================================
  // SHEET 3: QUARTERLY KPI TRENDS
  // =========================================================================
  const trendDepts = payload.kpiTrends.departments;
  const trendColCount = 3 + trendDepts.length;
  const trendSheet = workbook.addWorksheet(isLo ? 'ແນວໂນ້ມ KPI ລາຍໄຕມາດ' : 'Quarterly KPI Trends', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 }
  });
  trendSheet.columns = [
    { width: 16 },
    { width: 16 },
    { width: 16 },
    ...trendDepts.map(() => ({ width: 15 }))
  ];

  styleBanner(
    trendSheet,
    Math.max(3, trendColCount),
    isLo ? 'ແນວໂນ້ມຄະແນນ KPI ປະຈຳໄຕມາດ (Historical Quarterly Trends)' : 'Historical Quarterly Departmental KPI Trends',
    subtitleText
  );

  const trendHeadRow = trendSheet.getRow(4);
  trendHeadRow.values = [
    isLo ? 'ໄຕມາດ' : 'Quarter',
    isLo ? 'ສະເລ່ຍອົງກອນ' : 'Org Average',
    isLo ? 'ຈຳນວນປະເມີນ' : 'Evaluations',
    ...trendDepts.map((d) => safeText(d.code))
  ];
  styleTableHeader(trendHeadRow, Math.max(3, trendColCount));

  let tRowIdx = 5;
  if (payload.kpiTrends.points.length === 0) {
    trendSheet.mergeCells(tRowIdx, 1, tRowIdx, Math.max(3, trendColCount));
    const emptyCell = trendSheet.getCell(tRowIdx, 1);
    emptyCell.value = isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນແນວໂນ້ມ KPI ລາຍໄຕມາດ' : 'No quarterly KPI trend data available';
    emptyCell.font = { name: FONT_NAME, size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    trendSheet.getRow(tRowIdx).height = 24;
  } else {
    payload.kpiTrends.points.forEach((pt, idx) => {
      const r = trendSheet.getRow(tRowIdx++);
      r.height = 21;
      const values: Array<string | number> = [
        safeText(pt.quarterLabel),
        pt.orgAvg !== null ? pt.orgAvg : '—',
        pt.evalCount,
        ...trendDepts.map((d) => {
          const val = pt.scoresByDept[d.departmentId];
          return typeof val === 'number' ? val : '—';
        })
      ];
      r.values = values;
      for (let c = 1; c <= trendColCount; c += 1) {
        const cell = r.getCell(c);
        cell.font = {
          name: FONT_NAME,
          size: 10,
          bold: c === 1 || c === 2,
          color: { argb: c === 2 ? 'FF0B2447' : 'FF1E293B' }
        };
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
        if (c === 2 && typeof pt.orgAvg === 'number') cell.numFmt = '0.0';
        if (c === 3) cell.numFmt = '#,##0';
        if (c > 3 && typeof values[c - 1] === 'number') cell.numFmt = '0.0';
      }
      applyThinBorders(r, trendColCount);
    });
  }

  // =========================================================================
  // SHEET 4: DEPARTMENTAL BUDGET VS. ACTUAL
  // =========================================================================
  const showPayrollCol = allowSensitive && payload.budgetTracking.includePayroll;
  const budgetCols = showPayrollCol ? 11 : 10;
  const budgetSheet = workbook.addWorksheet(isLo ? 'ງົບປະມານ-ລາຍຈ່າຍຈິງ' : 'Budget vs Actual', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 }
  });
  budgetSheet.columns = showPayrollCol
    ? [
        { width: 14 },
        { width: 32 },
        { width: 20 },
        { width: 20 },
        { width: 20 },
        { width: 20 },
        { width: 18 },
        { width: 20 },
        { width: 20 },
        { width: 14 },
        { width: 18 }
      ]
    : [
        { width: 14 },
        { width: 32 },
        { width: 20 },
        { width: 20 },
        { width: 20 },
        { width: 18 },
        { width: 20 },
        { width: 20 },
        { width: 14 },
        { width: 18 }
      ];

  styleBanner(
    budgetSheet,
    budgetCols,
    isLo
      ? `ການຕິດຕາມງົບປະມານທຽບລາຍຈ່າຍຈິງ ປີ ${payload.fiscalYear} (LAK)`
      : `Departmental Budget vs. Actual Expenditure FY ${payload.fiscalYear} (LAK)`,
    `${subtitleText}${!showPayrollCol ? (isLo ? ' · ບໍ່ລວມລາຍຈ່າຍເງິນເດືອນ' : ' · Payroll excluded') : ''}`
  );

  const bHeadRow = budgetSheet.getRow(4);
  bHeadRow.values = showPayrollCol
    ? [
        isLo ? 'ລະຫັດ' : 'Code',
        isLo ? 'ຊື່ພະແນກ' : 'Department',
        isLo ? 'ງົບປະມານທີ່ຈັດສັນ' : 'Allocated Budget',
        isLo ? 'ຈັດຊື້ຈ່າຍຈິງ' : 'Procurement Actual',
        isLo ? 'ເດີນທາງ/ບໍລິຫານ/ຊັບສິນ' : 'Travel/Ops/Assets',
        isLo ? 'ເງິນເດືອນຈ່າຍຈິງ' : 'Payroll Actual',
        isLo ? 'ຜູກພັນລໍຖ້າຈ່າຍ' : 'Committed',
        isLo ? 'ລວມລາຍຈ່າຍຕິດຕາມ' : 'Tracked Spend',
        isLo ? 'ຍອດຄົງເຫຼືອ/ເກີນງົບ' : 'Variance',
        isLo ? 'ອັດຕາໃຊ້ງົບ' : 'Utilization',
        isLo ? 'ສະຖານະ' : 'Status'
      ]
    : [
        isLo ? 'ລະຫັດ' : 'Code',
        isLo ? 'ຊື່ພະແນກ' : 'Department',
        isLo ? 'ງົບປະມານທີ່ຈັດສັນ' : 'Allocated Budget',
        isLo ? 'ຈັດຊື້ຈ່າຍຈິງ' : 'Procurement Actual',
        isLo ? 'ເດີນທາງ/ບໍລິຫານ/ຊັບສິນ' : 'Travel/Ops/Assets',
        isLo ? 'ຜູກພັນລໍຖ້າຈ່າຍ' : 'Committed',
        isLo ? 'ລວມລາຍຈ່າຍຕິດຕາມ' : 'Tracked Spend',
        isLo ? 'ຍອດຄົງເຫຼືອ/ເກີນງົບ' : 'Variance',
        isLo ? 'ອັດຕາໃຊ້ງົບ' : 'Utilization',
        isLo ? 'ສະຖານະ' : 'Status'
      ];
  styleTableHeader(bHeadRow, budgetCols);
  bHeadRow.getCell(budgetCols).alignment = { vertical: 'middle', horizontal: 'center' };

  let bRowIdx = 5;
  let sumAlloc = 0;
  let sumProc = 0;
  let sumOps = 0;
  let sumPayroll = 0;
  let sumCommitted = 0;
  let sumTracked = 0;
  let sumVariance = 0;

  payload.budgetTracking.rows.forEach((row, idx) => {
    const payrollVal = showPayrollCol ? Math.round(row.payrollActualLak) : 0;
    const allocVal = Math.round(row.allocatedBudgetLak);
    const procVal = Math.round(row.procurementActualLak);
    const opsVal = Math.round(row.travelOpsAssetsActualLak);
    const commVal = Math.round(row.committedLak);
    const trackedVal = Math.round(
      showPayrollCol
        ? row.trackedSpendLak
        : procVal + opsVal + (payload.budgetTracking.includeCommitted ? commVal : 0)
    );
    const varVal = allocVal - trackedVal;
    const utilPct = allocVal > 0 ? trackedVal / allocVal : 0;

    sumAlloc += allocVal;
    sumProc += procVal;
    sumOps += opsVal;
    sumPayroll += payrollVal;
    sumCommitted += commVal;
    sumTracked += trackedVal;
    sumVariance += varVal;

    const r = budgetSheet.getRow(bRowIdx++);
    r.height = 21;
    r.values = showPayrollCol
      ? [
          safeText(row.departmentCode),
          safeText(row.departmentName),
          allocVal,
          procVal,
          opsVal,
          payrollVal,
          commVal,
          trackedVal,
          varVal,
          utilPct,
          safeText(translateBudgetStatus(row.status, isLo))
        ]
      : [
          safeText(row.departmentCode),
          safeText(row.departmentName),
          allocVal,
          procVal,
          opsVal,
          commVal,
          trackedVal,
          varVal,
          utilPct,
          safeText(translateBudgetStatus(row.status, isLo))
        ];

    for (let c = 1; c <= budgetCols; c += 1) {
      const cell = r.getCell(c);
      cell.font = { name: FONT_NAME, size: 10, bold: c === 1, color: { argb: 'FF1E293B' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      cell.alignment = {
        vertical: 'middle',
        horizontal: c <= 2 ? 'left' : c === budgetCols ? 'center' : 'right'
      };
      if (c >= 3 && c <= budgetCols - 2) {
        cell.numFmt = '#,##0';
      }
    }
    const varianceCol = budgetCols - 2;
    if (varVal < 0) {
      r.getCell(varianceCol).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFB91C1C' } };
    }
    r.getCell(budgetCols - 1).numFmt = '0.0%';
    const statusColors = budgetStatusFill(row.status);
    r.getCell(budgetCols).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusColors.bg } };
    r.getCell(budgetCols).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: statusColors.fg } };
    applyThinBorders(r, budgetCols);
  });

  // Totals row
  if (payload.budgetTracking.rows.length > 0) {
    const totalUtil = sumAlloc > 0 ? sumTracked / sumAlloc : 0;
    const totalRow = budgetSheet.getRow(bRowIdx++);
    totalRow.height = 24;
    totalRow.values = showPayrollCol
      ? [
          isLo ? 'ລວມທັງໝົດ' : 'TOTAL',
          '',
          sumAlloc,
          sumProc,
          sumOps,
          sumPayroll,
          sumCommitted,
          sumTracked,
          sumVariance,
          totalUtil,
          ''
        ]
      : [
          isLo ? 'ລວມທັງໝົດ' : 'TOTAL',
          '',
          sumAlloc,
          sumProc,
          sumOps,
          sumCommitted,
          sumTracked,
          sumVariance,
          totalUtil,
          ''
        ];
    for (let c = 1; c <= budgetCols; c += 1) {
      const cell = totalRow.getCell(c);
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0B2447' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'right' };
      if (c >= 3 && c <= budgetCols - 2) cell.numFmt = '#,##0';
    }
    totalRow.getCell(budgetCols - 1).numFmt = '0.0%';
    applyThinBorders(totalRow, budgetCols);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
