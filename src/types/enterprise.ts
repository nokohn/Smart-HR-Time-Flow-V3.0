export type LanguageCode = 'lo' | 'en';
export type ThemeMode = 'light' | 'dark';

export type ImplementationStatus =
  | 'IMPLEMENTED'
  | 'DEMO_ONLY'
  | 'NOT_STARTED'
  | 'NOT_CONFIGURED'
  | 'NEEDS_APPROVAL'
  | 'NEEDS_TESTING'
  | 'BLOCKED'
  | 'PASS'
  | 'FAIL';

export type UserCategory = 'ADMIN' | 'USER';

export type RoleTemplate =
  | 'SUPER_ADMIN'
  | 'HR_ADMIN'
  | 'DEPARTMENT_ADMIN'
  | 'PAYROLL_ADMIN'
  | 'DOCUMENT_ADMIN'
  | 'PROCUREMENT_ADMIN'
  | 'CONTRACT_ADMIN'
  | 'ASSET_ADMIN'
  | 'FLEET_ADMIN'
  | 'FINANCE_REVIEWER'
  | 'EXECUTIVE_USER'
  | 'AUDITOR'
  | 'EMPLOYEE_USER';

export type PermissionAction =
  | 'VIEW'
  | 'CREATE'
  | 'UPDATE'
  | 'ARCHIVE'
  | 'SUBMIT'
  | 'REVIEW'
  | 'APPROVE'
  | 'REJECT'
  | 'EXPORT'
  | 'DOWNLOAD'
  | 'MANAGE'
  | 'VIEW_SENSITIVE';

export type MainModuleId =
  | 'hub'
  | 'dashboard'
  | 'hrm'
  | 'documents'
  | 'procurement'
  | 'contracts'
  | 'assets'
  | 'fleet'
  | 'it-office'
  | 'meetings'
  | 'lhse-meetings'
  | 'new-year-events'
  | 'imports'
  | 'reports'
  | 'admin'
  | 'audit'
  | 'access-permissions'
  | 'user-access'
  | 'security-system'
  | 'system-settings'
  | 'approvals'
  | 'personal-profile'
  | 'portal';

export type HrmSubmoduleId =
  | 'hr-overview'
  | 'employees'
  | 'personal-profile'
  | 'employee-import'
  | 'departments'
  | 'org-chart'
  | 'positions'
  | 'employment-contracts'
  | 'transfers-appointments'
  | 'attendance'
  | 'work-shifts'
  | 'holidays'
  | 'leave'
  | 'payroll'
  | 'payslips'
  | 'kpi'
  | 'training'
  | 'welfare'
  | 'business-travel'
  | 'hrm-reports';

export interface UserProfile {
  uid: string;
  organizationId: string;
  departmentId: string;
  category: UserCategory;
  roleTemplate: RoleTemplate;
  displayName: string;
  email: string;
  departmentScopes: string[];
  allowedModules: MainModuleId[];
  canViewSensitive: boolean;
  status: 'ACTIVE' | 'DISABLED' | 'SUSPENDED' | 'INVITED';
  tokenVersion: number;
  mfaEnforced: boolean;
  createdAt: string;
  updatedAt?: string;
  version: number;
}

export interface OrganizationalUnit {
  id: string;
  organizationId: string;
  departmentId: string;
  code: string;
  unitType: 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT';
  isProvisionalCode: boolean;
  approvalStatus: 'APPROVED' | 'NEEDS_APPROVAL' | 'ARCHIVED';
  nameLo: string;
  nameEn: string;
  parentUnitId?: string;
  managerEmployeeId?: string;
  officeLocation?: string;
  effectiveDate?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export type KpiCheckinStatus = 'SUBMITTED' | 'RETURNED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface KpiCheckinTargetProposal {
  targetId: string;
  titleLo: string;
  titleEn: string;
  unit: string;
  weightPercent: number;
  targetNumeric: number;
  previousActual: number;
  proposedActual: number;
}

export interface KpiCheckinMilestoneProposal {
  milestoneId: string;
  titleLo: string;
  titleEn: string;
  quarterMonth: 1 | 2 | 3;
  weightPercent: number;
  previousCompletionPercent: number;
  proposedCompletionPercent: number;
  proposedStatus: KpiMilestoneStatus;
}

