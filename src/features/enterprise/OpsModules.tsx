import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Banknote, CalendarCheck, CheckCircle2, Clock, FileSignature, FileText, Package, Plus, QrCode, ShieldAlert, ShoppingCart, Truck, Users } from 'lucide-react';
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
  formatLak,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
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
    pushToast('success', `Document registered: ${regNo}`);
    setDocModal(false);
  };

  // 2. Procurement Handlers
  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    const prNumber = `PR-${new Date().getFullYear()}-${String(purchaseRequests.length + 1).padStart(4, '0')}`;
    const id = `pr-${Date.now()}`;
    await saveScopedDoc('purchase_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId,
      prNumber,
      purpose: prPurpose.trim(),
      estimatedTotalLak: Number(prTotal) || 0,
      selectedSupplierName: prSupplier.trim(),
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'PR_SUBMITTED', 'PURCHASE_REQUEST', id, 'SUCCESS', prNumber);
    pushToast('success', `Purchase Request ${prNumber} submitted`);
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
    pushToast('success', `Goods received & Draft Asset ${assetCode} created automatically`);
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
    pushToast('success', 'Supplier saved');
    setSupModal(false);
  };

  // 3. Contracts Handler
  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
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
      valueLak: Number(ctrVal) || 0,
      currency: 'LAK',
      effectiveDate: ctrEff,
      expiryDate: ctrExp || ctrEff,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'CONTRACT_CREATED', 'CONTRACT', id, 'SUCCESS', num);
    pushToast('success', `Commercial contract ${num} saved`);
    setCtrModal(false);
  };

  // 4. Assets Handler
  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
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
      acquisitionCostLak: Number(astCost) || 0,
      usefulLifeYears: Number(astLife) || 5,
      status: 'AVAILABLE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', `Asset ${assetCode} registered (Opaque QR Token: AST:${id})`);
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
      pushToast('error', err instanceof Error ? err.message : 'Depreciation error');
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
    pushToast('success', `Vehicle ${vPlate} registered`);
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
        pushToast('error', `Booking blocked: ${check.reason}`);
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
      pushToast('success', 'Vehicle booking submitted');
      setBkModal(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Conflict check failed');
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
            subtitle="Sequential registration (LHSE/DOC/YYYY/SEQ) & classification control"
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
                  Export CSV
                </Button>
                {canDoc && (
                  <Button size="sm" onClick={() => setDocModal(true)}>
                    <Plus className="w-4 h-4" /> Register Document
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ເອກະສານທັງໝົດ' : 'Scoped Documents'} value={scopeFilter(documents).length} tone="primary" icon={<FileText className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າກວດສອບ/ອະນຸມັດ' : 'Registered / In Review'} value={scopeFilter(documents).filter((d) => ['REGISTERED', 'IN_REVIEW'].includes(d.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ອະນຸມັດແລ້ວ' : 'Approved'} value={scopeFilter(documents).filter((d) => d.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລັບສະເພາະ / ຈຳກັດ' : 'Confidential / Restricted'} value={scopeFilter(documents).filter((d) => ['CONFIDENTIAL', 'RESTRICTED'].includes(d.classification)).length} tone="danger" icon={<ShieldAlert className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ເອກະສານຕາມປະເພດ' : 'Documents by Type'}
              data={aggregateCounts(scopeFilter(documents), (d) => d.documentType)}
              accent="blue"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ເອກະສານຕາມສະຖານະ' : 'Documents by Status'}
              data={aggregateCounts(scopeFilter(documents), (d) => d.status)}
              color="#0755AD"
              accent="indigo"
            />
          </div>

          <FilterPanel onReset={() => setSearch('')}>
            <SearchBox value={search} onChange={setSearch} placeholder="Search registration number or title..." className="w-72" />
          </FilterPanel>

          <DataTable
            data={scopeFilter(documents).filter(
              (d) => !q || d.registrationNumber.toLowerCase().includes(q) || d.title.toLowerCase().includes(q)
            )}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'reg', header: 'Reg No', sortValue: (r) => r.registrationNumber, render: (r) => <span className="font-mono-tabular font-semibold">{r.registrationNumber}</span> },
              { key: 'title', header: 'Title', render: (r) => r.title },
              { key: 'type', header: 'Type', render: (r) => r.documentType },
              { key: 'cls', header: 'Classification', render: (r) => <StatusBadge status={r.classification === 'RESTRICTED' ? 'WARNING' : 'ACTIVE'} label={r.classification} /> },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) =>
                  canDoc && r.status === 'REGISTERED' ? (
                    <Button size="sm" onClick={() => updateScopedDoc('documents', r.id, { status: 'APPROVED', approvedBy: profile.uid })}>
                      Approve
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
            subtitle={lang === 'lo' ? 'ຄຳຮ້ອງຈັດຊື້, ການອອກ PO, ຜູ້ສະໜອງ ແລະ ການຮັບເຄື່ອງເປັນຊັບສິນ' : 'Purchase Requests, PO Workflow, Suppliers & Goods Receipt'}
            rightContent={
              canProc ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setSupModal(true)}>Add Supplier</Button>
                  <Button size="sm" onClick={() => setPrModal(true)}>
                    <Plus className="w-4 h-4" /> New Purchase Request
                  </Button>
                </div>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ຄຳຮ້ອງຈັດຊື້ (PRs)' : 'Purchase Requests'} value={scopeFilter(purchaseRequests).length} tone="primary" icon={<ShoppingCart className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ມູນຄ່າຄາດຄະເນທີ່ເປີດຢູ່' : 'Open Est. Value (LAK)'}
              value={formatLak(
                scopeFilter(purchaseRequests)
                  .filter((p) => !['CLOSED', 'CANCELLED', 'FULLY_RECEIVED'].includes(p.status))
                  .reduce((s, p) => s + (p.estimatedTotalLak || 0), 0)
              )}
              tone="warning"
              icon={<Banknote className="w-4 h-4" />}
            />
            <KpiCard
              title={lang === 'lo' ? 'ອອກ PO / ຮັບເຄື່ອງແລ້ວ' : 'PO Issued / Received'}
              value={scopeFilter(purchaseRequests).filter((p) => ['PO_ISSUED', 'FULLY_RECEIVED'].includes(p.status)).length}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <KpiCard title={lang === 'lo' ? 'ຜູ້ສະໜອງ' : 'Registered Suppliers'} value={suppliers.length} tone="teal" icon={<Users className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ຄຳຮ້ອງຈັດຊື້ຕາມສະຖານະ' : 'Purchase Requests by Status'}
              data={aggregateCounts(scopeFilter(purchaseRequests), (p) => p.status)}
              accent="amber"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ມູນຄ່າຈັດຊື້ຕາມພະແນກ (LAK)' : 'Procurement Value by Department (LAK)'}
              data={aggregateSums(scopeFilter(purchaseRequests), (p) => p.departmentId, (p) => p.estimatedTotalLak || 0)}
              valueFormatter={(v) => formatLak(v)}
              color="#0755AD"
              accent="blue"
            />
          </div>

          <Tabs
            activeId={procTab}
            onChange={setProcTab}
            items={[
              { id: 'prs', label: `Purchase Requests (${scopeFilter(purchaseRequests).length})` },
              { id: 'suppliers', label: `Suppliers (${suppliers.length})` }
            ]}
          />

          {procTab === 'prs' ? (
            <DataTable
              data={scopeFilter(purchaseRequests)}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'pr', header: 'PR Number', render: (r) => <span className="font-mono-tabular font-semibold">{r.prNumber}</span> },
                { key: 'purpose', header: 'Purpose', render: (r) => r.purpose },
                { key: 'sup', header: 'Supplier', render: (r) => r.selectedSupplierName || '—' },
                { key: 'total', header: 'Estimated (LAK)', align: 'right', render: (r) => formatLak(r.estimatedTotalLak) },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'act',
                  header: t('common.actions'),
                  render: (r) =>
                    canProc ? (
                      <div className="flex gap-1">
                        {r.status === 'SUBMITTED' && (
                          <Button size="sm" variant="outline" onClick={() => updateScopedDoc('purchase_requests', r.id, { status: 'PO_ISSUED', poNumber: `PO-${r.prNumber.slice(3)}` })}>
                            Issue PO
                          </Button>
                        )}
                        {r.status === 'PO_ISSUED' && (
                          <Button size="sm" onClick={() => handlePrGoodsReceiptToDraftAsset(r)}>
                            Receive & Draft Asset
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
                { key: 'code', header: 'Code', render: (r) => <span className="font-mono-tabular">{r.code}</span> },
                { key: 'name', header: 'Supplier Name', render: (r) => r.name },
                { key: 'phone', header: 'Phone', render: (r) => r.contactPhone || '—' },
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
            subtitle="Commercial agreements (separate from HR Employment Contracts) with 90/60/30/15/7-day expiry tracking"
            rightContent={
              canContract ? (
                <Button size="sm" onClick={() => setCtrModal(true)}>
                  <Plus className="w-4 h-4" /> Register Contract
                </Button>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ສັນຍາທັງໝົດ' : 'Scoped Contracts'} value={scopeFilter(contracts).length} tone="primary" icon={<FileSignature className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'} value={scopeFilter(contracts).filter((c) => c.status === 'ACTIVE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ໃກ້ໝົດອາຍຸ (≤ 30 ມື້)' : 'Expiring ≤ 30 Days'}
              value={
                scopeFilter(contracts).filter((c) => {
                  const daysLeft = Math.ceil((new Date(c.expiryDate).getTime() - Date.now()) / 86_400_000);
                  return daysLeft >= 0 && daysLeft <= 30;
                }).length
              }
              tone="warning"
              icon={<AlertTriangle className="w-4 h-4" />}
            />
            <KpiCard title={lang === 'lo' ? 'ມູນຄ່າສັນຍາລວມ (LAK)' : 'Total Contract Value'} value={formatLak(scopeFilter(contracts).reduce((s, c) => s + (c.valueLak || 0), 0))} tone="teal" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສັນຍາຕາມປະເພດ' : 'Contracts by Type'}
              data={aggregateCounts(scopeFilter(contracts), (c) => c.contractType)}
              accent="teal"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ມູນຄ່າສັນຍາຕາມພະແນກ (LAK)' : 'Contract Value by Department (LAK)'}
              data={aggregateSums(scopeFilter(contracts), (c) => c.departmentId, (c) => c.valueLak || 0)}
              valueFormatter={(v) => formatLak(v)}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable
            data={scopeFilter(contracts)}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'num', header: 'Contract No', render: (r) => <span className="font-mono-tabular font-semibold">{r.contractNumber}</span> },
              { key: 'title', header: 'Title', render: (r) => r.title },
              { key: 'cp', header: 'Counterparty', render: (r) => r.counterpartyName },
              { key: 'val', header: 'Value (LAK)', align: 'right', render: (r) => formatLak(r.valueLak) },
              {
                key: 'exp',
                header: 'Expiry Alert',
                render: (r) => {
                  const daysLeft = Math.ceil((new Date(r.expiryDate).getTime() - Date.now()) / 86_400_000);
                  return (
                    <span className={`font-mono-tabular text-xs ${daysLeft <= 30 ? 'text-[#D64545] font-bold' : ''}`}>
                      {formatVientianeDate(r.expiryDate)} ({daysLeft}d)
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
            subtitle="Opaque QR Asset Tagging (AST:<id>) & Straight-Line Depreciation Engine"
            rightContent={
              canAsset ? (
                <Button size="sm" onClick={() => setAstModal(true)}>
                  <Plus className="w-4 h-4" /> Register Asset
                </Button>
              ) : undefined
            }
          />

          {depPreview && (
            <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-mono-tabular flex flex-wrap gap-6">
              <span><strong>{depPreview.assetCode}</strong> (12 mo elapsed)</span>
              <span>Annual Depreciation: {formatLak(depPreview.annualDepreciation)}</span>
              <span className="text-[#4F46E5] dark:text-indigo-300 font-bold">Book Value: {formatLak(depPreview.currentBookValue)}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ຊັບສິນທັງໝົດ' : 'Scoped Assets'} value={scopeFilter(assets).length} tone="indigo" icon={<Package className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ພ້ອມໃຊ້ງານ' : 'Available'} value={scopeFilter(assets).filter((a) => a.status === 'AVAILABLE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ຮ່າງ / ລໍຖ້າກວດຮັບ' : 'Draft / Pending'} value={scopeFilter(assets).filter((a) => a.status === 'DRAFT').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ມູນຄ່າຊັບສິນລວມ (LAK)' : 'Total Asset Value'} value={formatLak(scopeFilter(assets).reduce((s, a) => s + (a.acquisitionCostLak || 0), 0))} tone="primary" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ຊັບສິນຕາມໝວດໝູ່' : 'Assets by Category'}
              data={aggregateCounts(scopeFilter(assets), (a) => a.category)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຊັບສິນຕາມສະຖານະ' : 'Assets by Status'}
              data={aggregateCounts(scopeFilter(assets), (a) => a.status)}
              color="#2196D3"
              accent="blue"
            />
          </div>

          <DataTable
            data={scopeFilter(assets)}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'code', header: 'Asset Code', render: (r) => <span className="font-mono-tabular font-semibold">{r.assetCode}</span> },
              { key: 'name', header: 'Asset Name', render: (r) => r.name },
              { key: 'cat', header: 'Category', render: (r) => r.category },
              { key: 'cost', header: 'Cost (LAK)', align: 'right', render: (r) => formatLak(r.acquisitionCostLak) },
              {
                key: 'qr',
                header: 'Opaque QR',
                render: (r) => (
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-slate-500">
                    <QrCode className="w-3.5 h-3.5" /> AST:{r.id.slice(-8)}
                  </span>
                )
              },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) => (
                  <Button size="sm" variant="outline" onClick={() => handleCalculateDepreciation(r)}>Depreciation</Button>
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
            subtitle="Corporate Vehicles linked to Assets, Conflict-Guarded Bookings & Trip Dispatch"
            rightContent={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => { setBkVehicleId(vehicles[0]?.id || ''); setBkModal(true); }}>
                  Book Vehicle
                </Button>
                {canFleet && (
                  <Button size="sm" onClick={() => setVehModal(true)}>
                    <Plus className="w-4 h-4" /> Register Vehicle
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title="Total Vehicles" value={vehicles.length} tone="primary" icon={<Truck className="w-4 h-4" />} />
            <KpiCard title="AVAILABLE" value={vehicles.filter((v) => v.status === 'AVAILABLE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title="Active Bookings" value={vehicleBookings.filter((b) => !['COMPLETED', 'REJECTED'].includes(b.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ການຈອງທັງໝົດ' : 'Total Bookings'} value={vehicleBookings.length} tone="teal" icon={<CalendarCheck className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະພາຫະນະ' : 'Vehicles by Status'}
              data={aggregateCounts(vehicles, (v) => v.status)}
              accent="emerald"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ການຈອງລົດຕາມສະຖານະ' : 'Vehicle Bookings by Status'}
              data={aggregateCounts(vehicleBookings, (b) => b.status)}
              color="#0755AD"
              accent="teal"
            />
          </div>

          <Tabs
            activeId={fleetTab}
            onChange={setFleetTab}
            items={[
              { id: 'vehicles', label: `Vehicles (${vehicles.length})` },
              { id: 'bookings', label: `Booking Workflow (${vehicleBookings.length})` }
            ]}
          />

          {fleetTab === 'vehicles' ? (
            <DataTable
              data={vehicles}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'plate', header: 'Plate', render: (r) => <span className="font-mono-tabular font-semibold">{r.registrationPlate}</span> },
                { key: 'make', header: 'Vehicle', render: (r) => `${r.brand} ${r.model}` },
                { key: 'seats', header: 'Seats', align: 'right', render: (r) => r.seatCapacity },
                { key: 'odo', header: 'Odometer (km)', align: 'right', render: (r) => r.currentOdometerKm },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
              ]}
            />
          ) : (
            <DataTable
              data={vehicleBookings}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'veh', header: 'Vehicle', render: (r) => vehicles.find((v) => v.id === r.vehicleId)?.registrationPlate || r.vehicleId },
                { key: 'dates', header: 'Schedule', render: (r) => `${formatVientianeDate(r.startDate)} — ${formatVientianeDate(r.endDate)}` },
                { key: 'pax', header: 'Passengers', align: 'right', render: (r) => r.passengerCount },
                { key: 'purpose', header: 'Purpose', render: (r) => r.purpose || '—' },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'act',
                  header: t('common.actions'),
                  render: (r) =>
                    canFleet && r.status === 'SUBMITTED' ? (
                      <div className="flex gap-1">
                        <Button size="sm" onClick={() => updateScopedDoc('vehicle_bookings', r.id, { status: 'APPROVED' })}>Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => updateScopedDoc('vehicle_bookings', r.id, { status: 'REJECTED' })}>Reject</Button>
                      </div>
                    ) : canFleet && r.status === 'APPROVED' ? (
                      <Button size="sm" variant="outline" onClick={() => updateScopedDoc('vehicle_bookings', r.id, { status: 'DISPATCHED' })}>Dispatch</Button>
                    ) : canFleet && r.status === 'DISPATCHED' ? (
                      <Button size="sm" onClick={() => updateScopedDoc('vehicle_bookings', r.id, { status: 'COMPLETED' })}>Complete Return</Button>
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
      <Modal open={docModal} onClose={() => setDocModal(false)} title="Register Official Document">
        <form onSubmit={handleCreateDoc} className="space-y-3">
          <Input label="Document Title" value={dTitle} onChange={(e) => setDTitle(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <Select label="Type" value={dType} onChange={(e) => setDType(e.target.value as DocumentRecord['documentType'])} options={[{ value: 'INCOMING', label: 'INCOMING' }, { value: 'OUTGOING', label: 'OUTGOING' }, { value: 'INTERNAL', label: 'INTERNAL' }, { value: 'DECISION', label: 'DECISION' }, { value: 'POLICY', label: 'POLICY' }]} />
            <Select label="Classification" value={dClass} onChange={(e) => setDClass(e.target.value as DocumentRecord['classification'])} options={[{ value: 'PUBLIC', label: 'PUBLIC' }, { value: 'INTERNAL', label: 'INTERNAL' }, { value: 'CONFIDENTIAL', label: 'CONFIDENTIAL' }, { value: 'RESTRICTED', label: 'RESTRICTED' }]} />
          </div>
          <Input label="Sending / Receiving Organization" value={dOrg} onChange={(e) => setDOrg(e.target.value)} />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDocModal(false)}>Cancel</Button><Button type="submit">Register</Button></div>
        </form>
      </Modal>

      <Modal open={prModal} onClose={() => setPrModal(false)} title="New Purchase Request">
        <form onSubmit={handleCreatePr} className="space-y-3">
          <Input label="Purpose / Item Description" value={prPurpose} onChange={(e) => setPrPurpose(e.target.value)} required />
          <Input label="Estimated Total (LAK)" type="number" min="0" value={prTotal} onChange={(e) => setPrTotal(e.target.value)} required />
          <Input label="Preferred Supplier" value={prSupplier} onChange={(e) => setPrSupplier(e.target.value)} />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setPrModal(false)}>Cancel</Button><Button type="submit">Submit PR</Button></div>
        </form>
      </Modal>

      <Modal open={supModal} onClose={() => setSupModal(false)} title="Register Supplier">
        <form onSubmit={handleCreateSupplier} className="space-y-3">
          <Input label="Supplier Name" value={supName} onChange={(e) => setSupName(e.target.value)} required />
          <Input label="Contact Phone" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setSupModal(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={ctrModal} onClose={() => setCtrModal(false)} title="Register Commercial Contract">
        <form onSubmit={handleCreateContract} className="space-y-3">
          <Input label="Contract Title" value={ctrTitle} onChange={(e) => setCtrTitle(e.target.value)} required />
          <Select label="Contract Type" value={ctrType} onChange={(e) => setCtrType(e.target.value as ContractRecord['contractType'])} options={[{ value: 'PROCUREMENT', label: 'PROCUREMENT' }, { value: 'SERVICE', label: 'SERVICE' }, { value: 'BUSINESS', label: 'BUSINESS' }, { value: 'LEASE', label: 'LEASE' }, { value: 'MAINTENANCE', label: 'MAINTENANCE' }]} />
          <Input label="Counterparty" value={ctrCounterparty} onChange={(e) => setCtrCounterparty(e.target.value)} required />
          <Input label="Contract Value (LAK)" type="number" min="0" value={ctrVal} onChange={(e) => setCtrVal(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label="Effective Date" value={ctrEff} onChange={(e) => setCtrEff(e.target.value)} required />
            <DatePicker label="Expiry Date" value={ctrExp} onChange={(e) => setCtrExp(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCtrModal(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={astModal} onClose={() => setAstModal(false)} title="Register Corporate Asset">
        <form onSubmit={handleCreateAsset} className="space-y-3">
          <Input label="Asset Name" value={astName} onChange={(e) => setAstName(e.target.value)} required />
          <Select label="Category" value={astCat} onChange={(e) => setAstCat(e.target.value as AssetRecord['category'])} options={[{ value: 'IT', label: 'IT' }, { value: 'OFFICE', label: 'OFFICE' }, { value: 'FURNITURE', label: 'FURNITURE' }, { value: 'VEHICLE', label: 'VEHICLE' }, { value: 'MACHINERY', label: 'MACHINERY' }]} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Acquisition Cost (LAK)" type="number" min="0" value={astCost} onChange={(e) => setAstCost(e.target.value)} required />
            <Input label="Useful Life (Years)" type="number" min="1" value={astLife} onChange={(e) => setAstLife(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setAstModal(false)}>Cancel</Button><Button type="submit">Register</Button></div>
        </form>
      </Modal>

      <Modal open={vehModal} onClose={() => setVehModal(false)} title="Register Fleet Vehicle">
        <form onSubmit={handleCreateVehicle} className="space-y-3">
          <Input label="Registration Plate" value={vPlate} onChange={(e) => setVPlate(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Brand" value={vBrand} onChange={(e) => setVBrand(e.target.value)} required />
            <Input label="Model" value={vModel} onChange={(e) => setVModel(e.target.value)} required />
          </div>
          <Select label="Linked Asset (Optional)" value={vAssetId} onChange={(e) => setVAssetId(e.target.value)} options={[{ value: '', label: 'None / Direct' }, ...assets.map((a) => ({ value: a.id, label: `${a.assetCode} · ${a.name}` }))]} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Seat Capacity" type="number" min="1" value={vSeats} onChange={(e) => setVSeats(e.target.value)} />
            <Input label="Current Odometer (km)" type="number" min="0" value={vOdo} onChange={(e) => setVOdo(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setVehModal(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={bkModal} onClose={() => setBkModal(false)} title="Book Corporate Vehicle">
        <form onSubmit={handleCreateBooking} className="space-y-3">
          <Select label="Vehicle" value={bkVehicleId} onChange={(e) => setBkVehicleId(e.target.value)} options={vehicles.length ? vehicles.map((v) => ({ value: v.id, label: `${v.registrationPlate} (${v.brand} ${v.model} · ${v.seatCapacity} seats · ${v.status})` })) : [{ value: '', label: 'No vehicles registered' }]} />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label="Start Date" value={bkStart} onChange={(e) => setBkStart(e.target.value)} required />
            <DatePicker label="End Date" value={bkEnd} onChange={(e) => setBkEnd(e.target.value)} required />
          </div>
          <Input label="Passenger Count" type="number" min="1" value={bkPax} onChange={(e) => setBkPax(e.target.value)} required />
          <Input label="Trip Purpose" value={bkPurpose} onChange={(e) => setBkPurpose(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBkModal(false)}>Cancel</Button><Button type="submit" disabled={!bkVehicleId}>Submit Booking</Button></div>
        </form>
      </Modal>
    </div>
  );
};
