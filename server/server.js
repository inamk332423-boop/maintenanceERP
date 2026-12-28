'use strict';
/*
 * ServicePro live server.
 * One small Node.js program, no packages to install. It
 *  - serves the web app (office and technician phone view) and the installable-app files,
 *  - keeps the company data in one place so every office computer and every technician phone sees the same records,
 *  - signs people in (passwords are stored hashed, never in the data),
 *  - tells every open screen when something changed (server-sent events).
 *
 * Start:  node server.js        (see README.md for the settings)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const WEB = path.resolve(process.env.WEB_DIR || path.join(__dirname, '..'));
const BLOBS = path.join(DATA, 'blobs');
const FILES = path.join(DATA, 'files'); /* document files, one plain file each (not inside the records) */
const MAX_FILE = 40 * 1024 * 1024;
const MAX_BODY = 80 * 1024 * 1024;
const KEEP_LOG = 20000;
fs.mkdirSync(BLOBS, { recursive: true });
fs.mkdirSync(FILES, { recursive: true });

/* ---------- small helpers ---------- */
const SEP = '\u0001';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const writeJsonAtomic = (f, o) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };
const b64u = b => Buffer.from(b).toString('base64url');

/* ---------- the secret that signs sign-in tokens ---------- */
const secretFile = path.join(DATA, 'secret.key');
let SECRET = process.env.TOKEN_SECRET || '';
if (!SECRET) {
  try { SECRET = fs.readFileSync(secretFile, 'utf8').trim(); } catch (e) {}
  if (!SECRET) { SECRET = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(secretFile, SECRET, { mode: 0o600 }); }
}
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const pwStamp = id => (AUTH.users[id] && AUTH.users[id].at) || 0;
const makeToken = (u) => { const p = b64u(JSON.stringify({ id: u.id, pa: pwStamp(u.id), exp: Date.now() + 30 * 864e5 })); return p + '.' + sign(p); };
const readToken = t => { if (!t || typeof t !== 'string') return null; const [p, s] = t.split('.'); if (!p || !s || sign(p) !== s) return null; try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch (e) { return null; } };

/* ---------- data: everything is a path -> item ---------- */
/* a "row" lives at doc|key|id and has fields; a "val" lives at doc|key and is one value */
const items = new Map();   // path -> { t:'row'|'val', d: data, r: revision created, m: revision last changed }
let rev = 0;
let changes = [];          // recent changes, oldest first
const snapFile = path.join(DATA, 'state.json');
const logFile = path.join(DATA, 'changes.log');
let logFd = null, sinceSnap = 0;

function load() {
  const s = readJson(snapFile, null);
  if (s) { rev = s.rev; for (const [k, v] of s.items) items.set(k, v); }
  if (fs.existsSync(logFile)) {
    for (const line of fs.readFileSync(logFile, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let c; try { c = JSON.parse(line); } catch (e) { continue; }
      if (c.rev <= rev) continue;
      applyChange(c, true); rev = c.rev; sinceSnap++;
    }
  }
  logFd = fs.openSync(logFile, 'a');
}
function snapshot() {
  try { if (fs.existsSync(snapFile)) fs.copyFileSync(snapFile, snapFile + '.prev'); } catch (e) {}
  writeJsonAtomic(snapFile, { rev, items: [...items.entries()] });
  fs.closeSync(logFd); fs.writeFileSync(logFile, ''); logFd = fs.openSync(logFile, 'a'); sinceSnap = 0;
}

/* these fields are lists that two people add to at the same time, so they are merged, not replaced */
const UNION = new Set(['events', 'pauses', 'replies', 'log', 'swaps']);
const isNum = v => typeof v === 'number' && isFinite(v);
function mergeField(old, nv, f) {
  if (UNION.has(f) && Array.isArray(old) && Array.isArray(nv)) {
    const seen = new Set(old.map(x => JSON.stringify(x)));
    const out = old.slice();
    for (const x of nv) { const k = JSON.stringify(x); if (!seen.has(k)) { seen.add(k); out.push(x); } }
    return out;
  }
  return nv;
}
function mergeVal(old, nv, max) {
  if (max && isNum(old) && isNum(nv)) return Math.max(old, nv);
  if (max && old && nv && typeof old === 'object' && typeof nv === 'object' && !Array.isArray(old) && !Array.isArray(nv)) {
    const o = Object.assign({}, old);
    for (const k of Object.keys(nv)) o[k] = isNum(o[k]) && isNum(nv[k]) ? Math.max(o[k], nv[k]) : nv[k];
    return o;
  }
  return nv;
}
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v);
const same = (a, b) => stable(a) === stable(b);
const P = (doc, key, id) => id == null ? doc + SEP + key : doc + SEP + key + SEP + id;

