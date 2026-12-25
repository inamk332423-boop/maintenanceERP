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
const MAX_BODY = 80 * 1024 * 1024;
const KEEP_LOG = 20000;
fs.mkdirSync(BLOBS, { recursive: true });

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
const TECH_BLOCK = new Set(['USERS', 'AC', 'CO', 'INT', 'CPO', 'ZREG', 'QT', 'SO', 'pyRuns', 'emps', 'bankTx']);
const LIMITED_BLOCK = new Set(['USERS']);
const READ_BLOCK_TECH = new Set(['AC', 'INT', 'CPO', 'QT', 'SO', 'pyRuns', 'emps', 'bankTx', 'ZREG']);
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
  if (p.startsWith('/api/connectors/') && p.endsWith('/run') && m === 'POST') {
    if (user.role !== 'admin') return fail(403, 'Admin only');
    CONN.run(p.slice(16, -4)).then(o => json(200, o), e => fail(502, String(e.message || e)));
    return;
  }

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
        if (c.op === 'row') { entry.set = c.set || {}; entry.unset = c.unset || []; if (c.doc === 'USERS') stripPassword(entry.set, entry.id); }
      } else if (c.op === 'val') { entry.v = c.v; entry.max = !!c.max; }
      else continue;
      if (c.doc === 'USERS' && c.op === 'del' && entry.id === user.id) continue;
      rev++; entry.rev = rev; applyChange(entry); record(entry); n++;
    }
    if (sinceSnap > 3000) snapshot();
    if (n) announce();
    return json(200, { rev, applied: n, conflicts, denied });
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
  const limit = url.pathname.startsWith('/api/blob/') || url.pathname === '/api/push' ? MAX_BODY : 2 * 1024 * 1024;
  req.on('data', d => { size += d.length; if (size > limit) { res.writeHead(413); res.end(); req.destroy(); } else parts.push(d); });
  req.on('end', () => {
    let body = Buffer.concat(parts).toString('utf8');
    if (url.pathname.startsWith('/api/blob/')) { /* a data URL, as text */ } else { try { body = body ? JSON.parse(body) : {}; } catch (e) { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end('{"error":"Bad request"}'); } }
    try { route(req, res, url, body); } catch (e) { log('error', e); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"Server error"}'); }
  });
});

load();
seedUsers();
function applyList(list) {
  let n = 0;
  for (const c of list) { const e = { op: c.op, doc: c.doc, key: c.key, c: 'server' }; if (c.id != null) e.id = String(c.id); if (c.op === 'row') { e.set = c.set || {}; e.unset = []; } else { e.v = c.v; e.max = !!c.max; } rev++; e.rev = rev; applyChange(e); record(e); n++; }
  if (n) announce();
}
const CONN = require('./connectors')({ DATA, log, items, P, apply: applyList });
server.listen(PORT, HOST, () => log('ServicePro server on http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT + '  data: ' + DATA + '  revision ' + rev));
setInterval(() => { if (sinceSnap > 0) snapshot(); }, 10 * 60 * 1000).unref();
/* a copy of the records, accounts and settings every day (the last 14 days are kept) in <data>/backups; photos are in <data>/blobs, copy the whole data folder as well */
function dailyBackup() {
  try {
    const day = new Date().toISOString().slice(0, 10), dir = path.join(DATA, 'backups', day);
    if (fs.existsSync(dir)) return;
    snapshot(); fs.mkdirSync(dir, { recursive: true });
    for (const f of ['state.json', 'auth.json', 'connectors.json', 'secret.key']) { const src = path.join(DATA, f); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, f)); }
    const all = fs.readdirSync(path.join(DATA, 'backups')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - 14))) fs.rmSync(path.join(DATA, 'backups', old), { recursive: true, force: true });
    log('Daily backup saved: backups/' + day);
  } catch (e) { log('Backup failed', e.message); }
}
dailyBackup(); setInterval(dailyBackup, 6 * 3600 * 1000).unref();
process.on('uncaughtException', e => log('Unexpected error (kept running):', e && e.stack || e));
process.on('unhandledRejection', e => log('Unexpected error (kept running):', e && e.stack || e));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { snapshot(); } catch (e) {} process.exit(0); });
