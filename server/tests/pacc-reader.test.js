'use strict';
/* PACC portal reader, against a fake portal: read only, encrypted password, preview then approval, one work order per CMP,
   updates on status/priority, BE# branch match, photos, alerts on failure.
   node server/tests/pacc-reader.test.js */
const http = require('http'), fs = require('fs'), path = require('path');
const H = require('./harness')('sp-pacc-'); const { TMP, DATA, WEBS, start, api, ready, stop, ok, sleep, finish } = H;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PW = 'S3cret!pw-9';
(async () => {
  const seen = []; let loginOk = true, down = false, bad = 0;
  let reqs = [
    { cmp: 'CMP-1001', subject: 'AC not cooling', description: 'Unit 3 is warm', category: 'HVAC', priority: 'High', status: 'Open', created_at: '2027-01-01T08:00:00Z', branch: 'BE-1004 Macrona', photos: ['/img/1.png'], contact: 'x@y.com' },
    { cmp: 'CMP-1002', subject: 'Door jammed', description: 'Front door', category: 'Civil', priority: 'Normal', status: 'Open', created_at: '2027-01-01T09:00:00Z', branch: 'BE-9999', photos: [] },
    { cmp: 'CMP-1003', subject: 'Old leak', description: 'Fixed', category: 'Plumbing', priority: 'Low', status: 'Closed', created_at: '2026-12-01T09:00:00Z', branch: 'BE-1004', photos: [] }
  ];
  const portal = http.createServer((q, r) => {
    let b = ''; q.on('data', d => b += d); q.on('end', () => {
      seen.push(q.method + ' ' + q.url);
      if (q.method === 'POST' && q.url === '/api/login') { const j = JSON.parse(b || '{}'); if (loginOk && j.username === 'vendor' && j.password === PW) { r.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=abc; Path=/' }); return r.end('{"ok":true}'); } bad++; r.writeHead(401, { 'Content-Type': 'application/json' }); return r.end('{"error":"bad login"}'); }
      if (down || !/sid=abc/.test(q.headers.cookie || '')) { r.writeHead(401); return r.end('{}'); }
      if (q.method === 'GET' && q.url === '/api/requests') { r.writeHead(200, { 'Content-Type': 'application/json' }); return r.end(JSON.stringify({ data: reqs })); }
      if (q.method === 'GET' && q.url === '/img/1.png') { r.writeHead(200, { 'Content-Type': 'image/png' }); return r.end(PNG); }
      r.writeHead(404); r.end('{}');
    });
  }).listen(0, '127.0.0.1');
  await new Promise(r => portal.on('listening', r)); const base = 'http://127.0.0.1:' + portal.address().port;
  let s = start(WEBS[0], { BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed' }); await ready(s);
  let tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token; const post = (p, b) => api(s, p, b, tk), get = p => api(s, p, null, tk);
  const rows = async doc => { const st = await get('/api/state'); const d = st.docs[doc]; return d && d.rows && d.rows[''] ? d.rows[''].map(r => Object.assign({ id: r.id }, r.d)) : []; };
  await post('/api/push', { client: 'T', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C-P1', isNew: 1, set: { id: 'C-P1', name: 'PACC', branches: [{ id: 'BR-1', name: 'Macrona', num: '1004', city: 'Jeddah', region: '', address: '', contact: '', phone: '', lat: '', lng: '', mapUrl: '' }] }, unset: [] }] });
  let r = await post('/api/connectors/pacc/login', { portalUrl: base, loginUrl: '/api/login', listUrl: '/api/requests', itemsPath: 'data', username: 'vendor', password: PW });
  ok(r.ok === true, 'the vendor login is saved');
  const status = JSON.stringify(await get('/api/connectors')); ok(!status.includes(PW) && /"hasPassword":true/.test(status), 'the password is never sent back; the page only learns that one is saved');
  const cf = fs.readFileSync(path.join(DATA, 'connectors.json'), 'utf8'); ok(!cf.includes(PW) && /"passEnc": "v1:/.test(cf), 'the password is stored encrypted, not readable in connectors.json');
  ok(fs.existsSync(path.join(DATA, '.secrets.key')) && !fs.readFileSync(path.join(DATA, '.secrets.key'), 'utf8').includes(PW), 'the key is in its own file');
  r = await post('/api/connectors/pacc/run', {});
  ok(r.preview === true && r.read === 3 && r.open === 2 && (await rows('tickets')).length === 0, 'first run: a preview of the 2 open requests, nothing created');
  let st = (await get('/api/connectors')).portals.find(p => p.id === 'pacc');
  ok(st.approved === false && st.preview.rows.length === 3 && st.preview.rows.find(x => x.ref === 'CMP-1001').branch === 'BR-1' && st.preview.rows.find(x => x.ref === 'CMP-1002').need === 'none' && st.preview.rows.find(x => x.ref === 'CMP-1003').open === false, 'the preview shows the CMP numbers, the branch found by BE#, and which have none');
  r = await post('/api/connectors/pacc/approve', {});
  ok(r.ok && r.out.created.length === 2, 'after approval the 2 open requests become work orders');
  let tks = await rows('tickets'); const t1 = tks.find(t => t.portalRef === 'CMP-1001'), t2 = tks.find(t => t.portalRef === 'CMP-1002');
  ok(tks.length === 2 && !tks.some(t => t.portalRef === 'CMP-1003'), 'the closed request is not created');
  ok(t1.tech === null && t1.status === 'new' && t1.branch === 'BR-1' && t1.pri === 'high' && t1.portalStatus === 'Open' && t1.portalCategory === 'HVAC' && /Unit 3 is warm/.test(t1.portalNote) && t1.portalAt === Date.parse('2027-01-01T08:00:00Z'), 'CMP-1001: unassigned, branch by BE#, description, category, priority, date');
  ok(t1.photos && t1.photos.xb.length === 1 && /^~b_[0-9a-f]+_\d+$/.test(t1.photos.xb[0]), 'the photo was copied and attached');
  ok(t2.branch === '' && t2.branchNeed === 'none' && t2.tech === null, 'CMP-1002: no branch matched, created and left for review');
  r = await post('/api/connectors/pacc/run', {}); tks = await rows('tickets'); ok(r.created.length === 0 && tks.length === 2, 'a second check makes no second work order');
  reqs[0] = Object.assign({}, reqs[0], { status: 'In Progress', priority: 'Urgent' });
  r = await post('/api/connectors/pacc/run', {}); tks = await rows('tickets'); const u1 = tks.find(t => t.portalRef === 'CMP-1001');
  ok(r.updated.length === 1 && tks.length === 2 && u1.portalStatus === 'In Progress' && u1.pri === 'urgent' && u1.tech === null && u1.status === 'new' && u1.events.some(e => /Portal status: Open/.test(e.k)), 'a status and priority change updates the same work order, its assignment and own status stay');
  reqs.push({ cmp: 'CMP-1004', subject: 'New fault', description: 'x', category: 'HVAC', priority: 'Normal', status: 'Open', created_at: '2027-01-02T08:00:00Z', branch: 'BE-1004', photos: [] }, { cmp: 'CMP-1005', subject: 'Done already', category: 'x', status: 'Completed', branch: 'BE-1004', photos: [] });
  r = await post('/api/connectors/pacc/run', {}); tks = await rows('tickets'); ok(r.created.length === 1 && tks.length === 3 && !tks.some(t => t.portalRef === 'CMP-1005'), 'a new open request is picked up by itself; a closed one is not');
  const mut = seen.filter(x => !/^GET /.test(x)); ok(mut.length === bad + mut.filter(x => x === 'POST /api/login').length && mut.every(x => x === 'POST /api/login'), 'the portal only ever received GET requests, apart from the sign-in form (' + mut.join(',') + ')');
  const sf = await post('/api/connectors/pacc/structure', {}); ok(sf.count === 5 && sf.fields.includes('cmp') && JSON.stringify(sf.sample).includes('x***@y.com') && sf.reads.cmp === 'CMP-1001', 'Show portal structure lists the fields and masks personal values');
  /* a restart keeps the login working (the key is on disk) */
  await stop(s); s = start(WEBS[0], { BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed' }); await ready(s); tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  r = await post('/api/connectors/pacc/run', {}); ok(r.read === 5 && r.created.length === 0, 'after a restart the encrypted password still works and nothing is duplicated');
  /* failure: never silent, never shows the password */
  loginOk = false; down = true;
  const fr = await api(s, '/api/connectors/pacc/run', {}, tk); ok(!!fr.error, 'a failing check answers with an error');
  ok(!JSON.stringify(fr).includes(PW), 'the error answer does not hold the password');
  st = (await get('/api/connectors')).portals.find(p => p.id === 'pacc');
  ok(st.error && st.fails >= 1 && !JSON.stringify(st).includes(PW), 'the failure shows on the portal status with the reason, and not the password (' + st.error + ')');
  ok(/Portal PACC reader:/.test(s.out) && !s.out.includes(PW), 'the failure is in the server log, and the log never holds the password');
  await stop(s); portal.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
