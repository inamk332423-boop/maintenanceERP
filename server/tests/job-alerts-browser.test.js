'use strict';
/*
 * Job alerts in the real app (browser): the technician screen is an app shell, the alarm and Accept/View, the badge, a tapped notification opens its job,
 * iPhone steps, and the office page with Resend and Send test notification.
 *   node server/tests/job-alerts-browser.test.js
 * Test server with made-up data (never live). A real phone push cannot be made in a test browser (it needs Apple or Google); the server side is
 * tested in job-alerts.test.js with a fake phone service. Uses a TEST COPY of index.html with a one-line hook.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-jab-');
const { TMP, ROOT, start, api, ready, stop, ok, sleep, finish } = H;
const { chromium, devices } = require('playwright');

(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const url = 'http://127.0.0.1:' + s.my + '/', br = await chromium.launch(), errs = [];
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const T = (p, c) => p.evaluate(c => window.__t(c), c);
  const signIn = async (p, u, pw, sel) => { await p.goto(url); await p.waitForSelector('input[type=password]'); const ins = await p.$$('input'); await ins[0].fill(u); await ins[1].fill(pw); await p.keyboard.press('Enter'); await p.waitForSelector(sel || '[data-p="home"]', { timeout: 20000 }); await sleep(1200); };

  /* office: assign a job to Ahmed (t1). Nobody has turned alerts on, so the record says Failed and why. */
  const actx = await br.newContext({ viewport: { width: 1300, height: 850 } }), ap = await actx.newPage(); ap.on('pageerror', e => errs.push('A: ' + e.message));
  await signIn(ap, 'admin', 'Test#Admin2026');
  await T(ap, "tickets.push({id:'JS900',title:'Pump check',cust:'Al Waha Hotel',asset:'AST-0087',pri:'urgent',type:'CM',status:'assigned',tech:'t1',start:9,dur:2,date:isoDay(0),slaAt:0,parts:[],photos:{},local:null,events:[ev('Now','Created')]});0");
  let rec = null; for (let k = 0; k < 30 && !rec; k++) { await sleep(400); rec = ((await api(s, '/api/notifs', null, tk)).list || []).find(x => x.job === 'JS900'); }
  ok(rec && rec.status === 'failed' && rec.errors.some(e => /No phone/.test(e.msg)), 'assigning a job on the office screen makes an alert record; with no phone turned on it is Failed and says why');

  /* office page */
  await T(ap, "state.page='jobalerts';render();0"); await sleep(1500);
  const txt = await ap.innerText('main');
  ok(/JS900/.test(txt) && /Failed/.test(txt) && /Resend notification/.test(txt) && /Send test notification/.test(txt), 'the Job alerts page lists it with status, Resend notification and Send test notification');
  await ap.selectOption('#ja-t', 't1'); await ap.click('[data-act=jaTest]'); await sleep(1500);
  ok(((await api(s, '/api/notifs', null, tk)).list || []).some(x => x.kind === 'test' && x.tid === 't1'), 'Send test notification makes a logged test record');
  await ap.click('[data-act=jaResend][data-id="' + rec.id + '"]'); await sleep(1200);
  ok(((await api(s, '/api/notifs', null, tk)).list || []).some(x => x.job === 'JS900' && x.attempts >= 2), 'Resend notification tries again and counts it');

  /* technician on an iPhone-sized screen, opened from a tapped notification (?job=...) */
  const tctx = await br.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }), tp = await tctx.newPage(); tp.on('pageerror', e => errs.push('T: ' + e.message));
  await tp.addInitScript(() => { window.__badge = []; navigator.setAppBadge = n => { window.__badge.push(n); return Promise.resolve(); }; navigator.clearAppBadge = () => { window.__badge.push(0); return Promise.resolve(); }; });
  await tp.goto(url + '?job=JS900&n=x'); await tp.waitForSelector('input[type=password]'); const ins = await tp.$$('input'); await ins[0].fill('ahmed'); await ins[1].fill('Tech@123'); await tp.keyboard.press('Enter');
  await tp.waitForSelector('.phone', { timeout: 20000 });
  for (let k = 0; k < 30 && (await T(tp, "state.jobId")) !== 'JS900'; k++) await sleep(300);
  ok(await T(tp, "state.jobId") === 'JS900' && await T(tp, "state.techTab") === 'jobs', 'tapping a notification signs in if needed and opens that job');
  const m = await tp.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, pos: getComputedStyle(document.body).position, cls: document.body.className, pw: document.querySelector('.phone').getBoundingClientRect().width }));
  ok(/techapp/.test(m.cls) && m.pos === 'fixed' && m.sh <= m.ih && m.pw === 390, 'the technician screen is an app shell: full width, no page scrolling (' + JSON.stringify(m) + ')');

  /* a push arrives while the app is open: alarm screen with View and Accept */
  await T(tp, "state.jobId=null;state.techTab='home';render();0");
  await tp.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'job-alert', kind: 'assigned', tag: 'job-JS900', title: 'You have another job', body: 'x', url: '/?job=JS900', nid: 'x' } })));
  for (let k = 0; k < 20 && !(await tp.$('.nfov')); k++) await sleep(300);
  ok(await tp.$('.nfov') !== null, 'while the app is open the full-screen alert appears');
  ok(JSON.stringify(await tp.evaluate(() => [...document.querySelectorAll('.nfov button')].map(b => b.textContent.trim()))) === '["View","Accept","Reject"]', 'it offers View, Accept and Reject');
  ok(await T(tp, "nfTimer!==null"), 'the alarm is ringing');
  const badge = await tp.evaluate(() => window.__badge); await sleep(1700); const badge2 = await tp.evaluate(() => window.__badge);
  ok(badge2.some(n => n > 0), 'the app icon badge shows the unread count (' + JSON.stringify(badge2) + ')');
  await tp.click('[data-act=nfAck]'); await sleep(1500);
  ok(await T(tp, "nfTimer===null") && !(await tp.$('.nfov')), 'Accept stops the alarm and closes the alert');
  const acc = ((await api(s, '/api/notifs', null, tk)).list || []).find(x => x.job === 'JS900' && x.kind === 'assigned');
  ok(acc && acc.status === 'accepted' && acc.acceptedAt && acc.seenAt, 'the office sees Seen and Accepted with times (' + (acc && acc.status) + ')');
  await sleep(1700); ok((await tp.evaluate(() => window.__badge)).slice(-1)[0] === 0, 'the badge clears when nothing is waiting');

  /* the technician turns a job down with a reason: the office is told, the repeats and the 10-minute alert stop */
  await T(ap, "tickets.push({id:'JS901',title:'Valve',cust:'Al Waha Hotel',asset:'AST-0087',pri:'normal',type:'CM',status:'assigned',tech:'t1',start:13,dur:1,date:isoDay(0),slaAt:0,parts:[],photos:{},local:null,events:[ev('Now','Created')]});0");
  for (let k = 0; k < 30 && !((await api(s, '/api/notifs', null, tk)).list || []).some(x => x.job === 'JS901'); k++) await sleep(300);
  await tp.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'job-alert', kind: 'assigned', tag: 'job-JS901', title: 'You have another job', body: 'x', url: '/?job=JS901', nid: 'y' } })));
  for (let k = 0; k < 20 && !(await tp.$('.nfov [data-act=nfRejOpen]')); k++) await sleep(300);
  ok(await tp.$('.nfov [data-act=nfRejOpen]') !== null, 'the full-screen alert also has a Reject button');
  await tp.click('.nfov [data-act=nfRejOpen]'); await tp.waitForSelector('#nr-r'); await sleep(300);
  ok(await T(tp, "nfTimer===null"), 'Reject stops the alarm and opens the reason form');
  await tp.fill('#nr-n', 'far away'); await tp.click('[data-act=nfRejSend]'); await sleep(1500);
  const rj = ((await api(s, '/api/notifs', null, tk)).list || []).find(x => x.job === 'JS901' && x.kind === 'assigned');
  ok(rj && rj.status === 'rejected' && rj.rejectedAt && /Busy with another job: far away/.test(rj.rejectReason), 'the office record says Rejected with the reason and the time (' + (rj && rj.status) + ')');
  ok(/Rejected/.test(await tp.innerText('.phone')), 'the technician sees the alert as Rejected');
  ok(!(await api(s, '/api/notif/resend', { id: rj.id }, tk)).ok, 'a rejected job cannot be re-sent until it is given to someone else');
  await T(ap, "state.page='jobalerts';render();0"); await sleep(1500); await ap.click('[data-act=jaRefresh]'); await sleep(1200);
  ok(/Rejected/.test(await ap.innerText('main')) && /far away/.test(await ap.innerText('main')), 'the Job alerts page shows Rejected and the reason');
  await sleep(4500);
  ok(((await api(s, '/api/notifs', null, tk)).list || []).find(x => x.id === rj.id).escalatedAt === undefined, 'a rejected job is not also reported as not accepted');

  /* iPhone, opened in Safari and not yet on the Home Screen: the steps are shown instead of a button that cannot work */
  const ictx = await br.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }), ip = await ictx.newPage(); ip.on('pageerror', e => errs.push('I: ' + e.message));
  await signIn(ip, 'ahmed', 'Tech@123', '.phone');
  await T(ip, "LIVE.on=true;render();0"); await sleep(400);
  const itxt = await ip.innerText('body');
  ok(/Add to Home Screen/.test(itxt), 'on an iPhone outside the Home Screen the steps to add the app are shown');
  ok(!/Enable alarm sound/.test(itxt) && await T(ip, "soundOn()") === true, 'the alarm sound is on by default: there is no question and no sound button to press');
  await ip.mouse.click(200, 400); await sleep(300);
  ok(await T(ip, "!!nfBeep.c&&nfBeep.c.state==='running'"), 'the first touch of the screen switches the audio on by itself');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await br.close(); await stop(s); finish();
})().catch(e => { console.error(e); process.exit(1); });