/* apply one change to the data. c = { rev, op, doc, key, id?, set?, unset?, v?, max? } */
function applyChange(c, replay) {
  const p = P(c.doc, c.key, c.id);
  if (c.op === 'row') {
    let it = items.get(p);
    if (!it) { it = { t: 'row', d: {}, r: c.rev, m: c.rev }; items.set(p, it); }
    for (const f of Object.keys(c.set || {})) it.d[f] = mergeField(it.d[f], c.set[f], f);
    for (const f of c.unset || []) delete it.d[f];
    it.m = c.rev;
  } else if (c.op === 'del') {
    items.delete(p);
  } else if (c.op === 'val') {
    const it = items.get(p);
    items.set(p, { t: 'val', d: mergeVal(it ? it.d : undefined, c.v, c.max), r: it ? it.r : c.rev, m: c.rev });
  }
}

/* ---------- who may write what ---------- */
const TECH_BLOCK = new Set(['USERS', 'PJ', 'AC', 'CO', 'INT', 'CPO', 'ZREG', 'QT', 'SO', 'pyRuns', 'emps', 'bankTx']);
const LIMITED_BLOCK = new Set(['USERS']);
const READ_BLOCK_TECH = new Set(['PJ', 'AC', 'INT', 'CPO', 'QT', 'SO', 'pyRuns', 'emps', 'bankTx', 'ZREG']);
const canRead = (u, doc, id) => u.role !== 'technician' ? true : doc === 'USERS' ? id === u.id : !READ_BLOCK_TECH.has(doc);
const canWrite = (u, doc) => u.role === 'admin' ? true : u.role === 'limited' ? !LIMITED_BLOCK.has(doc) : !TECH_BLOCK.has(doc);

/* ---------- sign-in ---------- */
const authFile = path.join(DATA, 'auth.json');
let AUTH = readJson(authFile, { users: {} });
const saveAuth = () => writeJsonAtomic(authFile, AUTH);
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
function setPassword(id, pw) { const salt = crypto.randomBytes(16).toString('hex'); AUTH.users[id] = { salt, hash: hashPw(pw, salt), at: Date.now() }; saveAuth(); }
function checkPassword(id, pw) { const a = AUTH.users[id]; if (!a) return false; const h = Buffer.from(hashPw(pw, a.salt), 'hex'), g = Buffer.from(a.hash, 'hex'); return h.length === g.length && crypto.timingSafeEqual(h, g); }
const userRows = () => { const out = []; for (const [p, it] of items) if (it.t === 'row' && p.startsWith('USERS' + SEP)) { const [, , id] = p.split(SEP); out.push(Object.assign({ id }, it.d)); } return out; };
const userById = id => { const it = items.get(P('USERS', '', id)); return it ? Object.assign({ id }, it.d) : null; };
const publicUser = u => ({ id: u.id, name: u.name, username: u.username, role: u.role, techId: u.techId || null, perms: u.perms || [], active: u.active !== false });
const tokenUser = req => {
  const h = req.headers.authorization || '', q = new URL(req.url, 'http://x').searchParams.get('token');
  const t = readToken(h.startsWith('Bearer ') ? h.slice(7) : q); if (!t) return null;
  if ((t.pa || 0) !== pwStamp(t.id)) return null; /* a changed password signs the old devices out */
  const u = userById(t.id); return u && u.active !== false ? u : null;
};
/* a person who joins the data without a password (a seed or an import) gets one set from the plain value, and the plain value is dropped */
function stripPassword(rec, id) {
  if (rec.pwPlain) { if (!AUTH.users[id]) setPassword(id, rec.pwPlain); }
  delete rec.pw; delete rec.pwPlain; delete rec.pwAt;
}
function seedUsers() {
  if (userRows().length) return;
  const demo = process.env.DEMO_USERS === '1';
  const mk = (id, name, username, role, techId, pw) => {
    const rec = { name, username, role, techId, perms: role === 'limited' ? ['customers', 'assets', 'contracts', 'orders', 'dispatch', 'visits', 'live', 'perf', 'inventory', 'approvals'] : [], active: true };
    rev++; const c = { rev, op: 'row', doc: 'USERS', key: '', id, set: rec }; applyChange(c); record(c); setPassword(id, pw);
  };
  let adminPw = process.env.ADMIN_PASSWORD;
  const generated = !adminPw; if (!adminPw) adminPw = crypto.randomBytes(9).toString('base64url');
  mk('u1', 'System Admin', 'admin', 'admin', null, adminPw);
  if (demo) {
    mk('u2', 'Office Staff', 'office', 'limited', null, 'Office@123');
    [['u3', 'Ahmed Al-Harbi', 'ahmed', 't1'], ['u4', 'Faisal Qureshi', 'faisal', 't2'], ['u5', 'Omar Bakr', 'omar', 't3'], ['u6', 'Khalid Al-Dosari', 'khalid', 't4']].forEach(x => mk(x[0], x[1], x[2], 'technician', x[3], 'Tech@123'));
    log('Demo users created: office / Office@123, ahmed, faisal, omar, khalid / Tech@123');
  }
  log('First start: admin user created. Sign in as "admin" with password: ' + (generated ? adminPw + '   (generated, change it after signing in)' : '(from ADMIN_PASSWORD)'));
}