export interface KpiProgressCheckinRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  linkedUserId: string;
  targetPlanId: string;
  fiscalYear: number;
  quarter: KpiQuarter;
  cycleLabel: string;
  proposedTargets: KpiCheckinTargetProposal[];
  proposedMilestones: KpiCheckinMilestoneProposal[];
  proposedAttainmentPercent: number;
  proposedMilestoneProgressPercent: number;
  employeeNotes: string;
  reviewerNotes?: string;
  status: KpiCheckinStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface OfficeRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  code: string;
  nameLo: string;
  nameEn: string;
  address: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface JobPosition {
  id: string;
  organizationId: string;
  departmentId: string;
  code: string;
  titleLo: string;
  titleEn: string;
  levelCode: string;
  descriptionLo?: string;
  descriptionEn?: string;
  headcountCap?: number;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface ReportingRelationship {
  id: string;
  organizationId: string;
  departmentId: string;
  unitId: string;
  reportsToUnitId: string;
  effectiveDate: string;
  approvalStatus: 'DRAFT' | 'APPROVED' | 'ARCHIVED';
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export type EmploymentStatus =
  | 'ACTIVE'
  | 'ON_LEAVE'
  | 'SUSPENDED'
  | 'RESIGNED'
  | 'RETIRED'
  | 'TERMINATED';

export type AccountStatus = 'ACCOUNT_PENDING' | 'INVITED' | 'ACTIVE' | 'DISABLED';

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  organizationId: string;
  departmentId: string;
  unitType: 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT';
  fullNameLo: string;
  fullNameEn?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | '';
  birthDate?: string;
  ageYears?: number;
  educationLevel?: string;
  generalEducation?: string;
  email?: string;
  phone?: string;
  jobPositionTitle?: string;
  positionId?: string;
  hireDate?: string;
  employmentStatus: EmploymentStatus;
  accountStatus: AccountStatus;
  linkedUserId?: string;
  sourceRefNo?: string;
  sourceImportJobId?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export type MaritalStatus = '' | 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED' | 'PREFER_NOT_TO_SAY';
export type BloodGroup = '' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'UNKNOWN';

export interface EmployeePersonalProfileRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId?: string;
  linkedUserId: string;
  employeeCode?: string;
  fullNameLo?: string;
  fullNameEn?: string;
  photoDataUrl?: string;
  nickname?: string;
  personalEmail?: string;
  phone?: string;
  secondaryPhone?: string;
  nationality?: string;
  maritalStatus?: MaritalStatus;
  bloodGroup?: BloodGroup;
  currentVillage?: string;
  currentDistrict?: string;
  currentProvince?: string;
  permanentAddress?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  emergencyContactAddress?: string;
  preferredLanguage?: LanguageCode;
  shortBio?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export interface EmploymentContract {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  contractNumber: string;
  contractType: 'PERMANENT' | 'FIXED_TERM' | 'PROBATION' | 'CONSULTANT';
  startDate: string;
  endDate?: string;
  positionId?: string;
  positionTitle: string;
  salaryGradeRef?: string;
  baseSalaryLak: number;
  status: 'DRAFT' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'TERMINATED' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface EmployeeTransfer {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  fromDepartmentId: string;
  toDepartmentId: string;
  effectiveDate: string;
  reason: string;
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'FROM_DEPT_REVIEW'
    | 'TO_DEPT_REVIEW'
    | 'HR_REVIEW'
    | 'APPROVED'
    | 'REJECTED'
    | 'COMPLETED'
    | 'CANCELLED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface EmployeeAppointment {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  targetPositionId?: string;
  targetPositionTitle: string;
  effectiveDate: string;
  documentRef?: string;
  status: 'DRAFT' | 'SUBMITTED' | 'HR_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface EmployeeStatusHistory {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  eventType: 'STATUS_CHANGE' | 'TRANSFER_APPLIED' | 'APPOINTMENT_APPLIED' | 'INITIAL_HIRE';
  previousValue?: string;
  newValue: string;
  effectiveDate: string;
  reason: string;
  createdAt: string;
  createdBy: string;
}

export interface RestrictedColumnReport {
  sourceColumnRef: string;
  normalizedHeader: string;
  detectedCount: number;
  exclusionReason: string;
  exclusionPolicy: 'MANDATORY_EXCLUSION' | 'PRIVACY_SAFEGUARD_DEFAULT' | 'PENDING_HR_POLICY' | 'UNKNOWN_COLUMN';
  status: 'EXCLUDED_BEFORE_PREVIEW';
}

export interface SanitizedImportCandidate {
  id: string;
  sheetName: string;
  rowNumber: number;
  sourceRefNo: string;
  fullNameLo: string;
  email: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | '';
  birthDate?: string;
  ageYears?: number;
  educationLevel?: string;
  generalEducation?: string;
  jobPositionTitle: string;
  departmentId: string;
  unitType: 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT';
  validationStatus: 'VALID' | 'INVALID' | 'DUPLICATE' | 'WARNING';
  validationMessages: string[];
}

export interface ImportJobRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  fileName: string;
  importMode: 'VALIDATE_ONLY' | 'CREATE_NEW' | 'APPROVED_UPDATE' | 'SKIP_DUPLICATES';
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'FAILED';
  totalCandidates: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  missingEmails: number;
  departmentMismatches: number;
  restrictedColumnsDetected: RestrictedColumnReport[];
  unknownColumnsExcluded: RestrictedColumnReport[];
  reconciliationSummary: {
    referenceTargetTotal: number;
    referenceTargetWithEmail: number;
    referenceTargetWithoutEmail: number;
    detectedDepartmentRows: number;
    detectedCombinedRows: number;
    summarySheetRows: Record<string, number>;
    warnings: string[];
  };
  reviewedBy?: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type AttendanceStatusType =
  | 'PRESENT'
  | 'LATE'
  | 'ABSENT'
  | 'ON_LEAVE'
  | 'HOLIDAY'
  | 'BUSINESS_TRIP'
  | 'MISSING_CHECKOUT'
  | 'PENDING_REVIEW';

export interface AttendanceEventRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
  sourceMethod: 'WEB' | 'QR' | 'GPS' | 'USB_IMPORT' | 'ZKTECO_K50' | 'CORRECTION';
  eventTimestamp: string;
  workDate: string;
  attendanceStatus: AttendanceStatusType;
  isProvisional?: boolean;
  geofenceVerified?: boolean;
  geofenceDistanceMeters?: number;
  flaggedSuspicious?: boolean;
  qrSessionId?: string;
  deviceId?: string;
  idempotencyKey: string;
  createdAt: string;
  createdBy: string;
}

export interface AttendanceCorrectionRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  workDate: string;
  requestedEventType: 'CHECK_IN' | 'CHECK_OUT';
  requestedTime: string;
  reason: string;
  status: 'SUBMITTED' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';
  approvedBy?: string;
  createdAt: string;
  createdBy: string;
  version: number;
}

export type BiometricModality =
  | 'FINGERPRINT'
  | 'FACE_RECOGNITION'
  | 'MULTI_BIOMETRIC'
  | 'USB_FALLBACK';

export type DeviceSyncLogStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'RETRYING' | 'QUEUED';

export interface AttendanceDeviceRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  deviceIdentifier: string;
  model: string;
  modality?: BiometricModality;
  gatewayEndpoint?: string;
  firmwareVersion?: string;
  protocol?: string;
  connectionStatus: 'NOT_CONFIGURED' | 'DISCONNECTED' | 'ONLINE';
  syncSchedule?: string;
  autoSyncEnabled?: boolean;
  lastSyncAt?: string;
  lastSyncStatus?: 'SUCCESS' | 'FAILED' | 'RETRYING' | 'PENDING' | 'NOT_CONFIGURED';
  lastSyncError?: string;
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface DeviceSyncLogRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  deviceId: string;
  deviceIdentifier: string;
  deviceModel: string;
  modality: BiometricModality;
  syncTrigger: 'SCHEDULED' | 'WEBHOOK' | 'MANUAL_SYNC' | 'MANUAL_RETRY' | 'USB_FALLBACK';
  status: DeviceSyncLogStatus;
  recordsFetched: number;
  recordsCommitted: number;
  duplicatesSkipped: number;
  retryCount: number;
  maxRetries: number;
  latencyMs: number;
  errorCode?: string;
  errorMessage?: string;
  biometricTemplatesCollected: number;
  parentLogId?: string;
  retriedByUid?: string;
  retriedAt?: string;
  startedAt: string;
  completedAt?: string;
  createdAt: string;
  createdBy: string;
}

