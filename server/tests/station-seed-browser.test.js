'use strict';
/* The admin loads the station list from the server file on the Branches page: preview, type IMPORT, stations appear and stay.
   node server/tests/station-seed-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-sb-'); const { TMP, ROOT, DATA, start, ready, ok, finish } = H;
const book = require('./seed-book');
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  await book(path.join(DATA, 'All_business_Location.xlsx'));
  const s = start(web, { DEMO_USERS: '1', BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed', STATION_SEED_FILE: path.join(TMP, 'no-such.xlsx') }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  await T("customers[0].name='PETROMIN EXPRESS CAR SERVICES COMPANY';customers[0].branches=[];0"); await pg.waitForTimeout(1500);
  const cid = await T("customers[0].id"); await T("state.view='office';state.page='customers';state.cbr='" + cid + "';render();0"); await pg.waitForTimeout(300);
  ok(/Load station list from the server/.test(await pg.innerText('main')), 'an admin sees Load station list from the server');
  await pg.click('[data-act=stsvGo]'); await pg.waitForSelector('#stsv-imp', { timeout: 15000 });
  ok(/Nothing is saved yet/.test(await pg.innerText('#stxprev')) && await T("STATIONS.length") === 0, 'the preview is shown and nothing is saved');
  await pg.fill('#stsv-imp', 'IMPORT'); await pg.click('[data-act=stsvApply]'); await pg.waitForFunction("__t('state.stsv&&state.stsv.done')", null, { timeout: 30000 }); await pg.waitForTimeout(800);
  ok(/stations added/.test(await pg.innerText('#stxprev')) && /9 stations added/.test(await pg.innerText('#stxprev')), 'the result shows the counts');
  ok(await T("brOf(customers[0]).length") === 9 && await T("gsResults('be-1004').some(function(r){return r.ty==='station'})"), 'the stations appear under the customer and in the top search');
  await pg.click('[data-act=sldOpen]'); await pg.waitForSelector('#sld-q', { timeout: 10000 });
  ok(await T("document.querySelectorAll('[data-act=sldTab]').length") === 4 && /Station Name/.test(await pg.innerText('#stxprev')), 'Station list data shows one tab per sheet with the header row');
  await pg.fill('#sld-q', 'dammam'); ok(await T("document.querySelectorAll('#sldrows tr').length") === 1, 'the search narrows the rows of a sheet');
  ok(await T("brLabel({id:'BE-9999',num:'9999',name:'Old Closed One',closed:true})") === 'BE-9999 \u00b7 Old Closed One (Closed)', 'a closed station is labelled Closed');
  await pg.reload(); await pg.waitForTimeout(2500);
  ok(await T("STATIONS.length") === 9, 'they are still there after reloading the page (saved on the server)');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