/* ---------- recording and telling everyone ---------- */
const clients = new Set();
function record(c) {
  c.at = Date.now();
  changes.push(c); if (changes.length > KEEP_LOG * 1.2) changes = changes.slice(-KEEP_LOG);
  fs.writeSync(logFd, JSON.stringify(c) + '\n'); sinceSnap++;
}
let pending = null;
function announce() {
  if (pending) return;
  pending = setTimeout(() => { pending = null; for (const r of clients) { try { r.write('event: rev\ndata: ' + rev + '\n\n'); } catch (e) {} } }, 40);
}

/* the whole state, shaped for a phone */
function fullState(user) {
  const docs = {};
  const arr = [...items.entries()];
  for (const [p, it] of arr) {
    const [doc, key, id] = p.split(SEP);
    if (user && !canRead(user, doc, id)) continue;
    const d = docs[doc] || (docs[doc] = { rows: {}, vals: {} });
    if (it.t === 'val') d.vals[key] = it.d;
    else (d.rows[key] || (d.rows[key] = [])).push({ id, d: it.d, r: it.r });
  }
  for (const d of Object.values(docs)) for (const k of Object.keys(d.rows)) d.rows[k].sort((a, b) => a.r - b.r);
  return { rev, docs };
}

/* ---------- the API ---------- */
const TRACKS = path.join(DATA, 'tracks'); fs.mkdirSync(TRACKS, { recursive: true });
const LIVEPOS = new Map(Object.entries(readJson(path.join(DATA, 'positions.json'), {})));
let lastPosSave = 0;
function trackWrite(pt) {
  try { fs.appendFileSync(path.join(TRACKS, new Date(pt.at).toISOString().slice(0, 10) + '.jsonl'), JSON.stringify({ tid: pt.tid, at: pt.at, lat: pt.lat, lng: pt.lng, spd: pt.spd, acc: pt.acc }) + '\n'); } catch (e) {}
  if (Date.now() - lastPosSave > 30000) { lastPosSave = Date.now(); try { writeJsonAtomic(path.join(DATA, 'positions.json'), Object.fromEntries(LIVEPOS)); } catch (e) {} }
}
/* position history is kept for 120 days */
setInterval(() => { try { const cut = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10); for (const f of fs.readdirSync(TRACKS)) if (f.slice(0, 10) < cut) fs.unlinkSync(path.join(TRACKS, f)); } catch (e) {} }, 24 * 3600 * 1000).unref();
/* ---- phone alerts (web push) ---- */
const WP = require('./webpush');
const vapidFile = path.join(DATA, 'vapid.json');
let VAPID = readJson(vapidFile, null);
if (!VAPID) { VAPID = WP.newVapid(); fs.writeFileSync(vapidFile, JSON.stringify(VAPID), { mode: 0o600 }); }
const subFile = path.join(DATA, 'push-subs.json');
let SUBS = readJson(subFile, {});
const saveSubs = () => { try { writeJsonAtomic(subFile, SUBS); } catch (e) {} };
async function pushTo(userIds, payload) {
  for (const uid of userIds) {
    const list = SUBS[uid] || []; if (!list.length) continue;
    const keep = [];
    for (const sub of list) { const r = await WP.send(sub, payload, VAPID, process.env.PUSH_CONTACT || 'mailto:admin@localhost'); if (r.status === 404 || r.status === 410) continue; keep.push(sub); }
    if (keep.length !== list.length) { SUBS[uid] = keep; saveSubs(); }
  }
}
/* a new alert for a technician also wakes that technician's installed app */
function pushForChange(c) {
  if (c.doc !== 'notifs' || c.op !== 'row' || !c.isNew || !c.set || !c.set.tid || !c.set.text) return;
  const ids = userRows().filter(u => u.techId === c.set.tid && u.active !== false).map(u => u.id);
  if (ids.length) pushTo(ids, { title: 'ServicePro', body: String(c.set.text).slice(0, 200), url: '/', tag: 'sp-' + (c.set.job || c.set.at || '') }).catch(() => {});
}
/* ---- who changed what: every accepted change is written to <data>/audit/<month>.jsonl (values of short fields are kept so a change can be traced) ---- */
const AUDIT = path.join(DATA, 'audit'); fs.mkdirSync(AUDIT, { recursive: true });
const SKIP_AUDIT = new Set(['notifs', 'att', 'nums']);
function auditWrite(user, entry, before) {
  if (SKIP_AUDIT.has(entry.doc)) return;
  const f = {};
  for (const k of Object.keys(entry.set || {})) {
    if (/^(pw|pwPlain|pwAt|photos|events|pauses|log)$/.test(k)) continue;
    const nv = entry.set[k], ov = before ? before[k] : undefined;
    if (JSON.stringify(nv) === JSON.stringify(ov)) continue;
    const short = v => (v == null || typeof v === 'object') ? (v == null ? v : '[' + (Array.isArray(v) ? 'list ' + v.length : 'data') + ']') : String(v).slice(0, 80);
    f[k] = [short(ov), short(nv)];
  }
  if (entry.op === 'row' && !Object.keys(f).length && before) return;
  const line = { at: Date.now(), by: user.username, role: user.role, op: entry.op === 'row' ? (before ? 'update' : 'create') : entry.op === 'del' ? 'delete' : 'set', doc: entry.doc, key: entry.key, id: entry.id || '', f };
  try { fs.appendFileSync(path.join(AUDIT, new Date().toISOString().slice(0, 7) + '.jsonl'), JSON.stringify(line) + '\n'); } catch (e) {}
}
const TECH_NO_DELETE = new Set(['tickets', 'customers', 'assets', 'contracts', 'invoices', 'suppliers', 'techs', 'parts']);
const SHARED_FIELDS = new Set(['events', 'pauses', 'replies', 'log', 'swaps']);
const LOCKED_INVOICE = new Set(['issued', 'cleared', 'reported', 'paid']);
/* rules the server enforces so a modified phone cannot break them; returns a reason or '' */
function ruleBreak(user, c, ex) {
  if (user.role !== 'technician') return '';
  if (c.op === 'del' && TECH_NO_DELETE.has(c.doc)) return 'A technician cannot delete ' + c.doc;
  if (c.op === 'row' && c.doc === 'tickets' && ex && ex.d.tech && ex.d.tech !== user.techId && Object.keys(c.set || {}).some(k => !SHARED_FIELDS.has(k))) return 'This job belongs to another technician';
  if (c.op === 'row' && c.doc === 'invoices' && ex && LOCKED_INVOICE.has(ex.d.status)) return 'This invoice is already issued';
  return '';
}
const loginTries = new Map();
const clientIp = req => (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;
function route(req, res, url, body) {
  const m = req.method, p = url.pathname;
  const json = (code, o) => { const s = JSON.stringify(o); res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(s); };
  const fail = (code, msg) => json(code, { error: msg });

  if (p === '/api/health') return json(200, { ok: true, rev, name: 'ServicePro', setup: [...items.keys()].some(k => !k.startsWith('USERS' + SEP)) });

  if (p === '/api/login' && m === 'POST') {
    const ip = clientIp(req) + '|' + String((body || {}).username || '').toLowerCase(), t = loginTries.get(ip) || { n: 0, at: 0 };
    if (t.n >= 8 && Date.now() - t.at < 60000) return fail(429, 'Too many tries. Wait a minute.');
    const b = body || {}, un = String(b.username || '').trim().toLowerCase();
    const u = userRows().find(x => String(x.username || '').toLowerCase() === un);
    if (!u || !checkPassword(u.id, b.password || '')) { loginTries.set(ip, { n: t.n + 1, at: Date.now() }); log('Failed sign-in for', un, 'from', clientIp(req)); return fail(401, 'Wrong username or password.'); }
    if (u.active === false) return fail(403, 'This account is disabled. Ask an admin.');
    loginTries.delete(ip); log('Sign-in', u.username, 'from', clientIp(req));
    return json(200, { token: makeToken(u), user: publicUser(u) });
  }

  if (p.startsWith('/api/inbound/') && m === 'POST') {
    const r = CONN.inbound(p.slice(13), req.headers['x-portal-key'] || url.searchParams.get('key'), body);
    return r.code === 200 ? json(200, r.out) : fail(r.code, r.error);
  }

  const user = tokenUser(req);
  if (!user) return fail(401, 'Please sign in again.');
  const who = publicUser(user);

  if (p === '/api/connectors' && m === 'GET') { if (user.role !== 'admin') return fail(403, 'Admin only'); return json(200, { portals: CONN.status() }); }
  if (p.startsWith('/api/connectors/') && p.endsWith('/session') && m === 'POST') {
    if (user.role !== 'admin') return fail(403, 'Admin only');
    const r = CONN.setSession(p.slice(16, -8), body || {}); if (r.code !== 200) return fail(r.code, r.error);
    log('Portal sign-in ' + ((body || {}).clear ? 'removed' : 'saved') + ' for ' + p.slice(16, -8) + ' by ' + user.username); return json(200, { ok: true });
  }
  if (p.startsWith('/api/connectors/') && p.endsWith('/run') && m === 'POST') {
    if (user.role !== 'admin') return fail(403, 'Admin only');
    CONN.run(p.slice(16, -4)).then(o => json(200, o), e => fail(502, String(e.message || e)));
    return;
  }

  /* ---- ZATCA e-invoicing (Phase 2). Mode is OFF until an administrator finishes onboarding. ---- */
  if (p === '/api/zatca' && m === 'GET') {
    if (user.role === 'technician') return fail(403, 'Not allowed');
    const st = ZAT.status(); if (user.role !== 'admin') return json(200, { mode: st.mode });
    return json(200, Object.assign({}, st, { checks: ZAT.checks(), docs: ZAT.list() }));
  }
  if (p.startsWith('/api/zatca/') && user.role !== 'technician') {
    const sub = p.slice(11), b = body || {}, asAdmin = () => user.role === 'admin';
    const wrap = pr => { pr.then(r => json(200, r == null ? { ok: true } : r), e => fail(400, String(e.message || e))); };
    if (sub === 'issue' && m === 'POST') { if (ZAT.status().mode !== 'on') return fail(409, 'ZATCA mode is off'); if (!b.doc || typeof b.xml !== 'string' || b.xml.length > 1500000) return fail(400, 'Bad invoice'); log('ZATCA issue', b.doc, 'by', user.username); return wrap(ZAT.issue(String(b.doc), b.xml, String(b.kind || 'invoice')).then(d => ({ doc: d.doc, icv: d.icv, uuid: d.uuid, hash: d.hash, status: d.status, qr: d.qr, messages: d.messages || null }))); }
    if (sub.startsWith('doc/') && m === 'GET') { const d = ZAT.docStatus(decodeURIComponent(sub.slice(4))); return d ? json(200, d) : fail(404, 'No ZATCA record'); }
    if (sub.startsWith('xml/') && m === 'GET') { const x = ZAT.docXml(decodeURIComponent(sub.slice(4))); if (!x) return fail(404, 'No ZATCA record'); res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' }); return res.end('<?xml version="1.0" encoding="UTF-8"?>\n' + x); }
    if (!asAdmin()) return fail(403, 'Admin only');
    if (m !== 'POST') return fail(405, 'Use POST');
    if (sub === 'env') return wrap(Promise.resolve().then(() => { ZAT.setEnv(String(b.env)); log('ZATCA environment', b.env, 'by', user.username); }));
    if (sub === 'csr') return wrap(Promise.resolve().then(() => ({ csr: ZAT.csr(b) })));
    if (sub === 'compliance') return wrap(ZAT.onboardCompliance(b.otp).then(r => { log('ZATCA compliance certificate requested by', user.username); return r; }));
    if (sub === 'check') return wrap(ZAT.complianceCheck(String(b.xml || ''), String(b.kind || 'sample')));
    if (sub === 'production') return wrap(ZAT.onboardProduction().then(r => { log('ZATCA production certificate received, by', user.username); return r; }));
    if (sub === 'mode') return wrap(Promise.resolve().then(() => { ZAT.setMode(String(b.mode)); log('ZATCA mode set to', b.mode, 'by', user.username); }));
    return fail(404, 'Unknown ZATCA action');
  }

  /* ---- live location: technician phones report where they are; the office reads it ---- */
  if (p === '/api/track' && m === 'POST') {
    if (!user.techId) return fail(403, 'Only a technician account reports a position.');
    const b = body || {}, lat = +b.lat, lng = +b.lng;
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) || (!lat && !lng)) return fail(400, 'Bad position');
    const now = Date.now(), at = Math.abs((+b.at || now) - now) < 600000 ? +b.at || now : now;
    const prev = LIVEPOS.get(user.id);
    if (prev && at - prev.at < 3000) return json(200, { ok: true });
    const pt = { uid: user.id, tid: user.techId, name: user.name, lat, lng, acc: Math.round(+b.acc || 0), spd: b.spd == null ? null : Math.round((+b.spd || 0) * 3.6), hdg: b.hdg == null ? null : Math.round(+b.hdg || 0), bat: b.bat == null ? null : Math.round(+b.bat), job: b.job ? String(b.job).slice(0, 20) : '', at, src: b.src === 'app' ? 'app' : 'web' };
    LIVEPOS.set(user.id, pt); trackWrite(pt);
    return json(200, { ok: true });
  }
  /* alerts for one technician, read by the Android app's duty service to show phone notifications */
  if (p === '/api/alerts' && m === 'GET') {
    if (!user.techId) return json(200, { list: [] });
    const after = +url.searchParams.get('after') || 0, out = [];
    for (const [pp, it] of items) { if (!pp.startsWith('notifs' + SEP) || it.t !== 'row') continue; const d = it.d; if (d && d.tid === user.techId && +d.at > after && !d.read) out.push({ id: pp.split(SEP)[2], text: String(d.text || ''), kind: d.kind || '', job: d.job || '', at: +d.at }); }
    out.sort((a, b) => a.at - b.at);
    return json(200, { list: out.slice(-20) });
  }
  if (p === '/api/live' && m === 'GET') {
    if (user.role === 'technician') return fail(403, 'Office only');
    return json(200, { now: Date.now(), list: [...LIVEPOS.values()] });
  }
  if (p === '/api/track/history' && m === 'GET') {
    if (user.role === 'technician') return fail(403, 'Office only');
    const tid = String(url.searchParams.get('tid') || ''), day = String(url.searchParams.get('day') || new Date().toISOString().slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^[\w-]{1,20}$/.test(tid)) return fail(400, 'Bad request');
    const f = path.join(TRACKS, day + '.jsonl'); let pts = [];
    try { pts = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(x => x.tid === tid); } catch (e) {}
    return json(200, { tid, day, points: pts.map(x => [x.at, x.lat, x.lng, x.spd, x.acc]) });
  }

  if (p === '/api/audit' && m === 'GET') {
    if (user.role !== 'admin') return fail(403, 'Admin only');
    const month = String(url.searchParams.get('month') || new Date().toISOString().slice(0, 7)), lim = Math.min(500, +url.searchParams.get('limit') || 100);
    const q = String(url.searchParams.get('q') || '').toLowerCase();
    if (!/^\d{4}-\d{2}$/.test(month)) return fail(400, 'Bad month');
    let lines = []; try { lines = fs.readFileSync(path.join(AUDIT, month + '.jsonl'), 'utf8').split('\n').filter(Boolean); } catch (e) {}
    let out = lines.map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
    if (q) out = out.filter(x => (x.by + ' ' + x.doc + ' ' + x.id + ' ' + JSON.stringify(x.f)).toLowerCase().includes(q));
    return json(200, { list: out.slice(-lim).reverse() });
  }
  if (p === '/api/push/key' && m === 'GET') return json(200, { key: VAPID.pub });
  if (p === '/api/push/subscribe' && m === 'POST') {
    const sub = (body || {}).sub;
    if (!sub || typeof sub.endpoint !== 'string' || !sub.keys || !sub.keys.p256dh || !sub.keys.auth || !/^https:\/\//.test(sub.endpoint)) return fail(400, 'Bad subscription');
    const list = (SUBS[user.id] || []).filter(x => x.endpoint !== sub.endpoint);
    list.push({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, at: Date.now() });
    SUBS[user.id] = list.slice(-5); saveSubs(); return json(200, { ok: true });
  }
  if (p === '/api/push/test' && m === 'POST') { pushTo([user.id], { title: 'ServicePro', body: 'Phone alerts are on.', url: '/' }).then(() => json(200, { ok: true })); return; }

  if (p === '/api/me') return json(200, { user: who, rev });
  if (p === '/api/state' && m === 'GET') return json(200, fullState(user));

  if (p === '/api/changes' && m === 'GET') {
    const since = +url.searchParams.get('since') || 0;
    if (since < rev && (!changes.length || changes[0].rev > since + 1)) return json(200, Object.assign({ full: true }, fullState(user)));
    return json(200, { rev, changes: changes.filter(c => c.rev > since && canRead(user, c.doc, c.id)).map(c => { const o = Object.assign({}, c); delete o.c; delete o.at; return o; }) });
  }

  if (p === '/api/push' && m === 'POST') {
    const b = body || {}, list = Array.isArray(b.changes) ? b.changes : [];
    const conflicts = [], denied = [];
    let n = 0;
    for (const c of list) {
      if (!c || typeof c.doc !== 'string' || typeof c.key !== 'string') continue;
      if (!canWrite(user, c.doc)) { if (!denied.includes(c.doc)) denied.push(c.doc); continue; }
      const entry = { op: c.op, doc: c.doc, key: c.key, c: b.client };
      if (c.op === 'row' || c.op === 'del') {
        if (c.id == null) continue; entry.id = String(c.id);
        const ex = items.get(P(c.doc, c.key, entry.id));
        if (c.op === 'row' && c.isNew && ex) { if (same(ex.d, c.set)) continue; conflicts.push([c.doc, c.key, entry.id]); continue; }
        if (c.op === 'del' && !ex) continue;
        const why = ruleBreak(user, c, ex); if (why) { log('Refused', user.username, c.op, c.doc, entry.id, why); conflicts.push([c.doc, c.key, entry.id]); continue; }
        if (c.op === 'row') { entry.set = c.set || {}; entry.unset = c.unset || []; if (c.doc === 'USERS') stripPassword(entry.set, entry.id); }
      } else if (c.op === 'val') { entry.v = c.v; entry.max = !!c.max; }
      else continue;
      if (c.doc === 'USERS' && c.op === 'del' && entry.id === user.id) continue;
      const before = (entry.op === 'row' && items.get(P(entry.doc, entry.key, entry.id))) ? Object.assign({}, items.get(P(entry.doc, entry.key, entry.id)).d) : null;
      rev++; entry.rev = rev; applyChange(entry); record(entry); n++; auditWrite(user, entry, before); pushForChange(Object.assign({ isNew: c.isNew }, c));
    }
    if (sinceSnap > 3000) snapshot();
    if (n) announce();
    return json(200, { rev, applied: n, conflicts, denied });
  }

  /* document files: raw bytes in, the same bytes out, office users only */
  const fileLog = (what, id, name) => { try { fs.appendFileSync(path.join(AUDIT, new Date().toISOString().slice(0, 7) + '.jsonl'), JSON.stringify({ at: Date.now(), by: user.username, role: user.role, op: what, doc: 'files', key: '', id, f: { name: [null, String(name).slice(0, 80)] } }) + '\n'); } catch (e) {} };
  if (p === '/api/files' && m === 'POST') {
    if (user.role === 'technician') return fail(403, 'Not allowed');
    if (!Buffer.isBuffer(body) || !body.length) return fail(400, 'Send the file');
    const id = crypto.randomBytes(12).toString('hex');
    const meta = { name: String(url.searchParams.get('name') || 'file').slice(0, 200), type: String(url.searchParams.get('type') || 'application/octet-stream').slice(0, 100), size: body.length, by: user.username, at: Date.now() };
    fs.writeFileSync(path.join(FILES, id), body); fs.writeFileSync(path.join(FILES, id + '.json'), JSON.stringify(meta));
    fileLog('upload', id, meta.name);
    return json(200, { id, size: body.length });
  }
  if (p.startsWith('/api/files/')) {
    if (user.role === 'technician') return fail(403, 'Not allowed');
    const seg = p.slice(11).split('/'), id = seg[0];
    if (!/^[a-f0-9]{24}$/.test(id)) return fail(400, 'Bad name');
    const f = path.join(FILES, id), mf = f + '.json';
    if (!fs.existsSync(f)) return fail(404, 'Not found');
    let meta = {}; try { meta = JSON.parse(fs.readFileSync(mf, 'utf8')); } catch (e) {}
    if (m === 'POST' && seg[1] === 'delete') { fs.rmSync(f, { force: true }); fs.rmSync(mf, { force: true }); fileLog('delete', id, meta.name || ''); return json(200, { ok: true }); }
    if (m === 'GET') {
      const safe = String(meta.name || 'file').replace(/[^A-Za-z0-9._ -]/g, '_');
      const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(meta.type || '');
      res.writeHead(200, { 'Content-Type': inline ? meta.type : 'application/octet-stream', 'Content-Disposition': (inline ? 'inline' : 'attachment') + '; filename="' + safe + '"', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'private, no-store' });
      return fs.createReadStream(f).pipe(res);
    }
  }

  if (p.startsWith('/api/blob/')) {
    const h = p.slice(10);
    if (!/^[a-z0-9_-]{6,80}$/i.test(h)) return fail(400, 'Bad name');
    const f = path.join(BLOBS, h);
    if (m === 'PUT') { if (typeof body !== 'string' || !body.startsWith('data:')) return fail(400, 'Send a data URL'); if (!fs.existsSync(f)) fs.writeFileSync(f, body); return json(200, { ok: true }); }
    if (m === 'GET') { if (!fs.existsSync(f)) return fail(404, 'Not found'); res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'private, max-age=31536000, immutable' }); return res.end(fs.readFileSync(f)); }
    if (m === 'HEAD') { res.writeHead(fs.existsSync(f) ? 200 : 404); return res.end(); }
  }

  if (p === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\nevent: rev\ndata: ' + rev + '\n\n');
    clients.add(res);
    const ka = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => { clearInterval(ka); clients.delete(res); });
    return;
  }

  if (p === '/api/password' && m === 'POST') {
    const b = body || {};
    if (!checkPassword(user.id, b.current || '')) return fail(400, 'Current password is wrong');
    if (String(b.password || '').length < 8) return fail(400, 'Use at least 8 characters');
    setPassword(user.id, b.password); log('Password changed by', user.username); return json(200, { ok: true, token: makeToken(user) });
  }
  if (p === '/api/users/password' && m === 'POST') {
    if (user.role !== 'admin') return fail(403, 'Only an admin can do this.');
    const b = body || {};
    if (!userById(b.id)) return fail(404, 'No such user');
    if (String(b.password || '').length < 8) return fail(400, 'Use at least 8 characters');
    setPassword(b.id, b.password); log('Password reset for', b.id, 'by', user.username); return json(200, { ok: true });
  }
  if (p === '/api/export' && m === 'GET') {
    if (user.role !== 'admin') return fail(403, 'Only an admin can do this.');
    return json(200, fullState(null));
  }
  return fail(404, 'Not found');
}