export interface QrSessionRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  officeId?: string;
  nonce: string;
  signature: string;
  expiresAt: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CONSUMED';
  createdAt: string;
  createdBy: string;
}

export interface GeofenceRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  nameLo: string;
  nameEn: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface ShiftTemplateRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  code: string;
  nameLo: string;
  nameEn: string;
  startTime: string;
  endTime: string;
  isOvernight: boolean;
  breakMinutes: number;
  graceMinutes: number;
  effectiveDate?: string;
  status: 'ACTIVE' | 'NEEDS_APPROVAL' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface ShiftAssignmentRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId?: string;
  shiftTemplateId: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface HolidayRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  holidayDate: string;
  nameLo: string;
  nameEn: string;
  calendarScope: 'PUBLIC' | 'ORGANIZATION';
  verifiedByHr: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
}

export type LeaveAccrualFrequency =
  | 'ANNUAL_UPFRONT'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'PER_EVENT';

export type LeaveGenderScope = 'ALL' | 'FEMALE' | 'MALE';

export interface LeaveTenureBonusTier {
  minYears: number;
  bonusDays: number;
}

export interface LeaveTypeRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  code: string;
  nameLo: string;
  nameEn: string;
  annualEntitlementDays: number;
  allowPartialDay: boolean;
  isPaid?: boolean;
  accrualFrequency?: LeaveAccrualFrequency;
  accrualRatePerPeriod?: number;
  prorateOnHire?: boolean;
  probationWaitingDays?: number;
  maxCarryOverDays?: number;
  carryOverExpiryMonth?: number; // 0 = no expiry, 1..12 = month of following year
  maxConsecutiveDays?: number;
  requiresDocumentAfterDays?: number; // 0 = never required
  genderScope?: LeaveGenderScope;
  tenureBonusTiers?: LeaveTenureBonusTier[];
  effectiveDate?: string;
  notes?: string;
  approvalStatus: 'APPROVED' | 'NEEDS_APPROVAL';
  approvedBy?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface LeaveRequestRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  daysRequested: number;
  isPartialDay: boolean;
  reason: string;
  status: 'DRAFT' | 'SUBMITTED' | 'DEPARTMENT_REVIEW' | 'HR_REVIEW' | 'APPROVED' | 'RETURNED' | 'REJECTED' | 'CANCELLED';
  approvedBy?: string;
  approvedByUids?: string[];
  reviewerNotes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface LeaveBalanceRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  openingBalance: number;
  accrued: number;
  used: number;
  remaining: number;
  updatedAt: string;
  createdBy: string;
  version: number;
}

