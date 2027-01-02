'use strict';
/* Helpers for the portal reader: an encrypted place for portal passwords, masking of sample data, CMP numbers and photo addresses. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');

/* AES-256-GCM. The key is SECRETS_KEY from the server's environment, or a random key in <data>/.secrets.key (mode 600),
   so a copy of the database or of connectors.json never holds a readable password. */
function secretBox(DATA) {
  let raw = process.env.SECRETS_KEY ? Buffer.from(String(process.env.SECRETS_KEY)) : null;
  if (!raw) {
    const f = path.join(DATA, '.secrets.key');
    try { raw = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64'); } catch (e) { raw = null; }
    if (!raw || raw.length < 32) { raw = crypto.randomBytes(32); fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(f, raw.toString('base64'), { mode: 0o600 }); try { fs.chmodSync(f, 0o600); } catch (e) { /* not fatal */ } }
  }
  const key = crypto.createHash('sha256').update(raw).digest();
  return {
    enc(text) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv), b = Buffer.concat([c.update(String(text), 'utf8'), c.final()]); return 'v1:' + Buffer.concat([iv, c.getAuthTag(), b]).toString('base64'); },
    dec(box) { if (!box || !/^v1:/.test(box)) return ''; try { const b = Buffer.from(box.slice(3), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch (e) { return ''; } }
  };
}
/* take secrets out of a message before it is shown or logged */
const redact = (msg, secrets) => { let s = String(msg == null ? '' : msg); for (const x of secrets || []) if (x && String(x).length >= 3) s = s.split(String(x)).join('***'); return s.replace(/(bearer\s+)[A-Za-z0-9._~+\/=-]{8,}/gi, '$1***').replace(/((?:pass(?:word)?|pwd|token|secret)["'=:\s]+)[^\s"',;&]{3,}/gi, '$1***'); };
/* a sample of a record for the "Show portal structure" button: names kept, personal values hidden */
function maskValue(v) {
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  const s = String(v);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return s[0] + '***@' + s.split('@')[1];
  if (/^[+\d][\d\s()-]{6,}$/.test(s)) return '***' + s.replace(/\D/g, '').slice(-3);
  return s.length > 60 ? s.slice(0, 60) + '...' : s;
}
function maskSample(x, d) {
  d = d || 0; if (Array.isArray(x)) return x.slice(0, 2).map(i => maskSample(i, d + 1));
  if (x && typeof x === 'object') { if (d > 4) return '{...}'; const o = {}; for (const k of Object.keys(x).slice(0, 60)) o[k] = /pass|token|secret|cookie|authorization/i.test(k) ? '***' : maskSample(x[k], d + 1); return o; }
  return maskValue(x);
}
function paths(x, pre, out, d) { d = d || 0; out = out || []; if (Array.isArray(x)) { if (x.length) paths(x[0], pre + '[]', out, d + 1); else out.push(pre + '[]'); } else if (x && typeof x === 'object' && d < 5) for (const k of Object.keys(x)) paths(x[k], pre ? pre + '.' + k : k, out, d + 1); else out.push(pre); return out; }
/* CMP number: the field named cmp..., else the first CMP-1234 written anywhere in the record */
function findCmp(raw, flatVals) {
  const re = /\bCMP[\s#:_-]*0*(\d{1,9})\b/i;
  for (const v of flatVals) { const m = re.exec(String(v)); if (m) return 'CMP-' + m[1]; }
  return '';
}
const IMG = /\.(jpe?g|png|gif|webp|heic)(\?|$)/i;
/* picture addresses in a record: strings or {url|src|path|href} inside fields named photo, image, picture, attachment, file */
function photoUrls(raw, base) {
  const out = [], add = u => { u = String(u || '').trim(); if (!u || u.startsWith('data:')) return; try { const a = new URL(u, base).href; if (!out.includes(a)) out.push(a); } catch (e) { /* skip */ } };
  (function w(x, name, d) {
    if (d > 5 || x == null) return;
    const hit = /photo|image|img|picture|pic|attach|file|media/i.test(name || '');
    if (typeof x === 'string') { if (hit && (IMG.test(x) || /^\/|^https?:/.test(x))) add(x); return; }
    if (Array.isArray(x)) { x.forEach(i => w(i, name, d + 1)); return; }
    if (typeof x === 'object') for (const k of Object.keys(x)) { if (hit && /^(url|src|path|href|link|download)$/i.test(k) && typeof x[k] === 'string') add(x[k]); else w(x[k], k, d + 1); }
  })(raw, '', 0);
  return out.slice(0, 10);
}
module.exports = { secretBox, redact, maskSample, paths, findCmp, photoUrls };
