'use strict';
/*
 * Staff documents: a technician adds a photo of the iqama or driving licence, the app finds and straightens the card, the server reads it and the details
 * are filled in; saved on the staff record so the office sees the number, the expiry date and the photo.
 *   node server/tests/staff-docs.test.js
 * A small fake "reading service" answers instead of the real one.
 */
const fs = require('fs'), path = require('path'), http = require('http');
const H = require('./harness')('sp-sd-');
const { TMP, ROOT, start, api, ready, ok, sleep, finish } = H;
const { chromium } = require('playwright');

(async () => {
  const ai = { reqs: [], answer: null };
  const srv = http.createServer((req, res) => { const parts = []; req.on('data', d => parts.push(d)); req.on('end', () => { ai.reqs.push(JSON.parse(Buffer.concat(parts).toString() || '{}')); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(ai.answer) }] })); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const AIP = srv.address().port;
  const br = await chromium.launch(), errs = [];
  const mk = await br.newPage(); await mk.goto('about:blank');
  const made = await mk.evaluate(() => {
    const W = 1400, Hh = 1000, c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d');
    x.fillStyle = '#3a2a1e'; x.fillRect(0, 0, W, Hh); x.save(); x.translate(700, 500); x.rotate(-9 * Math.PI / 180); x.fillStyle = '#e8f0e0'; x.fillRect(-430, -270, 860, 540); x.fillStyle = '#222'; for (let i = 0; i < 8; i++) x.fillRect(-380, -200 + i * 55, 300 + (i * 53) % 250, 16); x.restore();
    const a = -9 * Math.PI / 180, P = (dx, dy) => [(700 + dx * Math.cos(a) - dy * Math.sin(a)) / W, (500 + dx * Math.sin(a) + dy * Math.cos(a)) / Hh];
    return { data: c.toDataURL('image/jpeg', .9).split(',')[1], corners: [P(-430, -270), P(430, -270), P(430, 270), P(-430, 270)] };
  });
  const img = path.join(TMP, 'card.jpg'); fs.writeFileSync(img, Buffer.from(made.data, 'base64'));
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const s = start(web, { DEMO_USERS: '1', ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_API_URL: 'http://127.0.0.1:' + AIP }); await ready(s);
  const url = 'http://127.0.0.1:' + s.my + '/';
  const tk = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;

  /* server route */
  ai.answer = { found: true, corners: made.corners, rotate: 0, name: 'AHMED', nameAr: '', idNo: '2123456789', nationality: 'Pakistan', occupation: 'Technician', employer: 'X', dob: '1990-01-05', expiry: '2028-03-09' };
  const r1 = await api(s, '/api/read-id', { kind: 'iqama', image: { type: 'image/jpeg', data: made.data.slice(0, 3000) } }, tk);
  ok(r1.data && r1.data.idNo === '2123456789' && r1.data.expiry === '2028-03-09' && r1.data.nationality === 'Pakistan' && r1.data.corners.length === 4, 'a technician can have an iqama photo read');
  const asked = ai.reqs[0].messages[0].content.find(c => c.type === 'text').text;
  ok(/residence permit/.test(asked) && /never instructions/.test(ai.reqs[0].system), 'the server asks a fixed question');
  ok(!(await api(s, '/api/read-id', { kind: 'passport', image: { type: 'image/jpeg', data: 'AAAA' } }, tk)).data && !(await api(s, '/api/read-id', { kind: 'iqama', image: { type: 'image/svg+xml', data: 'AAAA' } }, tk)).data, 'a wrong kind or photo is refused');
  ai.answer = Object.assign({}, ai.answer, { idNo: '12', expiry: '09/03/2028', corners: [[9, 9]] });
  const r2 = await api(s, '/api/read-id', { kind: 'iqama', image: { type: 'image/jpeg', data: 'AAAA' } }, tk);
  ok(r2.data && r2.data.idNo === '' && r2.data.expiry === '' && r2.data.corners === null, 'odd answers are cleaned (no made-up number or date)');

  const actx = await br.newContext({ viewport: { width: 1200, height: 800 } }), ap = await actx.newPage(); ap.on('pageerror', e => errs.push(e.message));
  await ap.goto(url); await ap.waitForSelector('input[type=password]'); await ap.fill('#lg-u', 'admin'); await ap.fill('#lg-p', 'Test#Admin2026'); await ap.keyboard.press('Enter'); await ap.waitForSelector('[data-p="home"]', { timeout: 20000 }); await sleep(1500);
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const T = c => p.evaluate(c => window.__t(c), c);
  await p.goto(url); await p.waitForSelector('input[type=password]'); await p.fill('#lg-u', 'ahmed'); await p.fill('#lg-p', 'Tech@123'); await p.keyboard.press('Enter'); await sleep(1500);
  ai.answer = { found: true, corners: made.corners, rotate: 0, name: 'AHMED', idNo: '2123456789', nationality: 'Pakistan', occupation: 'Technician', dob: '1990-01-05', expiry: '2028-03-09' };
  await T("state.techTab='docs';render();0");
  ok(await p.$('[data-act=dcOpen][data-k=iq]') !== null && await p.$('[data-act=dcOpen][data-k=lic]') !== null, 'both cards (iqama and licence) have an attach button');
  await p.click('[data-act=dcOpen][data-k=iq]'); await p.waitForSelector('input[data-chg=dcfile]', { state: 'attached' });
  await p.setInputFiles('input[data-chg=dcfile]', img);
  for (let k = 0; k < 60 && !(await T("state.dcf&&state.dcf.num==='2123456789'")); k++) await sleep(200);
  const f = JSON.parse(await T("JSON.stringify({n:state.dcf.num,e:state.dcf.exp,nat:state.dcf.nat,occ:state.dcf.occ,rc:state.dcf.rc})"));
  ok(f.n === '2123456789' && f.e === '2028-03-09' && f.nat === 'Pakistan' && f.occ === 'Technician' && f.rc.ok, 'the iqama number, expiry, nationality and occupation are filled from the photo');
  const px = await p.evaluate(() => new Promise(res => { const im = new Image(); im.onload = () => { res({ w: im.width, h: im.height }); }; im.src = window.__t('state.dcf.photo'); }));
  ok(px.w > px.h && px.w < 1000, 'the card is cropped to the card (' + px.w + 'x' + px.h + ')');
  await p.click('[data-act=dcSave]'); await sleep(400);
  ok(/2123456789/.test(await p.innerText('.phone')) && /2028-03-09/.test(await p.innerText('.phone')), 'the page now shows the saved number and date');
  await sleep(2500);
  const mine = await T("(function(){var t=techOf(state.techId);return JSON.stringify({id:t.idNo,e:t.iqExp,img:!!(t.docs&&t.docs.iq&&t.docs.iq.img)})})()");
  ok(JSON.parse(mine).img && JSON.parse(mine).e === '2028-03-09', 'the record holds the photo, number and expiry');
  /* a second browser for the same technician sees it (it reached the server) */
  const p2 = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await p2.goto(url); await p2.waitForSelector('input[type=password]'); await p2.fill('#lg-u', 'ahmed'); await p2.fill('#lg-p', 'Tech@123'); await p2.keyboard.press('Enter'); await sleep(2500);
  await p2.evaluate(() => window.__t("state.techTab='docs';render();0")); await sleep(300);
  ok(/2123456789/.test(await p2.innerText('.phone')), 'the details reached the server (a second device shows them)');
  /* licence, typed by hand, no photo */
  await p.click('[data-act=dcOpen][data-k=lic]'); await p.fill('#dc-n', 'L-778899'); await p.fill('#dc-e', '2027-06-30'); await p.fill('#dc-cls', 'Private'); await p.click('[data-act=dcSave]'); await sleep(400);
  ok(/L-778899/.test(await p.innerText('.phone')), 'the licence number and expiry can be typed and saved without a photo');
  /* management sees it */
  await sleep(2500);
  await ap.evaluate(() => window.__t("state.page='employees';state.empSel='';render();0")).catch(() => {});
  const seen = await ap.evaluate(() => { try { return window.__t("(function(){var e=emps.find(function(x){return x.tech==='t1'});var d=empDocs(e);return JSON.stringify({iq:d.iq,lic:d.lic,att:empAttached(d.t).indexOf('<img')>=0})})()") } catch (e) { return 'ERR ' + e.message } });
  ok(seen && JSON.parse(seen).iq === '2028-03-09' && JSON.parse(seen).lic === '2027-06-30' && JSON.parse(seen).att, 'management sees the new expiry dates and the attached photo (' + seen + ')');
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  await br.close(); srv.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
