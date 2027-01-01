'use strict';
/*
 * Native phone alerts with no packages: Apple (APNs, HTTP/2 with a .p8 key) and Google (FCM HTTP v1 with a service account).
 * Used for the native iPhone and Android app. Web Push (webpush.js) stays as it is and is the fallback.
 *
 * Settings (secrets stay in the data folder or the environment, never in the repository):
 *   Apple:  <data>/apns.json = { "keyId": "ABC123DEFG", "teamId": "TEAM123456", "bundleId": "com.servicepro.technician", "key": "-----BEGIN PRIVATE KEY-----...", "sandbox": false }
 *           or the environment APNS_KEY_FILE (path of the .p8), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID, APNS_SANDBOX=1
 *   Google: <data>/fcm.json = the service account JSON downloaded from Firebase (project_id, client_email, private_key)
 *           or the environment FCM_SERVICE_ACCOUNT_FILE
 *   APNS_CRITICAL=1 switches the iPhone alert to a Critical Alert once Apple has approved that entitlement for the app.
 * Every send resolves to { status, error, reason } and never throws. status 200 is accepted by Apple / Google.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http2 = require('http2');
const https = require('https');
const { URL } = require('url');

const b64u = b => Buffer.from(b).toString('base64url');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const testHosts = () => process.env.PUSH_ALLOW_ANY === '1';

function config(DATA) {
  const env = process.env;
  let apns = readJson(path.join(DATA, 'apns.json'), null);
  if (!apns && env.APNS_KEY_FILE) { try { apns = { key: fs.readFileSync(env.APNS_KEY_FILE, 'utf8'), keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, bundleId: env.APNS_BUNDLE_ID, sandbox: env.APNS_SANDBOX === '1' }; } catch (e) {} }
  if (apns && !(apns.key && apns.keyId && apns.teamId && apns.bundleId)) apns = null;
  let fcm = readJson(path.join(DATA, 'fcm.json'), null);
  if (!fcm && env.FCM_SERVICE_ACCOUNT_FILE) fcm = readJson(env.FCM_SERVICE_ACCOUNT_FILE, null);
  if (fcm && !(fcm.private_key && fcm.client_email && fcm.project_id)) fcm = null;
  return { apns, fcm };
}

/* ---------- Apple ---------- */
let apnsJwt = { t: 0, v: '', k: '' };
function apnsToken(cfg) {
  const now = Math.floor(Date.now() / 1000);
  if (apnsJwt.v && apnsJwt.k === cfg.keyId + cfg.teamId && now - apnsJwt.t < 50 * 60) return apnsJwt.v;
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: cfg.keyId })), body = b64u(JSON.stringify({ iss: cfg.teamId, iat: now }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: cfg.key, dsaEncoding: 'ieee-p1363' });
  apnsJwt = { t: now, v: head + '.' + body + '.' + b64u(sig), k: cfg.keyId + cfg.teamId };
  return apnsJwt.v;
}
function apnsBody(p, critical) {
  const sound = critical ? { critical: 1, name: 'job_alarm.caf', volume: 1 } : 'job_alarm.caf';
  const aps = { alert: { title: p.title, body: p.body }, sound, category: 'JOB_ALERT', 'thread-id': p.tag || 'servicepro', 'interruption-level': critical ? 'critical' : 'time-sensitive' };
  if (typeof p.unread === 'number') aps.badge = p.unread;
  return JSON.stringify({ aps, url: p.url || '/', nid: p.nid || '', ack: p.ack || '', kind: p.kind || '', job: p.job || '', repeat: p.repeat || 0 });
}
function sendApns(cfg, token, p) {
  return new Promise(resolve => {
    let done = false, client; const fin = r => { if (done) return; done = true; try { client && client.close(); } catch (e) {} resolve(r); };
    try {
      const origin = process.env.APNS_URL && testHosts() ? process.env.APNS_URL : (cfg.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com');
      client = http2.connect(origin); client.on('error', e => fin({ status: 0, error: 'connect: ' + (e.code || e.message) }));
      const critical = process.env.APNS_CRITICAL === '1';
      const req = client.request({
        ':method': 'POST', ':path': '/3/device/' + token, authorization: 'bearer ' + apnsToken(cfg), 'apns-topic': cfg.bundleId, 'apns-push-type': 'alert', 'apns-priority': '10',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600), 'apns-collapse-id': String(p.tag || 'sp').slice(0, 64), 'content-type': 'application/json'
      });
      let st = 0, txt = ''; req.setEncoding('utf8'); req.on('response', h => { st = +h[':status']; }); req.on('data', d => { txt += d; });
      req.on('end', () => { let reason = ''; try { reason = JSON.parse(txt).reason || ''; } catch (e) {} fin({ status: st, reason, error: st >= 200 && st < 300 ? '' : reason || ('http ' + st) }); });
      req.on('error', e => fin({ status: 0, error: 'request: ' + (e.code || e.message) }));
      req.setTimeout(10000, () => { fin({ status: 0, error: 'timeout' }); try { req.close(); } catch (e) {} });
      req.end(apnsBody(p, critical));
    } catch (e) { fin({ status: 0, error: String(e.message || e).slice(0, 120) }); }
  });
}

