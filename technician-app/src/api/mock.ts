import AsyncStorage from '@react-native-async-storage/async-storage';
import { demoTranslate } from './translate-demo';
import type {
  Api, AlertItem, Attendance, CatalogItem, DriveState, DriveSwap, HelpRequest, InvoiceRead, LibraryItem, ToolItem, ToolRequest, Violation, Expense, Job, PettyCash, PettyRequest, JobWork, PunchResult, Session, StockRequest, SupplierDraft, VanItem,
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
  petty: PettyRequest[];
  loan: { bal: number; inst: number };
  adv: { bal: number; inst: number };
  help: HelpRequest[];
  vio: Violation[];
  tools: ToolItem[];
  treq: ToolRequest[];
  n: number;
};

const KEY = 'sp-mock-db-v10';
const USERS: Record<string, { pw: string; s: Omit<Session, 'token'> }> = {
  ahmed: { pw: 'Tech@123', s: { techId: 't1', badge: 'TB-1041', mobile: '+966 50 111 2041', name: 'Ahmed Al-Harbi', nameAr: 'أحمد الحربي', vehicle: { plate: 'JED 4821', name: 'Toyota Hilux' } } },
  faisal: { pw: 'Tech@123', s: { techId: 't2', badge: 'TB-1042', mobile: '+966 50 111 2042', name: 'Faisal Qureshi', nameAr: 'فيصل قريشي', vehicle: { plate: 'RYD 7305', name: 'Nissan Urvan' } } },
  omar: { pw: 'Tech@123', s: { techId: 't3', badge: 'TB-1043', mobile: '+966 50 111 2043', name: 'Omar Bakr', nameAr: 'عمر بكر', vehicle: { plate: 'JED 2290', name: 'Toyota Hiace' } } },
  khalid: { pw: 'Tech@123', s: { techId: 't4', badge: 'TB-1044', mobile: '+966 50 111 2044', name: 'Khalid Al-Dosari', nameAr: 'خالد الدوسري', vehicle: { plate: 'DMM 5518', name: 'Isuzu D-Max' } } },
};

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const DOCS: Record<string, { iqamaNo: string; iqamaExp: string; licNo: string; licExp: string }> = {
  ahmed: { iqamaNo: '1087654321', iqamaExp: day(400), licNo: 'DL-2200137', licExp: day(300) },
  faisal: { iqamaNo: '2412345678', iqamaExp: day(50), licNo: 'DL-2400268', licExp: day(700) },
  omar: { iqamaNo: '1076543210', iqamaExp: day(900), licNo: 'DL-2600399', licExp: day(-10) },
  khalid: { iqamaNo: '1098765432', iqamaExp: day(250), licNo: 'DL-2800530', licExp: day(25) },
};
Object.entries(USERS).forEach(([k, u]) => Object.assign(u.s, DOCS[k]));

const CHK = {
  Breakdown: ['Diagnose the fault', 'Make equipment safe', 'Repair or replace part', 'Test under load', 'Clean up work area'],
  PM: ['Check filters and coils', 'Check refrigerant pressure', 'Check electrical connections', 'Test thermostat and controls', 'Record readings'],
  Installation: ['Mark the positions and drill', 'Mount the indoor and outdoor units', 'Connect the pipes, drain and wiring', 'Pressure test and vacuum', 'Commission and test the cooling', 'Clean up and show the customer'],
  Visit: ['Measure and photograph the site', 'Record the scope of work', 'Note access and safety needs', 'Capture customer requirements', 'Agree the next step'],
};
const MP_AC = [
  { no: 'PK20-CT40', name: 'Compressor contactor 40A', qty: 1, sku: 'CT-4025' },
  { no: 'PK20-AF24', name: 'Air filter 24x24', qty: 6, sku: 'AF-2424' },
  { no: 'PK20-CP45', name: 'Run capacitor 45 uF', qty: 2, sku: 'CP-45' },
  { no: 'PK20-R410', name: 'Refrigerant R410A (kg)', qty: 9, sku: 'RF-410' },
  { no: 'PK20-BLT1', name: 'Blower belt B58', qty: 2 },
];

