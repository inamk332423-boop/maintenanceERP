import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  Api, AlertItem, Attendance, Expense, Job, JobWork, PunchResult, Session, StockRequest, SupplierDraft, VanItem,
} from './types';

/**
 * Demo backend that lives on the phone (AsyncStorage). It has the same data as the web prototype so the
 * app can be tried without a server. Set EXPO_PUBLIC_API_URL to talk to the real server instead (see docs/API.md).
 */
type Db = {
  jobs: Job[];
  van: VanItem[];
  requests: StockRequest[];
  alerts: AlertItem[];
  att: Attendance;
  expenses: Expense[];
  n: number;
};

const KEY = 'sp-mock-db-v1';
const USERS: Record<string, { pw: string; s: Omit<Session, 'token'> }> = {
  ahmed: { pw: 'Tech@123', s: { techId: 't1', name: 'Ahmed Al-Harbi', nameAr: 'أحمد الحربي', vehicle: { plate: 'JED 4821', name: 'Toyota Hilux' } } },
  faisal: { pw: 'Tech@123', s: { techId: 't2', name: 'Faisal Qureshi', nameAr: 'فيصل قريشي', vehicle: { plate: 'RYD 7305', name: 'Nissan Urvan' } } },
  omar: { pw: 'Tech@123', s: { techId: 't3', name: 'Omar Bakr', nameAr: 'عمر بكر', vehicle: { plate: 'JED 2290', name: 'Toyota Hiace' } } },
  khalid: { pw: 'Tech@123', s: { techId: 't4', name: 'Khalid Al-Dosari', nameAr: 'خالد الدوسري', vehicle: { plate: 'DMM 5518', name: 'Isuzu D-Max' } } },
};

const CHK = {
  Breakdown: ['Diagnose the fault', 'Make equipment safe', 'Repair or replace part', 'Test under load', 'Clean up work area'],
  PM: ['Check filters and coils', 'Check refrigerant pressure', 'Check electrical connections', 'Test thermostat and controls', 'Record readings'],
  Visit: ['Measure and photograph the site', 'Record the scope of work', 'Note access and safety needs', 'Capture customer requirements', 'Agree the next step'],
};
const MP_AC = [
  { no: 'PK20-CT40', name: 'Compressor contactor 40A', qty: 1, sku: 'CT-4025' },
  { no: 'PK20-AF24', name: 'Air filter 24x24', qty: 6, sku: 'AF-2424' },
  { no: 'PK20-CP45', name: 'Run capacitor 45 uF', qty: 2, sku: 'CP-45' },
  { no: 'PK20-R410', name: 'Refrigerant R410A (kg)', qty: 9, sku: 'RF-410' },
  { no: 'PK20-BLT1', name: 'Blower belt B58', qty: 2 },
];
const emptyWork = (n: number): JobWork => ({ step: 0, chk: Array(n).fill(false), mp: {}, parts: [] });

function job(id: string, title: string, cust: string, site: string, asset: string, brand: string, type: Job['type'], pri: Job['pri'], start: number, dur: number, extra: Partial<Job> = {}): Job {
  return {
    id, title, cust, site, asset, brand, type, pri, status: 'assigned', start, dur, checklist: CHK[type], machineParts: MP_AC,
    work: emptyWork(CHK[type].length), ...extra,
  };
}

