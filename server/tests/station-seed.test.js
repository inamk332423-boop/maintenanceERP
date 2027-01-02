'use strict';
/* Server-side station seeding: preview writes nothing, apply takes a backup and adds to the Stations collection, a second run adds nothing, rollback removes only that run.
   node server/tests/station-seed.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-seed-'); const { TMP, DATA, WEBS, start, api, ready, stop, ok, finish } = H;
const book = require('./seed-book');
(async () => {
  const s = start(WEBS[0], { DEMO_USERS: '1', BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed', STATION_SEED_FILE: path.join(TMP, 'no-such.xlsx') }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, post = (p, b) => api(s, p, b, tk), get = p => api(s, p, null, tk);
  const rows = async doc => { const st = await get('/api/state'); const d = st.docs[doc]; return d && d.rows && d.rows[''] ? d.rows[''].map(r => Object.assign({ id: r.id }, r.d)) : []; };
  await post('/api/push', { client: 'T', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C-OD45', isNew: 1, set: { id: 'C-OD45', name: 'PETROMIN EXPRESS CAR SERVICES COMPANY', branches: [{ id: 'BR-001', name: 'EXISTING ONE', num: '3000', city: 'Jeddah' }] }, unset: [] }, { op: 'row', doc: 'tickets', key: '', id: 'T-1', isNew: 1, set: { id: 'T-1', branch: 'BE-1147' }, unset: [] }] });
  let r = await post('/api/seed/stations', { mode: 'preview' });
  ok(r.error && /not found/.test(r.error), 'with no file it says where to put it');
  await book(path.join(DATA, 'All_business_Location.xlsx'));
  r = await post('/api/seed/stations', { mode: 'preview' });
  ok(r.preview && r.customer.id === 'C-OD45' && r.add === 8 && r.rawAdd === 13 && r.skip === 1 && r.warn === 2, 'preview: 8 new stations and 13 file rows, 1 already on the customer (' + JSON.stringify([r.add, r.skip, r.warn, r.error]) + ')');
  ok((await rows('STATIONS')).length === 0, 'the preview writes nothing');
  r = await post('/api/seed/stations', { mode: 'apply' }); ok(!!r.error && !r.ok, 'apply without typing IMPORT is refused');
  r = await post('/api/seed/stations', { mode: 'apply', confirm: 'IMPORT' });
  ok(r.ok === true && r.added === 8 && r.after.stations === 8 && r.after.sldata === 13 && r.before.customers === r.after.customers && r.before.tickets === r.after.tickets, 'apply adds the stations and the counts match (' + JSON.stringify(r.after) + ')');
  ok(!!r.backup, 'a backup was taken first: ' + r.backup);
  const st = await rows('STATIONS'), m = st.find(x => x.id === 'BE-1004'), pf = st.find(x => x.id === 'PF-1');
  ok(m && m.cust === 'C-OD45' && m.num === '1004' && m.city === 'Jeddah' && m.lat === '21.545' && m.mapUrl === 'https://www.google.com/maps?q=21.545,39.195833' && m.email === 'j1004@x.me', 'a station has its code, customer, city, coordinates, map link and email');
  ok(pf && Math.abs(parseFloat(pf.lat) - 24.697778) < 1e-5, 'refuel coordinates in degrees are converted');
  ok(st.filter(x => x.name.startsWith('AL BURAIKI')).length === 2 && new Set(st.map(x => x.name)).size === st.length, 'the two AL BURAIKI rows are kept apart');
  const cu = (await rows('customers')).find(x => x.id === 'C-OD45'); ok(cu.branches.length === 1 && cu.branches[0].id === 'BR-001', 'the customer and its older station are untouched');
  const nis = st.find(x => x.id === 'NS-1'); ok(nis && nis.kind === 'Nissan' && nis.cust === 'C-OD45', 'Nissan stations go under the same customer');
  const v = await post('/api/seed/stations', { mode: 'view' }); ok(Object.keys(v.sheets).length === 4 && v.sheets['PE Stations List'].rows[0][0] === 1 && v.sheets['PE Stations List'].rows[0][1][1] === 'Station Name', 'the file rows can be viewed sheet by sheet, header row first');
  const tc = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;
  ok(!tc || !((await api(s, '/api/state', null, tc)).docs || {}).SLDATA, 'a technician never receives the file rows');
  const run = r.run;
  const r2 = await post('/api/seed/stations', { mode: 'apply', confirm: 'IMPORT' }); ok(r2.added === 0 && (await rows('STATIONS')).length === 8 && (await rows('SLDATA')).length === 13, 'a second run adds nothing');
  const rb = await post('/api/seed/stations', { mode: 'rollback', run });
  ok(rb.ok && rb.removed === 7 && rb.kept.length === 1 && rb.rawRemoved === 13, 'rollback removes 7 stations and 13 file rows and keeps the one a job uses (' + JSON.stringify(rb) + ')');
  ok((await rows('tickets')).length === 1 && (await rows('customers')).length === 1, 'the job and the customer are still there after the rollback');
  const left = (await rows('STATIONS')).map(x => x.id);
  ok(left.length === 1 && left[0] === 'BE-1147', 'rollback removes only what that run added, and keeps a station a job uses (' + left.join(',') + ')');
  await stop(s); finish();
})().catch(e => { console.error(e); process.exit(1); });
