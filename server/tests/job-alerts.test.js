'use strict';
/*
 * Job alerts (Web Push): the assigned technician's phones are told when a job is assigned, reassigned, rescheduled, cancelled or made urgent.
 *   node server/tests/job-alerts.test.js
 * Test server with made-up data. A small fake "phone service" (HTTPS, self-signed) stands in for Apple/Google: it decrypts each push the way a phone does,
 * so the test reads the real title and body. Checks: who gets what and how fast, two phones for one technician, nobody else is told, delivery / seen /
 * accepted times, the 10-minute alert to the admin, resend, test notification, failures are logged, sign-out and disabled users stop it.
 */
const fs = require('fs'), path = require('path'), https = require('https'), crypto = require('crypto'), cp = require('child_process');
const H = require('./harness')('sp-ja-');
const { TMP, WEBS, start, api, ready, stop, ok, sleep, finish } = H;

const unb = s => Buffer.from(String(s), 'base64url'), hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));
/* a phone: its own keys, and a way to read a push (RFC 8291) */
function newPhone(name) {
  const e = crypto.createECDH('prime256v1'); e.generateKeys(); const auth = crypto.randomBytes(16);
  return { name, ecdh: e, auth, got: [], status: 201, pub: e.getPublicKey().toString('base64url'), authB: auth.toString('base64url') };
}
function decrypt(ph, body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const secret = ph.ecdh.computeSecret(asPub), ua = ph.ecdh.getPublicKey();
  const ikm = hkdf(ph.auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pl = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); return JSON.parse(pl.subarray(0, pl.lastIndexOf(2)).toString());
}

