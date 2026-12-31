'use strict';
/*
 * Server-assigned numbers in the real app: two browsers create invoices, sales orders and payments at the same time.
 *   node server/tests/numbers-browser.test.js
 * Test server with made-up data (never live). Uses a TEST COPY of index.html with a one-line hook so the test can set up records.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-numb-');
const { TMP, ROOT, start, api, ready, stop, ok, sleep } = H;
const { chromium } = require('playwright');

(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, url = 'http://127.0.0.1:' + s.my + '/';
  const br = await chromium.launch(), errs = [];
  const open = async (who) => {
    const ctx = await br.newContext({ viewport: { width: 1300, height: 850 } }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(who + ': ' + e.message));
    await p.goto(url); await p.waitForSelector('input[type=password]'); const ins = await p.$$('input'); await ins[0].fill('admin'); await ins[1].fill('Test#Admin2026'); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-p="home"]', { timeout: 20000 }); await sleep(1200); return p;
  };
  const T = (p, c) => p.evaluate(c => window.__t(c), c);
  const pa = await open('A'), pb = await open('B');
  const N = 6;
  /* each browser has its own delivered sales orders, then both press "Create invoice" for all of them at the same moment */
  for (const [p, w] of [[pa, 'A'], [pb, 'B']])
    await T(p, "for(var k=0;k<" + N + ";k++){SO.list.push({id:'T-" + w + "'+k,cust:'Cust " + w + "',contact:'',phone:'',date:isoDay(0),del:isoDay(0),status:'delivered',lines:[{d:'Service',q:1,p:100,disc:0}],notes:'',qt:'',by:'t'})};render();0");
  await sleep(500);
  const click = (p, w) => p.evaluate(({ n, w }) => { for (let k = 0; k < n; k++) { const b = document.createElement('button'); b.setAttribute('data-act', 'soInvoice'); b.setAttribute('data-id', 'T-' + w + k); b.style.display = 'none'; document.getElementById('app').appendChild(b); b.click(); } }, { n: N, w });
  const rows = async () => { const st = await api(s, '/api/state', null, tk); const d = st.docs.invoices; return d && d.rows && d.rows[''] ? d.rows[''].map(r => Object.assign({ id: r.id }, r.d)) : []; };
  const old = new Set((await rows()).map(r => r.id));
  await Promise.all([click(pa, 'A'), click(pb, 'B')]);
  let inv = []; for (let k = 0; k < 40; k++) { await sleep(500); inv = (await rows()).filter(r => !old.has(r.id)); if (inv.length >= 2 * N) break; }
  const ids = inv.map(r => r.id).sort(), Y = new Date().getFullYear();
  ok(inv.length === 2 * N, 'all ' + 2 * N + ' invoices reached the server (' + inv.length + ')');
  ok(new Set(ids).size === ids.length && ids.every(x => new RegExp('^INV' + Y + '-\\d{4}$').test(x)), 'every invoice has its own number (' + ids[0] + ' to ' + ids[ids.length - 1] + ')');
  const nums = ids.map(x => +x.slice(-4)), min = Math.min(...nums);
  ok(Math.max(...nums) - min === 2 * N - 1, 'the numbers follow each other with no gap (' + min + ' to ' + Math.max(...nums) + ')');
  for (let k = 0; k < 30; k++) { const x = await T(pa, "invoices.length"), y = await T(pb, "invoices.length"); if (x === y && x === old.size + 2 * N) break; await sleep(500); }
  const la = await T(pa, "invoices.map(function(i){return i.id}).sort().join(',')"), lb = await T(pb, "invoices.map(function(i){return i.id}).sort().join(',')");
  ok(la === lb && la.split(',').length === old.size + 2 * N, 'both screens show the same ' + (old.size + 2 * N) + ' invoice numbers');
  const so = await T(pa, "SO.list.filter(function(o){return o.status==='invoiced'}).every(function(o){return invoices.some(function(i){return i.id===o.inv})})");
  ok(so === true, 'every sales order points to the invoice it created');

  /* a payment takes a payment number and a receipt number from the server */
  await T(pa, "var iv=invoices[0];iv.status='reported';state.page='invoices';state.invId=iv.id;state.pay=payNew(iv);state.pay.amount='50';state.pay.method='cash';render();0");
  await sleep(300);
  const pid = await T(pa, "invoices[0].id");
  await pa.evaluate(() => { const b = document.createElement('button'); b.setAttribute('data-act', 'paySave'); b.style.display = 'none'; document.getElementById('app').appendChild(b); b.click(); });
  await sleep(1500);
  if (process.env.DBG) console.log('   pay state:', await T(pa, "JSON.stringify(state.pay)"), await T(pa, "JSON.stringify(invoices.find(function(i){return i.id==='"+pid+"'}).payments||null)"));
  const pm = await T(pa, "(invoices.find(function(i){return i.id==='" + pid + "'}).payments||[])[0]||null");
  ok(pm && /^PAY-\d{4}$/.test(pm.id) && new RegExp('^RC' + Y + '-\\d{4}$').test(pm.rc), 'the payment has a server number and receipt number (' + (pm && pm.id) + ', ' + (pm && pm.rc) + ')');
  /* a save that does not create anything hands its number back, so there is no gap */
  const before = await api(s, '/api/next', { kinds: ['PAY'], req: 'probe1' }, tk);
  await api(s, '/api/next/release', { req: 'probe1', kinds: ['PAY'] }, tk);
  await pa.evaluate(() => { const b = document.createElement('button'); b.setAttribute('data-act', 'paySave'); b.style.display = 'none'; document.getElementById('app').appendChild(b); b.click(); });   // no payment form is open, so nothing is created
  await sleep(1200);
  const after = await api(s, '/api/next', { kinds: ['PAY'], req: 'probe2' }, tk);
  ok(after.nos.PAY.n === before.nos.PAY.n, 'an action that created nothing left no gap in the numbers (' + after.nos.PAY.id + ')');

  /* offline: no number is invented */
  await T(pb, "SO.list.push({id:'T-OFF',cust:'Cust B',contact:'',phone:'',date:isoDay(0),del:isoDay(0),status:'delivered',lines:[{d:'Service',q:1,p:100,disc:0}],notes:'',qt:'',by:'t'});render();0");
  const nBefore = await T(pb, "invoices.length");
  await pb.evaluate(() => { Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); const b = document.createElement('button'); b.setAttribute('data-act', 'soInvoice'); b.setAttribute('data-id', 'T-OFF'); b.style.display = 'none'; document.getElementById('app').appendChild(b); b.click(); });
  await sleep(500);
  ok(await T(pb, "invoices.length") === nBefore, 'with no connection the invoice is not created with a guessed number');

  ok(errs.length === 0, 'no script errors in either browser' + (errs.length ? ': ' + errs[0] : ''));
  await br.close(); await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
