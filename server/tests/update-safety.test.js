'use strict';
/*
 * Update-safety test: records must survive an update, and a wrong or empty database must be refused.
 *   node server/tests/update-safety.test.js
 * It runs the real server.js against an in-memory stand-in for MongoDB (kept in a file so the server can be restarted).
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-upd-'));
const STUB_DB = path.join(TMP, 'stub-db.json');
const HOOK = path.join(TMP, 'hook.js');
fs.writeFileSync(HOOK, `
const Module = require('module'), fs = require('fs');
const orig = Module._load, F = process.env.STUB_DB;
Module._load = function (req, parent, isMain) {
  if (req === './store-mongo') return async function open() {
    let db = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : null;
    const save = () => fs.writeFileSync(F, JSON.stringify(db));
    const ensure = () => { if (!db) db = { rev: 0, items: {}, auth: {}, settings: {}, photos: {} }; };
    return {
      name: 'stub', down: false, flush: async () => {},
      async load() { return db ? { rev: db.rev, items: Object.entries(db.items), replay: [], auth: db.auth, settings: db.settings } : null; },
      refuse: () => '',
      change(c, p, it) { this.item(p, it, c.rev); },
      item(p, it, rev) { ensure(); if (it) db.items[p] = it; else delete db.items[p]; db.rev = Math.max(db.rev, rev || 0); save(); },
      auth(id, a) { ensure(); db.auth[id] = a; save(); }, setting(id, v) { ensure(); db.settings[id] = v; save(); },
      audit() {}, track() {}, trimChanges: async () => {}, trackDay: async () => [], auditMonth: async () => [],
      hasPhoto: async () => false, getPhoto: async () => null, putPhoto: async () => {}, close: async () => {}
    };
  };
  return orig.apply(this, arguments);
};`);

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok     ' : 'FAILED ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const WEBS = ['a', 'b'].map(n => { const d = path.join(TMP, 'web-' + n); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'index.html'), '<html>ServicePro version ' + n + '</html>'); return d; });
const DATA = path.join(TMP, 'data');
let port = 8300 + Math.floor(Math.random() * 500);

function start(web, extra) {
  port++;
  const p = spawn(process.execPath, ['--require', HOOK, path.join(ROOT, 'server', 'server.js')], {
    cwd: path.join(ROOT, 'server'),
    env: Object.assign({}, process.env, { PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, WEB_DIR: web, STUB_DB, MONGODB_URL: 'stub://x', ADMIN_PASSWORD: 'Test#Admin2026' }, extra || {})
  });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  const my = port, exited = new Promise(r => p.on('exit', code => r(code)));
  return { p, my, exited, get out() { return out; } };
}
async function api(s, pth, body, token) {
  const r = await fetch('http://127.0.0.1:' + s.my + pth, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
async function ready(s) { for (let i = 0; i < 60; i++) { try { return await api(s, '/api/health'); } catch (e) { await sleep(150); } } throw new Error('server did not start\n' + s.out); }
async function stop(s) { s.p.kill('SIGTERM'); await Promise.race([s.exited, sleep(4000)]); }
const safetyDirs = () => { const d = path.join(DATA, 'backups', 'safety'); return fs.existsSync(d) ? fs.readdirSync(d) : []; };

(async () => {
  /* 1. first start, add records */
  let s = start(WEBS[0]); await ready(s);
  const token = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  ok(!!token, 'admin can sign in on the test server');
  const rows = n => Array.from({ length: n }, (_, i) => ({ op: 'row', doc: 'PJ', key: 'list', id: 'P' + i, set: { name: 'Project ' + i }, isNew: true }));
  const r1 = await api(s, '/api/push', { client: 't', changes: rows(30) }, token);
  ok(r1.applied === 30, 'saved 30 records (applied ' + r1.applied + ')');
  const h1 = await api(s, '/api/health');
  ok(h1.records === 30, 'health reports 30 records (' + h1.records + ')');
  await stop(s);
  ok(safetyDirs().length === 0, 'first start of an empty server makes no safety copy');

  /* 2. restart with the same code: nothing special */
  s = start(WEBS[0]); const h2 = await ready(s);
  ok(h2.records === 30, 'same code, restarted: still 30 records');
  ok(safetyDirs().length === 0, 'same code: no safety copy needed');
  await stop(s);

  /* 3. restart with NEW code (an update) */
  s = start(WEBS[1]); const h3 = await ready(s);
  ok(h3.records === 30, 'after the update: still 30 records');
  ok(h3.code !== h2.code, 'the server sees that the code changed');
  const sd = safetyDirs();
  ok(sd.length === 1 && /before-update$/.test(sd[0]), 'update made a safety copy: ' + sd.join(','));
  if (sd[0]) { const st = JSON.parse(fs.readFileSync(path.join(DATA, 'backups', 'safety', sd[0], 'state.json'), 'utf8')); ok(st.items.filter(x => x[0].startsWith('PJ')).length === 30, 'the safety copy holds all 30 records'); }

  /* 4. a mass delete saves a copy first */
  const tok2 = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const dels = Array.from({ length: 25 }, (_, i) => ({ op: 'del', doc: 'PJ', key: 'list', id: 'P' + i }));
  const r2 = await api(s, '/api/push', { client: 't', changes: dels }, tok2);
  ok(r2.applied === 25, 'deleted 25 records (applied ' + r2.applied + ')');
  ok(safetyDirs().some(d => /before-bulk-change$/.test(d)), 'a mass delete made a safety copy first');
  const hb = await api(s, '/api/health');
  ok(hb.records === 5, 'records after the delete: 5 (' + hb.records + ')');
  await stop(s);

  /* 5. wrong / empty database is refused */
  const keep = fs.readFileSync(STUB_DB); fs.unlinkSync(STUB_DB);
  s = start(WEBS[1]); const code = await Promise.race([s.exited, sleep(5000).then(() => 'still running')]);
  ok(code === 1 && /STOPPED/.test(s.out), 'an empty database is refused when the last run had records (exit ' + code + ')');
  if (code === 'still running') await stop(s);
  ok(!fs.existsSync(STUB_DB), 'the refused start wrote nothing to the database');

  /* 6. the escape hatch works */
  s = start(WEBS[1], { ALLOW_EMPTY_DATABASE: '1' }); const h6 = await ready(s);
  ok(h6.records === 0, 'ALLOW_EMPTY_DATABASE=1 lets an empty database start');
  await stop(s);

  /* 7. restore the database copy: the original data comes back */
  fs.writeFileSync(STUB_DB, keep);
  s = start(WEBS[1]); const h7 = await ready(s);
  ok(h7.records === 5, 'the original database is accepted again (' + h7.records + ' records)');
  await stop(s);

  /* 8. recycle bin */
  s = start(WEBS[1]); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const state = async () => api(s, '/api/state', null, tk);
  const binList = async (sv, t) => { const r = await api(sv, '/api/trash', null, t); r.list = r.list.filter(x => x.doc === 'customers' || x.doc === 'notifs'); return r; };
  const cust = async () => { const d = (await state()).docs; return d.customers ? (d.customers.rows[''] || []).map(x => x.id) : []; };
  await api(s, '/api/push', { client: 't', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C1', set: { name: 'Acme Trading', phone: '0500000000' }, isNew: true }] }, tk);
  ok((await cust()).includes('C1'), 'bin: customer created');
  await api(s, '/api/push', { client: 't', changes: [{ op: 'del', doc: 'customers', key: '', id: 'C1' }] }, tk);
  ok(!(await cust()).includes('C1'), 'bin: customer deleted from the live data');
  let tr = await binList(s, tk);
  ok(tr.list.length === 1 && tr.list[0].label === 'Acme Trading' && tr.list[0].doc === 'customers', 'bin: the deleted customer is listed with its name');
  ok(!(await state()).docs.TRASH, 'bin: the bin is never sent to screens');
  const rs = await api(s, '/api/trash/restore', { id: tr.list[0].id }, tk);
  ok(rs.ok, 'bin: restore works');
  const back = ((await state()).docs.customers.rows[''] || []).find(x => x.id === 'C1');
  ok(back && back.d.name === 'Acme Trading' && back.d.phone === '0500000000', 'bin: the restored customer has all its data');
  ok((await binList(s, tk)).list.length === 0, 'bin: restored item left the bin');
  ok((await api(s, '/api/trash/restore', { id: tr.list[0].id }, tk)).error, 'bin: restoring twice is refused');
  await api(s, '/api/push', { client: 't', changes: [{ op: 'del', doc: 'customers', key: '', id: 'C1' }, { op: 'row', doc: 'customers', key: '', id: 'C2', set: { name: 'Other' }, isNew: true }] }, tk);
  await api(s, '/api/push', { client: 't', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C1', set: { name: 'New C1' }, isNew: true }] }, tk);
  tr = await binList(s, tk);
  const rc = await api(s, '/api/trash/restore', { id: tr.list[0].id }, tk);
  ok(/already exists/.test(rc.error || ''), 'bin: restoring onto a record with the same id is refused (' + (rc.error || 'no error') + ')');
  ok(((await state()).docs.customers.rows[''] || []).find(x => x.id === 'C1').d.name === 'New C1', 'bin: the newer record was not overwritten');
  await api(s, '/api/push', { client: 't', changes: [{ op: 'del', doc: 'notifs', key: '', id: 'n1' }, { op: 'row', doc: 'notifs', key: '', id: 'n1', set: { text: 'x' }, isNew: true }] }, tk);
  await api(s, '/api/push', { client: 't', changes: [{ op: 'del', doc: 'notifs', key: '', id: 'n1' }] }, tk);
  ok((await binList(s, tk)).list.every(x => x.doc !== 'notifs'), 'bin: busy lists such as alerts are not kept');
  const pu = await api(s, '/api/trash/purge', { id: tr.list[0].id }, tk);
  ok(pu.removed === 1 && (await binList(s, tk)).list.length === 0, 'bin: delete forever removes it');
  await api(s, '/api/push', { client: 't', changes: [{ op: 'del', doc: 'customers', key: '', id: 'C2' }] }, tk);
  ok((await binList(s, tk)).list.length === 1, 'bin: another deleted item is listed');
  await stop(s);
  await sleep(2500);
  s = start(WEBS[1], { TRASH_DAYS: '0.00002' }); await ready(s);
  const tk2 = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  ok((await binList(s, tk2)).list.length === 0, 'bin: items older than the keep time are removed at start');
  await stop(s);

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('Test crashed:', e.message); process.exit(1); });