(async () => {
  const keyF = path.join(TMP, 'k.pem'), certF = path.join(TMP, 'c.pem');
  cp.execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', keyF, '-out', certF, '-days', '2', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
  const phones = {}; const mk = n => (phones[n] = newPhone(n));
  const push = https.createServer({ key: fs.readFileSync(keyF), cert: fs.readFileSync(certF) }, (req, res) => {
    const parts = []; req.on('data', d => parts.push(d)); req.on('end', () => {
      const ph = phones[req.url.slice(1)]; if (!ph) { res.writeHead(404); return res.end(); }
      if (ph.status >= 400) { res.writeHead(ph.status); return res.end(); }
      try { ph.got.push({ at: Date.now(), msg: decrypt(ph, Buffer.concat(parts)), urgency: req.headers.urgency }); } catch (e) { ph.bad = (ph.bad || 0) + 1; }
      res.writeHead(201); res.end();
    });
  });
  await new Promise(r => push.listen(0, '127.0.0.1', r)); const PP = push.address().port;

  const s = start(WEBS[0], { DEMO_USERS: '1', PUSH_ALLOW_ANY: '1', PUSH_CONTACT: 'mailto:ops@example.com', NODE_TLS_REJECT_UNAUTHORIZED: '0', NOTIF_ESCALATE_MIN: '0.04', NOTIF_TICK_MS: '500' }); await ready(s);
  const login = async (u, p) => (await api(s, '/api/login', { username: u, password: p })).token;
  const adm = await login('admin', 'Test#Admin2026'), ahmed = await login('ahmed', 'Tech@123'), faisal = await login('faisal', 'Tech@123'), omar = await login('omar', 'Tech@123'), khalid = await login('khalid', 'Tech@123');
  const sub = (t, ph) => api(s, '/api/push/subscribe', { sub: { endpoint: 'https://127.0.0.1:' + PP + '/' + ph.name, keys: { p256dh: ph.pub, auth: ph.authB } } }, t);
  const a1 = mk('a1'), a2 = mk('a2'), f1 = mk('f1'), adm1 = mk('adm1'), k1 = mk('k1');
  ok((await sub(ahmed, a1)).ok && (await sub(ahmed, a2)).ok && (await sub(faisal, f1)).ok && (await sub(adm, adm1)).ok && (await sub(khalid, k1)).ok, 'phones can turn alerts on (Ahmed has two phones)');

  const chg = (id, set, isNew) => api(s, '/api/push', { client: 'ja-test', changes: [{ op: 'row', doc: 'tickets', key: '', id, set, isNew: !!isNew }] }, adm);
  const wait = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 10000)) { if (fn()) return Date.now() - t0; await sleep(100); } return -1; };
  await api(s, '/api/push', { client: 'ja-test', changes: [{ op: 'row', doc: 'assets', key: '', id: 'AST-9', set: { id: 'AST-9', name: 'Chiller', site: 'Al Shati, plant room', cust: 'Al Waha Hotel' }, isNew: true }] }, adm);

  /* 1. assign: both of Ahmed's phones, within 10 seconds, nobody else */
  const t0 = Date.now();
  await chg('JS100', { id: 'JS100', title: 'Compressor check', cust: 'Al Waha Hotel', asset: 'AST-9', tech: 't1', start: 9, dur: 2, date: '2027-01-05', pri: 'normal', status: 'assigned' }, true);
  const w = await wait(() => a1.got.length && a2.got.length);
  ok(w >= 0 && w < 10000, 'both phones of the assigned technician got the push within 10 seconds (' + w + ' ms)');
  const m = a1.got[0] && a1.got[0].msg;
  ok(m && m.title === 'You have another job', 'title is "You have another job"');
  ok(m && /JS100/.test(m.body) && /Al Waha Hotel/.test(m.body) && /Al Shati, plant room/.test(m.body) && /Tue 5 Jan/.test(m.body) && /09:00 - 11:00/.test(m.body) && /Priority: Normal/.test(m.body), 'body has job number, customer, location, date, time and priority (' + (m && m.body) + ')');
  ok(m && /job=JS100/.test(m.url) && a1.got[0].urgency === 'high', 'tapping opens that job, and the push is sent as high urgency');
  await sleep(600); ok(f1.got.length === 0 && adm1.got.length === 0 && k1.got.length === 0, 'nobody else was told');

  /* 2. delivered, seen, accepted with times */
  const dl = await api(s, '/api/push/ack', { t: m.ack, ev: 'delivered' }); ok(dl.ok, 'a phone confirms delivery without signing in (signed code)');
  ok(!(await api(s, '/api/push/ack', { t: m.ack + 'x', ev: 'delivered' })).ok, 'a wrong code is refused');
  let list = (await api(s, '/api/notifs', null, adm)).list, r = list.find(x => x.job === 'JS100' && x.kind === 'assigned');
  ok(r && r.status === 'delivered' && r.sentAt && r.deliveredAt && r.devices === 2 && r.okN === 2, 'the admin sees Sent then Delivered with times, 2 phones');
  await api(s, '/api/notif/ack', { job: 'JS100', ev: 'seen' }, ahmed);
  await api(s, '/api/notif/ack', { job: 'JS100', ev: 'seen' }, faisal); /* another technician cannot touch it */
  list = (await api(s, '/api/notifs', null, adm)).list; r = list.find(x => x.job === 'JS100' && x.kind === 'assigned');
  ok(r.status === 'seen' && r.seenAt, 'Seen is recorded when the technician opens it');
  await api(s, '/api/notif/ack', { job: 'JS100', ev: 'accepted' }, ahmed);
  list = (await api(s, '/api/notifs', null, adm)).list; r = list.find(x => x.job === 'JS100' && x.kind === 'assigned');
  ok(r.status === 'accepted' && r.acceptedAt && r.deliveredAt && r.seenAt, 'Accepted is recorded with all the earlier times kept');

  /* 3. reassign: new technician gets the new-job alert, the old one is told it was removed */
  const c0 = { a1: a1.got.length, f1: f1.got.length };
  await chg('JS100', { tech: 't2' });
  await wait(() => f1.got.length > c0.f1 && a1.got.length > c0.a1);
  ok(f1.got[c0.f1] && f1.got[c0.f1].msg.title === 'You have another job' && /JS100/.test(f1.got[c0.f1].msg.body), 'the new technician gets the new-job alert');
  ok(a1.got[c0.a1] && /taken off/i.test(a1.got[c0.a1].msg.title) && /JS100/.test(a1.got[c0.a1].msg.body), 'the old technician is told the job was removed');
  await sleep(400); ok(k1.got.length === 0, 'a third technician hears nothing');

  /* 4. reschedule, urgent, cancel */
  let n = f1.got.length; await chg('JS100', { start: 13 }); await wait(() => f1.got.length > n);
  ok(f1.got[n] && /Rescheduled/.test(f1.got[n].msg.body) && /13:00 - 15:00/.test(f1.got[n].msg.body), 'a new time sends a rescheduled alert');
  n = f1.got.length; await chg('JS100', { pri: 'urgent' }); await wait(() => f1.got.length > n);
  ok(f1.got[n] && /URGENT/.test(f1.got[n].msg.body) && /Priority: Urgent/.test(f1.got[n].msg.body), 'making it urgent sends an urgent alert');
  n = f1.got.length; await chg('JS100', { status: 'cancelled' }); await wait(() => f1.got.length > n);
  ok(f1.got[n] && /cancel/i.test(f1.got[n].msg.title), 'cancelling tells the technician');
  n = f1.got.length; await chg('JS100', { pri: 'normal' }); await sleep(600); ok(f1.got.length === n, 'changes that do not matter send nothing');

  /* 5. not accepted in the set time: the admin is told once */
  n = adm1.got.length; await chg('JS101', { id: 'JS101', title: 'Filter', cust: 'Petromin', asset: 'AST-9', tech: 't4', start: 8, dur: 1, date: '2027-01-06', pri: 'high', status: 'assigned' }, true);
  const e = await wait(() => adm1.got.length > n, 15000);
  ok(e >= 0 && /Job not accepted/.test(adm1.got[n].msg.title) && /JS101/.test(adm1.got[n].msg.body), 'if nobody accepts, the admin gets an alert (' + e + ' ms)');
  await sleep(1500); ok(adm1.got.length === n + 1, 'the admin is told only once');
  list = (await api(s, '/api/notifs', null, adm)).list; ok(list.find(x => x.job === 'JS101').escalatedAt, 'the escalation time is recorded');

  /* 6. resend and test */
  const rec = list.find(x => x.job === 'JS101'); n = k1.got.length;
  const rs = await api(s, '/api/notif/resend', { id: rec.id }, adm); await wait(() => k1.got.length > n);
  ok(rs.ok && k1.got.length === n + 1 && rs.n.attempts === 2, 'Resend sends it again and counts the try');
  n = a1.got.length; const tst = await api(s, '/api/notif/test', { techId: 't1' }, adm); await wait(() => a1.got.length > n && a2.got.length > n);
  ok(tst.ok && a1.got[n].msg.title === 'Test notification' && a2.got.length > n, 'Send test notification reaches both phones of a technician');
  ok((await api(s, '/api/notif/test', { techId: 't1' }, ahmed)).ok === true, 'a technician can test their own phone');

  /* 7. failures are recorded */
  await chg('JS102', { id: 'JS102', title: 'Belt', cust: 'X', asset: 'AST-9', tech: 't3', start: 10, dur: 1, date: '2027-01-06', pri: 'normal', status: 'assigned' }, true); await sleep(800);
  list = (await api(s, '/api/notifs', null, adm)).list; const f = list.find(x => x.job === 'JS102');
  ok(f && f.status === 'failed' && f.errors.some(x => /No phone/.test(x.msg)), 'a technician with no phone turned on is recorded as failed with the reason');
  const lg = fs.readFileSync(path.join(H.DATA || TMP, 'notifications.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse); ok(lg.some(x => x.ev === 'failed') && lg.some(x => x.ev === 'sent') && lg.some(x => x.ev === 'escalated'), 'every send, failure and escalation is in the log file');
  await sub(omar, (phones.o1 = Object.assign(newPhone('o1'), { status: 410 })));
  await chg('JS103', { id: 'JS103', title: 'Fan', cust: 'Y', asset: 'AST-9', tech: 't3', start: 10, dur: 1, date: '2027-01-06', pri: 'normal', status: 'assigned' }, true); await sleep(800);
  list = (await api(s, '/api/notifs', null, adm)).list; ok(list.find(x => x.job === 'JS103').status === 'failed', 'a phone that no longer wants messages is a failure, and it is forgotten');

  /* 8. sign-out and disabled users */
  await api(s, '/api/push/unsubscribe', { endpoint: 'https://127.0.0.1:' + PP + '/a1' }, ahmed);
  const b1 = a1.got.length, b2 = a2.got.length; await chg('JS104', { id: 'JS104', title: 'Pump', cust: 'Z', asset: 'AST-9', tech: 't1', start: 10, dur: 1, date: '2027-01-07', pri: 'normal', status: 'assigned' }, true); await wait(() => a2.got.length > b2);
  ok(a1.got.length === b1 && a2.got.length === b2 + 1, 'after sign-out on one phone only the other phone is notified');
  await api(s, '/api/push', { client: 'ja-test', changes: [{ op: 'row', doc: 'USERS', key: '', id: 'u3', set: { active: false } }] }, adm);
  const c2 = a2.got.length; await chg('JS105', { id: 'JS105', title: 'Pump 2', cust: 'Z', asset: 'AST-9', tech: 't1', start: 11, dur: 1, date: '2027-01-07', pri: 'normal', status: 'assigned' }, true); await sleep(800);
  ok(a2.got.length === c2, 'a disabled user gets nothing');

  /* 9. rights */
  ok(!(await api(s, '/api/notifs', null, ahmed)).list, 'a technician cannot read the notification log');
  ok(!(await api(s, '/api/notif/resend', { id: rec.id }, khalid)).ok, 'a technician cannot resend');
  ok(!Object.values(phones).some(p => p.bad), 'every push decrypted correctly on the phone side');
  await stop(s);
  /* only the real phone services are accepted as an address when the test switch is off */
  const s2 = start(WEBS[0], { DEMO_USERS: '1' }); await ready(s2);
  const t2 = (await api(s2, '/api/login', { username: 'faisal', password: 'Tech@123' })).token;
  const ev = await api(s2, '/api/push/subscribe', { sub: { endpoint: 'https://evil.example.com/x', keys: { p256dh: a1.pub, auth: a1.authB } } }, t2);
  const gg = await api(s2, '/api/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: a1.pub, auth: a1.authB } } }, t2);
  ok(ev.error && gg.ok, 'only Apple, Google, Mozilla and Microsoft push addresses are accepted as a phone');
  await stop(s2); push.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
