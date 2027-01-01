'use strict';
/* Web Push (RFC 8030 / 8291 / 8292) with no packages: lets the server wake a phone that has the app installed. */
const crypto = require('crypto');
const https = require('https');
const { URL } = require('url');

const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s), 'base64url');
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

function newVapid() {
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  return { pub: b64u(e.getPublicKey()), priv: b64u(e.getPrivateKey()) };
}
function vapidHeader(vapid, endpoint, subject) {
  const aud = new URL(endpoint).origin, pub = unb64u(vapid.pub);
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const key = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: vapid.priv }, format: 'jwk' });
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + vapid.pub;
}
/* RFC 8291 aes128gcm. opts.asPrivate / opts.salt exist for the RFC's test vector. */
function encrypt(plain, uaPublicB64, authB64, opts) {
  opts = opts || {};
  const ua = unb64u(uaPublicB64), auth = unb64u(authB64), as = crypto.createECDH('prime256v1');
  if (opts.asPrivate) as.setPrivateKey(unb64u(opts.asPrivate)); else as.generateKeys();
  const asPub = as.getPublicKey(), salt = opts.salt ? unb64u(opts.salt) : crypto.randomBytes(16);
  const secret = as.computeSecret(ua);
  const ikm = hkdf(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(plain), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, ct]);
}
/* resolves { status } ; status 404/410 means the phone no longer wants messages */
function send(sub, payload, vapid, subject) {
  return new Promise(resolve => {
    try {
      const body = encrypt(JSON.stringify(payload), sub.keys.p256dh, sub.keys.auth), u = new URL(sub.endpoint);
      const req = https.request({ method: 'POST', hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, timeout: 15000, headers: {
        Authorization: vapidHeader(vapid, sub.endpoint, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, TTL: '86400', Urgency: 'high' } },
        res => { const ch = []; let n = 0; res.on('data', d => { if (n < 2000) { ch.push(d); n += d.length; } }); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(ch).toString('utf8').slice(0, 500), retryAfter: res.headers['retry-after'] || '' })); });
      req.on('error', e => resolve({ status: 0, error: e.message })); req.on('timeout', () => { req.destroy(); resolve({ status: 0, error: 'timeout' }); });
      req.end(body);
    } catch (e) { resolve({ status: 0, error: e.message }); }
  });
}
/* a valid contact for the push service: https://host or mailto:name@domain.tld (Apple refuses anything else, for example mailto:admin@localhost, with 403) */
function subjectOk(s) {
  s = String(s || '');
  if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(s)) return true;
  return /^mailto:[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(s);
}
/* checks a header the way a push service does: three parts, ES256 signature made by the key that is sent in k=, audience, expiry, subject */
function checkHeader(h, vapid, endpoint) {
  const out = { ok: false, problems: [] };
  try {
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(h); if (!m) { out.problems.push('header format'); return out; }
    const body = JSON.parse(unb64u(m[2]).toString()), now = Math.floor(Date.now() / 1000);
    if (m[4] !== vapid.pub) out.problems.push('k is not the server public key');
    if (body.aud !== new URL(endpoint).origin) out.problems.push('audience is not the push service origin');
    if (!(body.exp > now && body.exp - now <= 24 * 3600)) out.problems.push('expiry is not within the next 24 hours');
    if (!subjectOk(body.sub)) out.problems.push('sub is not a valid https: or mailto: contact');
    const pub = unb64u(vapid.pub), key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
    if (!crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key, dsaEncoding: 'ieee-p1363' }, unb64u(m[3]))) out.problems.push('signature does not match the public key');
    out.aud = body.aud; out.exp = body.exp; out.sub = body.sub; out.ok = !out.problems.length;
  } catch (e) { out.problems.push('unreadable: ' + e.message); }
  return out;
}
module.exports = { newVapid, vapidHeader, encrypt, send, subjectOk, checkHeader };
