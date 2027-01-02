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
const U = require('./portal-util');

module.exports = function start(api) {
  const { DATA, log, items, P, nextRev } = api;
  const BOX = U.secretBox(DATA), notifyAdmins = api.notifyAdmins || (() => Promise.resolve([])), putPhoto = api.putPhoto || null, hasPhoto = api.hasPhoto || null;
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
  /* a portal password is never kept in plain text: an older plain one is encrypted here and the plain copy is cleared */
  (function migratePasswords() { let ch = false; for (const p of CFG.portals) { const l = p.reader && p.reader.login; if (l && l.password) { l.passEnc = BOX.enc(l.password); l.password = ''; ch = true; } } if (ch) { write(cfgFile, CFG); try { fs.chmodSync(cfgFile, 0o600); } catch (e) { /* not fatal */ } log('Portal passwords in connectors.json were encrypted'); } })();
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
    cmp: ['cmp', 'cmpno', 'cmpnumber', 'cmpid', 'complaintnumber', 'complaintno', 'complaintid'],
    status: ['status', 'state', 'requeststatus', 'currentstatus', 'stage'],
    category: ['category', 'requesttype', 'servicetype', 'maintenancetype', 'problemtype', 'subcategory', 'type'],
    upd: ['updatedat', 'updatedon', 'modifiedat', 'lastupdated', 'updated'],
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
    const cm = pick(raw, portal, 'cmp').trim(); let ref = cm ? (U.findCmp(raw, [cm]) || (/^\d+$/.test(cm) ? 'CMP-' + cm : cm)) : pick(raw, portal, 'ref').trim();
    if (!/^CMP-/i.test(ref)) { const any = U.findCmp(raw, Object.values(flat(raw)).filter(v => typeof v === 'string' || typeof v === 'number')); if (any) ref = any; }
    const title0 = pick(raw, portal, 'title').trim(), desc = pick(raw, portal, 'desc').trim();
    if (!ref) { if (!title0 && !desc) return null; ref = 'H' + crypto.createHash('sha1').update(JSON.stringify([title0, desc, pick(raw, portal, 'date')])).digest('hex').slice(0, 10); }
    const p = pick(raw, portal, 'pri').toLowerCase();
    const pri = /urgent|critical|emergency|p1|1/.test(p) && !/low/.test(p) ? 'urgent' : /high|major|p2|2/.test(p) ? 'high' : 'normal';
    const d = pick(raw, portal, 'date'), dt = d && !isNaN(Date.parse(d)) ? new Date(d) : null;
    return { ref, title: title0 || (desc ? desc.slice(0, 80) : 'Request ' + ref), desc, site: pick(raw, portal, 'site'), status: pick(raw, portal, 'status').trim(), category: pick(raw, portal, 'category').trim(), updated: pick(raw, portal, 'upd'), photos: U.photoUrls(raw, portal.reader && portal.reader.baseUrl || 'https://x.invalid'), pri, who: pick(raw, portal, 'who'), phone: pick(raw, portal, 'phone'), amount: pick(raw, portal, 'amount'), date: dt };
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
  const priOf = p => { p = String(p || '').toLowerCase(); return /urgent|critical|emergency|p1|^1$/.test(p) && !/low/.test(p) ? 'urgent' : /high|major|p2|^2$/.test(p) ? 'high' : 'normal'; };
  const isOpen = st => !/clos|complet|resolv|cancel|reject|done|solved|finish/i.test(String(st || ''));
  const hhmm = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  /* a work order that already exists for this request: by the saved record, or by the request number on a job */
  const existingJob = (portal, ref) => { const sk = portal.id + '|' + ref; if (SEEN[sk] && row('tickets', '', SEEN[sk].job)) return SEEN[sk].job; const f = listIds('tickets').find(([, d]) => d.portal === portal.name && d.portalRef === ref); return f ? f[0] : null; };
  function createJob(portal, r, photos) {
    const sk = portal.id + '|' + r.ref;
    if (existingJob(portal, r.ref)) { if (!SEEN[sk]) { SEEN[sk] = { job: existingJob(portal, r.ref), at: Date.now() }; api.saveSeen(); } return null; }
    if (SEEN[sk] && !row('tickets', '', SEEN[sk].job)) { /* the job was deleted: never make a second one for the same number */ return null; }
    const cust = ensureCustomer(portal), n = nextJobNo(), id = 'JS' + ('000' + n).slice(-3), when = r.date || new Date();
    const title = (r.title + (r.site ? ' - ' + r.site : '')).slice(0, 140), bm = findBranch(cust, r), ev = [{ at: hhmm(), k: 'Created from ' + portal.name + ' request ' + r.ref, v: '' }];
    if (bm.branch) ev.push({ at: hhmm(), k: 'Branch ' + bm.be + ' linked from the request', v: '' });
    const t = {
      id, title, cust, asset: null, pri: r.pri, type: portal.jobType || 'Breakdown', status: 'new', tech: null, start: null,
      date: isoDay(new Date()), dur: 2, slaAt: Date.now() + (r.pri === 'urgent' ? 4 : r.pri === 'high' ? 8 : 24) * 3600000,
      parts: [], photos: photos && photos.length ? { before: null, after: null, xb: photos, xa: [] } : {}, local: null, events: ev,
      branch: bm.branch || '', branchBy: bm.branch ? 'BE#' : '', branchNeed: bm.branch ? '' : (bm.need || 'nocode'),
      portal: portal.name, portalRef: r.ref, portalAt: when.getTime(), portalStatus: r.status || '', portalPri: r.pri, portalCategory: r.category || '', portalPhotos: (r.photos || []).length,
      portalNote: [r.desc, r.category && ('Category ' + r.category), r.who && ('Requested by ' + r.who), r.phone && ('Phone ' + r.phone), r.site && ('Site ' + r.site), r.status && ('Portal status ' + r.status), r.amount && ('Amount ' + r.amount)].filter(Boolean).join('\n')
    };
    api.apply([{ op: 'row', doc: 'tickets', key: '', id, set: t, isNew: true }]);
    SEEN[sk] = { job: id, at: Date.now() }; api.saveSeen();
    log('Portal ' + portal.name + ': request ' + r.ref + ' became job sheet ' + id + (bm.branch ? '' : ' (needs a branch)'));
    return id;
  }
  /* the portal changed the status or the priority of a request that already has a work order: only those portal fields are updated */
  function updateJob(portal, r, id) {
    const t = row('tickets', '', id); if (!t) return false; const d = t.d, set = {}, ev = [];
    if (r.status && r.status !== (d.portalStatus || '')) { set.portalStatus = r.status; ev.push({ at: hhmm(), k: 'Portal status: ' + (d.portalStatus || '-') + ' \u2192 ' + r.status, v: '' }); }
    if (r.pri && r.pri !== (d.portalPri || d.pri) && d.portalPri !== r.pri) { set.portalPri = r.pri; set.pri = r.pri; ev.push({ at: hhmm(), k: 'Priority from the portal: ' + (d.portalPri || d.pri) + ' \u2192 ' + r.pri, v: '' }); }
    if (!ev.length) return false;
    set.events = (Array.isArray(d.events) ? d.events : []).concat(ev);
    api.apply([{ op: 'row', doc: 'tickets', key: '', id, set }]);
    log('Portal ' + portal.name + ': request ' + r.ref + ' updated on ' + id + ' (' + ev.map(e => e.k).join('; ') + ')');
    return true;
  }
  function ingest(portal, list) {
    const out = { created: [], updated: [], skipped: 0, ignored: 0 };
    for (const raw of list) {
      const r = normalise(raw, portal); if (!r) { out.ignored++; continue; }
      const ex = existingJob(portal, r.ref);
      if (ex) { if (updateJob(portal, r, ex)) out.updated.push({ ref: r.ref, job: ex }); else out.skipped++; continue; }
      const id = createJob(portal, r); if (id) out.created.push({ ref: r.ref, job: id }); else out.skipped++;
    }
    const s = state(portal.id); s.created += out.created.length; if (out.created.length) s.last = new Date().toISOString();
    return out;
  }
  /* photos of one request, read with GET from the portal's own address only, saved on the server; the work order gets the saved names */
  async function fetchPhotos(portal, r) {
    const out = [], base = new URL(portal.reader.baseUrl || 'https://x.invalid');
    if (!putPhoto) return out;
    for (const u of (r.photos || []).slice(0, 8)) {
      try {
        const url = new URL(u); if (url.host !== base.host || !/^https?:$/.test(url.protocol)) continue;
        const res = await http(portal, { url: u, method: 'GET' }, { Accept: 'image/*' });
        const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (res.status !== 200 || !/^image\/(jpeg|png|gif|webp)$/.test(type)) continue;
        const buf = Buffer.from(await res.arrayBuffer()); if (!buf.length || buf.length > 8 * 1024 * 1024) continue;
        const data = 'data:' + type + ';base64,' + buf.toString('base64'), h = 'b_' + crypto.createHash('sha1').update(data).digest('hex') + '_' + data.length;
        if (!(hasPhoto && await hasPhoto(h))) await putPhoto(h, data);
        out.push('~' + h);
      } catch (e) { log('Portal ' + portal.name + ': a photo of ' + r.ref + ' could not be read (' + clean(portal, e.message) + ')'); }
    }
    return out;
  }
  /* what would happen to each request in the list, without writing anything */
  function previewRows(portal, list) {
    const cu = listIds('customers').find(([, d]) => String(d.name || '').toLowerCase() === String(portal.customer || portal.name).toLowerCase());
    const rows = [];
    for (const raw of list) {
      const r = normalise(raw, portal); if (!r) continue;
      const ex = existingJob(portal, r.ref), bm = cu ? findBranch(cu[0], r) : { need: 'none' };
      rows.push({ ref: r.ref, title: r.title.slice(0, 120), status: r.status, pri: r.pri, category: r.category, date: r.date ? r.date.toISOString().slice(0, 10) : '', site: r.site, photos: r.photos.length, open: isOpen(r.status), exists: !!ex, branch: bm.branch || '', need: bm.branch ? '' : (bm.need || 'none') });
    }
    return rows;
  }
  async function ingestReader(portal, list, only) {
    const out = { created: [], updated: [], skipped: 0, ignored: 0, closedSkipped: 0 };
    for (const raw of list) {
      const r = normalise(raw, portal); if (!r) { out.ignored++; continue; }
      const ex = existingJob(portal, r.ref);
      if (ex) { if (updateJob(portal, r, ex)) out.updated.push({ ref: r.ref, job: ex }); else out.skipped++; continue; }
      if (!isOpen(r.status)) { out.closedSkipped++; continue; }
      if (only && !only.has(r.ref)) { out.skipped++; continue; }
      const ph = await fetchPhotos(portal, r), id = createJob(portal, r, ph);
      if (id) out.created.push({ ref: r.ref, job: id, branch: !!(row('tickets', '', id) || { d: {} }).d.branch }); else out.skipped++;
    }
    const s = state(portal.id); s.created += out.created.length; if (out.created.length) s.last = new Date().toISOString();
    return out;
  }

  /* ---- the reader: signs in and reads the list ---- */
  const jars = {};
  for (const id of Object.keys(SESS)) { jars[id] = {}; String(SESS[id].cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) jars[id][c.slice(0, i).trim()] = c.slice(i + 1).trim(); }); }
  for (const p of CFG.portals) if (SESS[p.id] && SESS[p.id].token && p.reader) p.reader.token = SESS[p.id].token;
  const keepSess = id => { if (SESS[id]) { SESS[id].cookie = jarHeader(id); saveSess(); } };
  const passOf = p => { const l = p.reader.login || {}; return process.env[p.id.toUpperCase() + '_PASS'] || BOX.dec(l.passEnc) || l.password || ''; };
  const canLogin = p => { const l = p.reader.login || {}; return !!(l.url && (process.env[p.id.toUpperCase() + '_USER'] || l.username) && passOf(p)); };
  const clean = (p, m) => U.redact(m, [passOf(p), p.reader && p.reader.token]);
  const jarHeader = id => Object.entries(jars[id] || {}).map(([k, v]) => k + '=' + v).join('; ');
  function eatCookies(id, res) {
    const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    jars[id] = jars[id] || {}; for (const c of sc) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (i > 0) jars[id][kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }
  }
  const absUrl = (base, u) => /^https?:\/\//i.test(u) ? u : base.replace(/\/+$/, '') + '/' + String(u).replace(/^\/+/, '');
  /* read only: everything sent to a portal is a GET, except the one sign-in form that a browser would also send */
  async function http(portal, step, extra, isLogin) {
    const method = String(step.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && !isLogin) throw new Error('Blocked: the reader only reads (GET). It never changes anything in a portal.');
    const rd = portal.reader, h = Object.assign({ Accept: 'application/json', 'User-Agent': 'ServicePro-connector' }, extra || {});
    const ck = jarHeader(portal.id); if (ck) h.Cookie = ck;
    if (rd.token) h.Authorization = 'Bearer ' + rd.token;
    const res = await fetch(absUrl(rd.baseUrl, step.url), { method: isLogin ? (step.method || 'POST') : method, headers: h, body: isLogin ? step.body : undefined, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    eatCookies(portal.id, res); return res;
  }
  async function signIn(portal) {
    const rd = portal.reader, l = rd.login; if (!l.url) return;
    const user = process.env[portal.id.toUpperCase() + '_USER'] || l.username, pass = passOf(portal);
    if (!user || !pass) throw new Error('No username or password set for ' + portal.name);
    const data = { [l.userField || 'username']: user, [l.passField || 'password']: pass };
    const json = l.as !== 'form';
    const res = await http(portal, { url: l.url, method: l.method || 'POST', body: json ? JSON.stringify(data) : new URLSearchParams(data).toString() }, { 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded' }, true);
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
  /* a problem is never silent: it shows on the portal card and the administrators get a notification (again after a day, or when the message changes) */
  function alertFail(portal, msg) {
    const s = state(portal.id), now = Date.now();
    if (s.alertMsg !== msg || now - (s.alertAt || 0) > 86400000) { s.alertMsg = msg; s.alertAt = now; notifyAdmins({ title: portal.name + ' portal problem', body: msg.slice(0, 200), url: '/?page=portals', tag: 'portal-' + portal.id, kind: 'portal' }).catch(() => {}); }
  }
  async function run(portal, opt) {
    opt = opt || {};
    if (running[portal.id]) return { busy: true };
    running[portal.id] = 1; const s = state(portal.id); s.lastRun = Date.now();
    try {
      if (!portal.reader.token && !Object.keys(jars[portal.id] || {}).length) { if (!canLogin(portal)) { state(portal.id).needLogin = true; throw new Error('No sign-in saved yet. Enter the portal user name and password in the settings.'); } await signIn(portal); }
      const list = await readOnce(portal), rd = portal.reader; let out;
      if (!rd.approved) {
        /* first run: show what is open and wait for approval; nothing is created */
        const rows = previewRows(portal, list); s.preview = { at: Date.now(), rows: rows.slice(0, 400), open: rows.filter(x => x.open && !x.exists).length, total: rows.length };
        if (!s.previewAlerted) { s.previewAlerted = true; notifyAdmins({ title: portal.name + ' requests are ready to review', body: s.preview.open + ' open requests are waiting for your approval.', url: '/?page=portals', tag: 'portal-prev-' + portal.id, kind: 'portal' }).catch(() => {}); }
        out = { preview: true, read: list.length, open: s.preview.open, created: [], updated: [] };
      } else {
        out = await ingestReader(portal, list, opt.only); out.read = list.length; s.preview = null;
        if (out.created.length) notifyAdmins({ title: out.created.length === 1 ? 'New ' + portal.name + ' request ' + out.created[0].ref : out.created.length + ' new ' + portal.name + ' requests', body: out.created.map(c => c.ref + ' \u2192 ' + c.job).join(', ').slice(0, 200) + ' (not assigned yet)', url: '/?page=jobs', tag: 'portal-new-' + portal.id, kind: 'portal' }).catch(() => {});
      }
      s.lastOk = Date.now(); s.fails = 0; s.error = ''; s.alertMsg = ''; s.needLogin = false; keepSess(portal.id); return out;
    }
    catch (e) { s.fails++; s.error = clean(portal, String(e.message || e)); log('Portal ' + portal.name + ' reader: ' + s.error); alertFail(portal, s.error); throw new Error(s.error); }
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
    status: () => CFG.portals.map(p => { const mine = Object.entries(SEEN).filter(([k]) => k.startsWith(p.id + '|')); const st = state(p.id); if (!st.created) st.created = mine.length; if (!st.lastOk && mine.length) st.lastOk = Math.max(...mine.map(([, v]) => v.at)); return Object.assign({ id: p.id, name: p.name, enabled: p.enabled, customer: p.customer || p.name, jobType: p.jobType || 'Breakdown', readerOn: !!(p.reader && p.reader.enabled), inboundPath: '/api/inbound/' + p.id, key: p.key, hasSession: !!SESS[p.id], sessionAt: SESS[p.id] ? SESS[p.id].at : 0, loginUrl: p.reader && p.reader.baseUrl || '', hasPassword: !!(p.reader && p.reader.login && (p.reader.login.passEnc || p.reader.login.password)), username: p.reader && p.reader.login && p.reader.login.username || '', signInPath: p.reader && p.reader.login && p.reader.login.url || '', listPath: p.reader && p.reader.list && p.reader.list.url || '', itemsPath: p.reader && p.reader.list && p.reader.list.itemsPath || '', everyMinutes: p.reader && p.reader.everyMinutes || 10, approved: !!(p.reader && p.reader.approved), review: listIds('tickets').filter(([, d]) => d.portal === p.name && !d.branch).length, listUrl: p.reader && p.reader.list && p.reader.list.url ? p.reader.baseUrl + p.reader.list.url : '' }, st); }),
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
    /* the vendor login typed in ServicePro: the password is stored encrypted and is never sent back */
    setLogin: (id, b) => {
      const p = CFG.portals.find(x => x.id === id); if (!p) return { code: 404, error: 'Unknown portal' };
      b = b || {}; const rd = p.reader, l = rd.login, before = [rd.baseUrl, rd.list.url, l.username].join('|');
      const same = (u, what) => { let x; try { x = new URL(String(u), rd.baseUrl || undefined); } catch (e) { throw new Error('The ' + what + ' is not a web address.'); } if (!/^https?:$/.test(x.protocol)) throw new Error('The ' + what + ' must start with https://'); if (rd.baseUrl && x.origin !== new URL(rd.baseUrl).origin) throw new Error('The ' + what + ' must be on the portal address.'); return x.pathname + x.search; };
      try {
        if (b.portalUrl) { const u = new URL(String(b.portalUrl)); if (!/^https?:$/.test(u.protocol)) throw new Error('The portal web address must start with https://'); rd.baseUrl = u.origin; }
        if (!rd.baseUrl) return { code: 400, error: 'Enter the portal web address.' };
        if (b.loginUrl != null && String(b.loginUrl).trim()) l.url = same(b.loginUrl, 'sign-in address');
        if (b.listUrl != null && String(b.listUrl).trim()) rd.list.url = same(b.listUrl, 'request list address');
        if (b.itemsPath != null) rd.list.itemsPath = String(b.itemsPath).replace(/[^\w.\[\]-]/g, '').slice(0, 80);
        if (b.as) l.as = b.as === 'form' ? 'form' : 'json';
        if (b.userField) l.userField = String(b.userField).replace(/[^\w.-]/g, '').slice(0, 40) || 'username';
        if (b.passField) l.passField = String(b.passField).replace(/[^\w.-]/g, '').slice(0, 40) || 'password';
        if (b.tokenPath != null) l.tokenPath = String(b.tokenPath).replace(/[^\w.\[\]-]/g, '').slice(0, 80);
      } catch (e) { return { code: 400, error: e.message }; }
      if (b.username != null && String(b.username).trim()) l.username = String(b.username).trim().slice(0, 120);
      if (b.password) { l.passEnc = BOX.enc(String(b.password).slice(0, 200)); l.password = ''; }
      if (!l.url) return { code: 400, error: 'Enter the sign-in address (the page or path the portal sign-in form sends to).' };
      if (!l.username || !passOf(p)) return { code: 400, error: 'Enter the user name and the password.' };
      if (!rd.list.url) return { code: 400, error: 'Enter the address of the request list.' };
      rd.enabled = true; rd.everyMinutes = 10; p.enabled = true;
      if (before !== [rd.baseUrl, rd.list.url, l.username].join('|')) { rd.approved = false; state(id).preview = null; state(id).previewAlerted = false; }
      jars[id] = {}; rd.token = ''; const s = state(id); s.needLogin = false; s.fails = 0; s.error = ''; s.alertMsg = '';
      write(cfgFile, CFG); try { fs.chmodSync(cfgFile, 0o600); } catch (e) { /* not fatal */ } schedule();
      log('Portal ' + p.name + ': sign-in settings saved (password stored encrypted)');
      return { code: 200 };
    },
    /* after the preview: create the work orders for the open requests that were listed, and keep going by itself */
    approve: async id => {
      const p = CFG.portals.find(x => x.id === id); if (!p) return { code: 404, error: 'Unknown portal' };
      const s = state(id); if (!s.preview) return { code: 409, error: 'Run Check now first, so there is a list to approve.' };
      const only = new Set(s.preview.rows.filter(x => x.open && !x.exists).map(x => x.ref));
      p.reader.approved = true; p.reader.approvedAt = Date.now(); write(cfgFile, CFG);
      try { const out = await run(p, { only }); return { code: 200, out }; } catch (e) { return { code: 502, error: String(e.message || e) }; }
    },
    /* names of the fields a portal sends, with one masked sample, so the field mapping can be set. Reads only. */
    structure: async id => {
      const p = CFG.portals.find(x => x.id === id); if (!p) return { code: 404, error: 'Unknown portal' };
      try {
        if (!p.reader.token && !Object.keys(jars[id] || {}).length) { if (!canLogin(p)) throw new Error('Save the user name and password first.'); await signIn(p); }
        const list = await readOnce(p); return { code: 200, count: list.length, fields: U.paths(list[0] || {}, '', []).slice(0, 80), sample: U.maskSample(list.slice(0, 1)), reads: { cmp: list[0] ? normalise(list[0], p).ref : '', status: list[0] ? normalise(list[0], p).status : '', category: list[0] ? normalise(list[0], p).category : '', photos: list[0] ? normalise(list[0], p).photos.length : 0 } };
      } catch (e) { return { code: 502, error: clean(p, String(e.message || e)) }; }
    },
    keys: () => CFG.portals.map(p => ({ id: p.id, key: p.key }))
  };
};