/**
 * @deprecated Historical read-only archive preserved for non-destructive audit history.
 * LHSE No-Overtime Policy prohibits creating, modifying, or paying overtime.
 */
export interface OvertimeRequestRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  otDate: string;
  requestedHours: number;
  actualConfirmedHours?: number;
  approvedPayableHours?: number;
  reason: string;
  status: 'SUBMITTED' | 'SUPERVISOR_REVIEW' | 'ACTUAL_CONFIRMED' | 'HR_REVIEW' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface PayrollPolicyRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  nameLo: string;
  nameEn: string;
  taxRatePercent: number;
  socialSecurityRatePercent: number;
  /** Enforced as 0 under LHSE No-Overtime Policy */
  overtimeMultiplier?: number;
  effectiveDate: string;
  approvalStatus: 'NEEDS_APPROVAL' | 'APPROVED' | 'ARCHIVED';
  approvedBy?: string;
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface PayrollRecordItem {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  linkedUserId?: string;
  periodCode: string;
  policyId?: string;
  baseSalaryLak: number;
  allowancesLak: number;
  /** Enforced as 0 under LHSE No-Overtime Policy */
  approvedOtLak?: number;
  bonusesLak: number;
  grossEarningsLak: number;
  deductionsLak: number;
  taxLak: number;
  socialSecurityLak: number;
  netSalaryLak: number;
  status: 'DRAFT' | 'CALCULATED' | 'IN_REVIEW' | 'APPROVED' | 'LOCKED' | 'RELEASED' | 'PAID';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type KpiMetricCategory =
  | 'OPERATIONS'
  | 'QUALITY'
  | 'COMPLIANCE'
  | 'TEAMWORK'
  | 'INNOVATION'
  | 'FINANCE'
  | 'SAFETY'
  | 'CUSTOMER';

export interface KpiMetricDefinition {
  id: string;
  nameLo: string;
  nameEn: string;
  category: KpiMetricCategory;
  weightPercent: number;
  targetValue: string;
  description?: string;
}

export interface KpiWeightConfigRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  nameLo: string;
  nameEn: string;
  metrics: KpiMetricDefinition[];
  totalWeightPercent: number;
  notes?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export interface KpiIndicatorScore {
  metricId?: string;
  name: string;
  category?: KpiMetricCategory;
  weightPercent: number;
  targetValue: string;
  selfScore: number;
  supervisorScore: number;
}

export interface KpiEvaluationRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  linkedUserId?: string;
  cycleType: 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL';
  cycleLabel: string;
  weightConfigId?: string;
  weightConfigVersion?: number;
  indicators: KpiIndicatorScore[];
  weightedScore: number;
  status: 'DRAFT' | 'SELF_ASSESSED' | 'SUPERVISOR_REVIEW' | 'HR_REVIEW' | 'APPEALED' | 'FINAL_APPROVED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type KpiQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type EmployeeKpiTargetStatus =
  | 'DRAFT'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'ARCHIVED';

export type KpiMilestoneStatus = 'PENDING' | 'IN_PROGRESS' | 'ACHIEVED' | 'MISSED';

export interface QuantitativeKpiTargetItem {
  id: string;
  titleLo: string;
  titleEn: string;
  category: KpiMetricCategory;
  baselineNumeric?: number;
  targetNumeric: number;
  actualNumeric?: number;
  unit: string;
  weightPercent: number;
}

export interface KpiMilestoneItem {
  id: string;
  titleLo: string;
  titleEn: string;
  quarterMonth: 1 | 2 | 3;
  dueDate: string;
  deliverableTarget: string;
  weightPercent: number;
  status: KpiMilestoneStatus;
  completionPercent: number;
}

export interface EmployeeKpiTargetRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  linkedUserId?: string;
  fiscalYear: number;
  quarter: KpiQuarter;
  cycleLabel: string;
  targets: QuantitativeKpiTargetItem[];
  totalTargetWeightPercent: number;
  milestones: KpiMilestoneItem[];
  totalMilestoneWeightPercent: number;
  overallAttainmentPercent: number;
  milestoneProgressPercent: number;
  notes?: string;
  status: EmployeeKpiTargetStatus;
  assignedBy: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export interface TrainingEnrollmentRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  courseTitleLo: string;
  courseTitleEn: string;
  providerName?: string;
  costLak?: number;
  completionDate?: string;
  certificateNumber?: string;
  certificateExpiry?: string;
  status: 'NOMINATED' | 'APPROVED' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export type SkillCategory =
  | 'TECHNICAL'
  | 'FINANCE_AUDIT'
  | 'LEADERSHIP'
  | 'SAFETY_COMPLIANCE'
  | 'LANGUAGE_IT'
  | 'OPERATIONS';

export interface EmployeeSkillRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  linkedUserId?: string;
  skillName: string;
  category: SkillCategory;
  proficiencyLevel: 1 | 2 | 3 | 4;
  targetLevel?: 1 | 2 | 3 | 4;
  certified: boolean;
  certificationName?: string;
  certificateNumber?: string;
  issuedDate?: string;
  expiryDate?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  verifiedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface BenefitRequestRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  benefitTypeCode: string;
  titleLo: string;
  titleEn: string;
  amountLak: number;
  reason?: string;
  status: 'SUBMITTED' | 'DEPARTMENT_REVIEW' | 'HR_REVIEW' | 'APPROVED' | 'REJECTED';
  approvedBy?: string;
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface BusinessTripRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  leadEmployeeId: string;
  purpose: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  estimatedBudgetLak: number;
  advanceAmountLak?: number;
  actualExpensesLak?: number;
  fleetRequestStatus?: 'NOT_NEEDED' | 'PENDING_FLEET_MODULE' | 'ASSIGNED';
  status: 'DRAFT' | 'SUBMITTED' | 'DEPARTMENT_REVIEW' | 'FINANCE_REVIEW' | 'APPROVED' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPENSE_REVIEW' | 'CLOSED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface DocumentRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  registrationNumber: string;
  title: string;
  documentType:
    | 'INCOMING'
    | 'OUTGOING'
    | 'INTERNAL'
    | 'OFFICIAL_LETTER'
    | 'DECISION'
    | 'NOTIFICATION'
    | 'MEETING'
    | 'POLICY'
    | 'REPORT'
    | 'OTHER';
  classification: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  priority?: 'NORMAL' | 'URGENT' | 'HIGH';
  sendingOrg?: string;
  receivingOrg?: string;
  documentDate?: string;
  responsibleEmployeeId?: string;
  attachmentMeta?: { fileName: string; mimeType: string; sizeBytes: number };
  status:
    | 'DRAFT'
    | 'REGISTERED'
    | 'ASSIGNED'
    | 'IN_PROGRESS'
    | 'IN_REVIEW'
    | 'APPROVED'
    | 'DISPATCHED'
    | 'COMPLETED'
    | 'ARCHIVED'
    | 'REJECTED'
    | 'RETURNED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface PurchaseRequestRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  prNumber: string;
  poNumber?: string;
  requesterEmployeeId?: string;
  purpose: string;
  budgetRef?: string;
  requiredDate?: string;
  items?: Array<{ description: string; quantity: number; unit: string; unitPriceLak: number }>;
  estimatedTotalLak: number;
  selectedSupplierName?: string;
  receivedQty?: number;
  acceptedQty?: number;
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'DEPARTMENT_REVIEW'
    | 'BUDGET_REVIEW'
    | 'APPROVED'
    | 'QUOTATION_IN_PROGRESS'
    | 'EVALUATED'
    | 'SUPPLIER_APPROVED'
    | 'PO_ISSUED'
    | 'PARTIALLY_RECEIVED'
    | 'FULLY_RECEIVED'
    | 'CLOSED'
    | 'RETURNED'
    | 'CANCELLED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface SupplierRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  code: string;
  name: string;
  taxId?: string;
  category?: string;
  contactPhone?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface DepartmentBudgetRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  fiscalYear: number;
  procurementBudgetLak: number;
  travelAndOpsBudgetLak: number;
  payrollBudgetLak: number;
  totalBudgetLak: number;
  notes?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface ContractRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  contractNumber: string;
  title: string;
  contractType: 'PROCUREMENT' | 'SERVICE' | 'BUSINESS' | 'LEASE' | 'MAINTENANCE' | 'OTHER';
  counterpartyName: string;
  valueLak: number;
  currency?: string;
  effectiveDate: string;
  expiryDate: string;
  procurementRef?: string;
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'COMPLETED' | 'TERMINATED' | 'ARCHIVED';
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface AssetRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  assetCode: string;
  name: string;
  category: 'IT' | 'OFFICE' | 'FURNITURE' | 'MACHINERY' | 'TOOLS' | 'BUILDING' | 'VEHICLE' | 'OTHER';
  brand?: string;
  model?: string;
  serialNumber?: string;
  acquisitionDate?: string;
  acquisitionCostLak: number;
  location?: string;
  assignedEmployeeId?: string;
  goodsReceiptRef?: string;
  usefulLifeYears?: number;
  status: 'DRAFT' | 'AVAILABLE' | 'ASSIGNED' | 'IN_USE' | 'UNDER_MAINTENANCE' | 'LOST' | 'DAMAGED' | 'DISPOSED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface VehicleRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  assetId: string;
  registrationPlate: string;
  brand: string;
  model: string;
  seatCapacity: number;
  fuelType?: string;
  currentOdometerKm: number;
  insuranceExpiry?: string;
  registrationExpiry?: string;
  status: 'AVAILABLE' | 'RESERVED' | 'IN_USE' | 'MAINTENANCE' | 'OUT_OF_SERVICE';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export interface VehicleBookingRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  vehicleId: string;
  tripId?: string;
  requesterEmployeeId?: string;
  startDate: string;
  endDate: string;
  passengerCount: number;
  purpose?: string;
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'DEPARTMENT_REVIEW'
    | 'FLEET_REVIEW'
    | 'APPROVED'
    | 'VEHICLE_ASSIGNED'
    | 'DISPATCHED'
    | 'RETURNED'
    | 'COMPLETED'
    | 'REJECTED';
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface NotificationRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  recipientUid: string;
  category: string;
  titleLo: string;
  titleEn: string;
  messageLo?: string;
  messageEn?: string;
  targetRoute?: string;
  isRead: boolean;
  idempotencyKey: string;
  createdAt: string;
  createdBy: string;
}

