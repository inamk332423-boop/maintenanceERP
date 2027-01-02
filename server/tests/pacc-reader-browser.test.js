'use strict';
/* Client portals page: vendor login form, Check now, first-run preview, Approve, alert strip on failure. Fake portal, no real PACC.
   node server/tests/pacc-reader-browser.test.js */
const http = require('http'), fs = require('fs'), path = require('path');
const H = require('./harness')('sp-pb-'); const { TMP, ROOT, start, api, ready, ok, finish } = H;
const { chromium } = require('playwright');
const PW = 'Browser#Pass1';
(async () => {
  let down = false;
  const reqs = [{ cmp: 'CMP-2001', subject: 'Leak', description: 'Roof', category: 'Civil', priority: 'High', status: 'Open', created_at: '2027-01-01T08:00:00Z', branch: 'BE-1004', photos: [] }, { cmp: 'CMP-2002', subject: 'Fan', description: 'x', category: 'HVAC', priority: 'Normal', status: 'Closed', created_at: '2027-01-01T08:00:00Z', branch: 'BE-1004', photos: [] }];
  const portal = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
    if (q.method === 'POST' && q.url === '/api/login') { const j = JSON.parse(b || '{}'); if (!down && j.username === 'vendor' && j.password === PW) { r.writeHead(200, { 'Set-Cookie': 'sid=1; Path=/', 'Content-Type': 'application/json' }); return r.end('{}'); } r.writeHead(401); return r.end('{}'); }
    if (down || !/sid=1/.test(q.headers.cookie || '')) { r.writeHead(401); return r.end('{}'); }
    r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ data: reqs })); }); }).listen(0, '127.0.0.1');
  await new Promise(r => portal.on('listening', r)); const base = 'http://127.0.0.1:' + portal.address().port;
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  await api(s, '/api/push', { client: 'T', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C-P1', isNew: 1, set: { id: 'C-P1', name: 'PACC', branches: [{ id: 'BR-1', name: 'Macrona', num: '1004', city: 'J', region: '', address: '', contact: '', phone: '', lat: '', lng: '', mapUrl: '' }] }, unset: [] }] }, tk);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 1300 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  await T("state.view='office';state.page='portals';LIVE.pop={pacc:true};render();0"); await pg.waitForTimeout(1500);
  const F = (f, v) => pg.fill('[data-inp=lgf][data-p=pacc][data-f=' + f + ']', v);
  await F('portalUrl', base); await F('loginUrl', '/api/login'); await F('listUrl', '/api/requests'); await F('itemsPath', 'data'); await F('username', 'vendor'); await F('password', PW);
  ok(await pg.getAttribute('[data-f=password][data-p=pacc]', 'type') === 'password', 'the password box hides what is typed');
  await pg.click('[data-act=lgSave][data-p=pacc]'); await pg.waitForTimeout(1200);
  ok(!(await pg.content()).includes(PW) || (await pg.inputValue('[data-f=password][data-p=pacc]')) === '', 'after saving, the password box is empty and the page does not hold it');
  ok(await pg.$('[data-act=lgRun][data-p=pacc]') !== null, 'Check now appears once the login is saved');
  await pg.click('[data-act=lgRun][data-p=pacc]'); await pg.waitForSelector('[data-act=lgApprove]', { timeout: 20000 });
  const txt = await pg.innerText('main');
  ok(/First run: open requests found/.test(txt) && /CMP-2001/.test(txt) && /CMP-2002/.test(txt) && /Waiting for your approval/.test(txt) && await T("tickets.filter(function(t){return t.portalRef}).length") === 0, 'the preview lists the requests and nothing is created yet');
  pg.on('dialog', d => d.accept());
  await pg.click('[data-act=lgApprove]'); await pg.waitForTimeout(2500);
  ok(await T("tickets.filter(function(t){return t.portalRef==='CMP-2001'&&!t.tech&&t.branch==='BR-1'}).length") === 1 && await T("tickets.filter(function(t){return t.portalRef==='CMP-2002'}).length") === 0, 'Approve creates the open request, unassigned and on the right branch; the closed one is skipped');
  down = true; await pg.click('[data-act=lgRun][data-p=pacc]'); await pg.waitForTimeout(1500);
  ok(/The last check failed/.test(await pg.innerText('main')), 'a failed check shows an alert on the card');
  await T("state.page='home';LIVE.pt=0;render();0"); await pg.waitForTimeout(1800); await T("render();0");
  ok(await pg.$('.pcstrip') !== null && /PACC/.test(await pg.innerText('.pcstrip')), 'a red strip shows on other pages too, for the admin');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); portal.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
