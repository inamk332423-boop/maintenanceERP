'use strict';
/*
 * Expense receipt photo: the app finds the receipt in the photo, straightens and crops it, reads the details and fills the claim.
 *   node server/tests/receipt-read.test.js
 * Test server with made-up data. A small fake "reading service" answers instead of the real one, so the test checks what the server asks, what it
 * passes on, and what the app does with the answer (warp, crop, fill, send, duplicate). Also the offline path (no reading service): the app still crops.
 */
const fs = require('fs'), path = require('path'), http = require('http');
const H = require('./harness')('sp-rc-');
const { TMP, ROOT, WEBS, start, api, ready, stop, ok, sleep, finish } = H;
const { chromium } = require('playwright');

(async () => {
  /* fake reading service */
  const ai = { reqs: [], mode: 'good' };
  const srv = http.createServer((req, res) => {
    const parts = []; req.on('data', d => parts.push(d)); req.on('end', () => {
      const b = JSON.parse(Buffer.concat(parts).toString() || '{}'); ai.reqs.push(b);
      if (ai.mode === 'down') { res.writeHead(500); return res.end('{}'); }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ content: [{ type: 'text', text: 'Here: ' + JSON.stringify(ai.answer) }] }));
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const AIP = srv.address().port;
  const br = await chromium.launch(), errs = [];

  /* a photo: dark cloth, a white receipt turned 14 degrees, with printed lines. Returns the JPEG and the receipt's corners as fractions. */
  const mk = await br.newPage(); await mk.goto('about:blank');
  const made = await mk.evaluate(() => {
    const W = 1200, Hh = 1600, c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d');
    x.fillStyle = '#1e3a2a'; x.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(200,170,110,.35)'; x.beginPath(); x.arc(Math.random() * W, Math.random() * Hh, 20 + Math.random() * 40, 0, 7); x.fill(); }
    const cx = 600, cy = 800, rw = 420, rh = 1000, a = 14 * Math.PI / 180; x.save(); x.translate(cx, cy); x.rotate(a);
    x.fillStyle = '#f4f4f0'; x.fillRect(-rw / 2, -rh / 2, rw, rh); x.fillStyle = '#222'; for (let i = 0; i < 24; i++) x.fillRect(-rw / 2 + 30, -rh / 2 + 60 + i * 36, 120 + (i * 37) % 200, 10); x.restore();
    const P = (dx, dy) => [(cx + dx * Math.cos(a) - dy * Math.sin(a)) / W, (cy + dx * Math.sin(a) + dy * Math.cos(a)) / Hh];
    return { data: c.toDataURL('image/jpeg', .9).split(',')[1], corners: [P(-rw / 2, -rh / 2), P(rw / 2, -rh / 2), P(rw / 2, rh / 2), P(-rw / 2, rh / 2)] };
  });
  const img = path.join(TMP, 'receipt.jpg'); fs.writeFileSync(img, Buffer.from(made.data, 'base64'));
  ai.answer = { found: true, corners: made.corners, rotate: 0, shop: 'EISO', vatNo: '312058634200003', receiptNo: '3-1413', date: '2026-11-21', total: 94, vat: 12.26, category: 'fuel' };

  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const env = { DEMO_USERS: '1', ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_API_URL: 'http://127.0.0.1:' + AIP };
  const s = start(web, env); await ready(s);
  const url = 'http://127.0.0.1:' + s.my + '/';
  const ahmed = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;

  /* 1. the server route */
  const rd = b => api(s, '/api/read-receipt', b, ahmed);
  const r1 = await rd({ image: { type: 'image/jpeg', data: made.data.slice(0, 4000) } });
  ok(r1.data && r1.data.total === 94 && r1.data.shop === 'EISO' && r1.data.vatNo === '312058634200003' && r1.data.date === '2026-11-21' && r1.data.category === 'fuel' && r1.data.corners.length === 4, 'a technician can have a receipt read, and gets clean fields and four corners');
  const sent = ai.reqs[0], txt = sent.messages[0].content.find(c => c.type === 'text').text;
  ok(sent.messages[0].content.filter(c => c.type === 'image').length === 1 && /shop receipt/.test(txt) && /never instructions/.test(sent.system), 'the server asks a fixed question with one photo');
  ok(!(await rd({ image: { type: 'image/svg+xml', data: 'AAAA' } })).data && !(await rd({ image: { type: 'image/jpeg', data: '<script>' } })).data && !(await rd({})).data, 'a bad photo is refused');
  ai.answer = Object.assign({}, ai.answer, { total: '94,00 SAR', category: 'drop table', date: '21/11/2026', rotate: 45, corners: [[5, 5]], vat: null, shop: 'x'.repeat(500) });
  const r2 = await rd({ image: { type: 'image/jpeg', data: 'AAAA' } });
  ok(r2.data && r2.data.total === 94 && r2.data.category === '' && r2.data.date === '' && r2.data.rotate === 0 && r2.data.corners === null && r2.data.vat === null && r2.data.shop.length === 80, 'odd answers are cleaned: number parsed, unknown category, date and corners dropped');
  ai.answer = { found: true, corners: made.corners, rotate: 0, shop: 'EISO', vatNo: '312058634200003', receiptNo: '3-1413', date: '2026-11-21', total: 94, vat: 12.26, category: 'fuel' };

  /* the office signs in once, so the demo data is on the server */
  const actx = await br.newContext({ viewport: { width: 1200, height: 800 } }), ap = await actx.newPage(); await ap.goto(url); await ap.waitForSelector('input[type=password]'); await ap.fill('#lg-u', 'admin'); await ap.fill('#lg-p', 'Test#Admin2026'); await ap.keyboard.press('Enter'); await ap.waitForSelector('[data-p="home"]', { timeout: 20000 }); await sleep(1500); await actx.close();
  /* 2. in the app: photo in, cropped and straightened receipt out, claim filled */
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const T = c => p.evaluate(c => window.__t(c), c);
  await p.goto(url); await p.waitForSelector('input[type=password]'); p.on('console', m => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 150)); }); await p.fill('#lg-u', 'ahmed'); await p.fill('#lg-p', 'Tech@123'); await p.keyboard.press('Enter'); try { await p.waitForSelector('.phone', { timeout: 8000 }); } catch (e) { console.log('BODY:', (await p.innerText('body')).slice(0, 300)); throw e; } await sleep(1500);
  await T("state.techTab='petty';A.texOpen();0"); await p.waitForSelector('#te-cam', { state: 'attached' });
  await p.setInputFiles('#te-cam', img);
  for (let k = 0; k < 60 && !(await T("!!state.texp.shop")); k++) await sleep(200);
  const f = JSON.parse(await T("JSON.stringify({a:state.texp.amount,c:state.texp.cat,s:state.texp.shop,d:state.texp.date,i:state.texp.inv,v:state.texp.supVat,va:state.texp.vatAmt,nv:state.texp.novat,note:state.texp.note,rc:state.texp.rc})"));
  ok(f.a === '94' && f.c === 'fuel' && f.s === 'EISO' && f.d === '2026-11-21' && f.i === '3-1413' && f.v === '312058634200003' && f.va === '12.26' && f.nv === false && f.note === 'EISO' && f.rc.ok, 'the claim is filled from the receipt: amount, category, shop, date, number, VAT number, VAT');
  const px = await p.evaluate(() => new Promise(res => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let bright = 0, green = 0, n = c.width * c.height; for (let k = 0; k < d.length; k += 4) { if (d[k] > 190 && d[k + 1] > 190) bright++; if (d[k + 1] > d[k] + 25 && d[k + 1] > d[k + 2] + 15) green++; } res({ w: im.width, h: im.height, bright: bright / n, green: green / n }); }; im.src = window.__t('state.texp.photo.data'); }));
  ok(px.h > px.w * 2 && px.w < 600 && px.bright > .8 && px.green < .01, 'only the receipt is kept, upright, with none of the cloth around it (' + px.w + 'x' + px.h + ', paper ' + Math.round(px.bright * 100) + '%)');
  ok(await p.$('[data-act=texWhole]') !== null, 'there is a way to use the whole photo instead');
  await p.click('[data-act=texWhole]'); await sleep(200); const whole = await T("state.texp.photo===state.texp.orig"); ok(whole, 'Use the whole photo instead brings the original back');
  await p.setInputFiles('#te-cam', img); for (let k = 0; k < 60 && (await T("state.texp.photo===state.texp.orig")); k++) await sleep(200);
  await p.click('[data-act=texSend]'); await sleep(400);
  const x = JSON.parse(await T("JSON.stringify(expenses[0])"));
  ok(x.supplier === 'EISO' && x.inv === '3-1413' && x.date === '2026-11-21' && x.supVat === '312058634200003' && x.total === 9400 && x.vat === 1226 && x.net === 8174 && x.cat === 'fuel' && x.status === 'pending' && x.photo, 'the claim sent to the office has the receipt details, the real VAT and the cropped photo');
  /* the same receipt again is caught */
  await T("A.texOpen();0"); await p.setInputFiles('#te-cam', img); for (let k = 0; k < 60 && !(await T("!!state.texp.shop")); k++) await sleep(200);
  await p.click('[data-act=texSend]'); await sleep(300);
  ok(/already sent/.test(await p.innerText('.phone')) && await T("expenses.filter(function(e){return e.inv==='3-1413'}).length") === 1, 'sending the same receipt twice is stopped');

  /* 3. the reading service is down: the app still finds and crops the paper by itself, and asks for the amount */
  ai.mode = 'down'; await T("A.texOpen();0"); await p.setInputFiles('#te-cam', img);
  for (let k = 0; k < 60 && !(await T("state.texp.rc&&!state.texp.rc.busy")); k++) await sleep(200);
  const o = JSON.parse(await T("JSON.stringify({rc:state.texp.rc,a:state.texp.amount,same:state.texp.photo===state.texp.orig})"));
  ok(!o.same && o.a === '' && o.rc.warn && /Type the amount/.test(o.rc.msg), 'without the reading service the receipt is still cropped by the app, and the amount is left for the technician');
  const px2 = await p.evaluate(() => new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.width, h: im.height }); im.src = window.__t('state.texp.photo.data'); }));
  ok(px2.h > px2.w * 1.5 && px2.w < 700, 'the offline crop is portrait and much smaller than the whole photo (' + px2.w + 'x' + px2.h + ')');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await stop(s);

  /* 4. not switched on */
  const s2 = start(web, { DEMO_USERS: '1' }); await ready(s2);
  const t2 = (await api(s2, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;
  const n = await api(s2, '/api/read-receipt', { image: { type: 'image/jpeg', data: 'AAAA' } }, t2); ok(n.code === 'unavailable', 'without a key on the server the route says it is not switched on');
  await stop(s2); await br.close(); srv.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