export interface IntegrationEventRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  sourceModule: string;
  targetModule: string;
  eventType: string;
  sourceEntityId: string;
  targetEntityId?: string;
  idempotencyKey: string;
  status: 'PROCESSED' | 'PENDING_RETRY' | 'FAILED';
  createdAt: string;
  createdBy: string;
}

export interface AuditLogRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  actorUid: string;
  actorEmail?: string;
  actorRole?: RoleTemplate;
  action: string;
  resourceType: string;
  resourceId?: string;
  outcome: 'SUCCESS' | 'DENIED' | 'BLOCKED' | 'FAILED';
  summary?: string;
  detail?: string;
  createdAt: string;
}

export interface SystemSettingRecord {
  id: string;
  organizationId: string;
  key: string;
  value: string;
  status: 'ACTIVE' | 'NEEDS_APPROVAL' | 'NOT_CONFIGURED';
  updatedAt: string;
  updatedBy: string;
}

export interface UserAccessLogRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  actorUid: string;
  actorEmail: string;
  displayName: string;
  roleTemplate: RoleTemplate;
  eventType: 'LOGIN' | 'SESSION_ACTIVE' | 'LOGOUT';
  status: 'ACTIVE' | 'ENDED' | 'REVOKED';
  browser: string;
  platform: string;
  deviceType: 'DESKTOP' | 'MOBILE' | 'TABLET';
  language: LanguageCode;
  loginAt: string;
  logoutAt?: string;
  revokedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
}

