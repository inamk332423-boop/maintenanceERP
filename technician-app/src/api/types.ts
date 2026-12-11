export type Priority = 'normal' | 'high' | 'urgent';
export type JobStatus = 'assigned' | 'enroute' | 'onsite' | 'done';

export type Session = { token: string; techId: string; name: string; nameAr: string; badge: string; mobile: string; iqamaNo?: string; iqamaExp?: string; licNo?: string; licExp?: string; vehicle: { plate: string; name: string } };

export type MachinePart = { no: string; name: string; qty: number; sku?: string };

export type Condition = 'good' | 'worn' | 'faulty';
export type Rating = 'happy' | 'satisfied' | 'unsatisfied';
/** The initial visit report: machine checking, the fault found, and what to do next. Used for jobs of type Visit. */
export type VisitReport = {
  machine: Record<string, Condition>;
  faultType?: string;
  fault?: string;
  recommendation?: string;
  /** what the technician decided for the machine: it needs a repair or a replacement */
  verdict?: 'repair' | 'replace';
  partsNeeded: { sku: string; q: number; name?: string; no?: string; action?: 'repair' | 'replace' }[];
  estHours?: string;
  photos: string[];
};

export type JobWork = {
  step: 0 | 1 | 2; // 0 not started, 1 travelling, 2 checked in
  travelAt?: number;
  checkinAt?: number;
  checkin?: { lat: number; lng: number; acc?: number };
  chk: boolean[];
  /** items ticked in the "Before you leave" list, as 'p:name' or 't:name' */
  prepChk?: string[];
  mp: Record<string, 'ok' | 'replace'>;
  parts: { sku: string; q: number; mp?: string }[];
  before?: string;
  after?: string;
  sigName?: string;
  sigPath?: string;
  sigAt?: number;
  notes?: string;
  custRemarks?: string;
  /** the customer signed the printed PDF (there is no on-screen signature) */
  signedOnPaper?: boolean;
  rating?: Rating;
  visit?: VisitReport;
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
  type: 'Breakdown' | 'PM' | 'Visit' | 'Installation';
  pri: Priority;
  status: JobStatus;
  start: number; // hour of day
  dur: number; // hours
  lat?: number;
  lng?: number;
  description?: string;
  custContact?: string;
  custMobile?: string;
  checklist: string[];
  /** installation jobs: what must be in the van before leaving for the site */
  prep?: { parts: { name: string; qty: number; sku?: string }[]; tools: string[] };
  machineParts: MachinePart[];
  work: JobWork;
};

export type VanItem = { sku: string; name: string; qty: number };
export type CatalogItem = { sku: string; name: string; brand: string; price: number; van: number; main: number };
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
/** A traffic fine found against the vehicle and given to the driver who was at the wheel at that exact time. */
/** Tools and uniform issued to the technician. */
export type ToolItem = { id: string; kind: 'tool' | 'uniform'; item: string; qty: number; size?: string; issued: string; cond: 'new' | 'good' | 'worn' | 'damaged'; ack: boolean };
/** Request workflow: requested, (being bought), issued by the office, received (the technician confirms). Or rejected / cancelled. */
export type ToolRequest = { id: string; at: number; kind: 'tool' | 'uniform'; item: string; qty: number; size?: string; reason?: string; urgent: boolean; status: 'requested' | 'ordering' | 'issued' | 'received' | 'rejected' | 'cancelled'; why?: string; assetId?: string; log: { at: number; by: string; what: string }[] };
export type Violation = { id: string; at: number; plate: string; type: string; amount: number; ref?: string; note?: string; how: 'switch' | 'log' | 'owner' | 'manual'; status: 'open' | 'deducted' | 'disputed' | 'waived'; ack?: boolean; dispute?: string };
export type HelpReply = { at: number; by: string; text: string };
export type HelpRequest = { id: string; at: number; topic: string; message: string; jobId?: string; urgent: boolean; photo?: string; audio?: string; video?: string; status: 'open' | 'answered'; replies: HelpReply[] };
export type LibraryItem = { id: string; title: string; cat: string; body: string };
export type DriveSwap = { id: string; plate: string; from: string; to: string; fromName: string; toName: string; reqAt: number; at?: number; status: 'requested' | 'approved' | 'declined' | 'cancelled'; odo?: number; lat?: number; lng?: number };
/** Two drivers share one car. The second asks to drive, the first approves; the exact time of every switch is kept for fines. */
export type DriveState = { plate: string; meId: string; currentId: string; currentName: string; since?: number; crew: { id: string; name: string }[]; pending: DriveSwap | null; swaps: DriveSwap[] };
export type PunchResult = { attendance: Attendance; offDutyKm: number; misuseKm: number };

