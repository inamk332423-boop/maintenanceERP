'use strict';
/*
 * Server-assigned numbers: many screens ask for invoice, receipt, payment, quotation and sales-order numbers at once.
 *   node server/tests/numbers.test.js
 * Test server, made-up data. Checks: no number is ever given twice, none is skipped, a retry gets the same number, an unused number
 * is handed back, numbers already in the data are never reused, a restart keeps the counters, other users' rights, and the off switch.
 */
const H = require('./harness')('sp-num-');
const { WEBS, start, api, ready, stop, ok } = H;

(async () => {
  let s = start(WEBS[0], { DEMO_USERS: '1' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const Y = new Date().getFullYear();
  const next = (kinds, req, t) => api(s, '/api/next', { kinds, req }, t || tk);
  const push = (changes) => api(s, '/api/push', { client: 'num-test', changes }, tk);

  /* 1. existing documents: the first number is above everything already used (legacy counters and rows) */
  await push([
    { op: 'row', doc: 'invoices', key: '', id: 'INV' + Y + '-0041', set: { id: 'INV' + Y + '-0041', cust: 'A', status: 'draft', payments: [{ id: 'PAY-0017', rc: 'RC' + Y + '-0009', amount: 5 }] }, isNew: true },
    { op: 'row', doc: 'QT', key: 'list', id: 'QT00012', set: { id: 'QT00012', cust: 'A' }, isNew: true },
    { op: 'row', doc: 'SO', key: 'list', id: 'SO' + Y + '-0003', set: { id: 'SO' + Y + '-0003', cust: 'A' }, isNew: true }
  ]);
  const a = await next(['INV', 'RC', 'PAY', 'QT', 'SO'], 'r1'); if (!a.nos) console.log('   reply:', JSON.stringify(a));
  ok(a.nos.INV.id === 'INV' + Y + '-0042' && a.nos.RC.id === 'RC' + Y + '-0010' && a.nos.PAY.id === 'PAY-0018' && a.nos.QT.id === 'QT00013' && a.nos.SO.id === 'SO' + Y + '-0004',
    'the first numbers are above the ones already used (' + ['INV', 'RC', 'PAY', 'QT', 'SO'].map(k => a.nos[k] && a.nos[k].id).join(', ') + ')');

  /* 2. a retry with the same request id gets the same numbers and does not use up another */
  const a2 = await next(['INV', 'RC', 'PAY', 'QT', 'SO'], 'r1');
  ok(JSON.stringify(a2) === JSON.stringify(a), 'a retry with the same request gets the same numbers');
  const a3 = await next(['INV'], 'r2');
  ok(a3.nos.INV.id === 'INV' + Y + '-0043', 'the next request gets the next number, with no gap (' + a3.nos.INV.id + ')');

  /* 3. 40 requests at the same time: all different, one after another */
  const all = await Promise.all(Array.from({ length: 40 }, (_, i) => next(['INV'], 'p' + i)));
  const ns = all.map(r => r.nos.INV.n).sort((x, y) => x - y);
  ok(new Set(ns).size === 40 && ns[0] === 44 && ns[39] === 83, '40 requests at once gave 40 different numbers with no gap (' + ns[0] + ' to ' + ns[39] + ')');

  /* 4. an unused number is handed back, but only if nobody took a later one */
  const r1 = await next(['INV'], 'rel1');
  const rel = await api(s, '/api/next/release', { req: 'rel1', kinds: ['INV'] }, tk);
  const r2 = await next(['INV'], 'rel2');
  ok(rel.released.includes('INV') && r2.nos.INV.n === r1.nos.INV.n, 'an unused number was handed back and the next request got it (' + r1.nos.INV.id + ')');
  const r3 = await next(['INV'], 'rel3'), r4 = await next(['INV'], 'rel4');
  const rel2 = await api(s, '/api/next/release', { req: 'rel3', kinds: ['INV'] }, tk);
  ok(rel2.released.length === 0 && r4.nos.INV.n === r3.nos.INV.n + 1, 'a number is not handed back when a later one was already taken (no number is reused)');

  /* 5. a number is never given that already exists in the data, even if a stale browser created it */
  const used = r4.nos.INV.n + 1;
  await push([{ op: 'row', doc: 'invoices', key: '', id: 'INV' + Y + '-' + String(used + 4).padStart(4, '0'), set: { cust: 'B', status: 'draft' }, isNew: true }]);
  const r5 = await next(['INV'], 'x5');
  ok(r5.nos.INV.n === used + 5, 'a number created by an old browser is skipped, never repeated (' + r5.nos.INV.id + ')');

  /* 6. counters survive a restart and are hidden from browsers */
  const st = await api(s, '/api/state', null, tk);
  ok(!JSON.stringify(Object.keys(st.docs || {})).includes('SEQ'), 'the counters are not sent to browsers');
  const bad = await push([{ op: 'val', doc: 'SEQ', key: 'INV:' + Y, v: 1 }]);
  const r6 = await next(['INV'], 'x6');
  ok(r6.nos.INV.n === r5.nos.INV.n + 1, 'a browser cannot set or lower a counter');
  await stop(s); s = start(WEBS[0], { DEMO_USERS: '1' }); await ready(s);
  const tk2 = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const r7 = await api(s, '/api/next', { kinds: ['INV', 'PAY'], req: 'x7' }, tk2);
  ok(r7.nos.INV.n === r6.nos.INV.n + 1 && r7.nos.PAY.id === 'PAY-0019', 'after a restart the numbers carry on (' + r7.nos.INV.id + ', ' + r7.nos.PAY.id + ')');

  /* 7. rights */
  ok((await api(s, '/api/next', { kinds: ['NOPE'], req: 'z' }, tk2)).error, 'an unknown kind is refused');
  ok((await api(s, '/api/next', { kinds: ['INV'], req: 'z' }, null)).error, 'a request that is not signed in is refused');
  const tech = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;
  if (tech) ok((await api(s, '/api/next', { kinds: ['INV'], req: 'z' }, tech)).error, 'a technician cannot take an invoice number');
  const lim = (await api(s, '/api/login', { username: 'office', password: 'Office@123' })).token;
  if (lim) ok(!(await api(s, '/api/next', { kinds: ['INV'], req: 'z2' }, lim)).error, 'office staff can take an invoice number');
  await stop(s);

  /* 8. the off switch: the server hands out nothing and the browsers number as before */
  s = start(WEBS[0], { SERVER_NUMBERS: '0' }); await ready(s);
  const tk3 = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  ok((await api(s, '/api/next', { kinds: ['INV'], req: 'o' }, tk3)).off === true, 'SERVER_NUMBERS=0 switches server numbering off');
  await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