export type HrVerificationWorkflowKey =
  | 'LEAVE'
  | 'TRANSFER'
  | 'ATTENDANCE_CORRECTION'
  | 'KPI'
  | 'BENEFIT'
  | 'BUSINESS_TRIP';

export interface EmployeeAccessPermissionRecord {
  id: string;
  organizationId: string;
  employeeId: string;
  employeeCode: string;
  fullNameLo: string;
  fullNameEn?: string;
  departmentId: string;
  jobPositionTitle?: string;
  positionId?: string;
  linkedUserId?: string;
  email?: string;
  accessTier: UserCategory;
  roleTemplate: RoleTemplate;
  allowedModules: MainModuleId[];
  departmentScopes: string[];
  canViewSensitive: boolean;
  hrVerificationRequired: boolean;
  hrWorkflowScope: HrVerificationWorkflowKey[];
  assignmentSource: 'POSITION_AUTO' | 'MANUAL_OVERRIDE';
  hrVerifiedStatus: 'PENDING_HR' | 'HR_VERIFIED';
  hrVerifiedBy?: string;
  hrVerifiedAt?: string;
  accountSyncStatus: 'SYNCED' | 'PENDING_ACCOUNT_LINK' | 'OUT_OF_SYNC';
  notes?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export type EmploymentCredentialCategory = 'REGULAR_EMPLOYEE' | 'CONTRACT_EMPLOYEE';

export type CredentialAuthMethod = 'EMAIL_PASSWORD' | 'PHONE_VERIFICATION';

export type PhoneVerificationStatus = 'NOT_REQUIRED' | 'PENDING' | 'VERIFIED';

export type CredentialAccountStatus = 'ACTIVE' | 'PENDING_VERIFICATION' | 'LOCKED' | 'DISABLED';

export interface EmployeeCredentialRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  employeeId: string;
  employeeCode: string;
  fullNameLo: string;
  fullNameEn?: string;
  jobPositionTitle?: string;
  linkedUserId?: string;
  roleTemplate: RoleTemplate;
  employmentCategory: EmploymentCredentialCategory;
  authMethod: CredentialAuthMethod;
  contractType: 'PERMANENT' | 'FIXED_TERM' | 'PROBATION' | 'CONSULTANT' | 'UNSPECIFIED';
  contractNumber?: string;
  username: string;
  referenceEmail?: string;
  referencePhone?: string;
  normalizedPhone?: string;
  passwordHash?: string;
  passwordAlgorithm?: 'scrypt-v1';
  passwordSet: boolean;
  passwordUpdatedAt?: string;
  mustChangePassword: boolean;
  phoneVerificationStatus: PhoneVerificationStatus;
  phoneVerifiedAt?: string;
  phoneVerifiedBy?: string;
  accountStatus: CredentialAccountStatus;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  updatedBy?: string;
  version: number;
}

