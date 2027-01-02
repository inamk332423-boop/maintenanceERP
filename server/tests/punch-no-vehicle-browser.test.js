'use strict';
/* Punch in with No vehicle today (no pictures), and a vehicle still needs its pictures.
   node server/tests/punch-no-vehicle-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-pnv-'); const { TMP, ROOT, start, ready, ok, finish } = H;
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 400, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  const tid = await T("techs[0].id");
  await T("state.techId='" + tid + "';att['" + tid + "'].sessions=[];A.punch();0");
  await T("C.odoVeh({value:'__none'});0"); await pg.waitForTimeout(200);
  const html = await T("odoForm(techs[0])");
  ok(/No vehicle today/.test(html) && !/Odometer picture/.test(html) && !/Vehicle pictures/.test(html), 'choosing No vehicle today hides the picture and odometer sections');
  const dl0 = await T("DLOG.filter(function(x){return x.tid==='" + tid + "'&&x.date===isoDay(0)}).length");
  await T("A.odoSave();0");
  ok(await T("attStatus('" + tid + "')") === 'on' && await T("att['" + tid + "'].sessions[0].veh") === '', 'punched in with no vehicle and no pictures');
  ok(await T("DLOG.filter(function(x){return x.tid==='" + tid + "'&&x.date===isoDay(0)}).length") === dl0, 'no vehicle-log line is created');
  await T("A.punch();0"); ok(await T("state.odo&&state.odo.kind==='out'&&state.odo.noveh") === true, 'punching out needs no pictures either');
  await T("A.odoSave();0"); ok(await T("attStatus('" + tid + "')") === 'off', 'punched out with one tap');
  await T("A.punch();C.odoVeh({value:'" + (await T("FLEET[0].plate")) + "'});A.odoSave();0");
  ok(await T("state.odo&&state.odo.err") && await T("attStatus('" + tid + "')") === 'off', 'with a vehicle chosen the pictures are still required (' + await T("state.odo&&state.odo.err") + ')');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
