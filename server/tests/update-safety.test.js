'use strict';
/*
 * Update-safety test: records must survive an update, and a wrong or empty database must be refused.
 *   node server/tests/update-safety.test.js
 * It runs the real server.js against an in-memory stand-in for MongoDB (kept in a file so the server can be restarted).
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-upd-');
const { TMP, DATA, STUB_DB, WEBS, start, api, ready, stop, ok, sleep } = H;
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

  H.finish();
})().catch(e => { console.error('Test crashed:', e.message); process.exit(1); });