/** The parts of each machine model. A visit report and the job sheet show the parts of the model that is being serviced. */
const MODELS: Record<string, { no: string; name: string; qty: number; sku?: string }[]> = {
  'Frostline PK-20': MP_AC,
  'Frostline CR-12': [
    { no: 'CR12-CMP', name: 'Scroll compressor 5 TR', qty: 1, sku: 'CM-ZR' }, { no: 'CR12-EFM', name: 'Evaporator fan motor 0.75 kW', qty: 2, sku: 'FM-075' }, { no: 'CR12-TH1', name: 'Digital thermostat', qty: 1, sku: 'TH-01' },
    { no: 'CR12-FD', name: 'Filter dryer 3/8 in', qty: 1, sku: 'FD-038' }, { no: 'CR12-DFH', name: 'Defrost heater', qty: 2 }, { no: 'CR12-GSK', name: 'Door gasket', qty: 1 }, { no: 'CR12-TXV', name: 'Expansion valve', qty: 1 },
  ],
  'Frostline FZ-4': [
    { no: 'FZ4-CT40', name: 'Compressor contactor 40A', qty: 1, sku: 'CT-4025' }, { no: 'FZ4-AF24', name: 'Air filter 24x24', qty: 2, sku: 'AF-2424' }, { no: 'FZ4-CP45', name: 'Run capacitor 45 uF', qty: 1, sku: 'CP-45' },
    { no: 'FZ4-DFH', name: 'Defrost heater', qty: 1 }, { no: 'FZ4-GSK', name: 'Door gasket', qty: 1 },
  ],
  'Frostline SP-12': [
    { no: 'SP12-CP', name: 'Run capacitor 45 uF', qty: 1, sku: 'CP-45' }, { no: 'SP12-AF', name: 'Air filter 24x24', qty: 2, sku: 'AF-2424' }, { no: 'SP12-FM', name: 'Fan motor 0.75 kW', qty: 1, sku: 'FM-075' }, { no: 'SP12-TH', name: 'Digital thermostat', qty: 1, sku: 'TH-01' }, { no: 'SP12-RF', name: 'Refrigerant R410A (kg)', qty: 2, sku: 'RF-410' },
  ],
  'Frostline CH-150': [
    { no: 'CH150-CMP', name: 'Scroll compressor 5 TR', qty: 2, sku: 'CM-ZR' }, { no: 'CH150-CT', name: 'Compressor contactor 40A', qty: 2, sku: 'CT-4025' }, { no: 'CH150-FD', name: 'Filter dryer 3/8 in', qty: 2, sku: 'FD-038' },
    { no: 'CH150-HPS', name: 'High pressure switch', qty: 2 }, { no: 'CH150-RF', name: 'Refrigerant R410A (kg)', qty: 40, sku: 'RF-410' },
  ],
  'VoltGen G100': [
    { no: 'G100-OF', name: 'Oil filter', qty: 1 }, { no: 'G100-FF', name: 'Fuel filter', qty: 2 }, { no: 'G100-AF', name: 'Air filter', qty: 1 }, { no: 'G100-BAT', name: 'Starter battery', qty: 2 }, { no: 'G100-AVR', name: 'AVR module', qty: 1 },
  ],
  'AeroCool WP-3': [
    { no: 'WP3-SEAL', name: 'Pump mechanical seal', qty: 1, sku: 'PS-1' }, { no: 'WP3-IMP', name: 'Impeller', qty: 1 }, { no: 'WP3-BRG', name: 'Bearing set', qty: 2 }, { no: 'WP3-PSW', name: 'Pressure switch', qty: 1 }, { no: 'WP3-CP', name: 'Run capacitor 45 uF', qty: 1, sku: 'CP-45' },
  ],
};
const emptyWork = (n: number): JobWork => ({ step: 0, chk: Array(n).fill(false), mp: {}, parts: [] });

