import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Banknote, Building2, CalendarCheck, CheckCircle2, Clock, FileSignature, FileText, Globe, Lock, Package, Plus, QrCode, ShieldAlert, ShoppingCart, Truck, Users } from 'lucide-react';
import {
  Button,
  DataTable,
  DatePicker,
  FilterPanel,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  SearchBox,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts,
  aggregateSums
} from '../../components/charts/ModuleAnalyticsSection';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  emitIntegrationEvent,
  exportRowsToCsv,
  formatDepartmentCode,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  formatCurrencyLak,
  formatDays,
  translateDomainEnum,
  translateStatus
} from '../../utils/laoLabels';
import { getMoneyParseErrorMessage, parseWholeKipLak } from '../../utils/moneyInput';
import {
  executeBulkStatusUpdate,
  formatBulkStatusResultMessage
} from '../../utils/bulkStatusUpdate';
import type {
  AssetRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeRecord,
  LanguageCode,
  OrganizationalUnit,
  PurchaseRequestRecord,
  SupplierRecord,
  UserProfile,
  VehicleBookingRecord,
  VehicleRecord
} from '../../types/enterprise';

const CLASSIFICATION_META: Record<
  DocumentRecord['classification'],
  {
    icon: React.FC<{ className?: string }>;
    badgeClass: string;
    activeClass: string;
  }
> = {
  PUBLIC: {
    icon: Globe,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 ring-1 ring-emerald-500/30'
  },
  INTERNAL: {
    icon: Building2,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    activeClass: 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200 ring-1 ring-sky-500/30'
  },
  CONFIDENTIAL: {
    icon: Lock,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    activeClass: 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 ring-1 ring-amber-500/30'
  },
  RESTRICTED: {
    icon: ShieldAlert,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    activeClass: 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200 ring-1 ring-rose-500/30'
  }
};

const ClassificationBadge: React.FC<{
  classification: DocumentRecord['classification'];
  lang: LanguageCode;
}> = ({ classification, lang }) => {
  const meta = CLASSIFICATION_META[classification] || CLASSIFICATION_META.INTERNAL;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap ${meta.badgeClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{translateDomainEnum(classification, lang)}</span>
    </span>
  );
};

