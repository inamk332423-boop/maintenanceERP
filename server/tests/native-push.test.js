'use strict';
/*
 * Native app alerts (server side): Apple APNs and Google FCM senders, phone registration, repeats until accepted, failures, sign-out.
 *   node server/tests/native-push.test.js
 * Test server with made-up data. Fake "Apple" (HTTP/2) and fake "Google" (sign-in and send) run on this computer with a self-signed certificate.
 * They check the signed keys the way the real services do (ES256 for Apple, RS256 for Google), so a wrong key or header fails here.
 */
const fs = require('fs'), path = require('path'), https = require('https'), http2 = require('http2'), crypto = require('crypto'), cp = require('child_process');
const H = require('./harness')('sp-np-');
const { TMP, WEBS, start, api, ready, stop, ok, sleep, finish } = H;

(async () => {
  const keyF = path.join(TMP, 'k.pem'), certF = path.join(TMP, 'c.pem');
  cp.execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', keyF, '-out', certF, '-days', '2', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
  const tls = { key: fs.readFileSync(keyF), cert: fs.readFileSync(certF) };
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const p8 = ec.privateKey.export({ type: 'pkcs8', format: 'pem' }), rsaPem = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const DATA = path.join(TMP, 'data'); fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'apns.json'), JSON.stringify({ keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'com.servicepro.technician', key: p8 }));
  fs.writeFileSync(path.join(DATA, 'fcm.json'), JSON.stringify({ project_id: 'sp-test', client_email: 'svc@sp-test.iam.example', private_key: rsaPem }));
  const unb = s => Buffer.from(s, 'base64url');

  /* fake Apple */
  const apple = { got: [], badAuth: 0 };
  const as = http2.createSecureServer(tls, (req, res) => {
    const parts = []; req.on('data', d => parts.push(d)); req.on('end', () => {
      const h = req.headers, tok = String(h.authorization || '').replace(/^bearer /, '').split('.');
      let good = false; try { const hd = JSON.parse(unb(tok[0])), cl = JSON.parse(unb(tok[1])); good = hd.alg === 'ES256' && hd.kid === 'KEY1234567' && cl.iss === 'TEAM123456' && crypto.verify('sha256', Buffer.from(tok[0] + '.' + tok[1]), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, unb(tok[2])); } catch (e) {}
      if (!good) { apple.badAuth++; res.writeHead(403, { 'content-type': 'application/json' }); return res.end('{"reason":"InvalidProviderToken"}'); }
      const token = req.url.split('/').pop();
      if (token.startsWith('dead')) { res.writeHead(410, { 'content-type': 'application/json' }); return res.end('{"reason":"Unregistered"}'); }
      apple.got.push({ at: Date.now(), token, url: req.url, h, body: JSON.parse(Buffer.concat(parts).toString()) }); res.writeHead(200); res.end();
    });
  });
  await new Promise(r => as.listen(0, '127.0.0.1', r));

  /* fake Google */
  const google = { got: [], tokenCalls: 0, badAuth: 0 };
  const gs = https.createServer(tls, (req, res) => {
    const parts = []; req.on('data', d => parts.push(d)); req.on('end', () => {
      const body = Buffer.concat(parts).toString();
      if (req.url === '/token') {
        google.tokenCalls++; const f = new URLSearchParams(body), a = String(f.get('assertion')).split('.'); let good = false;
        try { const cl = JSON.parse(unb(a[1])); good = f.get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' && cl.iss === 'svc@sp-test.iam.example' && /firebase\.messaging/.test(cl.scope) && crypto.verify('sha256', Buffer.from(a[0] + '.' + a[1]), rsa.publicKey, unb(a[2])); } catch (e) {}
        if (!good) { google.badAuth++; res.writeHead(400); return res.end('{}'); }
        res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ access_token: 'goog-token-1', expires_in: 3600 }));
      }
      if (req.url === '/v1/projects/sp-test/messages:send') {
        if (req.headers.authorization !== 'Bearer goog-token-1') { google.badAuth++; res.writeHead(401); return res.end('{}'); }
        const m = JSON.parse(body).message;
        if (m.token.startsWith('dead')) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } })); }
        google.got.push({ at: Date.now(), m }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"name":"projects/sp-test/messages/1"}');
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise(r => gs.listen(0, '127.0.0.1', r));
  const AP = as.address().port, GP = gs.address().port;

  const env = { DEMO_USERS: '1', PUSH_ALLOW_ANY: '1', PUSH_CONTACT: 'mailto:ops@example.com', NODE_TLS_REJECT_UNAUTHORIZED: '0', APNS_URL: 'https://127.0.0.1:' + AP, FCM_URL: 'https://127.0.0.1:' + GP, FCM_TOKEN_URL: 'https://127.0.0.1:' + GP + '/token', NOTIF_ESCALATE_MIN: '0.2', NOTIF_TICK_MS: '200', NOTIF_REPEAT_MS: '800', NOTIF_REPEAT_MAX: '3' };
  const s = start(WEBS[0], env); await ready(s);
  const login = async (u, p) => (await api(s, '/api/login', { username: u, password: p })).token;
  const adm = await login('admin', 'Test#Admin2026'), ahmed = await login('ahmed', 'Tech@123'), faisal = await login('faisal', 'Tech@123'), khalid = await login('khalid', 'Tech@123');
  const hex = c => c.repeat(64), iosA = hex('a'), iosF = hex('b'), andA = 'A'.repeat(20) + ':' + 'x'.repeat(100), andF = 'F'.repeat(20) + ':' + 'y'.repeat(100);
  const dev = (t, platform, token) => api(s, '/api/push/device', { platform, token, app: 'test' }, t);
  const chg = (id, set, isNew) => api(s, '/api/push', { client: 'np-test', changes: [{ op: 'row', doc: 'tickets', key: '', id, set, isNew: !!isNew }] }, adm);
  const wait = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 10000)) { if (fn()) return Date.now() - t0; await sleep(50); } return -1; };
  const job = (id, tech, extra) => Object.assign({ id, title: 'Compressor', cust: 'Al Waha Hotel', asset: 'AST-9', tech, start: 9, dur: 2, date: '2027-01-05', pri: 'normal', status: 'assigned' }, extra || {});
  const recs = async () => (await api(s, '/api/notifs', null, adm));
  await api(s, '/api/push', { client: 'np-test', changes: [{ op: 'row', doc: 'assets', key: '', id: 'AST-9', set: { id: 'AST-9', name: 'Chiller', site: 'Al Shati, plant room', cust: 'Al Waha Hotel' }, isNew: true }] }, adm);

  /* 1. registering phones */
  ok((await dev(ahmed, 'ios', iosA)).ok && (await dev(ahmed, 'android', andA)).ok && (await dev(faisal, 'android', andF)).ok && (await dev(faisal, 'ios', iosF)).ok, 'an iPhone and an Android phone can register (Ahmed has both, Faisal has both)');
  ok(!(await dev(ahmed, 'ios', 'short')).ok && !(await dev(ahmed, 'windows', iosA)).ok && !(await dev(ahmed, 'android', 'bad token with spaces ' + 'z'.repeat(80))).ok, 'a bad address or phone type is refused');
  ok(!(await api(s, '/api/push/device', { platform: 'ios', token: iosA })).ok, 'registering needs a signed-in user');
  let r = await recs(); ok(r.native && r.native.apns === true && r.native.fcm === true && r.devices.t1 === 2, 'the office sees that Apple and Google are set up and that Ahmed has 2 phones');

  /* 2. assign: both native phones get it, signed and formed the way Apple and Google need */
  const t0 = Date.now(); await chg('JS100', job('JS100', 't1'), true);
  const w = await wait(() => apple.got.some(g => g.token === iosA) && google.got.some(g => g.m.token === andA));
  ok(w >= 0 && w < 10000, 'the assigned technician\'s iPhone and Android both got the alert (' + w + ' ms)');
  const ap = apple.got.find(g => g.token === iosA), gm = google.got.find(g => g.m.token === andA);
  ok(ap && ap.h['apns-topic'] === 'com.servicepro.technician' && ap.h['apns-push-type'] === 'alert' && ap.h['apns-priority'] === '10' && ap.h['apns-collapse-id'] === 'job-JS100', 'Apple headers: app id, alert type, priority 10, one lock-screen line per job');
  ok(ap && ap.body.aps.alert.title === 'You have another job' && /JS100/.test(ap.body.aps.alert.body) && /Al Waha Hotel/.test(ap.body.aps.alert.body) && /Al Shati, plant room/.test(ap.body.aps.alert.body) && /09:00 - 11:00/.test(ap.body.aps.alert.body), 'Apple alert has the title and the job number, customer, site and time');
  ok(ap && ap.body.aps.sound === 'job_alarm.caf' && ap.body.aps['interruption-level'] === 'time-sensitive' && typeof ap.body.aps.badge === 'number', 'Apple: alarm sound file, Time Sensitive, badge number');
  ok(ap && /job=JS100/.test(ap.body.url) && ap.body.ack && ap.body.nid && ap.body.job === 'JS100' && ap.body.repeat === 0, 'Apple payload carries the job link, the delivery code and the first-send mark');
  ok(gm && gm.m.android.priority === 'HIGH' && gm.m.data.title === 'You have another job' && /JS100/.test(gm.m.data.body) && gm.m.data.job === 'JS100' && gm.m.data.ack && gm.m.data.repeat === '0', 'Google: high priority data message with everything the app needs to build its own alarm');
  ok(google.tokenCalls === 1 && apple.badAuth === 0 && google.badAuth === 0, 'signed keys were accepted by both services; Google sign-in is done once and reused');
  await sleep(300); ok(!apple.got.some(g => g.token === iosF) && !google.got.some(g => g.m.token === andF), 'the other technician\'s phones heard nothing');

  /* 3. repeats until the limit, with the same lock-screen line */
  await wait(() => apple.got.filter(g => g.token === iosA).length >= 4 && google.got.filter(g => g.m.token === andA).length >= 4, 15000);
  const rp = apple.got.filter(g => g.token === iosA), gr = google.got.filter(g => g.m.token === andA);
  ok(rp.length === 4 && rp.map(x => x.body.repeat).join() === '0,1,2,3' && gr.map(x => x.m.data.repeat).join() === '0,1,2,3', 'the phone rings again on both platforms: first send then repeat 1, 2, 3');
  ok(rp.slice(1).every((x, i) => x.at - rp[i].at > 600) && rp.every(x => x.h['apns-collapse-id'] === 'job-JS100'), 'repeats are spaced out and replace the earlier one on the lock screen');
  await sleep(1800); ok(apple.got.filter(g => g.token === iosA).length === 4 && google.got.filter(g => g.m.token === andA).length === 4, 'the repeats stop at the limit');
  r = await recs(); const j1 = r.list.find(x => x.job === 'JS100' && x.kind === 'assigned'); ok(j1 && j1.repeats === 3 && j1.devices === 2 && j1.okN === 2, 'the record shows 3 repeats and 2 phones');

  /* 4. Accept stops the repeats */
  await chg('JS101', job('JS101', 't2'), true); await wait(() => apple.got.some(g => g.token === iosF && g.body.job === 'JS101' && g.body.repeat === 1));
  await api(s, '/api/notif/ack', { job: 'JS101', ev: 'accepted' }, faisal);
  const c1 = apple.got.filter(g => g.token === iosF && g.body.job === 'JS101').length, c2 = google.got.filter(g => g.m.token === andF && g.m.data.job === 'JS101').length;
  await sleep(2200); ok(apple.got.filter(g => g.token === iosF && g.body.job === 'JS101').length === c1 && google.got.filter(g => g.m.token === andF && g.m.data.job === 'JS101').length === c2, 'once the technician accepts, the repeats stop');

  /* 5. cancel and reassign stop the repeats, the old technician is told */
  await chg('JS102', job('JS102', 't1'), true); await wait(() => apple.got.some(g => g.token === iosA && g.body.job === 'JS102' && g.body.repeat === 1));
  await chg('JS102', { tech: 't2' });
  await wait(() => apple.got.some(g => g.token === iosF && g.body.job === 'JS102') && apple.got.some(g => g.token === iosA && g.body.job === 'JS102' && g.body.kind === 'removed'));
  ok(apple.got.some(g => g.token === iosA && g.body.job === 'JS102' && g.body.kind === 'removed' && /taken off/i.test(g.body.aps.alert.title)), 'reassigning tells the old technician on the phone');
  const o1 = apple.got.filter(g => g.token === iosA && g.body.job === 'JS102').length; await sleep(2000);
  ok(apple.got.filter(g => g.token === iosA && g.body.job === 'JS102').length === o1, 'the old technician is not rung again');
  await chg('JS102', { status: 'cancelled' }); await wait(() => apple.got.some(g => g.token === iosF && g.body.job === 'JS102' && g.body.kind === 'cancelled'));
  const o2 = apple.got.filter(g => g.token === iosF && g.body.job === 'JS102').length; await sleep(2000);
  ok(apple.got.filter(g => g.token === iosF && g.body.job === 'JS102').length === o2, 'a cancelled job stops ringing');

  /* 6. delivered through the signed code in the payload (no sign-in on the phone side) */
  ok((await api(s, '/api/push/ack', { t: ap.body.ack, ev: 'delivered' })).ok, 'the app confirms delivery with the code in the alert');
  r = await recs(); ok(r.list.find(x => x.id === ap.body.nid).deliveredAt > 0, 'the office sees Delivered with a time');
  ok((await api(s, '/api/notif/ack', { job: 'JS100', ev: 'delivered' }, ahmed)).ok, 'the signed-in app can also confirm delivery');

  /* 7. a dead address is a recorded failure and is forgotten */
  await dev(khalid, 'ios', 'dead' + hex('c').slice(4)); await dev(khalid, 'android', 'dead' + 'D'.repeat(20) + ':' + 'q'.repeat(90));
  await chg('JS103', job('JS103', 't4'), true); await sleep(1200);
  r = await recs(); const f = r.list.find(x => x.job === 'JS103');
  ok(f && f.status === 'failed' && f.errors.some(e => /Apple refused it \(Unregistered\)/.test(e.msg)) && f.errors.some(e => /Google refused it \(UNREGISTERED\)/.test(e.msg)), 'Apple and Google refusals are recorded with the reason');
  ok(r.devices.t4 === 0, 'the dead addresses are removed');

  /* 8. sign-out removes one phone */
  await api(s, '/api/push/unsubscribe', { token: iosA }, ahmed);
  const b1 = apple.got.filter(g => g.token === iosA).length, b2 = google.got.filter(g => g.m.token === andA).length;
  await chg('JS104', job('JS104', 't1', { start: 12 }), true); await wait(() => google.got.filter(g => g.m.token === andA).length > b2);
  ok(apple.got.filter(g => g.token === iosA).length === b1 && google.got.filter(g => g.m.token === andA).length === b2 + 1, 'after sign-out the iPhone is left alone and the Android still gets it');
  /* a phone moves to whoever signs in on it */
  await dev(faisal, 'android', andA); r = await recs(); ok(r.devices.t1 === 0 && r.devices.t2 === 3, 'a phone that another technician signs in on moves to that technician');

  /* 9. rights */
  ok(!(await api(s, '/api/notifs', null, faisal)).list, 'a technician cannot read the alert log');
  await stop(s);

  /* 10. not set up: recorded as a failure with a clear reason, nothing crashes */
  fs.unlinkSync(path.join(DATA, 'apns.json')); fs.unlinkSync(path.join(DATA, 'fcm.json'));
  const s2 = start(WEBS[0], env); await ready(s2);
  const a2 = (await api(s2, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  await api(s2, '/api/push', { client: 'np-test', changes: [{ op: 'row', doc: 'tickets', key: '', id: 'JS105', set: job('JS105', 't2', { start: 14 }), isNew: true }] }, a2); await sleep(900);
  const r2 = await api(s2, '/api/notifs', null, a2), n5 = r2.list.find(x => x.job === 'JS105');
  ok(r2.native.apns === false && r2.native.fcm === false && n5 && n5.status === 'failed' && n5.errors.some(e => /not set up/.test(e.msg)), 'without Apple and Google keys the alert is a recorded failure that says so');
  await stop(s2); as.close(); gs.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