/** What was read from the photo of the original invoice. The server reads it (OCR and AI); the technician checks it. */
export type InvoiceRead = { supplier: { name: string; nameAr: string; vat: string; cr: string; city: string; phone: string }; invoiceNo: string; date: string; net: number; vat: number; total: number; cat: string; /** the supplier already exists, matched by VAT number */ known: boolean; supplierId?: string };
export type Expense = { id: string; at: number; cat: string; amount: number; novat: boolean; note?: string; photo: string; attachments?: string[]; /** the invoice photo converted to a PDF */ pdf?: string; invoiceNo?: string; invoiceDate?: string; supplierName?: string; supplierVat?: string; supplierId?: string; jobId?: string; source?: 'petty' | 'own'; settlementId?: string; status: 'pending' | 'approved' | 'rejected' | 'paid' };
export type Lang3 = 'en' | 'ar' | 'ur';

export type PettyKind = 'request' | 'advance' | 'loan';
export type PettyRequest = { id: string; at: number; kind: PettyKind; amount: number; reason: string; jobId?: string; months?: number; status: 'pending' | 'paid' | 'rejected'; paidAmt?: number; why?: string };
export type PettyCash = { wallet: number; limit: number; max: number; loanBalance: number; loanInstalment: number; advanceBalance: number; advanceInstalment: number; week: string; deadline: string; overdue: boolean; requests: PettyRequest[]; unsubmitted: Expense[]; submitted: number };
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
  /** the full spare part list, with what is in this van and in the main warehouse */
  catalog(): Promise<CatalogItem[]>;
  pettyCash(): Promise<PettyCash>;
  requestPetty(r: { kind: PettyKind; amount: number; reason: string; jobId?: string; months?: number }): Promise<PettyRequest>;
  /** sends this week's petty cash invoices to the office for review */
  submitWeek(): Promise<void>;
  /** demo only: the office pays the first waiting petty cash request, or approves the submitted invoices */
  simulatePettyPay?(): Promise<void>;
  simulatePettyApprove?(): Promise<void>;
  /** converts text written in one language into another (for example Urdu into English and Arabic) */
  translate(text: string, to: Lang3): Promise<string>;
  stockRequests(): Promise<StockRequest[]>;
  requestStock(lines: { sku: string; qty: number }[], note: string): Promise<StockRequest>;
  receiveStock(id: string): Promise<void>;
  alerts(): Promise<AlertItem[]>;
  ackAlert(id: string): Promise<void>;
  readAlerts(): Promise<void>;
  attendance(): Promise<Attendance>;
  punch(kind: 'in' | 'out', km: number, photo: string): Promise<PunchResult>;
  myTools(): Promise<ToolItem[]>;
  toolRequests(): Promise<ToolRequest[]>;
  requestTool(r: { kind: 'tool' | 'uniform'; item: string; qty: number; size?: string; reason?: string; urgent: boolean }): Promise<ToolRequest>;
  cancelToolRequest(id: string): Promise<void>;
  /** the technician confirms an issued item was received */
  confirmTool(id: string): Promise<void>;
  reportToolDamaged(id: string): Promise<void>;
  readInvoice(photos: string[]): Promise<InvoiceRead>;
  violations(): Promise<Violation[]>;
  /** agree (ack) or say you were not driving (dispute, with the reason) */
  respondViolation(id: string, agree: boolean, reason?: string): Promise<Violation[]>;
  library(q: string): Promise<LibraryItem[]>;
  helpRequests(): Promise<HelpRequest[]>;
  /** An urgent request alarms the expert: the server sends a high-priority push that rings until the expert opens it. */
  askHelp(r: { topic: string; message: string; jobId?: string; urgent: boolean; photo?: string; audio?: string; video?: string }): Promise<HelpRequest>;
  drive(): Promise<DriveState | null>;
  requestDrive(): Promise<DriveState>;
  respondDrive(id: string, approve: boolean, odo?: number, loc?: { lat: number; lng: number }): Promise<DriveState>;
  cancelDrive(id: string): Promise<DriveState>;
  expenses(): Promise<Expense[]>;
  submitExpense(e: Omit<Expense, 'id' | 'at' | 'status'>): Promise<Expense>;
  submitSupplier(s: SupplierDraft): Promise<{ id: string }>;
  registerPush(token: string): Promise<void>;
  /** demo only: creates a new job for this technician, as if the office assigned it */
  simulateAssign?(): Promise<void>;
  /** demo only: the office issues the parts that were requested */
  simulateIssue?(): Promise<void>;
}