function seed(techId: string): Db {
  const done = (j: Job): Job => ({
    ...j, status: 'done',
    work: { ...j.work, step: 2, chk: j.work.chk.map(() => true), before: 'seed', after: 'seed', sigName: 'Customer', sigAt: Date.now() - 3 * 3600e3, done: true, doneAt: Date.now() - 3 * 3600e3 },
  });
  const J: Record<string, Job[]> = {
    t1: [
      done(job('JS005', 'Replace filters, 6 split units', 'Corniche Dental Clinic', 'Al Shati, floor 2', 'Split AC x6', 'Frostline SP-12', 'PM', 'normal', 8, 1, { lat: 21.5846, lng: 39.1099 })),
      job('JS009', 'Store not cooling, packaged unit', 'Al Noor Supermarket', 'Al Naeem, roof', 'Packaged AC 20 TR', 'Frostline PK-20', 'Breakdown', 'high', 10, 2, { lat: 21.5889, lng: 39.1534, description: 'Customer reports the cold room is at 12 C since the morning.' }),
      job('JS006', 'Chiller tripping on high pressure', 'Al Waha Hotel', 'Al Shati, plant room B2', 'Chiller 150 TR', 'Frostline CH-150', 'Breakdown', 'urgent', 12, 2, { lat: 21.5851, lng: 39.1102 }),
    ],
    t2: [job('JS008', 'Quarterly PM, generator', 'Tahlia Medical Centre', 'Al Hamra, rear yard', 'Generator 100 kVA', 'VoltGen G100', 'PM', 'normal', 9, 3)],
    t3: [done(job('JS004', 'Pump seal replacement', 'Bayt Al Salam Residence', 'Al Rawdah, basement', 'Water pump set', 'AeroCool WP-3', 'Breakdown', 'normal', 8, 2)), job('JS010', 'Pump pressure low', 'Bayt Al Salam Residence', 'Al Rawdah, basement', 'Water pump set', 'AeroCool WP-3', 'Breakdown', 'normal', 11, 3)],
    t4: [],
  };
  const lastKm = { t1: 48560, t2: 63253, t3: 31914, t4: 75494 }[techId as 't1'] ?? 50000;
  return {
    jobs: J[techId] ?? [],
    van: [
      { sku: 'CT-4025', name: 'Compressor contactor 40A', qty: 2 }, { sku: 'FD-038', name: 'Filter dryer 3/8 in', qty: 3 }, { sku: 'RF-410', name: 'Refrigerant R410A (kg)', qty: 4 },
      { sku: 'AF-2424', name: 'Air filter 24x24', qty: 6 }, { sku: 'CP-45', name: 'Run capacitor 45 uF', qty: 2 }, { sku: 'PS-1', name: 'Pump mechanical seal', qty: 0 },
    ],
    requests: [],
    alerts: [],
    att: { sessions: [], lastKm, lastOutKm: lastKm, allowKm: 10, history: [
      { date: '2026-11-26', in: '08:02', out: '17:05', km: 74 }, { date: '2026-11-25', in: '08:11', out: '17:00', km: 61 }, { date: '2026-11-24', in: '07:58', out: '17:10', km: 82 },
    ] },
    expenses: [],
    n: 100,
  };
}

let session: Session | null = null;
let db: Db | null = null;

async function load(): Promise<Db> {
  if (db) return db;
  if (!session) throw new Error('Not signed in');
  const raw = await AsyncStorage.getItem(KEY + ':' + session.techId);
  db = raw ? (JSON.parse(raw) as Db) : seed(session.techId);
  return db;
}
async function save() {
  if (db && session) await AsyncStorage.setItem(KEY + ':' + session.techId, JSON.stringify(db));
}
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const nextId = (d: Db, p: string) => p + '-' + String(d.n++).padStart(4, '0');
function pushAlert(d: Db, a: Omit<AlertItem, 'id' | 'at' | 'read' | 'ack'>) {
  d.alerts.unshift({ ...a, id: nextId(d, 'N'), at: Date.now(), read: false, ack: false });
}

