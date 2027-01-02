'use strict';
/* Technician phone, first screen after sign-in: no "no access" message, the phone layout is on from the first draw,
   and the home tiles never collapse (labels stay readable) even with the alerts card showing.
   node server/tests/tech-first-screen-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-tfs-'); const { TMP, ROOT, start, ready, ok, finish, sleep } = H;
const { chromium, devices } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web); fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(web, 'index.html'));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s); const url = 'http://127.0.0.1:' + s.my + '/';
  const br = await chromium.launch();
  const actx = await br.newContext({ viewport: { width: 1300, height: 850 } }), ap = await actx.newPage();
  await ap.goto(url); await ap.waitForSelector('input[type=password]'); let ins = await ap.$$('input'); await ins[0].fill('admin'); await ins[1].fill('Test#Admin2026'); await ap.keyboard.press('Enter'); await sleep(3000);
  const ctx = await br.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url); await pg.waitForSelector('input[type=password]'); ins = await pg.$$('input'); await ins[0].fill('ahmed'); await ins[1].fill('Tech@123'); await pg.keyboard.press('Enter');
  await pg.waitForSelector('.phone', { timeout: 20000 });
  const toasts = []; for (let i = 0; i < 10; i++) { toasts.push(await pg.evaluate(() => { const t = document.querySelector('.toast'); return t ? t.textContent : ''; })); await sleep(150); }
  ok(!toasts.some(t => /do not have access/i.test(t)), 'no "You do not have access to that" message on the first screen');
  ok(await pg.evaluate(() => document.body.classList.contains('techapp')), 'the phone layout is on from the first draw');
  const tiles = await pg.evaluate(() => [].slice.call(document.querySelectorAll('.thtile')).map(t => { const l = t.querySelector('.tht'); return [t.offsetHeight, l ? l.offsetHeight : 0, l ? l.scrollHeight : 0]; }));
  ok(tiles.length === 6 && tiles.every(t => t[0] >= 90 && t[1] >= t[2]), 'all six home tiles keep their full height and the label is not cut (' + JSON.stringify(tiles[0]) + ')');
  /* the app opened again from the icon: the saved sign-in is restored */
  await pg.reload(); await pg.waitForSelector('.phone', { timeout: 20000 });
  const t2 = []; for (let i = 0; i < 10; i++) { t2.push(await pg.evaluate(() => { const t = document.querySelector('.toast'); return t ? t.textContent : ''; })); await sleep(120); }
  ok(!t2.some(t => /do not have access/i.test(t)), 'reopening the app shows no "no access" message');
  ok(await pg.evaluate(() => document.body.classList.contains('techapp')), 'reopening the app draws the phone layout from the first draw');
  const head = await pg.evaluate(() => { const h = document.querySelector('.ph-head'); return h ? h.offsetHeight : 0; });
  ok(head >= 44, 'the Signed in as bar keeps its height (' + head + ')');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
