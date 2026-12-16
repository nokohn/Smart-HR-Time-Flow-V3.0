import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  executiveDashboardExportSchema,
  generateExecutiveDashboardExcelBuffer
} from '../../server/services/executiveExcelExport.ts';

function createSamplePayload(overrides: Record<string, unknown> = {}) {
  return executiveDashboardExportSchema.parse({
    lang: 'lo',
    organizationName: 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)',
    scopeLabel: 'ທຸກພະແນກ',
    fiscalYear: 2026,
    generatedAtLabel: '15/12/2026 10:30',
    preparedBy: '=CMD|Test',
    preparedRoleLabel: 'ຜູ້ດູແລລະບົບສູງສຸດ',
    summary: {
      activeEmployees: 42,
      totalEmployees: 45,
      todayAttendanceEvents: 38,
      pendingLeaves: 3,
      approvedOtHours: 16.5,
      totalNetPayrollLak: 250000000,
      payrollRecordCount: 42,
      scopedDocuments: 19,
      inReviewDocuments: 4,
      openProcurementLak: 48000000,
      procurementCount: 6,
      activeContracts: 8,
      totalContracts: 10,
      scopedAssets: 120,
      availableVehicles: 5,
      totalVehicles: 7,
      overallKpiScore: 86.4,
      overallKpiDelta: 2.3,
      totalKpiEvaluations: 12,
      approvedKpiEvaluations: 10,
      latestKpiCycle: '2026 Q4'
    },
    workforceByDepartment: [
      { code: 'ADM-FIN', name: 'ພະແນກບໍລິຫານບັນຊີການເງິນ', employees: 20 },
      { code: 'DEV', name: 'ພະແນກພັດທະນາ', employees: 22 }
    ],
    kpiScorecards: [
      {
        code: 'ADM-FIN',
        name: 'ພະແນກບໍລິຫານບັນຊີການເງິນ',
        latestScore: 88.5,
        previousScore: 84.0,
        delta: 4.5,
        avgScore: 86.2,
        status: 'EXCELLENT',
        evalCount: 6,
        approvedCount: 5,
        approvedRatePct: 83.3,
        latestCycleLabel: '2026 Q4'
      }
    ],
    kpiTrends: {
      departments: [
        { departmentId: 'ADM-FIN', code: 'ADM-FIN', name: 'ພະແນກບໍລິຫານບັນຊີການເງິນ' }
      ],
      points: [
        {
          quarterLabel: '2026 Q3',
          orgAvg: 84.0,
          evalCount: 4,
          scoresByDept: { 'ADM-FIN': 84.0 }
        },
        {
          quarterLabel: '2026 Q4',
          orgAvg: 88.5,
          evalCount: 6,
          scoresByDept: { 'ADM-FIN': 88.5 }
        }
      ]
    },
    budgetTracking: {
      includePayroll: true,
      includeCommitted: true,
      totalAllocatedLak: 500000000,
      totalActualLak: 320000000,
      totalCommittedLak: 40000000,
      totalTrackedSpendLak: 360000000,
      netVarianceLak: 140000000,
      overallUtilizationPct: 72.0,
      rows: [
        {
          departmentCode: 'ADM-FIN',
          departmentName: 'ພະແນກບໍລິຫານບັນຊີການເງິນ',
          allocatedBudgetLak: 500000000,
          procurementActualLak: 50000000,
          travelOpsAssetsActualLak: 20000000,
          payrollActualLak: 250000000,
          committedLak: 40000000,
          trackedSpendLak: 360000000,
          varianceLak: 140000000,
          utilizationPct: 72.0,
          status: 'ON_TRACK'
        }
      ]
    },
    ...overrides
  });
}

describe('Executive Dashboard Excel Export Generator', () => {
  it('generates a 4-sheet workbook styled in Phetsarath OT and neutralizes formula injection', async () => {
    const payload = createSamplePayload();
    const buffer = await generateExecutiveDashboardExcelBuffer(payload, { canViewSensitive: true });
    expect(buffer.byteLength).toBeGreaterThan(2000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'ສະຫຼຸບຜູ້ບໍລິຫານ',
      'KPI ຕາມພະແນກ',
      'ແນວໂນ້ມ KPI ລາຍໄຕມາດ',
      'ງົບປະມານ-ລາຍຈ່າຍຈິງ'
    ]);

    const summarySheet = wb.getWorksheet('ສະຫຼຸບຜູ້ບໍລິຫານ')!;
    expect(summarySheet.getCell('A1').font?.name).toBe('Phetsarath OT');
    expect(String(summarySheet.getCell('D4').value)).toMatch(/^'=CMD\|Test/);

    const kpiSheet = wb.getWorksheet('KPI ຕາມພະແນກ')!;
    expect(kpiSheet.getCell('A5').value).toBe('ADM-FIN');
    expect(kpiSheet.getCell('C5').value).toBe(88.5);
    expect(kpiSheet.getCell('C5').font?.name).toBe('Phetsarath OT');

    const budgetSheet = wb.getWorksheet('ງົບປະມານ-ລາຍຈ່າຍຈິງ')!;
    expect(budgetSheet.getRow(4).cellCount).toBe(11); // includes Payroll Actual column
  });

  it('redacts sensitive payroll figures when canViewSensitive is false', async () => {
    const payload = createSamplePayload();
    const buffer = await generateExecutiveDashboardExcelBuffer(payload, { canViewSensitive: false });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);

    const summarySheet = wb.getWorksheet('ສະຫຼຸບຜູ້ບໍລິຫານ')!;
    // Payroll row (row 11 = 7 header + 4th KPI row) should be redacted text, not numeric
    const payrollValue = summarySheet.getCell('B11').value;
    expect(typeof payrollValue).toBe('string');
    expect(String(payrollValue)).toContain('ຈຳກັດສິດ');

    const budgetSheet = wb.getWorksheet('ງົບປະມານ-ລາຍຈ່າຍຈິງ')!;
    expect(budgetSheet.getRow(4).cellCount).toBe(10); // Payroll column omitted
  });
});