/* ---------- static files: the web app and the installable-app files ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.css': 'text/css' };
const STATIC = { '/': 'index.html', '/index.html': 'index.html', '/manifest.webmanifest': 'server/pwa/manifest.webmanifest', '/sw.js': 'server/pwa/sw.js' };
function serveStatic(req, res, p) {
  let rel = STATIC[p];
  if (!rel && p.startsWith('/icons/') && /^\/icons\/[a-z0-9._-]+$/i.test(p)) rel = 'server/pwa' + p;
  if (!rel) { res.writeHead(404); return res.end('Not found'); }
  const f = path.join(WEB, rel);
  fs.readFile(f, (e, buf) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(f);
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': p === '/sw.js' || p === '/' || p === '/index.html' ? 'no-cache' : 'public, max-age=86400', 'Service-Worker-Allowed': '/' });
    res.end(buf);
  });
}

/* ---------- the web server ---------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (process.env.CORS_ORIGIN) res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN);
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  if (process.env.HTTPS === '1' || req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, HEAD, OPTIONS');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
  if (req.method === 'GET' || req.method === 'HEAD' || url.pathname === '/api/events') { try { return route(req, res, url, null); } catch (e) { log('error', e); res.writeHead(500, { 'Content-Type': 'application/json' }); return res.end('{"error":"Server error"}'); } }
  let size = 0; const parts = [];
  const rawFile = url.pathname === '/api/files' && req.method === 'POST';
  const limit = rawFile ? MAX_FILE : url.pathname.startsWith('/api/blob/') || url.pathname === '/api/push' ? MAX_BODY : 2 * 1024 * 1024;
  req.on('data', d => { size += d.length; if (size > limit) { res.writeHead(413); res.end(); req.destroy(); } else parts.push(d); });
  req.on('end', () => {
    if (rawFile) { try { route(req, res, url, Buffer.concat(parts)); } catch (e) { log('error', e); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"Server error"}'); } return; }
    let body = Buffer.concat(parts).toString('utf8');
    if (url.pathname.startsWith('/api/blob/')) { /* a data URL, as text */ } else { try { body = body ? JSON.parse(body) : {}; } catch (e) { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end('{"error":"Bad request"}'); } }
    try { route(req, res, url, body); } catch (e) { log('error', e); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"Server error"}'); }
  });
});