export const OpsModules: React.FC<{
  activeModule: 'documents' | 'procurement' | 'contracts' | 'assets' | 'fleet';
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  suppliers: SupplierRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  vehicleBookings: VehicleBookingRecord[];
  selectedDepartment: string;
}> = ({
  activeModule,
  profile,
  lang,
  units,
  employees,
  documents,
  purchaseRequests,
  suppliers,
  contracts,
  assets,
  vehicles,
  vehicleBookings,
  selectedDepartment
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';
  const [search, setSearch] = React.useState('');

  // Permissions
  const canDoc = ['SUPER_ADMIN', 'DOCUMENT_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
  const canProc = ['SUPER_ADMIN', 'PROCUREMENT_ADMIN', 'DEPARTMENT_ADMIN', 'FINANCE_REVIEWER'].includes(profile.roleTemplate);
  const canContract = ['SUPER_ADMIN', 'CONTRACT_ADMIN', 'PROCUREMENT_ADMIN', 'FINANCE_REVIEWER'].includes(profile.roleTemplate);
  const canAsset = ['SUPER_ADMIN', 'ASSET_ADMIN', 'PROCUREMENT_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
  const canFleet = ['SUPER_ADMIN', 'FLEET_ADMIN', 'ASSET_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);

  // Documents state
  const [docModal, setDocModal] = React.useState(false);
  const [dTitle, setDTitle] = React.useState('');
  const [dType, setDType] = React.useState<DocumentRecord['documentType']>('INCOMING');
  const [dClass, setDClass] = React.useState<DocumentRecord['classification']>('INTERNAL');
  const [dOrg, setDOrg] = React.useState('');

  // Procurement state
  const [procTab, setProcTab] = React.useState('prs');
  const [prModal, setPrModal] = React.useState(false);
  const [prPurpose, setPrPurpose] = React.useState('');
  const [prTotal, setPrTotal] = React.useState('0');
  const [prSupplier, setPrSupplier] = React.useState('');
  const [supModal, setSupModal] = React.useState(false);
  const [supName, setSupName] = React.useState('');
  const [supPhone, setSupPhone] = React.useState('');

  // Contracts state
  const [ctrModal, setCtrModal] = React.useState(false);
  const [ctrTitle, setCtrTitle] = React.useState('');
  const [ctrType, setCtrType] = React.useState<ContractRecord['contractType']>('PROCUREMENT');
  const [ctrCounterparty, setCtrCounterparty] = React.useState('');
  const [ctrVal, setCtrVal] = React.useState('0');
  const [ctrEff, setCtrEff] = React.useState(new Date().toISOString().slice(0, 10));
  const [ctrExp, setCtrExp] = React.useState('');

  // Assets state
  const [astModal, setAstModal] = React.useState(false);
  const [astName, setAstName] = React.useState('');
  const [astCat, setAstCat] = React.useState<AssetRecord['category']>('IT');
  const [astCost, setAstCost] = React.useState('0');
  const [astLife, setAstLife] = React.useState('5');
  const [depPreview, setDepPreview] = React.useState<{ assetCode: string; annualDepreciation: number; currentBookValue: number } | null>(null);

  // Fleet state
  const [fleetTab, setFleetTab] = React.useState('vehicles');
  const [vehModal, setVehModal] = React.useState(false);
  const [vAssetId, setVAssetId] = React.useState('');
  const [vPlate, setVPlate] = React.useState('');
  const [vBrand, setVBrand] = React.useState('');
  const [vModel, setVModel] = React.useState('');
  const [vSeats, setVSeats] = React.useState('5');
  const [vOdo, setVOdo] = React.useState('0');
  const [bkModal, setBkModal] = React.useState(false);
  const [bkVehicleId, setBkVehicleId] = React.useState('');
  const [bkStart, setBkStart] = React.useState(new Date().toISOString().slice(0, 10));
  const [bkEnd, setBkEnd] = React.useState(new Date().toISOString().slice(0, 10));
  const [bkPax, setBkPax] = React.useState('2');
  const [bkPurpose, setBkPurpose] = React.useState('');

  const scopeFilter = <T extends { departmentId: string }>(arr: T[]) =>
    selectedDepartment === 'ALL' ? arr : arr.filter((x) => x.departmentId === selectedDepartment);

  // 1. Documents Handlers
  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const seq = String(documents.length + 1).padStart(4, '0');
    const regNo = `LHSE/DOC/${new Date().getFullYear()}/${seq}`;
    const id = `doc-${Date.now()}`;
    await saveScopedDoc('documents', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId,
      registrationNumber: regNo,
      title: dTitle.trim(),
      documentType: dType,
      classification: dClass,
      sendingOrg: dOrg.trim(),
      documentDate: new Date().toISOString().slice(0, 10),
      status: 'REGISTERED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'DOCUMENT_REGISTERED', 'DOCUMENT', id, 'SUCCESS', regNo);
    pushToast('success', isLo ? `ລົງທະບຽນເອກະສານສຳເລັດ: ${regNo}` : `Document registered: ${regNo}`);
    setDocModal(false);
  };

  // 2. Procurement Handlers
  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalRes = parseWholeKipLak(prTotal, { requirePositive: true });
    if (!totalRes.ok || totalRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(totalRes.errorCode, isLo ? 'ມູນຄ່າຄາດຄະເນ (ກີບ)' : 'Estimated Total (LAK)', lang));
      return;
    }
    const prNumber = `PR-${new Date().getFullYear()}-${String(purchaseRequests.length + 1).padStart(4, '0')}`;
    const id = `pr-${Date.now()}`;
    await saveScopedDoc('purchase_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId,
      prNumber,
      purpose: prPurpose.trim(),
      estimatedTotalLak: totalRes.value,
      selectedSupplierName: prSupplier.trim(),
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'PR_SUBMITTED', 'PURCHASE_REQUEST', id, 'SUCCESS', prNumber);
    pushToast('success', isLo ? `ສົ່ງຄຳຮ້ອງຈັດຊື້ ${prNumber} ສຳເລັດ` : `Purchase Request ${prNumber} submitted`);
    setPrModal(false);
  };

  const handlePrGoodsReceiptToDraftAsset = async (pr: PurchaseRequestRecord) => {
    const now = new Date().toISOString();
    await updateScopedDoc('purchase_requests', pr.id, {
      status: 'FULLY_RECEIVED',
      updatedAt: now,
      version: (pr.version || 1) + 1
    });
    const assetId = `ast-${Date.now()}`;
    const assetCode = `AST-LHSE-${String(assets.length + 1).padStart(4, '0')}`;
    await saveScopedDoc('assets', assetId, {
      id: assetId,
      organizationId: 'LHSE',
      departmentId: pr.departmentId,
      assetCode,
      name: pr.purpose,
      category: 'OFFICE',
      acquisitionDate: now.slice(0, 10),
      acquisitionCostLak: pr.estimatedTotalLak,
      goodsReceiptRef: pr.prNumber,
      usefulLifeYears: 5,
      status: 'DRAFT',
      createdAt: now,
      createdBy: profile.uid,
      version: 1
    });
    await emitIntegrationEvent(profile, 'procurement', 'assets', 'GOODS_RECEIVED_CREATE_DRAFT_ASSET', pr.id, assetId, pr.departmentId);
    pushToast(
      'success',
      isLo
        ? `ຮັບເຄື່ອງ ແລະ ສ້າງຮ່າງຊັບສິນ ${assetCode} ອັດຕະໂນມັດສຳເລັດ`
        : `Goods received & Draft Asset ${assetCode} created automatically`
    );
  };

  const commitOpsWorkflow = async (params: {
    module: 'DOCUMENT' | 'FLEET';
    collection: 'documents' | 'vehicle_bookings';
    recordId: string;
    action: 'APPROVE' | 'REJECT' | 'COMPLETE';
    expectedVersion: number;
    successMessage: string;
  }) => {
    const idempotencyKey = `ops-${params.module}-${params.recordId}-${params.action}-v${params.expectedVersion}-${Date.now()}`;
    try {
      await apiFetch<{ allowed: boolean; committed?: boolean; nextStatus?: string }>(
        '/api/v1/workflows/commit',
        profile,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            module: params.module,
            collection: params.collection,
            recordId: params.recordId,
            action: params.action,
            expectedVersion: params.expectedVersion,
            idempotencyKey
          })
        }
      );
      pushToast('success', params.successMessage);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດຢືນຢັນຂັ້ນຕອນອະນຸມັດໄດ້'
          : 'Failed to commit workflow decision'
      );
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `sup-${Date.now()}`;
    await saveScopedDoc('suppliers', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      code: `SUP-${String(suppliers.length + 1).padStart(3, '0')}`,
      name: supName.trim(),
      contactPhone: supPhone.trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', isLo ? 'ບັນທຶກຂໍ້ມູນຜູ້ສະໜອງສຳເລັດ' : 'Supplier saved');
    setSupModal(false);
  };

  // 3. Contracts Handler
  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const valRes = parseWholeKipLak(ctrVal, { requirePositive: true });
    if (!valRes.ok || valRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(valRes.errorCode, isLo ? 'ມູນຄ່າສັນຍາ (ກີບ)' : 'Contract Value (LAK)', lang));
      return;
    }
    const id = `ctr-${Date.now()}`;
    const num = `CTR-${new Date().getFullYear()}-${String(contracts.length + 1).padStart(4, '0')}`;
    await saveScopedDoc('contracts', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId,
      contractNumber: num,
      title: ctrTitle.trim(),
      contractType: ctrType,
      counterpartyName: ctrCounterparty.trim(),
      valueLak: valRes.value,
      currency: 'LAK',
      effectiveDate: ctrEff,
      expiryDate: ctrExp || ctrEff,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'CONTRACT_CREATED', 'CONTRACT', id, 'SUCCESS', num);
    pushToast('success', isLo ? `ບັນທຶກສັນຍາການຄ້າ ${num} ສຳເລັດ` : `Commercial contract ${num} saved`);
    setCtrModal(false);
  };

  // 4. Assets Handler
  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const costRes = parseWholeKipLak(astCost, { requirePositive: true });
    if (!costRes.ok || costRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(costRes.errorCode, isLo ? 'ມູນຄ່າຊື້ຊັບສິນ (ກີບ)' : 'Acquisition Cost (LAK)', lang));
      return;
    }
    const id = `ast-${Date.now()}`;
    const assetCode = `AST-LHSE-${String(assets.length + 1).padStart(4, '0')}`;
    await saveScopedDoc('assets', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId,
      assetCode,
      name: astName.trim(),
      category: astCat,
      acquisitionDate: new Date().toISOString().slice(0, 10),
      acquisitionCostLak: costRes.value,
      usefulLifeYears: Number(astLife) || 5,
      status: 'AVAILABLE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast(
      'success',
      isLo
        ? `ລົງທະບຽນຊັບສິນ ${assetCode} ສຳເລັດ (ລະຫັດ QR: AST:${id})`
        : `Asset ${assetCode} registered (Opaque QR Token: AST:${id})`
    );
    setAstModal(false);
  };

  const handleCalculateDepreciation = async (ast: AssetRecord) => {
    try {
      const res = await apiFetch<{ annualDepreciation: number; currentBookValue: number }>('/api/v1/assets/depreciation', profile, {
        method: 'POST',
        body: JSON.stringify({
          acquisitionCostLak: ast.acquisitionCostLak,
          usefulLifeYears: ast.usefulLifeYears || 5,
          elapsedMonths: 12
        })
      });
      setDepPreview({ assetCode: ast.assetCode, ...res });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ເກີດຂໍ້ຜິດພາດໃນການຄິດໄລ່ຄ່າເສື່ອມລາຄາ' : 'Depreciation error');
    }
  };

  // 5. Fleet Handlers
  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `veh-${Date.now()}`;
    await saveScopedDoc('vehicles', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId,
      assetId: vAssetId || 'UNLINKED',
      registrationPlate: vPlate.trim(),
      brand: vBrand.trim(),
      model: vModel.trim(),
      seatCapacity: Number(vSeats) || 5,
      currentOdometerKm: Number(vOdo) || 0,
      status: 'AVAILABLE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', isLo ? `ລົງທະບຽນພາຫະນະ ${vPlate} ສຳເລັດ` : `Vehicle ${vPlate} registered`);
    setVehModal(false);
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const vehicle = vehicles.find((v) => v.id === bkVehicleId);
    if (!vehicle) return;
    try {
      const check = await apiFetch<{ valid: boolean; reason?: string }>('/api/v1/fleet/check-conflict', profile, {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: vehicle.id,
          vehicleStatus: vehicle.status,
          seatCapacity: vehicle.seatCapacity,
          passengerCount: Number(bkPax) || 1,
          startDate: bkStart,
          endDate: bkEnd,
          existingBookings: vehicleBookings
            .filter((b) => b.vehicleId === vehicle.id)
            .map((b) => ({ startDate: b.startDate, endDate: b.endDate, status: b.status }))
        })
      });
      if (!check.valid) {
        pushToast('error', isLo ? `ບໍ່ສາມາດຈອງລົດໄດ້: ${check.reason}` : `Booking blocked: ${check.reason}`);
        return;
      }
      const id = `vbk-${Date.now()}`;
      await saveScopedDoc('vehicle_bookings', id, {
        id,
        organizationId: 'LHSE',
        departmentId: profile.departmentId,
        vehicleId: vehicle.id,
        startDate: bkStart,
        endDate: bkEnd,
        passengerCount: Number(bkPax) || 1,
        purpose: bkPurpose.trim(),
        status: 'SUBMITTED',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      });
      pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງຈອງພາຫະນະສຳເລັດ' : 'Vehicle booking submitted');
      setBkModal(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ກວດສອບຕາຕະລາງຊ້ອນກັນບໍ່ສຳເລັດ' : 'Conflict check failed');
    }
  };

  // Filter helpers
  const q = search.trim().toLowerCase();

  return (
    <div className="space-y-6">
      {activeModule === 'documents' && (
        <>
          <ModuleBanner
            tone="blue"
            icon={<FileText className="w-5 h-5" />}
            title={t('modules.documents')}
            subtitle={
              isLo
                ? 'ການລົງທະບຽນເອກະສານຕາມລຳດັບ (LHSE/DOC/ປີ/ລຳດັບ) ແລະ ຄວບຄຸມລະດັບຊັ້ນຄວາມລັບ'
                : 'Sequential registration (LHSE/DOC/YYYY/SEQ) & classification control'
            }
            rightContent={
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white/90 dark:bg-slate-900"
                  onClick={() =>
                    exportRowsToCsv(
                      'lhse-documents.csv',
                      ['RegNo', 'Title', 'Type', 'Classification', 'Status'],
                      scopeFilter(documents).map((d) => [d.registrationNumber, d.title, d.documentType, d.classification, d.status])
                    )
                  }
                >
                  {t('common.exportCsv')}
                </Button>
                {canDoc && (
                  <Button size="sm" onClick={() => setDocModal(true)}>
                    <Plus className="w-4 h-4" /> {isLo ? 'ລົງທະບຽນເອກະສານ' : 'Register Document'}
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ເອກະສານທັງໝົດ' : 'Scoped Documents'} value={scopeFilter(documents).length} tone="primary" icon={<FileText className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລໍຖ້າກວດສອບ/ອະນຸມັດ' : 'Registered / In Review'} value={scopeFilter(documents).filter((d) => ['REGISTERED', 'IN_REVIEW'].includes(d.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved'} value={scopeFilter(documents).filter((d) => d.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລັບສະເພາະ / ຈຳກັດ' : 'Confidential / Restricted'} value={scopeFilter(documents).filter((d) => ['CONFIDENTIAL', 'RESTRICTED'].includes(d.classification)).length} tone="danger" icon={<ShieldAlert className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ເອກະສານຕາມປະເພດ' : 'Documents by Type'}
              data={aggregateCounts(scopeFilter(documents), (d) => d.documentType)}
              accent="blue"
            />
            <ModuleBarChartCard
              title={isLo ? 'ເອກະສານຕາມສະຖານະ' : 'Documents by Status'}
              data={aggregateCounts(scopeFilter(documents), (d) => d.status)}
              color="#0755AD"
              accent="indigo"
            />
          </div>

          <FilterPanel onReset={() => setSearch('')}>
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder={isLo ? 'ຄົ້ນຫາເລກທະບຽນ ຫຼື ຫົວຂໍ້ເອກະສານ...' : 'Search registration number or title...'}
              className="w-72"
            />
          </FilterPanel>

          <DataTable
            data={scopeFilter(documents).filter(
              (d) => !q || d.registrationNumber.toLowerCase().includes(q) || d.title.toLowerCase().includes(q)
            )}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'reg', header: isLo ? 'ເລກທະບຽນ' : 'Reg No', sortValue: (r) => r.registrationNumber, render: (r) => <span className="font-mono-tabular font-semibold">{r.registrationNumber}</span> },
              { key: 'title', header: isLo ? 'ຫົວຂໍ້ເອກະສານ' : 'Title', render: (r) => r.title },
              { key: 'type', header: isLo ? 'ປະເພດ' : 'Type', render: (r) => translateDomainEnum(r.documentType, lang) },
              {
                key: 'cls',
                header: isLo ? 'ລະດັບຄວາມລັບ' : 'Classification',
                render: (r) => <ClassificationBadge classification={r.classification} lang={lang} />
              },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) =>
                  canDoc && r.status === 'REGISTERED' ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        void commitOpsWorkflow({
                          module: 'DOCUMENT',
                          collection: 'documents',
                          recordId: r.id,
                          action: 'APPROVE',
                          expectedVersion: r.version || 1,
                          successMessage: isLo ? 'ອະນຸມັດເອກະສານສຳເລັດ' : 'Document approved'
                        })
                      }
                    >
                      {t('common.approve')}
                    </Button>
                  ) : (
                    '—'
                  )
              }
            ]}
          />
        </>
      )}

      {activeModule === 'procurement' && (
        <>
          <ModuleBanner
            tone="amber"
            icon={<ShoppingCart className="w-5 h-5" />}
            title={t('modules.procurement')}
            subtitle={isLo ? 'ຄຳຮ້ອງຈັດຊື້, ການອອກໃບສັ່ງຊື້ (PO), ຜູ້ສະໜອງ ແລະ ການຮັບເຄື່ອງເປັນຊັບສິນ' : 'Purchase Requests, PO Workflow, Suppliers & Goods Receipt'}
            rightContent={
              canProc ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setSupModal(true)}>
                    {isLo ? 'ເພີ່ມຜູ້ສະໜອງ' : 'Add Supplier'}
                  </Button>
                  <Button size="sm" onClick={() => setPrModal(true)}>
                    <Plus className="w-4 h-4" /> {isLo ? 'ສ້າງຄຳຮ້ອງຈັດຊື້' : 'New Purchase Request'}
                  </Button>
                </div>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ຄຳຮ້ອງຈັດຊື້' : 'Purchase Requests'} value={scopeFilter(purchaseRequests).length} tone="primary" icon={<ShoppingCart className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ມູນຄ່າຄາດຄະເນທີ່ເປີດຢູ່' : 'Open Est. Value (LAK)'}
              value={formatCurrencyLak(
                scopeFilter(purchaseRequests)
                  .filter((p) => !['CLOSED', 'CANCELLED', 'FULLY_RECEIVED'].includes(p.status))
                  .reduce((s, p) => s + (p.estimatedTotalLak || 0), 0),
                lang
              )}
              tone="warning"
              icon={<Banknote className="w-4 h-4" />}
            />
            <KpiCard
              title={isLo ? 'ອອກໃບສັ່ງຊື້ / ຮັບເຄື່ອງແລ້ວ' : 'PO Issued / Received'}
              value={scopeFilter(purchaseRequests).filter((p) => ['PO_ISSUED', 'FULLY_RECEIVED'].includes(p.status)).length}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <KpiCard title={isLo ? 'ຜູ້ສະໜອງ' : 'Registered Suppliers'} value={suppliers.length} tone="teal" icon={<Users className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ຄຳຮ້ອງຈັດຊື້ຕາມສະຖານະ' : 'Purchase Requests by Status'}
              data={aggregateCounts(scopeFilter(purchaseRequests), (p) => p.status)}
              accent="amber"
            />
            <ModuleBarChartCard
              title={isLo ? 'ມູນຄ່າຈັດຊື້ຕາມພະແນກ (ກີບ)' : 'Procurement Value by Department (LAK)'}
              data={aggregateSums(scopeFilter(purchaseRequests), (p) => formatDepartmentCode(p.departmentId), (p) => p.estimatedTotalLak || 0)}
              valueFormatter={(v) => formatCurrencyLak(v, lang)}
              color="#0755AD"
              accent="blue"
            />
          </div>

          <Tabs
            activeId={procTab}
            onChange={setProcTab}
            items={[
              { id: 'prs', label: isLo ? `ຄຳຮ້ອງຈັດຊື້ (${scopeFilter(purchaseRequests).length})` : `Purchase Requests (${scopeFilter(purchaseRequests).length})` },
              { id: 'suppliers', label: isLo ? `ຜູ້ສະໜອງ (${suppliers.length})` : `Suppliers (${suppliers.length})` }
            ]}
          />

          {procTab === 'prs' ? (
            <DataTable
              data={scopeFilter(purchaseRequests)}
              keyExtractor={(r) => r.id}
              bulkStatusAction={{
                enabled: canProc,
                isRowSelectable: (r) => r.status === 'SUBMITTED' || r.status === 'PO_ISSUED',
                disabledReason: isLo
                  ? 'ເລືອກໄດ້ສະເພາະຄຳຮ້ອງທີ່ສົ່ງແລ້ວ ຫຼື ອອກໃບສັ່ງຊື້ແລ້ວ'
                  : 'Only submitted or PO-issued purchase requests can be bulk updated',
                options: [
                  { value: 'PO_ISSUED', label: translateStatus('PO_ISSUED', lang) },
                  { value: 'FULLY_RECEIVED', label: translateStatus('FULLY_RECEIVED', lang) }
                ],
                getRowStatus: (r) => r.status,
                onApplyStatus: async (selectedRows, nextStatus) => {
                  const nowIso = new Date().toISOString();
                  const result = await executeBulkStatusUpdate({
                    records: selectedRows,
                    targetStatus: nextStatus,
                    getId: (r) => r.id,
                    getCurrentStatus: (r) => r.status,
                    updateRecord: async (pr) => {
                      if (nextStatus === 'PO_ISSUED') {
                        await updateScopedDoc('purchase_requests', pr.id, {
                          status: 'PO_ISSUED',
                          poNumber: pr.poNumber || `PO-${pr.prNumber.slice(3)}`,
                          updatedAt: nowIso,
                          version: (pr.version || 1) + 1
                        });
                      } else {
                        await updateScopedDoc('purchase_requests', pr.id, {
                          status: 'FULLY_RECEIVED',
                          updatedAt: nowIso,
                          version: (pr.version || 1) + 1
                        });
                      }
                    }
                  });
                  if (result.updatedIds.length > 0) {
                    await writeAuditLog(
                      profile,
                      `PR_BULK_${nextStatus}`,
                      'PURCHASE_REQUEST',
                      result.updatedIds.slice(0, 8).join(','),
                      'SUCCESS',
                      `Bulk updated ${result.updatedIds.length} purchase requests to ${nextStatus}`
                    );
                  }
                  const feedback = formatBulkStatusResultMessage(
                    result,
                    translateStatus(nextStatus, lang),
                    lang
                  );
                  pushToast(feedback.tone, feedback.message);
                }
              }}
              columns={[
                { key: 'pr', header: isLo ? 'ເລກທີຄຳຮ້ອງ' : 'PR Number', render: (r) => <span className="font-mono-tabular font-semibold">{r.prNumber}</span> },
                { key: 'purpose', header: isLo ? 'ຈຸດປະສົງ / ລາຍການ' : 'Purpose', render: (r) => r.purpose },
                { key: 'sup', header: isLo ? 'ຜູ້ສະໜອງ' : 'Supplier', render: (r) => r.selectedSupplierName || '—' },
                { key: 'total', header: isLo ? 'ມູນຄ່າຄາດຄະເນ (ກີບ)' : 'Estimated (LAK)', align: 'right', render: (r) => formatCurrencyLak(r.estimatedTotalLak, lang) },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'act',
                  header: t('common.actions'),
                  render: (r) =>
                    canProc ? (
                      <div className="flex gap-1">
                        {r.status === 'SUBMITTED' && (
                          <Button size="sm" variant="outline" onClick={() => updateScopedDoc('purchase_requests', r.id, { status: 'PO_ISSUED', poNumber: `PO-${r.prNumber.slice(3)}` })}>
                            {isLo ? 'ອອກໃບສັ່ງຊື້' : 'Issue PO'}
                          </Button>
                        )}
                        {r.status === 'PO_ISSUED' && (
                          <Button size="sm" onClick={() => handlePrGoodsReceiptToDraftAsset(r)}>
                            {isLo ? 'ຮັບເຄື່ອງ & ສ້າງຮ່າງຊັບສິນ' : 'Receive & Draft Asset'}
                          </Button>
                        )}
                      </div>
                    ) : (
                      '—'
                    )
                }
              ]}
            />
          ) : (
            <DataTable
              data={suppliers}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'code', header: isLo ? 'ລະຫັດ' : 'Code', render: (r) => <span className="font-mono-tabular">{r.code}</span> },
                { key: 'name', header: isLo ? 'ຊື່ຜູ້ສະໜອງ' : 'Supplier Name', render: (r) => r.name },
                { key: 'phone', header: isLo ? 'ເບີໂທຕິດຕໍ່' : 'Phone', render: (r) => r.contactPhone || '—' },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
              ]}
            />
          )}
        </>
      )}

      {activeModule === 'contracts' && (
        <>
          <ModuleBanner
            tone="teal"
            icon={<FileSignature className="w-5 h-5" />}
            title={t('modules.contracts')}
            subtitle={
              isLo
                ? 'ສັນຍາການຄ້າ ແລະ ບໍລິການ (ແຍກຈາກສັນຍາຈ້າງງານ) ພ້ອມລະບົບແຈ້ງເຕືອນໝົດອາຍຸ 90/60/30/15/7 ມື້'
                : 'Commercial agreements (separate from HR Employment Contracts) with 90/60/30/15/7-day expiry tracking'
            }
            rightContent={
              canContract ? (
                <Button size="sm" onClick={() => setCtrModal(true)}>
                  <Plus className="w-4 h-4" /> {isLo ? 'ລົງທະບຽນສັນຍາ' : 'Register Contract'}
                </Button>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ສັນຍາທັງໝົດ' : 'Scoped Contracts'} value={scopeFilter(contracts).length} tone="primary" icon={<FileSignature className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'} value={scopeFilter(contracts).filter((c) => c.status === 'ACTIVE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ໃກ້ໝົດອາຍຸ (≤ 30 ມື້)' : 'Expiring ≤ 30 Days'}
              value={
                scopeFilter(contracts).filter((c) => {
                  const daysLeft = Math.ceil((new Date(c.expiryDate).getTime() - Date.now()) / 86_400_000);
                  return daysLeft >= 0 && daysLeft <= 30;
                }).length
              }
              tone="warning"
              icon={<AlertTriangle className="w-4 h-4" />}
            />
            <KpiCard title={isLo ? 'ມູນຄ່າສັນຍາລວມ (ກີບ)' : 'Total Contract Value'} value={formatCurrencyLak(scopeFilter(contracts).reduce((s, c) => s + (c.valueLak || 0), 0), lang)} tone="teal" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສັນຍາຕາມປະເພດ' : 'Contracts by Type'}
              data={aggregateCounts(scopeFilter(contracts), (c) => c.contractType)}
              accent="teal"
            />
            <ModuleBarChartCard
              title={isLo ? 'ມູນຄ່າສັນຍາຕາມພະແນກ (ກີບ)' : 'Contract Value by Department (LAK)'}
              data={aggregateSums(scopeFilter(contracts), (c) => formatDepartmentCode(c.departmentId), (c) => c.valueLak || 0)}
              valueFormatter={(v) => formatCurrencyLak(v, lang)}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable
            data={scopeFilter(contracts)}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'num', header: isLo ? 'ເລກທີສັນຍາ' : 'Contract No', render: (r) => <span className="font-mono-tabular font-semibold">{r.contractNumber}</span> },
              { key: 'title', header: isLo ? 'ຊື່ສັນຍາ' : 'Title', render: (r) => r.title },
              { key: 'cp', header: isLo ? 'ຄູ່ສັນຍາ' : 'Counterparty', render: (r) => r.counterpartyName },
              { key: 'val', header: isLo ? 'ມູນຄ່າ (ກີບ)' : 'Value (LAK)', align: 'right', render: (r) => formatCurrencyLak(r.valueLak, lang) },
              {
                key: 'exp',
                header: isLo ? 'ແຈ້ງເຕືອນໝົດອາຍຸ' : 'Expiry Alert',
                render: (r) => {
                  const daysLeft = Math.ceil((new Date(r.expiryDate).getTime() - Date.now()) / 86_400_000);
                  return (
                    <span className={`font-mono-tabular text-xs ${daysLeft <= 30 ? 'text-[#D64545] font-bold' : ''}`}>
                      {formatVientianeDate(r.expiryDate)} ({formatDays(daysLeft, lang)})
                    </span>
                  );
                }
              },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
            ]}
          />
        </>
      )}

      {activeModule === 'assets' && (
        <>
          <ModuleBanner
            tone="indigo"
            icon={<Package className="w-5 h-5" />}
            title={t('modules.assets')}
            subtitle={
              isLo
                ? 'ການຕິດປ້າຍ QR ຊັບສິນແບບປອດໄພ ແລະ ລະບົບຄິດໄລ່ຄ່າເສື່ອມລາຄາແບບເສັ້ນຊື່'
                : 'Opaque QR Asset Tagging (AST:<id>) & Straight-Line Depreciation Engine'
            }
            rightContent={
              canAsset ? (
                <Button size="sm" onClick={() => setAstModal(true)}>
                  <Plus className="w-4 h-4" /> {isLo ? 'ລົງທະບຽນຊັບສິນ' : 'Register Asset'}
                </Button>
              ) : undefined
            }
          />

          {depPreview && (
            <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-mono-tabular flex flex-wrap gap-6">
              <span><strong>{depPreview.assetCode}</strong> {isLo ? '(ຜ່ານໄປ 12 ເດືອນ)' : '(12 mo elapsed)'}</span>
              <span>{isLo ? 'ຄ່າເສື່ອມລາຄາປະຈຳປີ:' : 'Annual Depreciation:'} {formatCurrencyLak(depPreview.annualDepreciation, lang)}</span>
              <span className="text-[#4F46E5] dark:text-indigo-300 font-bold">
                {isLo ? 'ມູນຄ່າຄົງເຫຼືອທາງບັນຊີ:' : 'Book Value:'} {formatCurrencyLak(depPreview.currentBookValue, lang)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ຊັບສິນທັງໝົດ' : 'Scoped Assets'} value={scopeFilter(assets).length} tone="indigo" icon={<Package className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ພ້ອມໃຊ້ງານ' : 'Available'} value={scopeFilter(assets).filter((a) => a.status === 'AVAILABLE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຮ່າງ / ລໍຖ້າກວດຮັບ' : 'Draft / Pending'} value={scopeFilter(assets).filter((a) => a.status === 'DRAFT').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ມູນຄ່າຊັບສິນລວມ (ກີບ)' : 'Total Asset Value'} value={formatCurrencyLak(scopeFilter(assets).reduce((s, a) => s + (a.acquisitionCostLak || 0), 0), lang)} tone="primary" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ຊັບສິນຕາມໝວດໝູ່' : 'Assets by Category'}
              data={aggregateCounts(scopeFilter(assets), (a) => a.category)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={isLo ? 'ຊັບສິນຕາມສະຖານະ' : 'Assets by Status'}
              data={aggregateCounts(scopeFilter(assets), (a) => a.status)}
              color="#2196D3"
              accent="blue"
            />
          </div>

          <DataTable
            data={scopeFilter(assets)}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'code', header: isLo ? 'ລະຫັດຊັບສິນ' : 'Asset Code', render: (r) => <span className="font-mono-tabular font-semibold">{r.assetCode}</span> },
              { key: 'name', header: isLo ? 'ຊື່ຊັບສິນ' : 'Asset Name', render: (r) => r.name },
              { key: 'cat', header: isLo ? 'ໝວດໝູ່' : 'Category', render: (r) => translateDomainEnum(r.category, lang) },
              { key: 'cost', header: isLo ? 'ມູນຄ່າຊື້ (ກີບ)' : 'Cost (LAK)', align: 'right', render: (r) => formatCurrencyLak(r.acquisitionCostLak, lang) },
              {
                key: 'qr',
                header: isLo ? 'ລະຫັດ QR' : 'Opaque QR',
                render: (r) => (
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs text-slate-700 dark:text-slate-300">
                    <QrCode className="w-3.5 h-3.5" /> AST:{r.id.slice(-8)}
                  </span>
                )
              },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) => (
                  <Button size="sm" variant="outline" onClick={() => handleCalculateDepreciation(r)}>
                    {isLo ? 'ຄ່າເສື່ອມລາຄາ' : 'Depreciation'}
                  </Button>
                )
              }
            ]}
          />
        </>
      )}

      {activeModule === 'fleet' && (
        <>
          <ModuleBanner
            tone="emerald"
            icon={<Truck className="w-5 h-5" />}
            title={t('modules.fleet')}
            subtitle={
              isLo
                ? 'ຍານພາຫະນະອົງກອນເຊື່ອມໂຍງຊັບສິນ, ການຈອງແບບປ້ອງກັນເວລາຊ້ອນກັນ ແລະ ການຈັດສົ່ງລົດ'
                : 'Corporate Vehicles linked to Assets, Conflict-Guarded Bookings & Trip Dispatch'
            }
            rightContent={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => { setBkVehicleId(vehicles[0]?.id || ''); setBkModal(true); }}>
                  {isLo ? 'ຈອງພາຫະນະ' : 'Book Vehicle'}
                </Button>
                {canFleet && (
                  <Button size="sm" onClick={() => setVehModal(true)}>
                    <Plus className="w-4 h-4" /> {isLo ? 'ລົງທະບຽນພາຫະນະ' : 'Register Vehicle'}
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ພາຫະນະທັງໝົດ' : 'Total Vehicles'} value={vehicles.length} tone="primary" icon={<Truck className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ພ້ອມໃຊ້ງານ' : 'Available'} value={vehicles.filter((v) => v.status === 'AVAILABLE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ການຈອງທີ່ກຳລັງດຳເນີນ' : 'Active Bookings'} value={vehicleBookings.filter((b) => !['COMPLETED', 'REJECTED'].includes(b.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ການຈອງທັງໝົດ' : 'Total Bookings'} value={vehicleBookings.length} tone="teal" icon={<CalendarCheck className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະພາຫະນະ' : 'Vehicles by Status'}
              data={aggregateCounts(vehicles, (v) => v.status)}
              accent="emerald"
            />
            <ModuleBarChartCard
              title={isLo ? 'ການຈອງລົດຕາມສະຖານະ' : 'Vehicle Bookings by Status'}
              data={aggregateCounts(vehicleBookings, (b) => b.status)}
              color="#0755AD"
              accent="teal"
            />
          </div>

          <Tabs
            activeId={fleetTab}
            onChange={setFleetTab}
            items={[
              { id: 'vehicles', label: isLo ? `ພາຫະນະ (${vehicles.length})` : `Vehicles (${vehicles.length})` },
              { id: 'bookings', label: isLo ? `ຂັ້ນຕອນການຈອງລົດ (${vehicleBookings.length})` : `Booking Workflow (${vehicleBookings.length})` }
            ]}
          />

          {fleetTab === 'vehicles' ? (
            <DataTable
              data={vehicles}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'plate', header: isLo ? 'ປ້າຍທະບຽນ' : 'Plate', render: (r) => <span className="font-mono-tabular font-semibold">{r.registrationPlate}</span> },
                { key: 'make', header: isLo ? 'ພາຫະນະ' : 'Vehicle', render: (r) => `${r.brand} ${r.model}` },
                { key: 'seats', header: isLo ? 'ບ່ອນນັ່ງ' : 'Seats', align: 'right', render: (r) => r.seatCapacity },
                { key: 'odo', header: isLo ? 'ເລກກິໂລແມັດ (ກມ)' : 'Odometer (km)', align: 'right', render: (r) => r.currentOdometerKm },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
              ]}
            />
          ) : (
            <DataTable
              data={vehicleBookings}
              keyExtractor={(r) => r.id}
              bulkStatusAction={{
                enabled: canFleet,
                isRowSelectable: (r) => r.status === 'APPROVED',
                disabledReason: isLo
                  ? 'ເລືອກໄດ້ສະເພາະລາຍການຈອງທີ່ໄດ້ຮັບອະນຸມັດແລ້ວເພື່ອປ່ອຍລົດ'
                  : 'Only approved bookings can be bulk dispatched',
                options: [
                  { value: 'DISPATCHED', label: translateStatus('DISPATCHED', lang) }
                ],
                getRowStatus: (r) => r.status,
                onApplyStatus: async (selectedRows, nextStatus) => {
                  const nowIso = new Date().toISOString();
                  const result = await executeBulkStatusUpdate({
                    records: selectedRows,
                    targetStatus: nextStatus,
                    getId: (r) => r.id,
                    getCurrentStatus: (r) => r.status,
                    updateRecord: async (booking) => {
                      await updateScopedDoc('vehicle_bookings', booking.id, {
                        status: 'DISPATCHED',
                        updatedAt: nowIso,
                        version: (booking.version || 1) + 1
                      });
                    }
                  });
                  if (result.updatedIds.length > 0) {
                    await writeAuditLog(
                      profile,
                      `VEHICLE_BOOKING_BULK_${nextStatus}`,
                      'VEHICLE_BOOKING',
                      result.updatedIds.slice(0, 8).join(','),
                      'SUCCESS',
                      `Bulk dispatched ${result.updatedIds.length} vehicle bookings`
                    );
                  }
                  const feedback = formatBulkStatusResultMessage(
                    result,
                    translateStatus(nextStatus, lang),
                    lang
                  );
                  pushToast(feedback.tone, feedback.message);
                }
              }}
              columns={[
                { key: 'veh', header: isLo ? 'ພາຫະນະ' : 'Vehicle', render: (r) => vehicles.find((v) => v.id === r.vehicleId)?.registrationPlate || r.vehicleId },
                { key: 'dates', header: isLo ? 'ກຳນົດເວລາ' : 'Schedule', render: (r) => `${formatVientianeDate(r.startDate)} — ${formatVientianeDate(r.endDate)}` },
                { key: 'pax', header: isLo ? 'ຜູ້ໂດຍສານ' : 'Passengers', align: 'right', render: (r) => r.passengerCount },
                { key: 'purpose', header: isLo ? 'ຈຸດປະສົງ' : 'Purpose', render: (r) => r.purpose || '—' },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'act',
                  header: t('common.actions'),
                  render: (r) =>
                    canFleet && r.status === 'SUBMITTED' ? (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          onClick={() =>
                            void commitOpsWorkflow({
                              module: 'FLEET',
                              collection: 'vehicle_bookings',
                              recordId: r.id,
                              action: 'APPROVE',
                              expectedVersion: r.version || 1,
                              successMessage: isLo ? 'ອະນຸມັດການຈອງພາຫະນະສຳເລັດ' : 'Vehicle booking approved'
                            })
                          }
                        >
                          {t('common.approve')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void commitOpsWorkflow({
                              module: 'FLEET',
                              collection: 'vehicle_bookings',
                              recordId: r.id,
                              action: 'REJECT',
                              expectedVersion: r.version || 1,
                              successMessage: isLo ? 'ປະຕິເສດການຈອງພາຫະນະສຳເລັດ' : 'Vehicle booking rejected'
                            })
                          }
                        >
                          {t('common.reject')}
                        </Button>
                      </div>
                    ) : canFleet && r.status === 'APPROVED' ? (
                      <Button size="sm" variant="outline" onClick={() => updateScopedDoc('vehicle_bookings', r.id, { status: 'DISPATCHED', version: (r.version || 1) + 1 })}>
                        {isLo ? 'ປ່ອຍລົດອອກເດີນທາງ' : 'Dispatch'}
                      </Button>
                    ) : canFleet && r.status === 'DISPATCHED' ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          void commitOpsWorkflow({
                            module: 'FLEET',
                            collection: 'vehicle_bookings',
                            recordId: r.id,
                            action: 'COMPLETE',
                            expectedVersion: r.version || 1,
                            successMessage: isLo ? 'ບັນທຶກການສົ່ງຄືນພາຫະນະສຳເລັດ' : 'Vehicle return completed'
                          })
                        }
                      >
                        {isLo ? 'ບັນທຶກການສົ່ງຄືນ' : 'Complete Return'}
                      </Button>
                    ) : (
                      '—'
                    )
                }
              ]}
            />
          )}
        </>
      )}

      {/* Modals */}
      <Modal open={docModal} onClose={() => setDocModal(false)} title={isLo ? 'ລົງທະບຽນເອກະສານທາງການ' : 'Register Official Document'}>
        <form onSubmit={handleCreateDoc} className="space-y-3">
          <Input label={isLo ? 'ຫົວຂໍ້ເອກະສານ' : 'Document Title'} value={dTitle} onChange={(e) => setDTitle(e.target.value)} required />
          <Select
            label={isLo ? 'ປະເພດເອກະສານ' : 'Type'}
            value={dType}
            onChange={(e) => setDType(e.target.value as DocumentRecord['documentType'])}
            options={['INCOMING', 'OUTGOING', 'INTERNAL', 'DECISION', 'POLICY'].map((v) => ({
              value: v,
              label: translateDomainEnum(v, lang)
            }))}
          />
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isLo ? 'ລະດັບຄວາມລັບ' : 'Classification'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'] as const).map((level) => {
                const meta = CLASSIFICATION_META[level];
                const Icon = meta.icon;
                const selected = dClass === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setDClass(level)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs font-semibold text-left transition-colors cursor-pointer ${
                      selected
                        ? meta.activeClass
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{translateDomainEnum(level, lang)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <Input label={isLo ? 'ອົງກອນສົ່ງ / ຮັບເອກະສານ' : 'Sending / Receiving Organization'} value={dOrg} onChange={(e) => setDOrg(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDocModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ລົງທະບຽນ' : 'Register'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={prModal} onClose={() => setPrModal(false)} title={isLo ? 'ສ້າງຄຳຮ້ອງຈັດຊື້ໃໝ່' : 'New Purchase Request'}>
        <form onSubmit={handleCreatePr} className="space-y-3">
          <Input label={isLo ? 'ຈຸດປະສົງ / ລາຍລະອຽດສິນຄ້າ' : 'Purpose / Item Description'} value={prPurpose} onChange={(e) => setPrPurpose(e.target.value)} required />
          <Input label={isLo ? 'ມູນຄ່າຄາດຄະເນລວມ (ກີບ)' : 'Estimated Total (LAK)'} type="number" min="0" value={prTotal} onChange={(e) => setPrTotal(e.target.value)} required />
          <Input label={isLo ? 'ຜູ້ສະໜອງທີ່ສະເໜີ' : 'Preferred Supplier'} value={prSupplier} onChange={(e) => setPrSupplier(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPrModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ສົ່ງຄຳຮ້ອງຈັດຊື້' : 'Submit PR'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={supModal} onClose={() => setSupModal(false)} title={isLo ? 'ລົງທະບຽນຜູ້ສະໜອງ' : 'Register Supplier'}>
        <form onSubmit={handleCreateSupplier} className="space-y-3">
          <Input label={isLo ? 'ຊື່ຜູ້ສະໜອງ' : 'Supplier Name'} value={supName} onChange={(e) => setSupName(e.target.value)} required />
          <Input label={isLo ? 'ເບີໂທຕິດຕໍ່' : 'Contact Phone'} value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSupModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={ctrModal} onClose={() => setCtrModal(false)} title={isLo ? 'ລົງທະບຽນສັນຍາການຄ້າ' : 'Register Commercial Contract'}>
        <form onSubmit={handleCreateContract} className="space-y-3">
          <Input label={isLo ? 'ຊື່ສັນຍາ' : 'Contract Title'} value={ctrTitle} onChange={(e) => setCtrTitle(e.target.value)} required />
          <Select
            label={isLo ? 'ປະເພດສັນຍາ' : 'Contract Type'}
            value={ctrType}
            onChange={(e) => setCtrType(e.target.value as ContractRecord['contractType'])}
            options={['PROCUREMENT', 'SERVICE', 'BUSINESS', 'LEASE', 'MAINTENANCE'].map((v) => ({
              value: v,
              label: translateDomainEnum(v, lang)
            }))}
          />
          <Input label={isLo ? 'ຄູ່ສັນຍາ' : 'Counterparty'} value={ctrCounterparty} onChange={(e) => setCtrCounterparty(e.target.value)} required />
          <Input label={isLo ? 'ມູນຄ່າສັນຍາ (ກີບ)' : 'Contract Value (LAK)'} type="number" min="0" value={ctrVal} onChange={(e) => setCtrVal(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label={isLo ? 'ວັນທີມີຜົນບັງຄັບໃຊ້' : 'Effective Date'} value={ctrEff} onChange={(e) => setCtrEff(e.target.value)} required />
            <DatePicker label={isLo ? 'ວັນທີໝົດອາຍຸ' : 'Expiry Date'} value={ctrExp} onChange={(e) => setCtrExp(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCtrModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={astModal} onClose={() => setAstModal(false)} title={isLo ? 'ລົງທະບຽນຊັບສິນອົງກອນ' : 'Register Corporate Asset'}>
        <form onSubmit={handleCreateAsset} className="space-y-3">
          <Input label={isLo ? 'ຊື່ຊັບສິນ' : 'Asset Name'} value={astName} onChange={(e) => setAstName(e.target.value)} required />
          <Select
            label={isLo ? 'ໝວດໝູ່' : 'Category'}
            value={astCat}
            onChange={(e) => setAstCat(e.target.value as AssetRecord['category'])}
            options={['IT', 'OFFICE', 'FURNITURE', 'VEHICLE', 'MACHINERY'].map((v) => ({
              value: v,
              label: translateDomainEnum(v, lang)
            }))}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input label={isLo ? 'ມູນຄ່າຊື້ (ກີບ)' : 'Acquisition Cost (LAK)'} type="number" min="0" value={astCost} onChange={(e) => setAstCost(e.target.value)} required />
            <Input label={isLo ? 'ອາຍຸການໃຊ້ງານ (ປີ)' : 'Useful Life (Years)'} type="number" min="1" value={astLife} onChange={(e) => setAstLife(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAstModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ລົງທະບຽນ' : 'Register'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={vehModal} onClose={() => setVehModal(false)} title={isLo ? 'ລົງທະບຽນພາຫະນະອົງກອນ' : 'Register Fleet Vehicle'}>
        <form onSubmit={handleCreateVehicle} className="space-y-3">
          <Input label={isLo ? 'ປ້າຍທະບຽນລົດ' : 'Registration Plate'} value={vPlate} onChange={(e) => setVPlate(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <Input label={isLo ? 'ຍີ່ຫໍ້' : 'Brand'} value={vBrand} onChange={(e) => setVBrand(e.target.value)} required />
            <Input label={isLo ? 'ລຸ້ນ' : 'Model'} value={vModel} onChange={(e) => setVModel(e.target.value)} required />
          </div>
          <Select
            label={isLo ? 'ຊັບສິນທີ່ເຊື່ອມໂຍງ (ຖ້າມີ)' : 'Linked Asset (Optional)'}
            value={vAssetId}
            onChange={(e) => setVAssetId(e.target.value)}
            options={[
              { value: '', label: isLo ? 'ບໍ່ມີ / ລົງທະບຽນໂດຍກົງ' : 'None / Direct' },
              ...assets.map((a) => ({ value: a.id, label: `${a.assetCode} · ${a.name}` }))
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input label={isLo ? 'ຈຳນວນບ່ອນນັ່ງ' : 'Seat Capacity'} type="number" min="1" value={vSeats} onChange={(e) => setVSeats(e.target.value)} />
            <Input label={isLo ? 'ເລກກິໂລແມັດປັດຈຸບັນ (ກມ)' : 'Current Odometer (km)'} type="number" min="0" value={vOdo} onChange={(e) => setVOdo(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVehModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={bkModal} onClose={() => setBkModal(false)} title={isLo ? 'ຈອງພາຫະນະອົງກອນ' : 'Book Corporate Vehicle'}>
        <form onSubmit={handleCreateBooking} className="space-y-3">
          <Select
            label={isLo ? 'ພາຫະນະ' : 'Vehicle'}
            value={bkVehicleId}
            onChange={(e) => setBkVehicleId(e.target.value)}
            options={
              vehicles.length
                ? vehicles.map((v) => ({
                    value: v.id,
                    label: `${v.registrationPlate} (${v.brand} ${v.model} · ${v.seatCapacity} ${isLo ? 'ບ່ອນນັ່ງ' : 'seats'} · ${translateStatus(v.status, lang)})`
                  }))
                : [{ value: '', label: isLo ? 'ຍັງບໍ່ມີພາຫະນະໃນລະບົບ' : 'No vehicles registered' }]
            }
          />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label={isLo ? 'ວັນທີເລີ່ມ' : 'Start Date'} value={bkStart} onChange={(e) => setBkStart(e.target.value)} required />
            <DatePicker label={isLo ? 'ວັນທີສິ້ນສຸດ' : 'End Date'} value={bkEnd} onChange={(e) => setBkEnd(e.target.value)} required />
          </div>
          <Input label={isLo ? 'ຈຳນວນຜູ້ໂດຍສານ' : 'Passenger Count'} type="number" min="1" value={bkPax} onChange={(e) => setBkPax(e.target.value)} required />
          <Input label={isLo ? 'ຈຸດປະສົງການເດີນທາງ' : 'Trip Purpose'} value={bkPurpose} onChange={(e) => setBkPurpose(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBkModal(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={!bkVehicleId}>{isLo ? 'ສົ່ງຄຳຮ້ອງຈອງລົດ' : 'Submit Booking'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