const CONTACT: Record<string, { c: string; m: string }> = {
  'Corniche Dental Clinic': { c: 'Dr. Salma', m: '+966 55 300 1101' }, 'Al Noor Supermarket': { c: 'Mr. Yusuf', m: '+966 55 300 1102' }, 'Al Waha Hotel': { c: 'Eng. Hamed', m: '+966 55 300 1103' },
  'Tahlia Medical Centre': { c: 'Ms. Reem', m: '+966 55 300 1104' }, 'Bayt Al Salam Residence': { c: 'Mr. Faris', m: '+966 55 300 1105' }, 'Najd Cold Stores': { c: 'Mr. Anwar', m: '+966 55 300 1106' },
};
const CATALOG: [string, string, string, number, number][] = [
  ['CT-4025', 'Compressor contactor 40A', 'Frostline', 85, 14], ['FD-038', 'Filter dryer 3/8 in', 'Frostline', 65, 22], ['RF-410', 'Refrigerant R410A (kg)', 'Generic', 48, 160], ['AF-2424', 'Air filter 24x24', 'Frostline', 18, 90],
  ['CP-45', 'Run capacitor 45 uF', 'Generic', 32, 40], ['PS-1', 'Pump mechanical seal', 'AeroCool', 140, 8], ['FM-075', 'Fan motor 0.75 kW', 'Frostline', 980, 3], ['TH-01', 'Digital thermostat', 'Generic', 120, 17],
  ['BL-B58', 'Blower belt B58', 'Frostline', 28, 35], ['CM-ZR', 'Scroll compressor 5 TR', 'Copeland', 2400, 2],
];
function job(id: string, title: string, cust: string, site: string, asset: string, brand: string, type: Job['type'], pri: Job['pri'], start: number, dur: number, extra: Partial<Job> = {}): Job {
  return {
    id, title, cust, site, asset, brand, type, pri, status: 'assigned', start, dur, checklist: CHK[type], machineParts: MODELS[brand] ?? MP_AC,
    custContact: CONTACT[cust]?.c, custMobile: CONTACT[cust]?.m, work: emptyWork(CHK[type].length), ...extra,
  };
}

