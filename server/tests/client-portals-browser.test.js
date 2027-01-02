'use strict';
/* Client portals module: its own tile on the home screen, add a client, key hidden until shown.
   node server/tests/client-portals-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-cpb-'); const { TMP, ROOT, start, ready, ok, finish } = H;
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web); fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(web, 'index.html'));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  await pg.click('.appgrid[data-act=nav]'); await pg.waitForTimeout(300);
  ok(await pg.$('.apptile:has-text("Client portals")') !== null, 'Client portals has its own tile on the home screen');
  await pg.click('.apptile:has-text("Client portals")'); await pg.waitForTimeout(1500);
  ok(/Client portals/.test(await pg.textContent('#app')) && await pg.$('[data-act=ptNew]') !== null, 'the module opens with an Add client button');
  ok((await pg.$$('details[data-pop]')).length >= 2, 'the existing clients (PACC, Zycus) are listed');
  await pg.click('[data-act=ptNew]'); await pg.waitForTimeout(200);
  await pg.fill('#pt-name', 'Delta Towers'); await pg.fill('#pt-customer', 'Delta Towers Co');
  await pg.click('[data-act=ptCreate]'); await pg.waitForTimeout(1500);
  ok(/Delta Towers/.test(await pg.textContent('#app')), 'the new client appears in the list');
  const codes = () => pg.$$eval('td code', e => e.map(x => x.textContent));
  ok(!(await codes()).some(t => /^[A-Za-z0-9_-]{20,}$/.test(t)), 'keys are hidden until Show is pressed');
  await pg.click('[data-act=pfShow][data-p="delta-towers"]'); await pg.waitForTimeout(200);
  ok((await codes()).some(t => /^[A-Za-z0-9_-]{20,}$/.test(t)), 'Show reveals the key');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await pg.screenshot({ path: path.join(TMP, 'cp.png') });
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
