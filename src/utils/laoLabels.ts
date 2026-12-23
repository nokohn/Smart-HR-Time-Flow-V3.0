import type { LanguageCode } from '../types/enterprise';

const STATUS_MAP: Record<string, { lo: string; en: string }> = {
  // Core lifecycle & workflow
  IMPLEMENTED: { lo: 'ພັດທະນາແລ້ວ', en: 'Implemented' },
  NOT_STARTED: { lo: 'ຍັງບໍ່ທັນເລີ່ມ', en: 'Not Started' },
  NOT_CONFIGURED: { lo: 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ', en: 'Not Configured' },
  NEEDS_APPROVAL: { lo: 'ລໍຖ້າການອະນຸມັດ', en: 'Needs Approval' },
  NEEDS_TESTING: { lo: 'ລໍຖ້າທົດສອບ', en: 'Needs Testing' },
  ACTIVE: { lo: 'ກຳລັງໃຊ້ງານ', en: 'Active' },
  ASSIGNED: { lo: 'ມອບໝາຍແລ້ວ', en: 'Assigned' },
  ACHIEVED: { lo: 'ບັນລຸເປົ້າໝາຍ', en: 'Achieved' },
  MISSED: { lo: 'ບໍ່ບັນລຸຕາມກຳນົດ', en: 'Missed' },
  INACTIVE: { lo: 'ຢຸດໃຊ້ງານ', en: 'Inactive' },
  DISABLED: { lo: 'ຖືກລະງັບ', en: 'Disabled' },
  ACCOUNT_PENDING: { lo: 'ລໍຖ້າບັນຊີຜູ້ໃຊ້', en: 'Account Pending' },
  DRAFT: { lo: 'ຮ່າງ', en: 'Draft' },
  SUBMITTED: { lo: 'ສົ່ງແລ້ວ', en: 'Submitted' },
  IN_REVIEW: { lo: 'ກຳລັງກວດສອບ', en: 'In Review' },
  PENDING_REVIEW: { lo: 'ລໍຖ້າກວດສອບ', en: 'Pending Review' },
  PENDING: { lo: 'ລໍຖ້າດຳເນີນການ', en: 'Pending' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ', en: 'Approved' },
  FINAL_APPROVED: { lo: 'ອະນຸມັດສຸດທ້າຍແລ້ວ', en: 'Final Approved' },
  REJECTED: { lo: 'ປະຕິເສດ', en: 'Rejected' },
  RETURNED: { lo: 'ສົ່ງກັບແກ້ໄຂ', en: 'Returned' },
  COMPLETED: { lo: 'ສຳເລັດ', en: 'Completed' },
  LOCKED: { lo: 'ລັອກແລ້ວ', en: 'Locked' },
  PAID: { lo: 'ຈ່າຍແລ້ວ', en: 'Paid' },
  VALID: { lo: 'ຖືກຕ້ອງ', en: 'Valid' },
  INVALID: { lo: 'ບໍ່ຖືກຕ້ອງ', en: 'Invalid' },
  DUPLICATE: { lo: 'ຊ້ຳຊ້ອນ', en: 'Duplicate' },
  WARNING: { lo: 'ແຈ້ງເຕືອນ', en: 'Warning' },
  ARCHIVED: { lo: 'ເກັບຮັກສາແລ້ວ', en: 'Archived' },
  CANCELLED: { lo: 'ຍົກເລີກແລ້ວ', en: 'Cancelled' },
  CLOSED: { lo: 'ປິດແລ້ວ', en: 'Closed' },
  VERIFIED: { lo: 'ຢືນຢັນແລ້ວ', en: 'Verified' },
  NOT_NEEDED: { lo: 'ບໍ່ຈຳເປັນ', en: 'Not Needed' },

  // Review stages
  DEPARTMENT_REVIEW: { lo: 'ລໍຖ້າພະແນກກວດສອບ', en: 'Department Review' },
  HR_REVIEW: { lo: 'ລໍຖ້າ HR ຢັ້ງຢືນ', en: 'Pending HR Verification' },
  FINANCE_REVIEW: { lo: 'ລໍຖ້າການເງິນກວດສອບ', en: 'Finance Review' },
  SUPERVISOR_REVIEW: { lo: 'ລໍຖ້າຫົວໜ້າກວດສອບ', en: 'Supervisor Review' },
  BUDGET_REVIEW: { lo: 'ລໍຖ້າກວດສອບງົບປະມານ', en: 'Budget Review' },
  FLEET_REVIEW: { lo: 'ລໍຖ້າຝ່າຍພາຫະນະກວດສອບ', en: 'Fleet Review' },
  TO_DEPT_REVIEW: { lo: 'ລໍຖ້າພະແນກປາຍທາງ', en: 'Target Dept Review' },
  FROM_DEPT_REVIEW: { lo: 'ລໍຖ້າພະແນກຕົ້ນທາງ', en: 'Origin Dept Review' },
  PENDING_FLEET_MODULE: { lo: 'ລໍຖ້າຝ່າຍພາຫະນະ', en: 'Pending Fleet' },

  // Employment & HR statuses
  PROBATION: { lo: 'ທົດລອງງານ', en: 'Probation' },
  ON_LEAVE: { lo: 'ກຳລັງລາພັກ', en: 'On Leave' },
  SUSPENDED: { lo: 'ພັກງານຊົ່ວຄາວ', en: 'Suspended' },
  RESIGNED: { lo: 'ລາອອກ', en: 'Resigned' },
  TERMINATED: { lo: 'ສິ້ນສຸດສັນຍາ', en: 'Terminated' },
  RETIRED: { lo: 'ບຳນານ', en: 'Retired' },
  SECONDED: { lo: 'ຖືກສົ່ງໄປປະຈຳການ', en: 'Seconded' },

  // Attendance & Overtime
  PRESENT: { lo: 'ມາເຮັດວຽກ', en: 'Present' },
  LATE: { lo: 'ມາຊ້າ', en: 'Late' },
  ABSENT: { lo: 'ຂາດວຽກ', en: 'Absent' },
  PROVISIONAL: { lo: 'ຊົ່ວຄາວ (ລໍຖ້າກວດສອບ)', en: 'Provisional' },
  ACTUAL_CONFIRMED: { lo: 'ຢືນຢັນຊົ່ວໂມງຕົວຈິງແລ້ວ', en: 'Actual Confirmed' },

  // Payroll & Training
  CALCULATED: { lo: 'ຄິດໄລ່ແລ້ວ', en: 'Calculated' },
  RELEASED: { lo: 'ປ່ອຍໃບເງິນເດືອນແລ້ວ', en: 'Released' },
  PROCESSED: { lo: 'ປະມວນຜົນແລ້ວ', en: 'Processed' },
  NOMINATED: { lo: 'ສະເໜີຊື່ແລ້ວ', en: 'Nominated' },
  INVITED: { lo: 'ເຊີນແລ້ວ', en: 'Invited' },
  ENROLLED: { lo: 'ລົງທະບຽນແລ້ວ', en: 'Enrolled' },
  IN_PROGRESS: { lo: 'ກຳລັງດຳເນີນການ', en: 'In Progress' },

  // Devices & Sync
  ONLINE: { lo: 'ອອນລາຍ', en: 'Online' },
  OFFLINE: { lo: 'ອອຟລາຍ', en: 'Offline' },
  DISCONNECTED: { lo: 'ຂາດການເຊື່ອມຕໍ່', en: 'Disconnected' },
  SYNCING: { lo: 'ກຳລັງຊິ້ງຂໍ້ມູນ', en: 'Syncing' },
  RETRYING: { lo: 'ກຳລັງລອງໃໝ່', en: 'Retrying' },
  PARTIAL: { lo: 'ສຳເລັດບາງສ່ວນ', en: 'Partial' },
  SUCCESS: { lo: 'ສຳເລັດ', en: 'Success' },
  FAILED: { lo: 'ລົ້ມເຫຼວ', en: 'Failed' },
  DENIED: { lo: 'ຖືກປະຕິເສດ', en: 'Denied' },
  BLOCKED: { lo: 'ຖືກບລັອກ', en: 'Blocked' },
  ALLOWED: { lo: 'ອະນຸຍາດ', en: 'Allowed' },
  ENDED: { lo: 'ອອກຈາກລະບົບແລ້ວ', en: 'Ended' },
  REVOKED: { lo: 'ຍົກເລີກເຊສຊັນແລ້ວ', en: 'Revoked' },
  ENFORCED: { lo: 'ບັງຄັບໃຊ້', en: 'Enforced' },
  ERROR: { lo: 'ຜິດພາດ', en: 'Error' },

  // Contracts, Procurement, Assets, Fleet
  EXPIRING_SOON: { lo: 'ໃກ້ໝົດອາຍຸ', en: 'Expiring Soon' },
  EXPIRED: { lo: 'ໝົດອາຍຸແລ້ວ', en: 'Expired' },
  REGISTERED: { lo: 'ລົງທະບຽນແລ້ວ', en: 'Registered' },
  PO_ISSUED: { lo: 'ອອກໃບສັ່ງຊື້ແລ້ວ', en: 'PO Issued' },
  FULLY_RECEIVED: { lo: 'ຮັບສິນຄ້າຄົບແລ້ວ', en: 'Fully Received' },
  PARTIALLY_RECEIVED: { lo: 'ຮັບບາງສ່ວນ', en: 'Partially Received' },
  AVAILABLE: { lo: 'ພ້ອມໃຊ້ງານ', en: 'Available' },
  IN_USE: { lo: 'ກຳລັງນຳໃຊ້', en: 'In Use' },
  MAINTENANCE: { lo: 'ກຳລັງສ້ອມແປງ', en: 'Maintenance' },
  DISPATCHED: { lo: 'ອອກເດີນທາງແລ້ວ', en: 'Dispatched' },
  LOST: { lo: 'ສູນຫາຍ', en: 'Lost' },
  DAMAGED: { lo: 'ເປ່ເພ', en: 'Damaged' },
  DISPOSED: { lo: 'ຈຳໜ່າຍອອກແລ້ວ', en: 'Disposed' },

  // Checklist & Budget & Compliance
  PASS: { lo: 'ຜ່ານ', en: 'Pass' },
  FAIL: { lo: 'ບໍ່ຜ່ານ', en: 'Fail' },
  READY: { lo: 'ພ້ອມໃຊ້ງານ', en: 'Ready' },
  OVER_BUDGET: { lo: 'ເກີນງົບປະມານ', en: 'Over Budget' },
  NEAR_LIMIT: { lo: 'ໃກ້ເຕັມວົງເງິນ', en: 'Near Limit' },
  ON_TRACK: { lo: 'ຕາມແຜນງົບປະມານ', en: 'On Track' },
  NO_BUDGET: { lo: 'ຍັງບໍ່ມີງົບປະມານ', en: 'No Budget' },
  UNSPECIFIED: { lo: 'ບໍ່ລະບຸ', en: 'Unspecified' },
  NONE: { lo: 'ບໍ່ມີ', en: 'None' },

  // V3.2 security, onboarding & KPI statuses
  UNASSIGNED: { lo: 'ລໍຖ້າກຳນົດພະແນກ', en: 'Unassigned' },
  PENDING_APPROVAL: { lo: 'ລໍຖ້າການອະນຸມັດ', en: 'Pending Approval' },
  CONSUMED: { lo: 'ນຳໃຊ້ແລ້ວ', en: 'Consumed' },
  HEALTHY: { lo: 'ປົກກະຕິ', en: 'Healthy' },
  DEGRADED: { lo: 'ປະສິດທິພາບຫຼຸດລົງ', en: 'Degraded' },
  ACCESS_DENIED: { lo: 'ບໍ່ມີສິດເຂົ້າເຖິງ', en: 'Access Denied' },
  UNAVAILABLE: { lo: 'ບໍ່ສາມາດເຊື່ອມຕໍ່ໄດ້', en: 'Unavailable' },
  EXCELLENT: { lo: 'ດີເລີດ', en: 'Excellent' },
  ON_TARGET: { lo: 'ຕາມເປົ້າໝາຍ', en: 'On Target' },
  NEEDS_ATTENTION: { lo: 'ຄວນປັບປຸງ', en: 'Needs Attention' },
  CRITICAL: { lo: 'ຕ່ຳກວ່າເກນ', en: 'Critical' },
  NO_DATA: { lo: 'ຍັງບໍ່ມີຂໍ້ມູນ', en: 'No Data' }
};

const ROLE_MAP: Record<string, { lo: string; en: string }> = {
  SUPER_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງລະບົບສູງສຸດ', en: 'Super Admin' },
  HR_ADMIN: { lo: 'ຜູ້ບໍລິຫານຊັບພະຍາກອນມະນຸດ', en: 'HR Admin' },
  DEPARTMENT_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງພະແນກ', en: 'Department Admin' },
  PAYROLL_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງເງິນເດືອນ', en: 'Payroll Admin' },
  FINANCE_REVIEWER: { lo: 'ຜູ້ກວດສອບການເງິນ', en: 'Finance Reviewer' },
  DEPARTMENT_MANAGER: { lo: 'ຫົວໜ້າພະແນກ', en: 'Department Manager' },
  SUPERVISOR: { lo: 'ຫົວໜ້າໜ່ວຍງານ', en: 'Supervisor' },
  EXECUTIVE_USER: { lo: 'ຄະນະອຳນວຍການ / ຜູ້ບໍລິຫານ', en: 'Executive User' },
  DOCUMENT_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງເອກະສານ', en: 'Document Admin' },
  PROCUREMENT_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງຈັດຊື້-ຈັດຈ້າງ', en: 'Procurement Admin' },
  CONTRACT_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງສັນຍາ', en: 'Contract Admin' },
  ASSET_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງຊັບສິນ', en: 'Asset Admin' },
  FLEET_ADMIN: { lo: 'ຜູ້ຄຸ້ມຄອງພາຫະນະ', en: 'Fleet Admin' },
  AUDITOR: { lo: 'ຜູ້ກວດສອບພາຍໃນ', en: 'Auditor' },
  EMPLOYEE_USER: { lo: 'ພະນັກງານທົ່ວໄປ', en: 'Employee' },
  EMPLOYEE: { lo: 'ພະນັກງານທົ່ວໄປ', en: 'Employee' }
};

const DOMAIN_ENUM_MAP: Record<string, { lo: string; en: string }> = {
  // Org Unit Types
  EXECUTIVE: { lo: 'ຄະນະບໍລິຫານ', en: 'Executive' },
  DEPARTMENT: { lo: 'ພະແນກ', en: 'Department' },
  UNIT: { lo: 'ໜ່ວຍງານ', en: 'Unit' },
  OFFICE: { lo: 'ຫ້ອງການ', en: 'Office' },

  // Employment contract types
  PERMANENT: { lo: 'ພະນັກງານປະຈຳ', en: 'Permanent' },
  FIXED_TERM: { lo: 'ສັນຍາມີກຳນົດເວລາ', en: 'Fixed Term' },
  PROBATION: { lo: 'ທົດລອງງານ', en: 'Probation' },
  CONSULTANT: { lo: 'ທີ່ປຶກສາ', en: 'Consultant' },

  // Attendance events & methods
  CHECK_IN: { lo: 'ເຂົ້າວຽກ', en: 'Check In' },
  CHECK_OUT: { lo: 'ເລີກວຽກ', en: 'Check Out' },
  WEB: { lo: 'ຜ່ານເວັບໄຊ', en: 'Web' },
  GPS_GEOFENCE: { lo: 'ພິກັດ GPS', en: 'GPS Geofence' },
  GPS_PROVISIONAL: { lo: 'GPS ຊົ່ວຄາວ', en: 'Provisional GPS' },
  DYNAMIC_QR: { lo: 'ຄິວອາໂຄ້ດ (QR)', en: 'Dynamic QR' },
  ZKTECO_K50_PUSH: { lo: 'ເຄື່ອງສະແກນ ZKTeco', en: 'ZKTeco Device' },
  ZKTECO_USB_IMPORT: { lo: 'ນຳເຂົ້າ USB ຈາກເຄື່ອງສະແກນ', en: 'ZKTeco USB Import' },
  BIOMETRIC_FACE: { lo: 'ສະແກນໃບໜ້າ', en: 'Face Recognition' },
  BIOMETRIC_FINGER: { lo: 'ສະແກນລາຍນິ້ວມື', en: 'Fingerprint' },
  MANUAL_CORRECTION: { lo: 'ປັບແກ້ດ້ວຍມື', en: 'Manual Correction' },

  // Device sync triggers & modalities
  SCHEDULED_PULL: { lo: 'ດຶງຂໍ້ມູນຕາມຕາຕະລາງ', en: 'Scheduled Pull' },
  MANUAL_RETRY: { lo: 'ສັ່ງຊິ້ງຄືນດ້ວຍມື', en: 'Manual Retry' },
  WEBHOOK_PUSH: { lo: 'ຮັບຂໍ້ມູນອັດຕະໂນມັດ', en: 'Webhook Push' },
  USB_FALLBACK: { lo: 'ນຳເຂົ້າຜ່ານ USB ສຳຮອງ', en: 'USB Fallback' },
  FACE_AND_FINGERPRINT: { lo: 'ໃບໜ້າ & ລາຍນິ້ວມື', en: 'Face & Fingerprint' },
  FACE_ONLY: { lo: 'ສະແກນໃບໜ້າເທົ່ານັ້ນ', en: 'Face Only' },
  FINGERPRINT_ONLY: { lo: 'ສະແກນລາຍນິ້ວມືເທົ່ານັ້ນ', en: 'Fingerprint Only' },
  RFID_CARD: { lo: 'ບັດ RFID', en: 'RFID Card' },

  // Documents
  INCOMING: { lo: 'ເອກະສານຂາເຂົ້າ', en: 'Incoming' },
  OUTGOING: { lo: 'ເອກະສານຂາອອກ', en: 'Outgoing' },
  INTERNAL_MEMO: { lo: 'ບົດບັນທຶກພາຍໃນ', en: 'Internal Memo' },
  POLICY: { lo: 'ນະໂຍບາຍ', en: 'Policy' },
  DECISION: { lo: 'ຂໍ້ຕົກລົງ', en: 'Decision' },
  PUBLIC: { lo: 'ທົ່ວໄປ', en: 'Public' },
  INTERNAL: { lo: 'ພາຍໃນອົງກອນ', en: 'Internal' },
  CONFIDENTIAL: { lo: 'ຄວາມລັບ', en: 'Confidential' },
  RESTRICTED: { lo: 'ຈຳກັດສິດສູງສຸດ', en: 'Restricted' },

  // Enterprise contracts
  VENDOR: { lo: 'ສັນຍາຜູ້ສະໜອງ', en: 'Vendor' },
  SERVICE: { lo: 'ສັນຍາບໍລິການ', en: 'Service' },
  LEASE: { lo: 'ສັນຍາເຊົ່າ', en: 'Lease' },
  MOU: { lo: 'ບົດບັນທຶກຄວາມເຂົ້າໃຈ (MOU)', en: 'MOU' },
  INVESTMENT: { lo: 'ສັນຍາການລົງທຶນ', en: 'Investment' },

  // Assets
  IT_EQUIPMENT: { lo: 'ອຸປະກອນໄອທີ', en: 'IT Equipment' },
  FURNITURE: { lo: 'ເຄື່ອງເຟີນີເຈີ', en: 'Furniture' },
  OFFICE_EQUIPMENT: { lo: 'ອຸປະກອນຫ້ອງການ', en: 'Office Equipment' },
  VEHICLE: { lo: 'ພາຫະນະ', en: 'Vehicle' },
  FACILITY: { lo: 'ອາຄານ ແລະ ສິ່ງປຸກສ້າງ', en: 'Facility' },
  OTHER: { lo: 'ອື່ນໆ', en: 'Other' },

  // Benefits & Travel
  MEDICAL: { lo: 'ຄ່າປິ່ນປົວສຸຂະພາບ', en: 'Medical' },
  EDUCATION: { lo: 'ທຶນການສຶກສາ', en: 'Education' },
  HOUSING: { lo: 'ຄ່າທີ່ພັກອາໄສ', en: 'Housing' },
  MATERNITY: { lo: 'ອຸດໜູນຄອດລູກ', en: 'Maternity' },
  WELFARE_GRANT: { lo: 'ເງິນຊ່ວຍເຫຼືອສະຫວັດດີການ', en: 'Welfare Grant' },
  DOMESTIC: { lo: 'ພາຍໃນປະເທດ', en: 'Domestic' },
  INTERNATIONAL: { lo: 'ຕ່າງປະເທດ', en: 'International' },

  // Holiday scopes & notifications
  NATIONAL_LAO: { lo: 'ວັນພັກລັດຖະການແຫ່ງຊາດ', en: 'Lao National Holiday' },
  COMPANY_LHSE: { lo: 'ວັນພັກສະເພາະອົງກອນ', en: 'LHSE Company Holiday' },
  APPROVAL: { lo: 'ການອະນຸມັດ', en: 'Approval' },
  HR: { lo: 'ຊັບພະຍາກອນມະນຸດ', en: 'HR' },
  SYSTEM: { lo: 'ລະບົບ', en: 'System' },
  SECURITY: { lo: 'ຄວາມປອດໄພ', en: 'Security' },
  PAYROLL: { lo: 'ເງິນເດືອນ', en: 'Payroll' },
  ATTENDANCE: { lo: 'ການລົງເວລາ', en: 'Attendance' },
  KPI: { lo: 'ປະເມີນ KPI', en: 'KPI' },
  KPI_MILESTONE_DEADLINE: { lo: 'ເຕືອນກຳນົດ Milestone KPI', en: 'KPI Milestone Deadline' },

  // Import modes
  UPSERT_BY_CODE: { lo: 'ເພີ່ມໃໝ່ ຫຼື ອັບເດດຕາມລະຫັດພະນັກງານ', en: 'Upsert by Employee Code' },
  INSERT_ONLY: { lo: 'ເພີ່ມສະເພາະລາຍການໃໝ່', en: 'Insert New Only' },
  DRY_RUN: { lo: 'ກວດສອບທົດລອງ (ບໍ່ບັນທຶກ)', en: 'Dry Run (Validate Only)' },

  // Approval inbox module labels
  TRANSFER: { lo: 'ການໂອນຍ້າຍ', en: 'Transfer' },
  LEAVE: { lo: 'ການລາພັກ', en: 'Leave' },
  OVERTIME: { lo: 'ລ່ວງເວລາ (OT)', en: 'Overtime' },
  DOCUMENT: { lo: 'ເອກະສານ', en: 'Document' },
  PROCUREMENT: { lo: 'ຈັດຊື້-ຈັດຈ້າງ', en: 'Procurement' },
  FLEET: { lo: 'ພາຫະນະ', en: 'Fleet' },

  // Audit & HR actions
  VIEW: { lo: 'ເບິ່ງຂໍ້ມູນ', en: 'View' },
  CREATE: { lo: 'ສ້າງໃໝ່', en: 'Create' },
  UPDATE: { lo: 'ແກ້ໄຂ', en: 'Update' },
  DELETE: { lo: 'ລຶບ', en: 'Delete' },
  APPROVE: { lo: 'ອະນຸມັດ', en: 'Approve' },
  EXPORT: { lo: 'ສົ່ງອອກຂໍ້ມູນ', en: 'Export' },
  IMPORT: { lo: 'ນຳເຂົ້າຂໍ້ມູນ', en: 'Import' },
  VIEW_SENSITIVE: { lo: 'ເບິ່ງຂໍ້ມູນລັບ/ເງິນເດືອນ', en: 'View Sensitive' },
  MANAGE_USERS: { lo: 'ຄຸ້ມຄອງຜູ້ໃຊ້', en: 'Manage Users' },
  MANAGE_ROLES: { lo: 'ຄຸ້ມຄອງສິດບົດບາດ', en: 'Manage Roles' },
  CONFIGURE_SYSTEM: { lo: 'ຕັ້ງຄ່າລະບົບ', en: 'Configure System' },

  // Status history event types
  STATUS_CHANGE: { lo: 'ປ່ຽນສະຖານະ', en: 'Status Change' },
  HIRE: { lo: 'ຮັບເຂົ້າເຮັດວຽກ', en: 'Hire' },
  APPOINTMENT: { lo: 'ແຕ່ງຕັ້ງຕຳແໜ່ງ', en: 'Appointment' },
  CONTRACT_RENEWAL: { lo: 'ຕໍ່ສັນຍາຈ້າງ', en: 'Contract Renewal' },
  SALARY_ADJUSTMENT: { lo: 'ປັບເງິນເດືອນ', en: 'Salary Adjustment' }
};

const MODULE_NAME_MAP: Record<string, { lo: string; en: string }> = {
  hub: { lo: 'ໜ້າລວມທຸກໂມດູນ', en: 'All-Modules Hub' },
  dashboard: { lo: 'ພາບລວມອົງກອນ', en: 'Dashboard' },
  hrm: { lo: 'ບໍລິຫານຊັບພະຍາກອນມະນຸດ', en: 'HRM' },
  documents: { lo: 'ເອກະສານ', en: 'Documents' },
  procurement: { lo: 'ຈັດຊື້-ຈັດຈ້າງ', en: 'Procurement' },
  contracts: { lo: 'ສັນຍາ', en: 'Contracts' },
  assets: { lo: 'ຊັບສິນ', en: 'Assets' },
  fleet: { lo: 'ພາຫະນະ', en: 'Fleet' },
  'it-office': { lo: 'ວຽກໄອທີພາຍໃນສຳນັກງານ', en: 'Internal Office IT' },
  meetings: { lo: 'ວຽກກອງປະຊຸມ', en: 'Meetings Management' },
  'lhse-meetings': { lo: 'ວຽກກອງປະຊຸມ ລຮລ', en: 'LHSE Meetings' },
  'new-year-events': { lo: 'ວຽກຈັດງານປີໃໝ່ລາວ ແລະ ປີໃໝ່ສາກົນ', en: 'Lao & Intl New Year Events' },
  imports: { lo: 'ນຳເຂົ້າຂໍ້ມູນ', en: 'Imports' },
  reports: { lo: 'ລາຍງານ', en: 'Reports' },
  admin: { lo: 'ຄຸ້ມຄອງລະບົບ', en: 'Admin' },
  audit: { lo: 'ບັນທຶກການກວດສອບ', en: 'Audit Log' },
  'access-permissions': { lo: 'ກຳນົດສິດນຳໃຊ້', en: 'Access & Permissions' },
  'user-access': { lo: 'ຕິດຕາມຜູ້ເຂົ້າໃຊ້ລະບົບ', en: 'User Access Tracking' },
  'security-system': { lo: 'ລະບົບຄວາມປອດໄພ (Security System)', en: 'Security System' },
  'system-settings': { lo: 'ຕັ້ງຄ່າລະບົບ', en: 'System Settings' },
  approvals: { lo: 'ກ່ອງອະນຸມັດ', en: 'Approvals' },
  'personal-profile': { lo: 'ຂໍ້ມູນສ່ວນຕົວພະນັກງານ', en: 'Employee Personal Info' },
  portal: { lo: 'ບໍລິການຕົນເອງ', en: 'Self-Service' }
};

export function translateStatus(status: string | undefined | null, lang: LanguageCode | string): string {
  if (!status) return '—';
  const key = status.trim().toUpperCase();
  const entry = STATUS_MAP[key];
  if (entry) return lang === 'en' ? entry.en : entry.lo;
  return status;
}

export function translateRole(role: string | undefined | null, lang: LanguageCode | string): string {
  if (!role) return '—';
  const key = role.trim().toUpperCase();
  const entry = ROLE_MAP[key];
  if (entry) return lang === 'en' ? entry.en : entry.lo;
  return role;
}

export function translateDomainEnum(val: string | undefined | null, lang: LanguageCode | string): string {
  if (!val) return '—';
  const key = val.trim().toUpperCase();
  const entry = DOMAIN_ENUM_MAP[key] || STATUS_MAP[key] || ROLE_MAP[key];
  if (entry) return lang === 'en' ? entry.en : entry.lo;
  return val;
}

export function translateModuleId(modId: string, lang: LanguageCode | string): string {
  const entry = MODULE_NAME_MAP[modId];
  if (entry) return lang === 'en' ? entry.en : entry.lo;
  return modId;
}

export function formatDays(days: number, lang: LanguageCode | string): string {
  return lang === 'en' ? `${days}d` : `${days} ມື້`;
}

export function formatHours(hours: number, lang: LanguageCode | string): string {
  return lang === 'en' ? `${hours}h` : `${hours} ຊມ.`;
}

export function formatCurrencyLak(amount: number | undefined | null, lang: LanguageCode | string): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return '—';
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(amount));
  return lang === 'en' ? `${formatted} LAK` : `${formatted} ກີບ`;
}