export const mockApi: Api = {
  restore(s) { session = s; db = null; },
  async login(username, password) {
    await wait(300);
    const u = USERS[username.trim().toLowerCase()];
    if (!u || u.pw !== password) throw new Error('Wrong username or password');
    session = { ...u.s, token: 'mock-' + u.s.techId };
    db = null;
    return clone(session);
  },
  async logout() { session = null; db = null; },
  async jobs() { const d = await load(); return clone(d.jobs).sort((a, b) => a.start - b.start); },
  async startTravel(id) {
    const d = await load(); const j = d.jobs.find((x) => x.id === id)!;
    if (!d.att.sessions.length || d.att.sessions[d.att.sessions.length - 1].out) throw new Error('Punch in before you start work.');
    j.work.step = 1; j.work.travelAt = Date.now(); j.status = 'enroute'; await save(); return clone(j);
  },
  async checkIn(id, pos) {
    const d = await load(); const j = d.jobs.find((x) => x.id === id)!;
    j.work.step = 2; j.work.checkinAt = Date.now(); j.work.checkin = pos; j.status = 'onsite'; await save(); return clone(j);
  },
  async saveWork(id, patch) {
    const d = await load(); const j = d.jobs.find((x) => x.id === id)!;
    j.work = { ...j.work, ...patch }; await save(); return clone(j);
  },
  async complete(id) {
    const d = await load(); const j = d.jobs.find((x) => x.id === id)!;
    j.work.parts.forEach((p) => { const v = d.van.find((x) => x.sku === p.sku); if (v) v.qty = Math.max(0, v.qty - p.q); });
    j.work.done = true; j.work.doneAt = Date.now(); j.status = 'done'; await save(); return clone(j);
  },
  async updateCustomerLocation(id, lat, lng) { const d = await load(); const j = d.jobs.find((x) => x.id === id)!; j.lat = lat; j.lng = lng; await save(); },
  async vanStock() { const d = await load(); return clone(d.van); },
  async stockRequests() { const d = await load(); return clone(d.requests); },
  async requestStock(lines, note) {
    const d = await load();
    const r: StockRequest = { id: nextId(d, 'SR'), at: Date.now(), status: 'requested', note, lines: lines.map((l) => ({ sku: l.sku, name: d.van.find((v) => v.sku === l.sku)?.name ?? l.sku, qty: l.qty })) };
    d.requests.unshift(r); await save(); return clone(r);
  },
  async receiveStock(id) {
    const d = await load(); const r = d.requests.find((x) => x.id === id)!;
    r.lines.forEach((l) => { const v = d.van.find((x) => x.sku === l.sku); if (v) v.qty += l.issued ?? l.qty; });
    r.status = 'received'; await save();
  },
  async alerts() { const d = await load(); return clone(d.alerts); },
  async ackAlert(id) { const d = await load(); const a = d.alerts.find((x) => x.id === id); if (a) { a.ack = true; a.read = true; } await save(); },
  async readAlerts() { const d = await load(); d.alerts.forEach((a) => (a.read = true)); await save(); },
  async attendance() { const d = await load(); return clone(d.att); },
  async punch(kind, km, photo) {
    const d = await load(); const a = d.att;
    if (km < a.lastKm) throw new Error('The reading is lower than the last one. Check the number.');
    let off = 0;
    if (kind === 'in') {
      if (a.lastOutKm != null) off = km - a.lastOutKm;
      a.sessions.push({ in: { kind: 'in', at: Date.now(), km, photo } });
    } else {
      const s = a.sessions[a.sessions.length - 1];
      if (!s || s.out) throw new Error('You are not on duty.');
      if (d.jobs.some((j) => j.work.step > 0 && !j.work.done)) throw new Error('Finish your current job before punching out.');
      s.out = { kind: 'out', at: Date.now(), km, photo }; a.lastOutKm = km;
    }
    a.lastKm = km; await save();
    return { attendance: clone(a), offDutyKm: off, misuseKm: Math.max(0, off - a.allowKm) } as PunchResult;
  },
  async expenses() { const d = await load(); return clone(d.expenses); },
  async submitExpense(e) {
    const d = await load(); const x: Expense = { ...e, id: nextId(d, 'EX'), at: Date.now(), status: 'pending' };
    d.expenses.unshift(x); await save(); return clone(x);
  },
  async submitSupplier() { await wait(); return { id: 'V-NEW' }; },
  async registerPush() {},
  async simulateAssign() {
    const d = await load();
    const n = d.jobs.length + 1;
    const j = job('JS0' + (20 + n), n % 2 ? 'Water leak at the compressor room' : 'AC not cooling, office floor 3', n % 2 ? 'Najd Cold Stores' : 'Tahlia Medical Centre', n % 2 ? 'Al Safa, unit 4' : 'Al Hamra, floor 3', 'Packaged AC 20 TR', 'Frostline PK-20', 'Breakdown', n % 2 ? 'urgent' : 'high', 15, 2, { lat: 21.55, lng: 39.17 });
    d.jobs.push(j);
    pushAlert(d, { kind: 'assigned', jobId: j.id, title: 'New job assigned', body: `${j.id} · ${j.title}\n${j.cust} · ${j.site}\nToday ${j.start}:00 - ${j.start + j.dur}:00`, pri: j.pri });
    await save();
  },
  async simulateIssue() {
    const d = await load();
    const r = d.requests.find((x) => x.status === 'requested');
    if (!r) return;
    r.lines.forEach((l) => (l.issued = l.qty));
    r.status = 'issued';
    pushAlert(d, { kind: 'parts', title: 'Parts issued to your van', body: r.lines.map((l) => `${l.name} × ${l.qty}`).join(', ') + '\nCollect and receive them in the Parts tab.' });
    await save();
  },
};
