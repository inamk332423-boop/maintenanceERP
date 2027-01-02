'use strict';
/*
 * Client portal links.
 * Takes maintenance requests and purchase orders from client portals (PACC, Zycus, others) and creates a job sheet
 * for each new one. Three ways in, use whichever the client allows:
 *   1. Inbound  - the client system, an email forwarder (Power Automate, Zapier, Make) or a script posts each request to
 *                 POST /api/inbound/<portal>   with header  X-Portal-Key: <the portal's key>
 *   2. Reader   - the server signs in to the portal's web address by itself every few minutes and reads the list
 *   3. Manual   - POST /api/connectors/<portal>/run (admin) runs the reader once now
 * Settings live in <data folder>/connectors.json (created on first start; keep it private, it can hold a portal password).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = function start(api) {
  const { DATA, log, items, P, nextRev } = api;
  const cfgFile = path.join(DATA, 'connectors.json');
  const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
  const write = (f, o) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o, null, 2)); fs.renameSync(t, f); };
  const key = () => crypto.randomBytes(18).toString('base64url');

  let CFG = read(cfgFile, null);
  if (!CFG) {
    CFG = { portals: [
      { id: 'pacc', name: 'PACC', enabled: true, key: key(), customer: 'PACC', jobType: 'Breakdown',
        reader: { enabled: false, everyMinutes: 5, baseUrl: 'https://pacc-maintenance.loai90.chatgpt.site',
          login: { url: '', method: 'POST', as: 'json', userField: 'username', passField: 'password', username: '', password: '', tokenPath: '' },
          list: { url: '', method: 'GET', itemsPath: '' }, map: {} } },
      { id: 'zycus', name: 'Zycus', enabled: true, key: key(), customer: 'Zycus client', jobType: 'Breakdown',
        reader: { enabled: false, everyMinutes: 10, baseUrl: 'https://dewdrops.zycus.com',
          login: { url: '', method: 'POST', as: 'json', userField: 'username', passField: 'password', username: '', password: '', tokenPath: '' },
          list: { url: '', method: 'GET', itemsPath: '' }, map: {} } }] };
    write(cfgFile, CFG);
  }
  const SEEN = api.seen;   /* requests that already became a job sheet, saved by the server with the records */
  const sessFile = path.join(DATA, 'connectors-session.json');
  const SESS = read(sessFile, {});   /* a sign-in an administrator did by hand in the portal: { id: { cookie, token, at } } */
  const saveSess = () => { try { write(sessFile, SESS); try { fs.chmodSync(sessFile, 0o600); } catch (e) {} } catch (e) {} };
  const STATUS = {};
  const state = id => STATUS[id] || (STATUS[id] = { lastRun: 0, lastOk: 0, fails: 0, created: 0, error: '', last: '' });

  /* ---- reading a request, whatever the portal calls its fields ---- */
  const getPath = (o, pth) => String(pth || '').split('.').filter(Boolean).reduce((a, k) => (a == null ? a : a[k]), o);
  const flat = o => { const out = {}; (function w(x, pre) { if (x && typeof x === 'object' && !Array.isArray(x)) for (const k of Object.keys(x)) w(x[k], pre ? pre + '.' + k : k); else out[pre] = x; })(o, ''); return out; };
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const ALIAS = {
    ref: ['ref', 'reference', 'referenceno', 'requestid', 'requestno', 'requestnumber', 'ticket', 'ticketid', 'ticketno', 'ticketnumber', 'case', 'caseid', 'caseno', 'incident', 'incidentno', 'srno', 'sr', 'requestref', 'complaintno', 'complaintid', 'workorder', 'wo', 'ponumber', 'pono', 'po', 'ordernumber', 'documentnumber', 'id', 'number', 'messageid'],
    title: ['title', 'subject', 'summary', 'issue', 'problem', 'category', 'servicename', 'name'],
    desc: ['description', 'details', 'detail', 'complaint', 'notes', 'body', 'message', 'text', 'comment', 'remarks'],
    site: ['site', 'location', 'branch', 'building', 'address', 'unit', 'store', 'facility', 'area'],
    pri: ['priority', 'urgency', 'severity', 'pri'],
    date: ['date', 'createdat', 'createdon', 'created', 'creationdate', 'requestdate', 'orderdate', 'podate', 'submitted'],
    who: ['requester', 'requestedby', 'contact', 'contactname', 'reportedby', 'from', 'sender', 'raisedby'],
    phone: ['phone', 'mobile', 'contactphone', 'tel', 'telephone'],
    amount: ['amount', 'total', 'ordertotal', 'totalamount', 'value']
  };
  function pick(raw, portal, field) {
    const m = portal.reader && portal.reader.map && portal.reader.map[field];
    if (m) { const v = getPath(raw, m); return v == null ? '' : String(v); }
    const f = flat(raw), byNorm = {};
    for (const k of Object.keys(f)) { const last = norm(k.split('.').pop()); if (!(last in byNorm) && f[k] != null && f[k] !== '' && typeof f[k] !== 'object') byNorm[last] = f[k]; }
    for (const a of ALIAS[field]) if (a in byNorm) return String(byNorm[a]);
    return '';
  }
  function normalise(raw, portal) {
    if (!raw || typeof raw !== 'object') return null;
    let ref = pick(raw, portal, 'ref').trim();
    const title0 = pick(raw, portal, 'title').trim(), desc = pick(raw, portal, 'desc').trim();
    if (!ref) { if (!title0 && !desc) return null; ref = 'H' + crypto.createHash('sha1').update(JSON.stringify([title0, desc, pick(raw, portal, 'date')])).digest('hex').slice(0, 10); }
    const p = pick(raw, portal, 'pri').toLowerCase();
    const pri = /urgent|critical|emergency|p1|1/.test(p) && !/low/.test(p) ? 'urgent' : /high|major|p2|2/.test(p) ? 'high' : 'normal';
    const d = pick(raw, portal, 'date'), dt = d && !isNaN(Date.parse(d)) ? new Date(d) : null;
    return { ref, title: title0 || (desc ? desc.slice(0, 80) : 'Request ' + ref), desc, site: pick(raw, portal, 'site'), pri, who: pick(raw, portal, 'who'), phone: pick(raw, portal, 'phone'), amount: pick(raw, portal, 'amount'), date: dt };
  }

  /* ---- making the job sheet (same shape the app uses) ---- */
  const row = (doc, k, id) => items.get(P(doc, k, id));
  const listIds = doc => { const out = []; for (const [p, it] of items) { const [d, k, id] = p.split('\u0001'); if (d === doc && k === '' && it.t === 'row') out.push([id, it.d]); } return out; };
  const isoDay = d => d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  function ensureCustomer(portal) {
    const name = portal.customer || portal.name, low = name.toLowerCase();
    const found = listIds('customers').find(([, d]) => String(d.name || '').toLowerCase() === low);
    if (found) return found[0];
    let n = 100; for (const [id] of listIds('customers')) { const m = /^C-(\d+)$/.exec(id); if (m) n = Math.max(n, +m[1]); }
    const id = 'C-' + (n + 1);
    api.apply([{ op: 'row', doc: 'customers', key: '', id, set: { id, name, contact: '', phone: '', type: 'B2B' } }]);
    return id;
  }
  /* the branch a request is about, by BE# (BE-1004, BE 1004, or just 1004 in the site box). Never a guess: none, several or a closed station leaves it for the office. */
  function beCodes(txt) { const o = new Set(); String(txt || '').replace(/\bBE[\s#:.\-_]*0*(\d{3,5})\b/gi, (m, n) => o.add(n)); String(txt || '').replace(/\bPF[\s#:.\-_]*0*(\d{1,3})\b/gi, (m, n) => o.add('PF-' + n)); return [...o]; }
  function findBranch(custId, r) {
    let codes = beCodes(r.site); if (!codes.length) { const m = /^\s*0*(\d{3,5})\s*$/.exec(r.site || ''); if (m) codes = [m[1]]; }
    if (!codes.length) codes = beCodes([r.title, r.desc].join(' '));
    if (!codes.length) return { need: '' };
    if (codes.length > 1) return { need: 'several', codes };
    const code = codes[0], c = row('customers', '', custId), pool = (c && Array.isArray(c.d.branches) ? c.d.branches : []).concat(listIds('STATIONS').filter(([, d]) => d.cust === custId).map(([, d]) => d));
    const hit = pool.filter(b => String(b.be || '') === 'BE-' + code || (!b.be && String(b.num || '') === code));
    const open = hit.filter(b => !b.closed);
    if (open.length === 1) return { branch: open[0].id, be: /^PF-/.test(code) ? code : 'BE-' + code };
    return { need: open.length > 1 ? 'several' : hit.length ? 'closed' : 'none', codes };
  }
  function nextJobNo() {
    const v = row('nums', 'woN'); let n = v && typeof v.d === 'number' ? v.d : 0;
    for (const [id] of listIds('tickets')) { const m = /^JS(\d+)$/.exec(id); if (m) n = Math.max(n, +m[1] + 1); }
    n = Math.max(n, 1);
    api.apply([{ op: 'val', doc: 'nums', key: 'woN', v: n + 1, max: true }]);
    return n;
  }
  function createJob(portal, r) {
    const sk = portal.id + '|' + r.ref;
    if (SEEN[sk]) return null;
    const cust = ensureCustomer(portal), n = nextJobNo(), id = 'JS' + ('000' + n).slice(-3), when = r.date || new Date();
    const title = (r.title + (r.site ? ' - ' + r.site : '')).slice(0, 140), bm = findBranch(cust, r);
    const t = {
      id, title, cust, asset: null, pri: r.pri, type: portal.jobType || 'Breakdown', status: 'new', tech: null, start: null,
      date: isoDay(new Date()), dur: 2, slaAt: Date.now() + (r.pri === 'urgent' ? 4 : r.pri === 'high' ? 8 : 24) * 3600000,
      parts: [], photos: {}, local: null,
      events: [{ at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), k: 'Created from ' + portal.name + ' request ' + r.ref, v: '' }].concat(bm.branch ? [{ at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), k: 'Branch ' + bm.be + ' linked from the request', v: '' }] : []),
      branch: bm.branch || '', branchBy: bm.branch ? 'BE#' : '', branchNeed: bm.need || '', portal: portal.name, portalRef: r.ref, portalAt: when.getTime(), portalNote: [r.desc, r.who && ('Requested by ' + r.who), r.phone && ('Phone ' + r.phone), r.site && ('Site ' + r.site), r.amount && ('Amount ' + r.amount)].filter(Boolean).join('\n')
    };
    api.apply([{ op: 'row', doc: 'tickets', key: '', id, set: t, isNew: true }]);
    SEEN[sk] = { job: id, at: Date.now() }; api.saveSeen();
    log('Portal ' + portal.name + ': request ' + r.ref + ' became job sheet ' + id);
    return id;
  }
  function ingest(portal, list) {
    const out = { created: [], skipped: 0, ignored: 0 };
    for (const raw of list) { const r = normalise(raw, portal); if (!r) { out.ignored++; continue; } const id = createJob(portal, r); if (id) out.created.push({ ref: r.ref, job: id }); else out.skipped++; }
    const s = state(portal.id); s.created += out.created.length; if (out.created.length) s.last = new Date().toISOString();
    return out;
  }

  /* ---- the reader: signs in and reads the list ---- */
  const jars = {};
  for (const id of Object.keys(SESS)) { jars[id] = {}; String(SESS[id].cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) jars[id][c.slice(0, i).trim()] = c.slice(i + 1).trim(); }); }
  for (const p of CFG.portals) if (SESS[p.id] && SESS[p.id].token && p.reader) p.reader.token = SESS[p.id].token;
  const keepSess = id => { if (SESS[id]) { SESS[id].cookie = jarHeader(id); saveSess(); } };
  const canLogin = p => { const l = p.reader.login || {}; return !!(l.url && (process.env[p.id.toUpperCase() + '_USER'] || l.username) && (process.env[p.id.toUpperCase() + '_PASS'] || l.password)); };
  const jarHeader = id => Object.entries(jars[id] || {}).map(([k, v]) => k + '=' + v).join('; ');
  function eatCookies(id, res) {
    const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    jars[id] = jars[id] || {}; for (const c of sc) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (i > 0) jars[id][kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }
  }
  const absUrl = (base, u) => /^https?:\/\//i.test(u) ? u : base.replace(/\/+$/, '') + '/' + String(u).replace(/^\/+/, '');
  async function http(portal, step, extra) {
    const rd = portal.reader, h = Object.assign({ Accept: 'application/json', 'User-Agent': 'ServicePro-connector' }, extra || {});
    const ck = jarHeader(portal.id); if (ck) h.Cookie = ck;
    if (rd.token) h.Authorization = 'Bearer ' + rd.token;
    const res = await fetch(absUrl(rd.baseUrl, step.url), { method: step.method || 'GET', headers: h, body: step.body, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    eatCookies(portal.id, res); return res;
  }
  async function signIn(portal) {
    const rd = portal.reader, l = rd.login; if (!l.url) return;
    const user = process.env[portal.id.toUpperCase() + '_USER'] || l.username, pass = process.env[portal.id.toUpperCase() + '_PASS'] || l.password;
    if (!user || !pass) throw new Error('No username or password set for ' + portal.name);
    const data = { [l.userField || 'username']: user, [l.passField || 'password']: pass };
    const json = l.as !== 'form';
    const res = await http(portal, { url: l.url, method: l.method || 'POST', body: json ? JSON.stringify(data) : new URLSearchParams(data).toString() }, { 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded' });
    const txt = await res.text();
    if (res.status >= 400) throw new Error('Sign-in refused (' + res.status + ')');
    if (/captcha|one-time|otp|verification code|two-factor|2fa/i.test(txt.slice(0, 4000)) && res.status !== 302) throw new Error('The portal asks for a code or captcha. Automatic reading cannot sign in.');
    if (l.tokenPath) { try { rd.token = getPath(JSON.parse(txt), l.tokenPath) || ''; } catch (e) {} }
  }
  async function readOnce(portal) {
    const rd = portal.reader; if (!rd.list.url) throw new Error('The list address of ' + portal.name + ' is not set yet');
    let res = await http(portal, rd.list);
    const ended = () => { state(portal.id).needLogin = true; return new Error('The portal sign-in has ended. Open the portal, sign in again and save the new sign-in here.'); };
    if (res.status === 401 || res.status === 403 || res.status === 302) { if (!canLogin(portal)) throw ended(); jars[portal.id] = {}; rd.token = ''; await signIn(portal); res = await http(portal, rd.list); }
    if (res.status >= 400) throw new Error('The portal answered ' + res.status);
    let j; try { j = await res.json(); } catch (e) { if (SESS[portal.id] && !canLogin(portal)) throw ended(); throw new Error('The portal did not answer with data (maybe it needs a sign-in code)'); }
    state(portal.id).needLogin = false;
    const arr = rd.list.itemsPath ? getPath(j, rd.list.itemsPath) : j;
    const firstList = (x, d) => { if (Array.isArray(x)) return x; if (!x || typeof x !== 'object' || d > 3) return null; for (const k of Object.keys(x)) { const r = firstList(x[k], d + 1); if (r && r.length && typeof r[0] === 'object') return r; } return null; };
    return firstList(arr, 0) || [];
  }
  const running = {};
  async function run(portal) {
    if (running[portal.id]) return { busy: true };
    running[portal.id] = 1; const s = state(portal.id); s.lastRun = Date.now();
    try { if (!portal.reader.token && !Object.keys(jars[portal.id] || {}).length) { if (!canLogin(portal)) { state(portal.id).needLogin = true; throw new Error('No sign-in saved yet. Open the portal, sign in and save the sign-in here.'); } await signIn(portal); } const list = await readOnce(portal); const out = ingest(portal, list); s.lastOk = Date.now(); s.fails = 0; s.error = ''; out.read = list.length; keepSess(portal.id); return out; }
    catch (e) { s.fails++; s.error = String(e.message || e); log('Portal ' + portal.name + ' reader: ' + s.error); throw e; }
    finally { running[portal.id] = 0; }
  }
  const timers = {};
  function schedule() {
    for (const p of CFG.portals) {
      clearInterval(timers[p.id]);
      if (p.enabled && p.reader && p.reader.enabled && p.reader.list && p.reader.list.url)
        timers[p.id] = setInterval(() => run(p).catch(() => {}), Math.max(1, +p.reader.everyMinutes || 5) * 60000), timers[p.id].unref();
    }
  }
  schedule();
  log('Client portals: ' + CFG.portals.map(p => p.name + (p.reader && p.reader.enabled ? ' (reader on)' : '')).join(', ') + '  settings: ' + cfgFile);

  /* ---- what the server calls ---- */
  return {
    status: () => CFG.portals.map(p => { const mine = Object.entries(SEEN).filter(([k]) => k.startsWith(p.id + '|')); const st = state(p.id); if (!st.created) st.created = mine.length; if (!st.lastOk && mine.length) st.lastOk = Math.max(...mine.map(([, v]) => v.at)); return Object.assign({ id: p.id, name: p.name, enabled: p.enabled, customer: p.customer || p.name, jobType: p.jobType || 'Breakdown', readerOn: !!(p.reader && p.reader.enabled), inboundPath: '/api/inbound/' + p.id, key: p.key, hasSession: !!SESS[p.id], sessionAt: SESS[p.id] ? SESS[p.id].at : 0, loginUrl: p.reader && p.reader.baseUrl || '', listUrl: p.reader && p.reader.list && p.reader.list.url ? p.reader.baseUrl + p.reader.list.url : '' }, st); }),
    setSession: (id, b) => {
      const p = CFG.portals.find(x => x.id === id); if (!p) return { code: 404, error: 'Unknown portal' };
      if (b && b.clear) { delete SESS[id]; jars[id] = {}; p.reader.token = ''; saveSess(); state(id).needLogin = false; return { code: 200 }; }
      const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim().replace(/^cookie:\s*/i, '');
      const cookie = clean(b && b.cookie).slice(0, 8000); let token = clean(b && b.token).replace(/^bearer\s+/i, '').slice(0, 4000);
      if (!cookie && !token) return { code: 400, error: 'Paste the cookie or token you copied from the portal.' };
      if (b.listUrl) { let u; try { u = new URL(String(b.listUrl)); } catch (e) { return { code: 400, error: 'The request list address is not a web address.' }; } if (!/^https?:$/.test(u.protocol)) return { code: 400, error: 'The request list address must start with https://' }; p.reader.baseUrl = u.origin; p.reader.list.url = u.pathname + u.search; }
      if (!p.reader.list.url) return { code: 400, error: 'Enter the address that lists the requests.' };
      SESS[id] = { cookie, token, at: Date.now() }; jars[id] = {}; cookie.split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) jars[id][c.slice(0, i).trim()] = c.slice(i + 1).trim(); }); p.reader.token = token;
      p.reader.enabled = true; write(cfgFile, CFG); saveSess(); state(id).needLogin = false; state(id).fails = 0; state(id).error = ''; schedule(); return { code: 200 };
    },
    /* add a client: only ever adds an entry, never changes or removes another one */
    add: b => {
      const name = String(b && b.name || '').replace(/\s+/g, ' ').trim();
      if (name.length < 2 || name.length > 40) return { code: 400, error: 'Enter the client name (2 to 40 characters).' };
      if (CFG.portals.some(x => x.name.toLowerCase() === name.toLowerCase())) return { code: 409, error: 'A client with this name already exists.' };
      const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'client';
      let id = base, n = 2; while (CFG.portals.some(x => x.id === id)) id = base + '-' + n++;
      const customer = String(b.customer || '').replace(/\s+/g, ' ').trim().slice(0, 60) || name;
      let baseUrl = ''; if (b.portalUrl) { try { const u = new URL(String(b.portalUrl)); if (!/^https?:$/.test(u.protocol)) throw 0; baseUrl = u.origin; } catch (e) { return { code: 400, error: 'The portal web address must start with https://' }; } }
      const p = { id, name, enabled: true, key: key(), customer, jobType: b.jobType === 'PM' ? 'PM' : 'Breakdown',
        reader: { enabled: false, everyMinutes: 10, baseUrl, login: { url: '', method: 'POST', as: 'json', userField: 'username', passField: 'password', username: '', password: '', tokenPath: '' }, list: { url: '', method: 'GET', itemsPath: '' }, map: {} } };
      CFG.portals.push(p); write(cfgFile, CFG); schedule(); log('Client portal added: ' + name + ' (' + id + ')');
      return { code: 200, id };
    },
    /* change one client: name, the customer its job sheets go to, job type, pause or resume, or a new key */
    update: (id, b) => {
      const p = CFG.portals.find(x => x.id === id); if (!p) return { code: 404, error: 'Unknown portal' };
      b = b || {};
      if (b.name != null) {
        const name = String(b.name).replace(/\s+/g, ' ').trim();
        if (name.length < 2 || name.length > 40) return { code: 400, error: 'Enter the client name (2 to 40 characters).' };
        if (CFG.portals.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return { code: 409, error: 'A client with this name already exists.' };
        p.name = name;
      }
      if (b.customer != null) { const c = String(b.customer).replace(/\s+/g, ' ').trim().slice(0, 60); if (c) p.customer = c; }
      if (b.jobType != null) p.jobType = b.jobType === 'PM' ? 'PM' : 'Breakdown';
      if (b.enabled != null) p.enabled = !!b.enabled;
      if (b.portalUrl != null && String(b.portalUrl).trim()) { try { const u = new URL(String(b.portalUrl)); if (!/^https?:$/.test(u.protocol)) throw 0; p.reader.baseUrl = u.origin; } catch (e) { return { code: 400, error: 'The portal web address must start with https://' }; } }
      if (b.rotateKey) p.key = key();
      write(cfgFile, CFG); schedule(); log('Client portal changed: ' + p.name + (b.rotateKey ? ' (new key)' : '') + (b.enabled != null ? (p.enabled ? ' (resumed)' : ' (paused)') : ''));
      return { code: 200 };
    },
    portal: id => CFG.portals.find(p => p.id === id),
    reload: () => { CFG = read(cfgFile, CFG); schedule(); },
    inbound: (id, k, body) => {
      const p = CFG.portals.find(x => x.id === id); if (!p || !p.enabled) return { code: 404, error: 'Unknown portal' };
      const a = Buffer.from(String(k || '')), b = Buffer.from(p.key);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { code: 401, error: 'Wrong portal key' };
      const list = Array.isArray(body) ? body : Array.isArray(body && body.requests) ? body.requests : [body];
      const out = ingest(p, list); const s = state(p.id); s.lastOk = Date.now(); return { code: 200, out };
    },
    run: id => { const p = CFG.portals.find(x => x.id === id); return p ? run(p) : Promise.reject(new Error('Unknown portal')); },
    keys: () => CFG.portals.map(p => ({ id: p.id, key: p.key }))
  };
};
