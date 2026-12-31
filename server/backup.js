'use strict';
/*
 * Server backups.
 *   - every night (BACKUP_HOUR, default 02:00 server time) and whenever an admin presses "Back up now":
 *       records-<time>.json.gz   all records (readable copy; no passwords, no private keys)
 *       mongo-<time>.archive.gz  the whole MongoDB database with photos, made by mongodump (restore with mongorestore)
 *   - the newest BACKUP_KEEP (default 14) of each kind are kept in <data>/backups/files
 *   - BACKUP_COPY_TO=<folder> also copies every new file there (a mounted network drive or a synced cloud folder)
 *   - status.json remembers the last result so the app can warn when backups stop
 * mongodump (package mongodb-database-tools) must be installed on the server for the database copy. Without it only the records file is made.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');

module.exports = function ({ DATA, FILES, log, snapshot, mongoUrl, mongoDb, audit }) {
  const ROOT = path.join(DATA, 'backups'), DIR = path.join(ROOT, 'files'), STATUS = path.join(ROOT, 'status.json');
  const KEEP = Math.max(1, +process.env.BACKUP_KEEP || 30);
  const HOUR = process.env.BACKUP_HOUR !== undefined && process.env.BACKUP_HOUR !== '' ? Math.min(23, Math.max(0, +process.env.BACKUP_HOUR || 0)) : 2;
  const COPY_TO = (process.env.BACKUP_COPY_TO || '').trim();
  const CHECK_MS = +process.env.BACKUP_CHECK_MS || 10 * 60 * 1000, FIRST_MS = process.env.BACKUP_FIRST_MS !== undefined ? +process.env.BACKUP_FIRST_MS : 2 * 60 * 1000;
  const STALE_MS = 36 * 3600 * 1000, DUMP_TIMEOUT = 60 * 60 * 1000;
  const TOOL = (process.env.MONGODUMP_BIN || 'mongodump').trim(), SHELL = /\.(cmd|bat)$/i.test(TOOL);   // MONGODUMP_BIN: full path when it is not on the PATH
  const NAME = /^(records|mongo)-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.(json|archive)\.gz$/;
  fs.mkdirSync(DIR, { recursive: true });

  let status = { last: null, lastNightlyDay: '' };
  try { status = Object.assign(status, JSON.parse(fs.readFileSync(STATUS, 'utf8'))); } catch (e) { /* first run */ }
  if (!status.firstSeen) { status.firstSeen = Date.now(); try { fs.writeFileSync(STATUS, JSON.stringify(status)); } catch (e) {} }   // a new server is not 'late' before its first night
  let running = false, runningSince = 0, dumpTool = null;   // dumpTool: { ok, version } once checked
  const save = () => { try { const t = STATUS + '.tmp'; fs.writeFileSync(t, JSON.stringify(status)); fs.renameSync(t, STATUS); } catch (e) { log('Backup status not saved:', e.message); } };
  const localDay = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const scrub = s => { let t = String(s || ''); if (mongoUrl) t = t.split(mongoUrl).join('<url>'); return t.replace(/mongodb(\+srv)?:\/\/[^\s'"]+/g, '<url>').trim().slice(-400); };

  function checkTool() {
    return new Promise(resolve => {
      if (dumpTool) return resolve(dumpTool);
      let out = '', done = false;
      const fin = r => { if (!done) { done = true; dumpTool = r; resolve(r); } };
      try {
        const p = spawn(TOOL, ['--version'], { stdio: ['ignore', 'pipe', 'pipe'], shell: SHELL });
        p.stdout.on('data', d => out += d); p.on('error', () => fin({ ok: false })); p.on('close', c => fin(c === 0 ? { ok: true, version: out.split('\n')[0].trim() } : { ok: false }));
        setTimeout(() => { try { p.kill(); } catch (e) {} fin({ ok: false }); }, 8000).unref();
      } catch (e) { fin({ ok: false }); }
    });
  }

  const gzip = buf => new Promise((res, rej) => zlib.gzip(buf, { level: 6 }, (e, o) => e ? rej(e) : res(o)));
  async function writeRecords(file) {
    const s = snapshot();
    const buf = await gzip(Buffer.from(JSON.stringify({ made: new Date().toISOString(), rev: s.rev, items: s.items })));
    fs.writeFileSync(file + '.part', buf); fs.renameSync(file + '.part', file);
    return buf.length;
  }
  function freeBytes() { try { const s = fs.statfsSync(DIR); return s.bavail * s.bsize; } catch (e) { return null; } }
  function writeDump(file) {
    return new Promise((resolve, reject) => {
      const cfg = path.join(DIR, '.dump-' + crypto.randomBytes(4).toString('hex') + '.yml');
      fs.writeFileSync(cfg, 'uri: ' + JSON.stringify(mongoUrl) + '\n', { mode: 0o600 });   // the connection string stays out of the process list
      const args = ['--config=' + cfg, '--gzip', '--archive=' + file + '.part', '--quiet'];
      const db = mongoDb(); if (db) args.push('--nsInclude=' + db + '.*');
      let err = '', done = false;
      const fin = (e, v) => { if (done) return; done = true; clearTimeout(t); try { fs.unlinkSync(cfg); } catch (x) {} e ? (fs.rmSync(file + '.part', { force: true }), reject(e)) : resolve(v); };
      const p = spawn(TOOL, args, { stdio: ['ignore', 'ignore', 'pipe'], shell: SHELL });
      const t = setTimeout(() => { try { p.kill(); } catch (e) {} fin(new Error('mongodump took longer than ' + DUMP_TIMEOUT / 60000 + ' minutes and was stopped')); }, DUMP_TIMEOUT); t.unref();
      p.stderr.on('data', d => { err = (err + d).slice(-2000); });
      p.on('error', e => fin(Object.assign(new Error(e.code === 'ENOENT' ? 'mongodump is not installed on the server' : e.message), { missing: e.code === 'ENOENT' })));
      p.on('close', c => {
        if (c !== 0) return fin(new Error('mongodump failed: ' + (scrub(err) || 'exit ' + c)));
        try { const sz = fs.statSync(file + '.part').size; if (!sz) return fin(new Error('mongodump made an empty file')); fs.renameSync(file + '.part', file); fin(null, sz); } catch (e) { fin(e); }
      });
    });
  }
  function copyOut(files) {
    if (!COPY_TO) return null;
    try {
      fs.mkdirSync(COPY_TO, { recursive: true });
      for (const f of files) { const dst = path.join(COPY_TO, path.basename(f)); fs.copyFileSync(f, dst + '.part'); if (fs.statSync(dst + '.part').size !== fs.statSync(f).size) throw new Error('the copy of ' + path.basename(f) + ' is not complete'); fs.renameSync(dst + '.part', dst); }
      return { to: COPY_TO, ok: true };
    } catch (e) { return { to: COPY_TO, ok: false, error: scrub(e.message) }; }
  }
  /* uploaded Documents files: copy every file that is not in the copy yet (never deletes or overwrites a file in the copy), then verify the size */
  function copyFiles(dest) {
    if (!FILES || !dest) return null;
    const out = { to: dest, copied: 0, already: 0, failed: 0, bytes: 0 };
    try {
      fs.mkdirSync(dest, { recursive: true });
      for (const f of fs.readdirSync(FILES)) {
        if (!/^[a-f0-9]{24}(\.json)?$/.test(f)) continue;
        const src = path.join(FILES, f), dst = path.join(dest, f);
        try {
          if (fs.existsSync(dst) && fs.statSync(dst).size === fs.statSync(src).size) { out.already++; continue; }
          if (fs.existsSync(dst)) { out.failed++; continue; } /* same name but a different size: leave the copy alone */
          fs.copyFileSync(src, dst + '.part');
          if (fs.statSync(dst + '.part').size !== fs.statSync(src).size) { fs.rmSync(dst + '.part', { force: true }); out.failed++; continue; }
          fs.renameSync(dst + '.part', dst); out.copied++; out.bytes += fs.statSync(dst).size;
        } catch (e) { out.failed++; }
      }
      out.ok = out.failed === 0;
    } catch (e) { out.ok = false; out.error = scrub(e.message); }
    return out;
  }
  function prune() {
    for (const kind of ['records', 'mongo']) {
      const all = fs.readdirSync(DIR).filter(n => NAME.test(n) && n.startsWith(kind + '-')).sort();
      for (const old of all.slice(0, Math.max(0, all.length - KEEP))) fs.rmSync(path.join(DIR, old), { force: true });
    }
  }

  async function run(kind, by) {
    if (running) throw Object.assign(new Error('A backup is already running'), { code: 409 });
    running = true; runningSince = Date.now();
    const t0 = Date.now(), st = stamp(), res = { at: t0, kind, by: by || 'system', ok: false, records: null, dump: null, copy: null };
    const made = [];
    try {
      const rf = path.join(DIR, 'records-' + st + '.json.gz');
      res.records = { name: path.basename(rf), size: await writeRecords(rf) }; made.push(rf);
      const tool = await checkTool();
      if (!mongoUrl) res.dump = { error: 'No MongoDB address is set' };
      else if (!tool.ok) res.dump = { error: 'mongodump is not installed on the server, so there is no database copy with photos. Install MongoDB Database Tools (mongodb.com/docs/database-tools/installation)' };
      else {
        const free = freeBytes(), last = status.last && status.last.dump && status.last.dump.size || 0;
        if (free !== null && free < Math.max(100 * 1024 * 1024, last * 1.5)) res.dump = { error: 'Not enough free disk space for a database copy' };
        else {
          const df = path.join(DIR, 'mongo-' + st + '.archive.gz');
          try { res.dump = { name: path.basename(df), size: await writeDump(df) }; made.push(df); } catch (e) { res.dump = { error: scrub(e.message) }; }
        }
      }
      res.copy = copyOut(made);
      res.uploads = copyFiles(path.join(ROOT, 'uploads'));
      res.uploadsApart = COPY_TO ? copyFiles(path.join(COPY_TO, 'uploads')) : null;
      res.ok = true;
      prune();
    } catch (e) { res.error = scrub(e.message); log('Backup failed:', e.message); }
    res.ms = Date.now() - t0;
    status.last = res; if (kind === 'nightly') status.lastNightlyDay = localDay();
    if (res.ok) status.lastOkAt = Date.now();
    save(); running = false;
    log('Backup ' + (res.ok ? 'done' : 'FAILED') + ' (' + kind + '): ' + (res.records ? res.records.name : '-') + (res.dump && res.dump.name ? ', ' + res.dump.name : res.dump ? ' [no database copy: ' + res.dump.error + ']' : '') + (res.copy && !res.copy.ok ? ' [copy failed: ' + res.copy.error + ']' : ''));
    if (audit) try { audit({ at: Date.now(), by: res.by, role: by ? 'admin' : 'system', op: 'backup', doc: 'backups', key: '', id: res.records ? res.records.name : '', f: {} }); } catch (e) {}
    return res;
  }

  function list() {
    return fs.readdirSync(DIR).filter(n => NAME.test(n)).map(n => { const s = fs.statSync(path.join(DIR, n)); return { name: n, kind: n.startsWith('mongo-') ? 'database' : 'records', size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at);
  }
  async function info() {
    const tool = await checkTool(), l = status.last, okAt = status.lastOkAt || 0;
    return { running, since: running ? runningSince : 0, lastOkAt: okAt, last: l, stale: Date.now() - (okAt || status.firstSeen) > STALE_MS, hour: HOUR, keep: KEEP, copyTo: COPY_TO || '', mongodump: tool.ok ? (tool.version || 'installed') : '', files: list() };
  }

  const tickets = new Map();
  function ticket(name) {
    if (!NAME.test(name) || !fs.existsSync(path.join(DIR, name))) return null;
    const t = crypto.randomBytes(18).toString('hex'); tickets.set(t, { name, exp: Date.now() + 60000 });
    for (const [k, v] of tickets) if (v.exp < Date.now()) tickets.delete(k);
    return t;
  }
  function take(t) { const v = tickets.get(String(t || '')); if (!v) return null; tickets.delete(t); if (v.exp < Date.now()) return null; const f = path.join(DIR, v.name); return fs.existsSync(f) ? { file: f, name: v.name, size: fs.statSync(f).size } : null; }

  function due() { return !running && status.lastNightlyDay !== localDay() && new Date().getHours() >= HOUR; }
  function start() {
    checkTool().then(t => { if (!t.ok) log('Backups: mongodump is not installed, so only the records file is made each night. Install MongoDB Database Tools (mongodb.com/docs/database-tools/installation) for a full database copy with photos.'); });
    const tick = () => { if (due()) run('nightly').catch(e => log('Nightly backup did not start:', e.message)); };
    setTimeout(tick, FIRST_MS).unref(); setInterval(tick, CHECK_MS).unref();
  }
  return { start, run, info, ticket, take, list, isRunning: () => running };
};