function seed(techId: string): Db {
  const done = (j: Job, w: Partial<JobWork> = {}): Job => ({
    ...j, status: 'done',
    work: { ...j.work, step: 2, chk: j.work.chk.map(() => true), before: 'seed', after: 'seed', sigName: j.custContact ?? 'Customer', sigAt: Date.now() - 3 * 3600e3, done: true, doneAt: Date.now() - 3 * 3600e3, rating: 'happy', custRemarks: 'Work done on time.', signedOnPaper: true, ...w },
  });
  const J: Record<string, Job[]> = {
    t1: [
      done(job('JS005', 'Replace filters, 6 split units', 'Corniche Dental Clinic', 'Al Shati, floor 2', 'Split AC x6', 'Frostline SP-12', 'PM', 'normal', 8, 1, { lat: 21.5846, lng: 39.1099 })),
      job('JS009', 'Store not cooling, packaged unit', 'Al Noor Supermarket', 'Al Naeem, roof', 'Packaged AC 20 TR', 'Frostline PK-20', 'Breakdown', 'high', 10, 2, { lat: 21.5889, lng: 39.1534, description: 'Customer reports the cold room is at 12 C since the morning.' }),
      job('JS013', 'Install split unit 24,000 BTU', 'Corniche Dental Clinic', 'Al Shati, floor 2', 'New split AC', 'Frostline SP-12', 'Installation', 'normal', 14, 4, { lat: 21.5846, lng: 39.1099, description: 'Install one new 24,000 BTU split unit in the waiting room. Customer provides power point.', prep: {
        parts: [{ name: 'Split unit 24,000 BTU (indoor and outdoor)', qty: 1 }, { name: 'Copper pipe kit 5 m with insulation', qty: 1 }, { name: 'Wall bracket set', qty: 1 }, { name: 'Run capacitor 45 uF', qty: 1, sku: 'CP-45' }, { name: 'Drain pipe and wiring kit', qty: 1 }],
        tools: ['Vacuum pump', 'Manifold gauge set', 'Flaring and cutting tool', 'Drill with masonry bits', 'Torque wrench', 'Leak detector', 'Multimeter', 'Ladder', 'Safety gloves and goggles'] } }),
      job('JS006', 'Chiller tripping on high pressure', 'Al Waha Hotel', 'Al Shati, plant room B2', 'Chiller 150 TR', 'Frostline CH-150', 'Breakdown', 'urgent', 12, 2, { lat: 21.5851, lng: 39.1102 }),
    ],
    t2: [job('JS008', 'Quarterly PM, generator', 'Tahlia Medical Centre', 'Al Hamra, rear yard', 'Generator 100 kVA', 'VoltGen G100', 'PM', 'normal', 9, 3)],
    t3: [done(job('JS004', 'Pump seal replacement', 'Bayt Al Salam Residence', 'Al Rawdah, basement', 'Water pump set', 'AeroCool WP-3', 'Breakdown', 'normal', 8, 2)), job('JS010', 'Pump pressure low', 'Bayt Al Salam Residence', 'Al Rawdah, basement', 'Water pump set', 'AeroCool WP-3', 'Breakdown', 'normal', 11, 3)],
    t4: [
      job('JS012', 'Initial visit: new cold room unit', 'Najd Cold Stores', 'Al Safa, unit 4', 'Cold room 12 m3', 'Frostline CR-12', 'Visit', 'normal', 10, 1, { lat: 21.55, lng: 39.17, description: 'Customer says the cold room does not reach 2 C. Check the unit and find the fault.' }),
      done(job('JS011', 'Initial visit: store freezer', 'Al Noor Supermarket', 'Al Naeem, rear store', 'Freezer unit', 'Frostline FZ-4', 'Visit', 'normal', 8, 1), { rating: 'satisfied', custRemarks: 'Technician explained the problem clearly.', visit: { machine: { 'FZ4-CT40': 'faulty', 'FZ4-AF24': 'worn', 'FZ4-CP45': 'good', 'FZ4-DFH': 'good', 'FZ4-GSK': 'good' }, faultType: 'Electrical', fault: 'Compressor contactor burnt, compressor starts then trips.', recommendation: 'Replace the contactor and both filters, then test under load.', verdict: 'replace', partsNeeded: [{ sku: 'CT-4025', no: 'FZ4-CT40', name: 'Compressor contactor 40A', q: 1, action: 'replace' }, { sku: 'AF-2424', no: 'FZ4-AF24', name: 'Air filter 24x24', q: 2, action: 'replace' }], estHours: '3', photos: [] } }),
    ],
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
    petty: [{ id: 'PC-0001', at: Date.now() - 2 * 864e5, kind: 'request', amount: 500, reason: 'Fuel and materials', status: 'paid', paidAmt: 500 }],
    loan: { bal: techId === 't4' ? 3000 : 0, inst: techId === 't4' ? 500 : 0 },
    adv: { bal: 0, inst: 0 },
    help: [],
    vio: techId === 't1' || techId === 't2' ? [
      { id: 'VIO-0001', at: Date.now() - 2 * 864e5, plate: 'JED 4821', type: 'Speeding', amount: 300, ref: 'NJM-884201', note: 'Speed camera, King Road', how: 'switch', status: 'open' },
      { id: 'VIO-0002', at: Date.now() - 9 * 864e5, plate: 'JED 4821', type: 'Parking', amount: 100, ref: 'MRR-55120', how: 'log', status: 'deducted' },
    ] : [],
    tools: [
      { id: 'TA-001', kind: 'tool', item: 'Manifold gauge set R410A', qty: 1, issued: day(-200), cond: 'good', ack: true },
      { id: 'TA-002', kind: 'uniform', item: 'Work shirt', qty: 3, size: 'L', issued: day(-120), cond: 'good', ack: true },
    ],
    treq: [],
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

const LIB: LibraryItem[] = [
  { id: 'KB-1', title: 'Chiller trips on high pressure: what to check', cat: 'Troubleshooting', body: '1. Check the condenser water flow and the strainer.\n2. Check the condenser coil or tower for dirt.\n3. Read the discharge pressure and compare with the nameplate.\n4. Check the high pressure switch setting.' },
  { id: 'KB-2', title: 'Split AC not cooling: quick checks', cat: 'Troubleshooting', body: '1. Check the filter and the indoor coil.\n2. Check the run capacitor and the contactor.\n3. Measure suction pressure and superheat.\n4. Look for a refrigerant leak with the detector.' },
  { id: 'KB-3', title: 'Installing a split unit: vacuum and leak test', cat: 'Installation', body: '1. Flare and torque the joints.\n2. Pressure test with nitrogen for 15 minutes.\n3. Pull a vacuum to 500 microns and hold for 10 minutes.\n4. Open the service valves and check for leaks.' },
  { id: 'KB-4', title: 'Compressor contactor chattering or burnt', cat: 'Electrical', body: 'Check coil voltage, loose wires and the low voltage supply. Replace the contactor if the contacts are pitted, and check the compressor amps.' },
  { id: 'KB-5', title: 'Cold room does not reach set temperature', cat: 'Troubleshooting', body: '1. Check evaporator fan motors and the defrost heater.\n2. Check the door gasket.\n3. Check the thermostat and probe.\n4. Check refrigerant charge and the filter dryer.' },
  { id: 'KB-6', title: 'Working at height and electrical safety', cat: 'Safety', body: 'Isolate and lock out the supply, test before touching, use a ladder with a second person, and wear gloves and goggles.' },
];

/** The shared car state: both drivers of a car see the same switches, so it is kept apart from each technician's own data. */
type CarDb = { cars: Record<string, { crew: string[]; driver0: string; swaps: DriveSwap[] }> };
const CARKEY = 'sp-mock-cars-v1';
const nameOf = (id: string) => Object.values(USERS).find((u) => u.s.techId === id)?.s.name ?? id;
async function loadCars(): Promise<CarDb> {
  const raw = await AsyncStorage.getItem(CARKEY);
  return raw ? (JSON.parse(raw) as CarDb) : { cars: { 'JED 4821': { crew: ['t1', 't2'], driver0: 't1', swaps: [] }, 'JED 2290': { crew: ['t3', 't4'], driver0: 't3', swaps: [] } } };
}
const saveCars = (c: CarDb) => AsyncStorage.setItem(CARKEY, JSON.stringify(c));
function driveOf(c: CarDb, techId: string): DriveState | null {
  const plate = Object.keys(c.cars).find((p) => c.cars[p].crew.includes(techId));
  if (!plate) return null;
  const car = c.cars[plate], done = car.swaps.filter((s) => s.status === 'approved').sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const currentId = done.length ? done[done.length - 1].to : car.driver0;
  return {
    plate, meId: techId, currentId, currentName: nameOf(currentId), since: done.length ? done[done.length - 1].at : undefined,
    crew: car.crew.map((id) => ({ id, name: nameOf(id) })), pending: car.swaps.find((s) => s.status === 'requested') ?? null, swaps: car.swaps.slice().reverse(),
  };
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
  async catalog() {
    const d = await load();
    const P = CATALOG;
    return P.map(([sku, name, brand, price, main]): CatalogItem => ({ sku, name, brand, price, main, van: d.van.find((v) => v.sku === sku)?.qty ?? 0 }));
  },
  async translate(text, to) { await wait(250); return demoTranslate(text, to); },
  async stockRequests() { const d = await load(); return clone(d.requests); },
  async requestStock(lines, note) {
    const d = await load();
    const r: StockRequest = { id: nextId(d, 'SR'), at: Date.now(), status: 'requested', note, lines: lines.map((l) => ({ sku: l.sku, name: d.van.find((v) => v.sku === l.sku)?.name ?? CATALOG.find((c) => c[0] === l.sku)?.[1] ?? l.sku, qty: l.qty })) };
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
  async myTools() { const d = await load(); return clone(d.tools); },
  async toolRequests() {
    const d = await load();
    // demo: the office approves and issues a request after a short while
    d.treq.forEach((r) => {
      if (r.status === 'requested' && Date.now() - r.at > 15000) {
        const a: ToolItem = { id: nextId(d, 'TA'), kind: r.kind, item: r.item, qty: r.qty, size: r.size, issued: day(0), cond: 'new', ack: false };
        d.tools.push(a); r.status = 'issued'; r.assetId = a.id; r.log.push({ at: Date.now(), by: 'Office (demo)', what: 'Approved and issued' });
      }
    });
    await save(); return clone(d.treq.slice().reverse());
  },
  async requestTool(x) {
    const d = await load();
    const r: ToolRequest = { id: nextId(d, 'TR'), at: Date.now(), kind: x.kind, item: x.item, qty: x.qty, size: x.size, reason: x.reason, urgent: x.urgent, status: 'requested', log: [{ at: Date.now(), by: 'You', what: 'Requested' }] };
    d.treq.push(r); await save(); return clone(r);
  },
  async cancelToolRequest(id) { const d = await load(); const r = d.treq.find((x) => x.id === id); if (r && r.status === 'requested') { r.status = 'cancelled'; r.log.push({ at: Date.now(), by: 'You', what: 'Cancelled by the technician' }); } await save(); },
  async confirmTool(id) {
    const d = await load(); const a = d.tools.find((x) => x.id === id); if (a) a.ack = true;
    const r = d.treq.find((x) => x.assetId === id); if (r) { r.status = 'received'; r.log.push({ at: Date.now(), by: 'You', what: 'Received by the technician' }); }
    await save();
  },
  async reportToolDamaged(id) { const d = await load(); const a = d.tools.find((x) => x.id === id); if (a) a.cond = 'damaged'; await save(); },
  async readInvoice(photos) {
    await wait(1200); // demo: a real server reads the photo. These are sample invoices.
    const S: InvoiceRead[] = [
      { supplier: { name: 'Aldrees Petroleum and Transport Services', nameAr: 'الدريس للبترول والنقل', vat: '300112233400003', cr: '1010000001', city: 'Jeddah', phone: '+966 12 600 0001' }, invoiceNo: 'ALD-77419', date: new Date().toISOString().slice(0, 10), net: 80, vat: 12, total: 92, cat: 'Fuel', known: true, supplierId: 'V-001' },
      { supplier: { name: 'Al Baik Food Systems', nameAr: 'البيك', vat: '300098765400003', cr: '4030000022', city: 'Jeddah', phone: '+966 12 600 0022' }, invoiceNo: 'BK-208815', date: new Date().toISOString().slice(0, 10), net: 43.48, vat: 6.52, total: 50, cat: 'Food', known: false },
      { supplier: { name: 'Jarir Tools and Hardware', nameAr: 'جرير للأدوات', vat: '300055544400003', cr: '1010000333', city: 'Riyadh', phone: '+966 11 600 0333' }, invoiceNo: 'JT-55120', date: new Date().toISOString().slice(0, 10), net: 217.39, vat: 32.61, total: 250, cat: 'Tools and materials', known: false },
    ];
    return clone(S[(photos.join('').length + photos.length) % S.length]);
  },
  async violations() { const d = await load(); return clone(d.vio); },
  async respondViolation(id, agree, reason) {
    const d = await load(); const v = d.vio.find((x) => x.id === id);
    if (v && v.status === 'open') { if (agree) v.ack = true; else { v.status = 'disputed'; v.dispute = reason || ''; } }
    await save(); return clone(d.vio);
  },
  async library(q) { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return LIB.filter((a) => !w.length || w.every((x) => (a.title + ' ' + a.cat + ' ' + a.body).toLowerCase().includes(x))); },
  async helpRequests() {
    const d = await load();
    // demo: the expert answers an open request after a short while
    d.help.forEach((r) => { if (r.status === 'open' && Date.now() - r.at > 20000) { r.status = 'answered'; r.replies.push({ at: Date.now(), by: 'Expert (demo)', text: 'Check the contactor coil voltage first, then the run capacitor. Send a photo of the nameplate if it is still not working.' }); } });
    await save(); return clone(d.help);
  },
  async askHelp(r) {
    const d = await load();
    const h: HelpRequest = { id: nextId(d, 'HP'), at: Date.now(), topic: r.topic, message: r.message, jobId: r.jobId, urgent: r.urgent, photo: r.photo, audio: r.audio, video: r.video, status: 'open', replies: [] };
    d.help.unshift(h); await save(); return clone(h);
  },
  async drive() { const c = await loadCars(); return session ? driveOf(c, session.techId) : null; },
  async requestDrive() {
    const c = await loadCars(); const me = session!.techId, st = driveOf(c, me); if (!st) throw new Error('This car has no second driver.');
    if (st.currentId === me) throw new Error('You are already driving.'); if (st.pending) throw new Error('A request is already waiting.');
    c.cars[st.plate].swaps.push({ id: 'DS-' + Date.now().toString(36), plate: st.plate, from: st.currentId, to: me, fromName: nameOf(st.currentId), toName: nameOf(me), reqAt: Date.now(), status: 'requested' });
    await saveCars(c); return driveOf(c, me)!;
  },
  async respondDrive(id, approve, odo, loc) {
    const c = await loadCars(); const me = session!.techId; const st = driveOf(c, me)!; const s = c.cars[st.plate].swaps.find((x) => x.id === id);
    if (!s || s.status !== 'requested' || s.from !== me) throw new Error('Only the driver at the wheel can answer.');
    s.status = approve ? 'approved' : 'declined'; s.at = Date.now(); if (approve) { if (odo) s.odo = odo; if (loc) { s.lat = loc.lat; s.lng = loc.lng; } }
    await saveCars(c); return driveOf(c, me)!;
  },
  async cancelDrive(id) {
    const c = await loadCars(); const me = session!.techId; const st = driveOf(c, me)!; const s = c.cars[st.plate].swaps.find((x) => x.id === id);
    if (s && s.status === 'requested') s.status = 'cancelled'; await saveCars(c); return driveOf(c, me)!;
  },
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
    const d = await load(); const x: Expense = { ...e, attachments: e.attachments ?? [e.photo], id: nextId(d, 'EX'), at: Date.now(), status: 'pending' };
    d.expenses.unshift(x); await save(); return clone(x);
  },
  async pettyCash() {
    const d = await load();
    const spent = d.expenses.filter((x) => x.source === 'petty' && x.status !== 'rejected').reduce((s, x) => s + x.amount, 0);
    const given = d.petty.filter((r) => r.status === 'paid' && r.kind === 'request').reduce((s, r) => s + (r.paidAmt ?? 0), 0);
    const dt = new Date(); dt.setDate(dt.getDate() + ((4 - dt.getDay() + 7) % 7));
    const unsub = d.expenses.filter((x) => x.source === 'petty' && x.status === 'pending' && !x.settlementId);
    return {
      wallet: Math.round((given - spent) * 100) / 100, limit: 1000, max: 500, loanBalance: d.loan.bal, loanInstalment: d.loan.inst, advanceBalance: d.adv.bal, advanceInstalment: d.adv.inst,
      week: 'W' + Math.ceil(((Date.now() - new Date(dt.getFullYear(), 0, 1).getTime()) / 864e5 + 1) / 7), deadline: dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }),
      overdue: unsub.some((x) => Date.now() - x.at > 7 * 864e5), requests: clone(d.petty), unsubmitted: clone(unsub), submitted: d.expenses.filter((x) => x.source === 'petty' && x.settlementId && x.status === 'pending').length,
    } as PettyCash;
  },
  async requestPetty(r) {
    const d = await load();
    if (r.kind === 'request' && d.expenses.some((x) => x.source === 'petty' && x.status === 'pending' && !x.settlementId && Date.now() - x.at > 7 * 864e5)) throw new Error('You have invoices to submit. Submit them first.');
    if (r.kind === 'request' && r.amount > 500) throw new Error('The most you can ask for at once is SAR 500');
    const x: PettyRequest = { id: nextId(d, 'PC'), at: Date.now(), status: 'pending', ...r };
    d.petty.unshift(x); await save(); return clone(x);
  },
  async submitWeek() {
    const d = await load(); const id = nextId(d, 'PS');
    d.expenses.forEach((x) => { if (x.source === 'petty' && x.status === 'pending' && !x.settlementId) x.settlementId = id; });
    await save();
  },
  async simulatePettyPay() {
    const d = await load(); const r = d.petty.find((x) => x.status === 'pending'); if (!r) return;
    r.status = 'paid'; r.paidAmt = r.amount;
    if (r.kind === 'loan') { d.loan.bal += r.amount; d.loan.inst = Math.round(r.amount / (r.months ?? 6)); }
    if (r.kind === 'advance') { d.adv.bal += r.amount; d.adv.inst = Math.round(r.amount / (r.months ?? 1)); }
    pushAlert(d, { kind: 'parts', title: 'Petty cash', body: `${r.id}: SAR ${r.amount} paid` });
    await save();
  },
  async simulatePettyApprove() {
    const d = await load();
    d.expenses.forEach((x) => { if (x.source === 'petty' && x.settlementId && x.status === 'pending') x.status = 'approved'; });
    await save();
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
