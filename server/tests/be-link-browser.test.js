'use strict';
/* Branches page: link BE# and closed stations (report, decide unclear, IMPORT), branches with no location, portal requests without a branch.
   node server/tests/be-link-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-bb-'); const { TMP, ROOT, DATA, api, start, ready, ok, finish } = H;
const book = require('./seed-book');
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  await book(path.join(DATA, 'All_business_Location.xlsx'), true);
  const s = start(web, { BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed', STATION_SEED_FILE: path.join(TMP, 'none.xlsx') }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, post = (p, b) => api(s, p, b, tk);
  const NB = (id, name) => ({ id, name, num: '', city: 'X', region: '', address: '', contact: '', phone: '', lat: '', lng: '', mapUrl: '' });
  await post('/api/push', { client: 'T', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C-OD45', isNew: 1, set: { id: 'C-OD45', name: 'PETROMIN EXPRESS CAR SERVICES COMPANY', contact: '-', phone: '-', branches: [NB('BR-001', 'Dammam Station'), NB('BR-002', 'Unknown Place')] }, unset: [] },
    { op: 'row', doc: 'tickets', key: '', id: 'JS900', isNew: 1, set: { id: 'JS900', cust: 'C-OD45', title: 'AC fault - BE-1004', portalRef: 'R9', portal: 'Petromin Portal', portalNote: 'Site BE-1004', status: 'new' }, unset: [] },
    { op: 'row', doc: 'tickets', key: '', id: 'JS901', isNew: 1, set: { id: 'JS901', cust: 'C-OD45', title: 'Leak', portalRef: 'R10', portal: 'Petromin Portal', portalNote: 'no code here', status: 'new' }, unset: [] }] });
  const ap = await post('/api/seed/stations', { mode: 'apply', confirm: 'IMPORT' }); ok(ap.ok, 'the station list is on the server');
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  await T("state.view='office';state.page='customers';state.cbr='C-OD45';render();0"); await pg.waitForTimeout(400);
  await pg.click('[data-act=belGo]'); await pg.waitForSelector('[data-chg=belacc]', { timeout: 15000 });
  const txt = await pg.innerText('#stxprev');
  ok(/Unclear name matches/.test(txt) && /Dammam Station/.test(txt) && /Nothing is saved yet/.test(txt) && await T("brOf(customers.find(c=>c.id==='C-OD45')).every(function(b){return !b.be})"), 'the report shows the unclear branch and saves nothing');
  await pg.selectOption('[data-chg=belacc]', 'BE-1018'); await pg.fill('#bel-imp', 'IMPORT'); await pg.click('[data-act=belApply]');
  await pg.waitForFunction("__t('state.bel&&state.bel.done')", null, { timeout: 30000 }); await pg.waitForTimeout(800);
  ok(/branches now have their BE#/.test(await pg.innerText('#stxprev')), 'the result shows the counts');
  ok(await T("brOf(customers.find(c=>c.id==='C-OD45')).find(function(b){return b.id==='BR-001'}).be") === 'BE-1018' && await T("brOf(customers.find(c=>c.id==='C-OD45')).find(function(b){return b.id==='BE-1503'}).be") === 'BE-1503', 'the BE# is on the branches after the page pulls the change');
  ok(await T("brMatches(brOf(customers.find(c=>c.id==='C-OD45')),'be 1018').list.length") === 2, 'searching by BE# finds the branches that carry it');
  ok(await T("brNew(customers.find(c=>c.id==='C-OD45'),null).some(function(b){return b.closed})") === false && await T("brOf(customers.find(c=>c.id==='C-OD45')).some(function(b){return b.closed})") === true, 'closed stations exist but are left out of new work');
  await pg.click('[data-act=belClose]'); await pg.click('[data-act=nolOpen]');
  ok(/VAN SALES 1/.test(await pg.innerText('#stxprev')) && /Unknown Place/.test(await pg.innerText('#stxprev')) && !/MACRONA 1/.test(await pg.innerText('#stxprev')), 'the no-location list shows branches without coordinates only');
  await pg.click('[data-act=nolOpen]'); await pg.click('[data-act=prqOpen]');
  ok(await T("document.querySelectorAll('[data-act=prqLink]').length") === 1 && /no BE# in the request/.test(await pg.innerText('#stxprev')), 'one portal request has a suggestion to link, the other says why not');
  await pg.click('[data-act=prqLink]'); await pg.waitForTimeout(400);
  ok(await T("tickets.find(function(t){return t.id==='JS900'}).branch") === 'BE-1004' && await T("tickets.find(function(t){return t.id==='JS901'}).branch||''") === '', 'pressing Link saves the branch on that job only');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