/* ---------- Google ---------- */
let fcmTok = { v: '', exp: 0, k: '' };
function httpsJson(method, urlStr, headers, body) {
  return new Promise(resolve => {
    try {
      const u = new URL(urlStr), req = https.request({ method, hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, headers, timeout: 10000 }, res => {
        const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => { const t = Buffer.concat(parts).toString(); let j = null; try { j = JSON.parse(t); } catch (e) {} resolve({ status: res.statusCode, json: j, text: t }); });
      });
      req.on('timeout', () => { req.destroy(); resolve({ status: 0, text: 'timeout' }); }); req.on('error', e => resolve({ status: 0, text: e.code || e.message }));
      req.end(body);
    } catch (e) { resolve({ status: 0, text: String(e.message || e) }); }
  });
}
async function fcmAccess(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (fcmTok.v && fcmTok.k === sa.client_email && fcmTok.exp - 60 > now) return fcmTok.v;
  const tokenUri = process.env.FCM_TOKEN_URL && testHosts() ? process.env.FCM_TOKEN_URL : (sa.token_uri || 'https://oauth2.googleapis.com/token');
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), claim = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: tokenUri, iat: now, exp: now + 3600 }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + claim), sa.private_key);
  const form = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + b64u(sig);
  const r = await httpsJson('POST', tokenUri, { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(form) }, form);
  if (r.status !== 200 || !r.json || !r.json.access_token) throw new Error('Google sign-in failed (' + r.status + ')');
  fcmTok = { v: r.json.access_token, exp: now + (+r.json.expires_in || 3600), k: sa.client_email };
  return fcmTok.v;
}
async function sendFcm(sa, token, p) {
  try {
    const at = await fcmAccess(sa);
    const base = process.env.FCM_URL && testHosts() ? process.env.FCM_URL : 'https://fcm.googleapis.com';
    const str = v => String(v == null ? '' : v);
    /* a data message: the app builds its own loud full-screen alarm from it */
    const msg = { message: { token, data: { title: str(p.title), body: str(p.body), url: str(p.url || '/'), nid: str(p.nid), ack: str(p.ack), kind: str(p.kind), job: str(p.job), repeat: str(p.repeat || 0), unread: str(p.unread || 0) }, android: { priority: 'HIGH', ttl: '600s', collapse_key: str(p.tag || 'sp').slice(0, 64) } } };
    const body = JSON.stringify(msg);
    const r = await httpsJson('POST', base + '/v1/projects/' + encodeURIComponent(sa.project_id) + '/messages:send', { authorization: 'Bearer ' + at, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, body);
    if (r.status === 401) fcmTok = { v: '', exp: 0, k: '' };
    const err = r.json && r.json.error, reason = err ? (((err.details || []).find(d => d.errorCode) || {}).errorCode || err.status || '') : '';
    return { status: r.status, reason, error: r.status >= 200 && r.status < 300 ? '' : reason || (r.text || 'http ' + r.status).slice(0, 80) };
  } catch (e) { return { status: 0, error: String(e.message || e).slice(0, 120) }; }
}

/* one phone: platform 'ios' or 'android'. gone = the phone service says this address no longer exists (remove it) */
async function send(cfgs, dev, payload) {
  let r;
  if (dev.platform === 'ios') r = cfgs.apns ? await sendApns(cfgs.apns, dev.token, payload) : { status: 0, error: 'Apple push is not set up on the server' };
  else if (dev.platform === 'android') r = cfgs.fcm ? await sendFcm(cfgs.fcm, dev.token, payload) : { status: 0, error: 'Google push is not set up on the server' };
  else r = { status: 0, error: 'Unknown phone type' };
  r.gone = r.status === 410 || (dev.platform === 'ios' && (r.reason === 'BadDeviceToken' || r.reason === 'Unregistered' || r.reason === 'DeviceTokenNotForTopic')) || (dev.platform === 'android' && (r.status === 404 || r.reason === 'UNREGISTERED'));
  return r;
}

module.exports = { config, send, sendApns, sendFcm };
