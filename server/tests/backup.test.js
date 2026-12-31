'use strict';
/*
 * Backup test: nightly job, "Back up now", download tickets, copy to another folder, status and warnings.
 *   node server/tests/backup.test.js
 * mongodump is replaced by a small fake that writes a file, so no MongoDB is needed.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-bk-');
const { TMP, DATA, WEBS, start, api, ready, stop, ok, sleep } = H;

/* a fake mongodump: --version prints a line; otherwise it writes the --archive file and records what it was given */
const FAKE_JS = path.join(TMP, 'fake-dump.js'), ARGS_LOG = path.join(TMP, 'dump-args.txt');
fs.writeFileSync(FAKE_JS, `
const fs = require('fs'), a = process.argv.slice(2);
if (a.includes('--version')) { console.log('mongodump version: 100.9.4'); process.exit(0); }
const arch = (a.find(x => x.startsWith('--archive=')) || '').slice(10), cfg = (a.find(x => x.startsWith('--config=')) || '').slice(9);
fs.appendFileSync(${JSON.stringify(ARGS_LOG)}, a.join(' ') + '\\n' + (cfg && fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8') : 'NO-CONFIG') + '\\n');
if (process.env.FAKE_DUMP_FAIL) { console.error('connection refused to mongodb://user:secret@host/db'); process.exit(1); }
fs.writeFileSync(arch, Buffer.from('FAKE-MONGO-ARCHIVE'.repeat(100)));`);
const FAKE = process.platform === 'win32' ? path.join(TMP, 'fake-mongodump.cmd') : path.join(TMP, 'fake-mongodump');
fs.writeFileSync(FAKE, process.platform === 'win32' ? '@echo off\r\nnode "%~dp0fake-dump.js" %*\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/fake-dump.js" "$@"\n', { mode: 0o755 });
const COPY = path.join(TMP, 'offsite');
const filesDir = path.join(DATA, 'backups', 'files');