load();
seedUsers();
function applyList(list) {
  let n = 0;
  for (const c of list) { const e = { op: c.op, doc: c.doc, key: c.key, c: 'server' }; if (c.id != null) e.id = String(c.id); if (c.op === 'row') { e.set = c.set || {}; e.unset = []; } else { e.v = c.v; e.max = !!c.max; } rev++; e.rev = rev; applyChange(e); record(e); n++; auditWrite({ username: 'portal-link', role: 'system' }, e, null); }
  if (n) announce();
}
const ZAT = require('./zatca')({ DATA, log });
const CONN = require('./connectors')({ DATA, log, items, P, apply: applyList });
server.listen(PORT, HOST, () => log('ServicePro server on http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT + '  data: ' + DATA + '  revision ' + rev));
setInterval(() => { if (sinceSnap > 0) snapshot(); }, 10 * 60 * 1000).unref();
/* a copy of the records, accounts and settings every day (the last 14 days are kept) in <data>/backups; photos are in <data>/blobs, copy the whole data folder as well */
function dailyBackup() {
  try {
    const day = new Date().toISOString().slice(0, 10), dir = path.join(DATA, 'backups', day);
    if (fs.existsSync(dir)) return;
    snapshot(); fs.mkdirSync(dir, { recursive: true });
    for (const f of ['state.json', 'auth.json', 'connectors.json', 'connectors-session.json', 'zatca.json', 'zatca-key.pem', 'zatca-chain.json', 'zatca-docs.jsonl', 'secret.key']) { const src = path.join(DATA, f); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, f)); }
    const all = fs.readdirSync(path.join(DATA, 'backups')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - 14))) fs.rmSync(path.join(DATA, 'backups', old), { recursive: true, force: true });
    log('Daily backup saved: backups/' + day);
  } catch (e) { log('Backup failed', e.message); }
}
dailyBackup(); setInterval(dailyBackup, 6 * 3600 * 1000).unref();
process.on('uncaughtException', e => log('Unexpected error (kept running):', e && e.stack || e));
process.on('unhandledRejection', e => log('Unexpected error (kept running):', e && e.stack || e));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { snapshot(); } catch (e) {} process.exit(0); });
