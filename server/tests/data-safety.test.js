'use strict';
/*
 * Data safety test for every kind of record (not only Documents). Made-up data, the real server.js, an in-memory stand-in for MongoDB.
 *   node server/tests/data-safety.test.js
 * Checks: a new record that clashes with an existing id is kept under the next free id (both kept, nothing replaced);
 * a repeated push does not duplicate; deleting moves the record to the Recycle bin for every kind and restoring brings it back;
 * the server activity log records creates, edits and deletes; an old screen cannot erase newer fields.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-safe-');
const { TMP, WEBS, start, api, ready, stop, ok } = H;

(async () => {
  const s = start(WEBS[0], { BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const post = (p, b) => api(s, p, b, tk), get = p => api(s, p, null, tk);
  const push = (client, changes) => post('/api/push', { client, changes });
  const rowsOf = async (doc, key) => { const st = await get('/api/state'); const d = st.docs[doc]; return d && d.rows && d.rows[key] ? d.rows[key].map(r => Object.assign({ id: r.id }, r.d)) : []; };
  const T = (id, desc, extra) => ({ op: 'row', doc: 'tickets', key: '', id, isNew: 1, set: Object.assign({ id, desc }, extra || {}), unset: [] });

  /* 1. two screens create a job with the same number */
  await push('A', [T('T-1005', 'Job from screen A', { cust: 'Al Waha' })]);
  const r2 = await push('B', [T('T-1005', 'Job from screen B (stale counter)', { cust: 'Petromin' })]);
  let t = await rowsOf('tickets', '');
  ok(t.find(x => x.id === 'T-1005' && x.desc === 'Job from screen A'), 'the first job is untouched');
  ok(t.find(x => x.desc === 'Job from screen B (stale counter)' && x.id === 'T-1006'), 'the clashing job is kept under the next free number (T-1006)');
  ok(r2.conflicts.length === 1, 'the second screen is told, so it refreshes and sees both');
  ok(t.length === 2, 'exactly two jobs exist, none lost and none replaced');

  /* 2. the same push sent again (network retry) does not duplicate */
  await push('A', [T('T-1005', 'Job from screen A', { cust: 'Al Waha' })]);
  ok((await rowsOf('tickets', '')).length === 2, 'sending the same new job again adds nothing');

  /* 3. a third clash goes to the next free number again */
  await push('C', [T('T-1005', 'Job from screen C')]);
  t = await rowsOf('tickets', ''); ok(t.length === 3 && t.find(x => x.desc === 'Job from screen C').id === 'T-1007', 'a third clash becomes T-1007');

  /* 4. ids without a number get a random tail, and the id inside the record follows */
  await push('A', [{ op: 'row', doc: 'customers', key: '', id: 'C-OD', isNew: 1, set: { id: 'C-OD', name: 'One' }, unset: [] }]);
  await push('B', [{ op: 'row', doc: 'customers', key: '', id: 'C-OD', isNew: 1, set: { id: 'C-OD', name: 'Two' }, unset: [] }]);
  const cu = await rowsOf('customers', ''); ok(cu.length === 2 && cu.some(c => c.name === 'One' && c.id === 'C-OD') && cu.some(c => c.name === 'Two' && c.id !== 'C-OD' && c.id.startsWith('C-OD-')), 'two customers with the same id are both kept');

  /* 5. an old screen that did not know about a newer field cannot erase it */
  await push('A', [{ op: 'row', doc: 'tickets', key: '', id: 'T-1005', set: { status: 'Done' }, unset: [] }]);
  await push('B', [{ op: 'row', doc: 'tickets', key: '', id: 'T-1005', set: { note: 'old screen note' }, unset: [] }]);
  const t5 = (await rowsOf('tickets', '')).find(x => x.id === 'T-1005'); ok(t5.status === 'Done' && t5.note === 'old screen note' && t5.cust === 'Al Waha', 'edits to different fields both stay');

  /* 6. Recycle bin: deleting any kind of record keeps it, and restoring brings it back */
  const kinds = [['tickets', ''], ['customers', ''], ['invoices', ''], ['parts', ''], ['AC', 'jes'], ['TEAM', 'tools'], ['PC', 'x'], ['QT', 'list'], ['VCHK', ''], ['DLOG', '']];
  for (const [doc, key] of kinds) {
    const id = 'Z-' + doc + '-1';
    await push('A', [{ op: 'row', doc, key, id, isNew: 1, set: { id, name: 'keep me ' + doc }, unset: [] }]);
    const had = (await rowsOf(doc, key)).some(r => r.id === id);
    await push('A', [{ op: 'del', doc, key, id }]);
    const gone = !(await rowsOf(doc, key)).some(r => r.id === id);
    const bin = ((await get('/api/trash')).list || []).find(x => x.doc === doc && x.rid === id);
    ok(had && gone && bin, doc + ': deleted record is in the Recycle bin');
    if (bin) { const rs = await post('/api/trash/restore', { id: bin.id }); ok(rs.ok && (await rowsOf(doc, key)).some(r => r.id === id && r.name === 'keep me ' + doc), doc + ': restore brings it back unchanged'); }
  }

  /* 7. activity log */
  await post('/api/backups/run', {}); await H.sleep(300);
  const lines = fs.existsSync(path.join(TMP, 'audit.jsonl')) ? fs.readFileSync(path.join(TMP, 'audit.jsonl'), 'utf8').trim().split('\n').map(JSON.parse) : [];
  const has = (op, doc, id) => lines.some(l => l.op === op && l.doc === doc && l.id === id && l.by === 'admin');
  ok(has('create', 'tickets', 'T-1005') && has('update', 'tickets', 'T-1005') && has('delete', 'AC', 'Z-AC-1'), 'the activity log records who created, edited and deleted');
  ok(lines.every(l => l.at && l.by && l.doc), 'every log line says when, who and what');
  await push('A', [{ op: 'row', doc: 'att', key: '', id: 'tech1', set: { in: 1 }, unset: [] }]);
  ok(fs.readFileSync(path.join(TMP, 'audit.jsonl'), 'utf8').includes('"doc":"att"'), 'attendance changes are logged too');

  await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