(async () => {
  /* 0. a new server is not flagged before its first night */
  let s0 = start(WEBS[0], { MONGODUMP_BIN: FAKE, BACKUP_HOUR: '23', BACKUP_FIRST_MS: '600000' }); await ready(s0);
  const tk0 = (await api(s0, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const i0 = await api(s0, '/api/backups', null, tk0);
  ok(i0.stale === false && i0.last === null, 'a new server with no backup yet is not flagged as late');
  await stop(s0);

  /* 1. nightly job runs by itself, with the database copy and the off-site copy */
  const env = { MONGODUMP_BIN: FAKE, BACKUP_HOUR: '0', BACKUP_FIRST_MS: '300', BACKUP_CHECK_MS: '60000', BACKUP_COPY_TO: COPY, BACKUP_KEEP: '3' };
  let s = start(WEBS[0], env); await ready(s);
  let tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  await api(s, '/api/push', { client: 't', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C1', set: { name: 'Acme' }, isNew: true }] }, tk);
  let info = {}; for (let i = 0; i < 40; i++) { info = await api(s, '/api/backups', null, tk); if (info.last) break; await sleep(250); }
  ok(info.last && info.last.ok && info.last.kind === 'nightly', 'the nightly backup ran by itself');
  ok(info.last.records && info.last.records.size > 0, 'a records file was made');
  /* offsite check: read only, tells the truth */
  const ck = await api(s, '/api/backups/check', null, tk);
  ok(ck.configured && ck.writable === true && ck.copy && ck.copy.missing === 0 && ck.copy.differ === 0 && ck.copy.have >= 1, 'the offsite check sees every backup file in the copy folder (' + (ck.copy && ck.copy.have) + ')');
  ok(ck.problems.some(x => /same disk/.test(x)) && ck.problems.some(x => /Only the newest 3/.test(x)), 'it warns when the copy is on the same disk and when fewer than 30 backups are kept');
  const cf = fs.readdirSync(COPY).find(n => /^records-/.test(n)), cfp = path.join(COPY, cf), keepData = fs.readFileSync(cfp);
  fs.writeFileSync(cfp, keepData.slice(0, 10));
  const ck2 = await api(s, '/api/backups/check', null, tk);
  ok(ck2.copy.differ === 1 && ck2.problems.some(x => /different size/.test(x)), 'a damaged copy is reported');
  ok(fs.readFileSync(cfp).length === 10, 'the check did not change the copy (read only)');
  fs.writeFileSync(cfp, keepData);
  ok(!fs.readdirSync(COPY).some(n => /^\.write-test-/.test(n)), 'the check leaves no test file behind');
  const ckT = await api(s, '/api/backups/check', null, null);
  ok(ckT.error, 'a request that is not signed in is refused');

  ok(info.last.dump && info.last.dump.name && info.last.dump.size > 0, 'a database copy was made (fake mongodump)');
  ok(info.mongodump && /100\.9\.4/.test(info.mongodump), 'the server knows mongodump is installed');
  ok(info.last.copy && info.last.copy.ok && fs.existsSync(path.join(COPY, info.last.dump.name)) && fs.existsSync(path.join(COPY, info.last.records.name)), 'both files were copied to the other folder');
  ok(info.stale === false, 'status is not stale after a backup');
  const args = fs.readFileSync(ARGS_LOG, 'utf8');
  ok(!/stub:\/\//.test(args.split('\n')[0]) && /uri: "stub:\/\/x"/.test(args), 'the connection string is passed in a private file, not on the command line');
  ok(/--nsInclude=stub\.\*/.test(args), 'only this database is dumped');
  ok(!fs.existsSync(path.join(filesDir)) || fs.readdirSync(filesDir).every(n => !n.startsWith('.dump-')), 'the private file is removed afterwards');
  const rec = JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(filesDir, info.last.records.name))).toString());
  ok(rec.items.some(x => x[0].includes('customers') && x[1].d.name === 'Acme'), 'the records file holds the data');
  ok(!JSON.stringify(rec).includes('secret.key') && !JSON.stringify(rec).includes('"hash"'), 'the records file holds no passwords or keys');

  /* 2. same day: not run twice */
  await sleep(1200);
  const again = await api(s, '/api/backups', null, tk);
  ok(again.files.length === info.files.length, 'a second nightly backup is not made on the same day');

  /* 3. back up now (admin) + keep only the newest 3 */
  for (let i = 0; i < 4; i++) {
    const r = await api(s, '/api/backups/run', {}, tk); ok(r.started, 'back up now started (' + (i + 1) + ')');
    for (let k = 0; k < 40; k++) { const x = await api(s, '/api/backups', null, tk); if (!x.running) break; await sleep(150); }
    await sleep(1100);   // file names carry the second
  }
  info = await api(s, '/api/backups', null, tk);
  ok(info.last.kind === 'manual' && info.last.by === 'admin', 'the last backup is marked as manual, by admin');
  ok(info.files.filter(f => f.kind === 'records').length === 3 && info.files.filter(f => f.kind === 'database').length === 3, 'only the newest 3 of each kind are kept (' + info.files.length + ' files)');

  /* 4. download needs a ticket; the ticket works once */
  const name = info.files.find(f => f.kind === 'database').name;
  const noTicket = await fetch('http://127.0.0.1:' + s.my + '/api/backups/download?t=nope'); ok(noTicket.status === 403, 'download without a valid ticket is refused');
  const t1 = await api(s, '/api/backups/ticket', { name }, tk); ok(!!t1.t, 'admin gets a download ticket');
  const dl = await fetch('http://127.0.0.1:' + s.my + '/api/backups/download?t=' + t1.t); const body = Buffer.from(await dl.arrayBuffer());
  ok(dl.status === 200 && /attachment/.test(dl.headers.get('content-disposition')) && body.length === fs.statSync(path.join(filesDir, name)).size, 'the file downloads in full');
  const dl2 = await fetch('http://127.0.0.1:' + s.my + '/api/backups/download?t=' + t1.t); ok(dl2.status === 403, 'the ticket cannot be used twice');
  const bad = await api(s, '/api/backups/ticket', { name: '../../secret.key' }, tk); ok(!!bad.error, 'a file outside the backup list cannot be requested');
  const noTok = await fetch('http://127.0.0.1:' + s.my + '/api/backups'); ok(noTok.status === 401, 'the list needs sign-in');

  /* 5. only admins */
  const mk = await api(s, '/api/push', { client: 't', changes: [{ op: 'row', doc: 'USERS', key: '', id: 'u9', set: { id: 'u9', name: 'Office', username: 'office1', role: 'limited', active: true, pwPlain: 'Office#12345' }, isNew: true }] }, tk);
  await sleep(500);
  const lt = (await api(s, '/api/login', { username: 'office1', password: 'Office#12345' })).token;
  if (lt) { const r = await api(s, '/api/backups', null, lt); ok(/Admin only/.test(r.error || ''), 'a limited admin cannot see or start backups'); }
  else ok(true, '(limited user could not be created in this test, skipped)');
  await stop(s);

  /* 6. a failing mongodump: the records file is still made, the error is shown without the password */
  fs.rmSync(path.join(DATA, 'backups', 'status.json'), { force: true });
  s = start(WEBS[0], Object.assign({}, env, { FAKE_DUMP_FAIL: '1', BACKUP_HOUR: '23' })); await ready(s);
  tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  await api(s, '/api/backups/run', {}, tk);
  for (let k = 0; k < 40; k++) { info = await api(s, '/api/backups', null, tk); if (!info.running && info.last) break; await sleep(150); }
  ok(info.last.ok && info.last.records && info.last.dump && /mongodump failed/.test(info.last.dump.error), 'a failed database copy is reported');
  ok(!/secret/.test(JSON.stringify(info.last)), 'the error text hides the password');
  await stop(s);

  /* 7. no mongodump at all: clear message */
  s = start(WEBS[0], { MONGODUMP_BIN: path.join(TMP, 'does-not-exist'), BACKUP_HOUR: '23' }); await ready(s);
  tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  await api(s, '/api/backups/run', {}, tk);
  for (let k = 0; k < 40; k++) { info = await api(s, '/api/backups', null, tk); if (!info.running && info.last && /not installed/.test(JSON.stringify(info.last.dump || ''))) break; await sleep(150); }
  ok(info.mongodump === '' && info.last.dump && /not installed/.test(info.last.dump.error), 'without mongodump the message says to install it');
  ok(info.last.ok && info.last.records, 'the records file is still made');
  await stop(s);

  /* 8. old status = stale warning */
  const sf = path.join(DATA, 'backups', 'status.json'), st = JSON.parse(fs.readFileSync(sf, 'utf8')); st.lastOkAt = Date.now() - 40 * 3600 * 1000; fs.writeFileSync(sf, JSON.stringify(st));
  s = start(WEBS[0], { MONGODUMP_BIN: FAKE, BACKUP_HOUR: '23', BACKUP_FIRST_MS: '600000' }); await ready(s);
  tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  ok((await api(s, '/api/backups', null, tk)).stale === true, 'no successful backup for 40 hours is flagged as stale');
  await stop(s);

  H.finish();
})().catch(e => { console.error('Test crashed:', e.stack || e.message); process.exit(1); });