export type ItTicketCategory =
  | 'HARDWARE'
  | 'SOFTWARE'
  | 'NETWORK_WIFI'
  | 'EMAIL_ACCOUNT'
  | 'PRINTER_SCANNER'
  | 'BIOMETRIC_ZKTECO'
  | 'ACCESS_SECURITY'
  | 'OTHER';

export type ItTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ItTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING_PARTS' | 'RESOLVED' | 'CLOSED';

export interface ItTicketRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  ticketCode: string;
  title: string;
  category: ItTicketCategory;
  priority: ItTicketPriority;
  requesterName: string;
  requesterEmployeeId?: string;
  locationRoom?: string;
  deviceTag?: string;
  assignedToName?: string;
  assignedToUid?: string;
  description: string;
  resolutionNotes?: string;
  status: ItTicketStatus;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  createdBy: string;
  version: number;
}

export type ItEquipmentType =
  | 'DESKTOP'
  | 'LAPTOP'
  | 'PRINTER'
  | 'ROUTER_SWITCH'
  | 'WIFI_AP'
  | 'SERVER_NAS'
  | 'PROJECTOR'
  | 'UPS'
  | 'SOFTWARE_LICENSE'
  | 'BIOMETRIC_TERMINAL';

export type ItEquipmentStatus = 'OPERATIONAL' | 'ASSIGNED' | 'IN_REPAIR' | 'SPARE' | 'RETIRED';

export interface ItEquipmentRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  assetTag: string;
  deviceName: string;
  deviceType: ItEquipmentType;
  brandModel: string;
  serialNumber?: string;
  ipAddress?: string;
  locationRoom?: string;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  warrantyExpiryDate?: string;
  licenseSeats?: number;
  status: ItEquipmentStatus;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type ItMaintenanceTaskType =
  | 'NETWORK_CHECK'
  | 'SERVER_BACKUP'
  | 'ANTIVIRUS_PATCH'
  | 'PRINTER_SERVICE'
  | 'CCTV_ACCESS'
  | 'ZKTECO_SYNC_CHECK'
  | 'PREVENTIVE_CLEANING';

export type ItMaintenanceStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'ISSUE_FOUND';

export interface ItMaintenanceLogRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  taskCode: string;
  title: string;
  taskType: ItMaintenanceTaskType;
  targetSystem: string;
  scheduledDate: string;
  completedDate?: string;
  performedByName: string;
  downtimeMinutes: number;
  status: ItMaintenanceStatus;
  findings?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

// Meetings Management (ວຽກກອງປະຊຸມ)
export type MeetingType =
  | 'EXECUTIVE'
  | 'DEPARTMENT'
  | 'COMMITTEE'
  | 'EXTERNAL'
  | 'ONLINE';

export type MeetingStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface MeetingRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  meetingCode: string;
  title: string;
  meetingType: MeetingType;
  meetingDate: string;
  startTime: string;
  endTime: string;
  roomName: string;
  roomId?: string;
  onlineLink?: string;
  chairpersonName: string;
  secretaryName?: string;
  expectedAttendees: number;
  agendaSummary: string;
  minutesSummary?: string;
  status: MeetingStatus;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type MeetingRoomStatus = 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE';

