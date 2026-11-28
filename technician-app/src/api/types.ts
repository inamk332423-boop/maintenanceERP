export type Priority = 'normal' | 'high' | 'urgent';
export type JobStatus = 'assigned' | 'enroute' | 'onsite' | 'done';

export type Session = { token: string; techId: string; name: string; nameAr: string; vehicle: { plate: string; name: string } };

export type MachinePart = { no: string; name: string; qty: number; sku?: string };

export type JobWork = {
  step: 0 | 1 | 2; // 0 not started, 1 travelling, 2 checked in
  travelAt?: number;
  checkinAt?: number;
  checkin?: { lat: number; lng: number; acc?: number };
  chk: boolean[];
  mp: Record<string, 'ok' | 'replace'>;
  parts: { sku: string; q: number; mp?: string }[];
  before?: string;
  after?: string;
  sigName?: string;
  sigPath?: string;
  sigAt?: number;
  notes?: string;
  done?: boolean;
  doneAt?: number;
};

export type Job = {
  id: string; // job sheet number, for example JS009
  title: string;
  cust: string;
  site: string;
  asset: string;
  brand: string;
  type: 'Breakdown' | 'PM' | 'Visit';
  pri: Priority;
  status: JobStatus;
  start: number; // hour of day
  dur: number; // hours
  lat?: number;
  lng?: number;
  description?: string;
  checklist: string[];
  machineParts: MachinePart[];
  work: JobWork;
};

export type VanItem = { sku: string; name: string; qty: number };
export type StockRequest = {
  id: string;
  at: number;
  status: 'requested' | 'ready' | 'issued' | 'received';
  lines: { sku: string; name: string; qty: number; issued?: number }[];
  note?: string;
};

export type AlertKind = 'assigned' | 'changed' | 'removed' | 'parts';
export type AlertItem = { id: string; kind: AlertKind; jobId?: string; title: string; body: string; pri?: Priority; at: number; read: boolean; ack: boolean };

export type Session2 = { kind: 'in' | 'out'; at: number; km: number; photo: string };
export type DutySession = { in: Session2; out?: Session2 };
export type Attendance = { sessions: DutySession[]; lastKm: number; lastOutKm: number | null; allowKm: number; history: { date: string; in?: string; out?: string; km?: number }[] };
export type PunchResult = { attendance: Attendance; offDutyKm: number; misuseKm: number };

export type Expense = { id: string; at: number; cat: string; amount: number; novat: boolean; note?: string; photo: string; status: 'pending' | 'approved' | 'rejected' | 'paid' };
export type SupplierDraft = { name: string; nameAr: string; cr: string; vat: string; city: string; phone: string; fromQr?: boolean };

export interface Api {
  /** restores a saved session after the app was closed */
  restore?(s: Session): void;
  login(username: string, password: string): Promise<Session>;
  logout(): Promise<void>;
  jobs(): Promise<Job[]>;
  startTravel(jobId: string): Promise<Job>;
  checkIn(jobId: string, pos: { lat: number; lng: number; acc?: number }): Promise<Job>;
  saveWork(jobId: string, patch: Partial<JobWork>): Promise<Job>;
  complete(jobId: string): Promise<Job>;
  updateCustomerLocation(jobId: string, lat: number, lng: number): Promise<void>;
  vanStock(): Promise<VanItem[]>;
  stockRequests(): Promise<StockRequest[]>;
  requestStock(lines: { sku: string; qty: number }[], note: string): Promise<StockRequest>;
  receiveStock(id: string): Promise<void>;
  alerts(): Promise<AlertItem[]>;
  ackAlert(id: string): Promise<void>;
  readAlerts(): Promise<void>;
  attendance(): Promise<Attendance>;
  punch(kind: 'in' | 'out', km: number, photo: string): Promise<PunchResult>;
  expenses(): Promise<Expense[]>;
  submitExpense(e: Omit<Expense, 'id' | 'at' | 'status'>): Promise<Expense>;
  submitSupplier(s: SupplierDraft): Promise<{ id: string }>;
  registerPush(token: string): Promise<void>;
  /** demo only: creates a new job for this technician, as if the office assigned it */
  simulateAssign?(): Promise<void>;
  /** demo only: the office issues the parts that were requested */
  simulateIssue?(): Promise<void>;
}
