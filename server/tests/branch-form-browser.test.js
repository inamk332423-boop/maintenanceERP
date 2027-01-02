'use strict';
/* Add station form: Station name, Station number, City, Location (Google Maps link), Contact person, Contact person's phone.
   Existing branches keep their hidden Region and Address. The quotation picks a station and fills location, Station # and name.
   node server/tests/branch-form-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-bf-'); const { TMP, ROOT, start, ready, ok, finish } = H;
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  const cid = await T("customers[0].id"), before = JSON.stringify(await T("customers.map(function(c){return (c.branches||[]).length})"));
  await T("state.view='office';state.page='customers';state.cbr='" + cid + "';state.bf=null;render();0"); await pg.click('[data-act=bfNew]'); await pg.waitForTimeout(250);
  const txt = await pg.innerText('form[data-form=bf]');
  ok(/Station name/.test(txt) && /Station number/.test(txt) && /City/.test(txt) && /Location \(Google Maps link\)/.test(txt) && /Contact person/.test(txt) && /Contact person's phone/.test(txt), 'the form has the six fields');
  ok(!/Region/.test(txt) && !/Address/.test(txt) && !/Latitude/.test(txt) && !/Longitude/.test(txt), 'Region, Address, Latitude and Longitude are gone from the form');
  await pg.fill('#bf-name', 'Jeddah, Test Station'); await pg.fill('#bf-num', 'S-77'); await pg.fill('#bf-city', 'Jeddah'); await pg.fill('#bf-contact', 'Ali'); await pg.fill('#bf-phone', '+966 50 000 7777');
  await pg.fill('#bf-map', 'https://www.google.com/maps/@21.5433,39.1728,17z'); await pg.dispatchEvent('#bf-map', 'change'); await pg.waitForTimeout(250);
  await pg.click('form[data-form=bf] button[type=submit]'); await pg.waitForTimeout(300);
  const b = JSON.parse(await T("JSON.stringify(customers.filter(function(c){return c.id==='" + cid + "'})[0].branches.slice(-1)[0])"));
  ok(b.name === 'Jeddah, Test Station' && b.num === 'S-77' && b.city === 'Jeddah' && b.contact === 'Ali' && b.phone === '+966 50 000 7777', 'the station saves with name, number, city, contact and phone');
  ok(Math.abs(parseFloat(b.lat) - 21.5433) < 1e-6 && Math.abs(parseFloat(b.lng) - 39.1728) < 1e-6, 'latitude and longitude are read from the Google Maps link');
  const after = JSON.stringify(await T("customers.map(function(c){return (c.branches||[]).length})"));
  ok(JSON.parse(after).reduce((a, x) => a + x, 0) === JSON.parse(before).reduce((a, x) => a + x, 0) + 1, 'exactly one station was added; no other branch changed count');
  // editing an old branch keeps its hidden Region and Address
  await T("(function(){var c=customers.filter(function(x){return x.id==='" + cid + "'})[0];var o=c.branches[0];o.region='Makkah';o.address='Old street 5';window.__oid=o.id})();0");
  await T("A.bfEdit({dataset:{id:window.__oid}});0"); await pg.waitForTimeout(200); await pg.fill('#bf-num', 'S-01'); await pg.click('form[data-form=bf] button[type=submit]'); await pg.waitForTimeout(300);
  const o = JSON.parse(await T("JSON.stringify(brFind(window.__oid))"));
  ok(o.num === 'S-01' && o.region === 'Makkah' && o.address === 'Old street 5', 'editing keeps the hidden Region and Address');
  // quotation: pick the station
  await T("state.page='quotes';state.cbr=null;state.qf=qtNew();state.qf.cust=customers.filter(function(c){return c.id==='" + cid + "'})[0].name;state.qf.layout='station';state.qf.noVisit=true;render();0"); await pg.waitForTimeout(250);
  await pg.selectOption('select[data-f=branch]', b.id); await pg.waitForTimeout(200);
  ok(/Jeddah, Test Station/.test(await T("state.qf.loc")) && await T("state.qf.lines[0].sn") === 'S-01' && await T("state.qf.lines[0].sname") === 'Jeddah, Test Station', 'picking the station on a quotation fills location, Station # and Station name');
  await pg.click('[data-act=qAdd]'); await pg.waitForTimeout(150);
  ok(await T("state.qf.lines[1].sn") === 'S-01', 'a new line starts with the station number');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