export interface MeetingRoomRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  roomCode: string;
  roomName: string;
  floorLocation: string;
  capacity: number;
  equipmentList?: string;
  status: MeetingRoomStatus;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type MeetingActionPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type MeetingActionStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';

export interface MeetingActionItemRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  actionCode: string;
  meetingId: string;
  meetingTitle: string;
  title: string;
  assigneeName: string;
  assigneeEmployeeId?: string;
  dueDate: string;
  priority: MeetingActionPriority;
  status: MeetingActionStatus;
  notes?: string;
  completedDate?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

// Lao New Year & International New Year Events (ວຽກຈັດງານປີໃໝ່ລາວ ແລະ ປີໃໝ່ສາກົນ)
export type NewYearFestivalType = 'LAO_NEW_YEAR' | 'INTL_NEW_YEAR';
export type NewYearEventStatus = 'PLANNING' | 'APPROVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface NewYearEventRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  eventCode: string;
  title: string;
  festivalType: NewYearFestivalType;
  eventYear: number;
  eventDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  leadOrganizerName: string;
  leadEmployeeId?: string;
  expectedGuests: number;
  budgetPlannedLak: number;
  budgetActualLak: number;
  programHighlights?: string;
  status: NewYearEventStatus;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type NewYearTaskCategory =
  | 'BACI_CEREMONY'
  | 'CATERING_BANQUET'
  | 'STAGE_SOUND'
  | 'GIFTS_LUCKY_DRAW'
  | 'INVITATION_DECOR'
  | 'VENUE_SECURITY';

export type NewYearTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface NewYearTaskRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  taskCode: string;
  eventId: string;
  eventTitle: string;
  festivalType: NewYearFestivalType;
  category: NewYearTaskCategory;
  title: string;
  assigneeName: string;
  assigneeEmployeeId?: string;
  dueDate: string;
  estimatedCostLak: number;
  actualCostLak: number;
  status: NewYearTaskStatus;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type NewYearGuestType = 'VIP_EXECUTIVE' | 'STAFF' | 'PARTNER_ORG' | 'RETIRED_SENIOR';
export type NewYearRsvpStatus = 'INVITED' | 'CONFIRMED' | 'ATTENDED' | 'DECLINED';

export interface NewYearGuestRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  guestCode: string;
  eventId: string;
  eventTitle: string;
  festivalType: NewYearFestivalType;
  guestName: string;
  organizationOrDept: string;
  guestType: NewYearGuestType;
  phone?: string;
  rsvpStatus: NewYearRsvpStatus;
  tableAssignment?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

// LHSE Corporate & Board Meetings (ວຽກກອງປະຊຸມ ລຮລ)
export type LhseMeetingCategory =
  | 'BOARD_OF_DIRECTORS'
  | 'EXECUTIVE_COMMITTEE'
  | 'SHAREHOLDER_AGM'
  | 'PARTY_COMMITTEE'
  | 'ANNUAL_REVIEW'
  | 'MINISTRY_COORD';

export type LhseMeetingStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'POSTPONED' | 'CANCELLED';

export interface LhseMeetingRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  sessionCode: string;
  sessionNumber: string;
  title: string;
  category: LhseMeetingCategory;
  meetingDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  chairpersonName: string;
  secretaryName?: string;
  quorumRequired: number;
  quorumPresent: number;
  agendaOverview: string;
  minutesRefNumber?: string;
  minutesSummary?: string;
  status: LhseMeetingStatus;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type LhseResolutionPriority = 'NORMAL' | 'HIGH' | 'URGENT';
export type LhseResolutionStatus = 'OPEN' | 'IN_PROGRESS' | 'IMPLEMENTED' | 'DEFERRED';

export interface LhseMeetingResolutionRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  resolutionCode: string;
  resolutionNumber: string;
  meetingId: string;
  meetingTitle: string;
  subject: string;
  decisionText: string;
  responsiblePersonName: string;
  responsibleEmployeeId?: string;
  targetDeadline: string;
  priority: LhseResolutionPriority;
  status: LhseResolutionStatus;
  progressNotes?: string;
  completedDate?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}

export type LhseDelegateRole =
  | 'CHAIRPERSON'
  | 'BOARD_MEMBER'
  | 'EXECUTIVE'
  | 'MINISTRY_REP'
  | 'JV_PARTNER'
  | 'SECRETARY'
  | 'OBSERVER';

export type LhseDelegateAttendance = 'INVITED' | 'CONFIRMED' | 'ATTENDED' | 'EXCUSED';

export interface LhseMeetingDelegateRecord {
  id: string;
  organizationId: string;
  departmentId: string;
  delegateCode: string;
  meetingId: string;
  meetingTitle: string;
  fullName: string;
  positionTitle: string;
  organizationName: string;
  delegateRole: LhseDelegateRole;
  attendanceStatus: LhseDelegateAttendance;
  briefingPackSent: boolean;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}



