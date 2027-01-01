'use strict';
/*
 * Web Push "refused (403)": the signing header is built and checked the way Apple and Google check it, the reason a push service gives is kept,
 * and a phone that subscribed with an old key is told to turn alerts on again.
 *   node server/tests/push-vapid.test.js
 */
const fs = require('fs'), path = require('path'), https = require('https'), crypto = require('crypto'), cp = require('child_process');
const H = require('./harness')('sp-vp-');
const { TMP, WEBS, start, api, ready, ok, sleep, finish } = H;
const WP = require('../webpush');

(async () => {
  /* unit: header */
  const v = WP.newVapid(), ep = 'https://web.push.apple.com/abc';
  ok(WP.checkHeader(WP.vapidHeader(v, ep, 'https://api.example.com'), v, ep).ok, 'a header with an https contact passes every check');
  ok(WP.checkHeader(WP.vapidHeader(v, ep, 'mailto:ops@example.com'), v, ep).ok, 'a header with a mailto contact passes every check');
  ok(!WP.checkHeader(WP.vapidHeader(v, ep, 'mailto:admin@localhost'), v, ep).ok && !WP.subjectOk('mailto:admin@localhost') && !WP.subjectOk('admin@example.com') && !WP.subjectOk('http://x.com'), 'mailto:admin@localhost (the old default) is recognised as invalid');
  const other = WP.newVapid(); ok(!WP.checkHeader(WP.vapidHeader(v, ep, 'https://a.example.com'), other, ep).ok, 'a header signed with another key fails');

  const keyF = path.join(TMP, 'k.pem'), certF = path.join(TMP, 'c.pem');
  cp.execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', keyF, '-out', certF, '-days', '2', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
  const seen = []; let mode = 'apple';
  const push = https.createServer({ key: fs.readFileSync(keyF), cert: fs.readFileSync(certF) }, (req, res) => {
    req.resume(); req.on('end', () => {
      const h = req.headers.authorization || '', m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(h), sub = m ? JSON.parse(Buffer.from(m[2], 'base64url')).sub : '';
      seen.push({ sub, k: m && m[4] });
      if (mode === 'down') { res.writeHead(403, { 'content-type': 'application/json' }); return res.end('{"reason":"BadJwtToken"}'); }
      if (!WP.subjectOk(sub)) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end('{"reason":"BadJwtToken"}'); }
      res.writeHead(201); res.end();
    });
  });
  await new Promise(r => push.listen(0, '127.0.0.1', r)); const PP = push.address().port;

  const s = start(WEBS[0], { DEMO_USERS: '1', PUSH_ALLOW_ANY: '1', NODE_TLS_REJECT_UNAUTHORIZED: '0', PUSH_CONTACT: 'mailto:admin@localhost' }); await ready(s);
  const admin = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, ahmed = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;
  const key = (await api(s, '/api/push/key', null, ahmed)).key;
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  const subBody = k => ({ sub: { endpoint: 'https://127.0.0.1:' + PP + '/p1', keys: { p256dh: e.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }, key: k });
  ok((await api(s, '/api/push/subscribe', subBody(key), ahmed)).ok, 'a phone subscribes with the server key');

  /* 1. no usable contact address (invalid PUSH_CONTACT, server reached by an IP): the admin is told exactly that */
  let chk = await api(s, '/api/push/check', null, admin);
  ok(chk.subjectOk === false && chk.subject === '', 'the check says there is no valid contact address');
  const t1 = await api(s, '/api/notif/test', { techId: 't1' }, admin); await sleep(1500);
  const n1 = ((await api(s, '/api/notifs', null, admin)).list || []).find(x => x.kind === 'test');
  ok(n1 && n1.status === 'failed' && /no valid contact address/.test(JSON.stringify(n1.errors)), 'the failure names the real problem (' + JSON.stringify(n1 && n1.errors).slice(0, 120) + ')');
  ok(seen.length === 0, 'nothing is sent with a contact the push services would refuse');

  /* 2. reached through the public web address: that address becomes the contact, and the push is accepted */
  await new Promise(r => { const q = require('http').request({ host: '127.0.0.1', port: s.my, path: '/api/push/subscribe', method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ahmed, origin: 'https://api.example.com' } }, x => { x.resume(); x.on('end', r); }); q.end(JSON.stringify(subBody(key))); });
  chk = await api(s, '/api/push/check', null, admin);
  ok(chk.subjectOk && chk.subject === 'https://api.example.com' && chk.phones.length === 1 && chk.phones[0].header === 'valid' && chk.phones[0].sameKey === true, 'the contact is the public address and the header checks out for the phone');
  await api(s, '/api/notif/test', { techId: 't1' }, admin); await sleep(1500);
  ok(seen.length === 1 && seen[0].sub === 'https://api.example.com' && seen[0].k === key, 'the service received a valid contact and the server public key');
  const n2 = ((await api(s, '/api/notifs', null, admin)).list || []).filter(x => x.kind === 'test').sort((a, b) => b.at - a.at)[0];
  ok(n2 && n2.status === 'sent', 'the alert is accepted by the push service');

  /* 3. the service refuses: the full reason is kept */
  mode = 'down'; await api(s, '/api/notif/test', { techId: 't1' }, admin); await sleep(1500);
  const n3 = ((await api(s, '/api/notifs', null, admin)).list || []).filter(x => x.kind === 'test').sort((a, b) => b.at - a.at)[0];
  ok(n3 && /403: .*BadJwtToken/.test(JSON.stringify(n3.errors)), 'the refusal shows the reason the service gave (' + JSON.stringify(n3 && n3.errors).slice(0, 140) + ')');
  chk = await api(s, '/api/push/check', null, admin);
  ok(chk.lastRefused && chk.lastRefused.status === 403 && /BadJwtToken/.test(chk.lastRefused.body), 'the check page shows the last refusal');

  /* 4. a phone that subscribed with another key is told to turn alerts on again, and the page says so */
  mode = 'apple';
  await api(s, '/api/push/subscribe', subBody(WP.newVapid().pub), ahmed);
  chk = await api(s, '/api/push/check', null, admin);
  ok(chk.oldKeyPhones === 1, 'a phone on an older key is counted');
  await api(s, '/api/notif/test', { techId: 't1' }, admin); await sleep(1500);
  const n4 = ((await api(s, '/api/notifs', null, admin)).list || []).filter(x => x.kind === 'test').sort((a, b) => b.at - a.at)[0];
  ok(n4 && /older key/.test(JSON.stringify(n4.errors)), 'the alert says the phone must turn notifications on again');
  await api(s, '/api/push/subscribe', subBody(key), ahmed);
  chk = await api(s, '/api/push/check', null, admin);
  ok(chk.oldKeyPhones === 0, 'after the phone subscribes again with the current key it is fine');
  ok((await api(s, '/api/push/check', null, ahmed)).error, 'only an admin can open the check');
  push.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
