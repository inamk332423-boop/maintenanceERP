'use strict';
/*
 * Staging smoke test, real browser, real app, test server with made-up data (never live).
 *   node server/tests/e2e-smoke.test.js
 * For EVERY page in the menu, in English and Arabic, on a desktop and a phone-size screen, signed in as admin:
 *   the page opens, throws no script error, shows no "NaN", "undefined" or "[object", and on a phone does not scroll sideways.
 * Then for a customer: create, edit, delete, find in the Recycle bin, restore, and check the server copy, and that a second
 * browser sees it. Also checks that a technician login cannot reach admin routes.
 * It uses a TEST COPY of index.html with a one-line hook that lets the test open pages; the real file is not changed.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-e2e-');
const { TMP, ROOT, start, api, ready, stop, ok, sleep } = H;
const { chromium } = require('playwright');

(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, url = 'http://127.0.0.1:' + s.my + '/';
  const get = p => api(s, p, null, tk), post = (p, b) => api(s, p, b, tk);
  const br = await chromium.launch(), errs = [];
  const login = async (user, pw, vp) => {
    const ctx = await br.newContext({ viewport: vp || { width: 1300, height: 850 } }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(user + ': ' + e.message));
    await p.goto(url); await p.waitForSelector('input[type=password]'); const ins = await p.$$('input'); await ins[0].fill(user); await ins[1].fill(pw); await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelector('[data-p="home"]') || document.querySelector('#tsel'), { timeout: 20000 }); await sleep(800); return p;
  };
  const T = (p, c) => p.evaluate(c => window.__t(c), c);

  /* 1. every menu page, English/Arabic, desktop/phone */
  const pa = await login('admin', 'Test#Admin2026');
  const pages = await T(pa, "(function(){var o=[];NAV.forEach(function(g){g[1].forEach(function(x){if(canPage(x[0]))o.push([x[0],x[4]||''])})});return o})()");
  ok(pages.length > 40, 'the admin menu has ' + pages.length + ' pages to check');
  const bad = [];
  for (const [lang, vp] of [['en', { width: 1300, height: 850 }], ['ar', { width: 1300, height: 850 }], ['en', { width: 390, height: 800 }], ['ar', { width: 390, height: 800 }]]) {
    await pa.setViewportSize(vp); await T(pa, "state.lang='" + lang + "';state.view='office';render()");
    for (const [pg, tab] of pages) {
      const before = errs.length;
      try { await T(pa, "state.page='" + pg + "';" + (tab ? "state.acTab='" + tab + "';" : '') + "state.drawer=null;state.menu=null;render()"); } catch (e) { bad.push(lang + '/' + vp.width + ' ' + pg + ': ' + e.message.slice(0, 80)); continue; }
      await sleep(60);
      const r = await pa.evaluate(() => { const m = document.querySelector('main') || document.body, t = m.innerText || ''; return { nan: /\bNaN\b|undefined|\[object/.test(t), side: document.documentElement.scrollWidth > window.innerWidth + 4, len: t.length }; });
      if (errs.length > before) bad.push(lang + '/' + vp.width + ' ' + pg + ': script error ' + errs[errs.length - 1].slice(0, 90));
      else if (r.nan) bad.push(lang + '/' + vp.width + ' ' + pg + ': shows NaN/undefined/[object]');
      else if (r.side && vp.width < 500) bad.push(lang + '/' + vp.width + ' ' + pg + ': scrolls sideways on a phone');
      else if (!r.len) bad.push(lang + '/' + vp.width + ' ' + pg + ': empty page');
    }
  }
  bad.slice(0, 60).forEach(b => console.log('   problem: ' + b));
  ok(bad.length === 0, 'every page opens cleanly in English and Arabic, desktop and phone (' + bad.length + ' problems of ' + pages.length * 4 + ' checks)');
  await pa.setViewportSize({ width: 1300, height: 850 }); await T(pa, "state.lang='en';render()");

  /* 2. create, edit, delete, restore on the server copy */
  const rows = async (doc, key) => { const st = await get('/api/state'); const d = st.docs[doc]; return d && d.rows && d.rows[key || ''] ? d.rows[key || ''].map(r => Object.assign({ id: r.id }, r.d)) : []; };
  const waitFor = async (fn, n) => { for (let k = 0; k < (n || 40); k++) { if (await fn()) return true; await sleep(500); } return false; };
  await T(pa, "state.page='customers';A.custNewPlain();render()"); await sleep(200);
  await pa.fill('#cu-name', 'E2E Test Customer'); await pa.fill('#cu-phone', '0500000000'); await pa.click('#custcard button[type=submit]');
  ok(await waitFor(async () => (await rows('customers')).some(c => c.name === 'E2E Test Customer')), 'a new customer is saved on the server');
  await T(pa, "A.custOpen({dataset:{id:customers.find(function(c){return c.name==='E2E Test Customer'}).id}});render()"); await sleep(200);
  await pa.fill('#cu-phone', '0511111111'); await pa.click('#custcard button[type=submit]');
  ok(await waitFor(async () => (await rows('customers')).some(c => c.phone === '0511111111')), 'editing the customer reaches the server');
  const cid = (await rows('customers')).find(c => c.name === 'E2E Test Customer').id;
  await T(pa, "customers.splice(customers.findIndex(function(c){return c.id==='" + cid + "'}),1);render()");
  ok(await waitFor(async () => !(await rows('customers')).some(c => c.id === cid)), 'deleting removes it from the live list');
  ok(await waitFor(async () => ((await get('/api/trash')).list || []).some(x => x.doc === 'customers' && x.rid === cid)), 'the deleted customer is in the Recycle bin');
  const item = ((await get('/api/trash')).list || []).find(x => x.doc === 'customers' && x.rid === cid);
  if (item) { await post('/api/trash/restore', { id: item.id }); ok(await waitFor(async () => (await rows('customers')).some(c => c.id === cid && c.phone === '0511111111')), 'restoring brings the customer back with its edit'); }

  /* 3. a second screen sees it */
  const pb = await login('admin', 'Test#Admin2026');
  ok(await waitFor(async () => await T(pb, "customers.some(function(c){return c.id==='" + cid + "'})")), 'a second browser sees the restored customer');

  /* 4. a technician cannot reach admin routes */
  const tt = await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' });
  if (tt.token) {
    ok((await api(s, '/api/odoo/list?kind=custInvoices', null, tt.token)).error, 'a technician cannot read imported accounting history');
    ok((await api(s, '/api/files/audit', null, tt.token)).error, 'a technician cannot run the file audit');
    ok((await api(s, '/api/trash', null, tt.token)).error, 'a technician cannot open the Recycle bin');
    ok((await api(s, '/api/backups', null, tt.token)).error, 'a technician cannot see the backups');
  } else ok(false, 'the demo technician could not sign in');

  ok(errs.length === 0, 'no script errors in any browser' + (errs.length ? ': ' + errs[0] : ''));
  await br.close(); await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
