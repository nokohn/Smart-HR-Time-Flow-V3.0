import type {
  OrganizationalUnit,
  EmployeeRecord,
  AttendanceEventRecord,
  PayrollRecordItem,
  AuditLogRecord
} from '../types/enterprise.js';

export interface ScopedQueryFilter {
  organizationId: string;
  departmentId?: string;
  limit?: number;
}

export interface IOrganizationRepository {
  listUnits(filter: ScopedQueryFilter): Promise<OrganizationalUnit[]>;
  saveUnit(unit: OrganizationalUnit): Promise<void>;
}

export interface IEmployeeRepository {
  listEmployees(filter: ScopedQueryFilter): Promise<EmployeeRecord[]>;
  getEmployeeById(id: string): Promise<EmployeeRecord | null>;
  saveEmployee(employee: EmployeeRecord): Promise<void>;
}

export interface IAttendanceRepository {
  listEvents(filter: ScopedQueryFilter & { workDate?: string }): Promise<AttendanceEventRecord[]>;
  appendEvent(event: AttendanceEventRecord): Promise<void>;
}

export interface IPayrollRepository {
  listRecords(filter: ScopedQueryFilter & { periodCode?: string }): Promise<PayrollRecordItem[]>;
  saveRecord(record: PayrollRecordItem): Promise<void>;
}

export interface IAuditRepository {
  appendLog(entry: AuditLogRecord): Promise<void>;
  listLogs(filter: ScopedQueryFilter): Promise<AuditLogRecord[]>;
}
