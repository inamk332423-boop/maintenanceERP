'use strict';
/*
 * Documents safety test. Made-up files, the real server.js, an in-memory stand-in for MongoDB. Never live data.
 *   node server/tests/documents.test.js
 * Two "browsers" upload 1,000 files in total at the same time; ids must be unique, nothing may be lost or overwritten,
 * every checksum must match, a clashing id must keep both files, and deleting must keep the file.
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const H = require('./harness')('sp-docs-');
const { TMP, DATA, WEBS, start, api, ready, stop, ok, sleep } = H;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const N = +process.env.DOC_TEST_FILES || 500;

(async () => {
  const COPY = path.join(TMP, 'apart');
  let s = start(WEBS[0], { BACKUP_HOUR: '23', BACKUP_COPY_TO: COPY, MONGODUMP_BIN: 'none-installed' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, B = 'http://127.0.0.1:' + s.my;
  const post = (p, body) => api(s, p, body, tk), get = p => api(s, p, null, tk);
  const upload = async (name, buf) => { const r = await fetch(B + '/api/files?name=' + encodeURIComponent(name) + '&type=application%2Fpdf', { method: 'POST', headers: { Authorization: 'Bearer ' + tk }, body: buf }); return r.json(); };
  const docs = async () => { const st = await get('/api/state'); return (((st.docs.MX || { rows: {} }).rows.docs) || []).map(r => Object.assign({ id: r.id }, r.d)); };
  const push = (client, changes) => post('/api/push', { client, changes });

  /* 1. two browsers, N files each, at the same time */
  const made = new Map();
  const browser = async (who) => {
    let counter = 11;                                   /* the old per-browser counter: both browsers start at the same number */
    const batch = [];
    for (let i = 0; i < N; i++) {
      const buf = Buffer.from(who + ' file ' + i + ' ' + crypto.randomBytes(8).toString('hex') + ' ' + 'x'.repeat(200 + (i % 50)));
      batch.push((async () => { const j = await upload(who + '-' + i + '.pdf', buf); made.set(j.id, { name: who + '-' + i + '.pdf', sha: sha(buf), size: buf.length, reported: j.sha256 }); return j; })());
    }
    const res = await Promise.all(batch);
    const changes = res.map(j => ({ op: 'row', doc: 'MX', key: 'docs', id: 'DC-' + j.id, isNew: 1, set: { id: 'DC-' + j.id, name: made.get(j.id).name, size: made.get(j.id).size, fid: j.id, sha: j.sha256, cat: 'Other', folder: who } }));
    for (let i = 0; i < changes.length; i += 250) await push(who, changes.slice(i, i + 250));
    return res.length;
  };
  const [a, b] = await Promise.all([browser('A'), browser('B')]);
  const rows = await docs();
  ok(a + b === 2 * N && made.size === 2 * N, (2 * N) + ' files uploaded from two browsers at once');
  ok(rows.length === 2 * N, 'all ' + (2 * N) + ' records are on the server (' + rows.length + ')');
  ok(new Set(rows.map(r => r.id)).size === rows.length && new Set(rows.map(r => r.fid)).size === rows.length, 'every record id and file id is unique');
  let sumBad = 0, nameBad = 0; for (const r of rows) { const m = made.get(r.fid); const buf = fs.readFileSync(path.join(DATA, 'files', r.fid)); if (!m || sha(buf) !== m.sha || m.reported !== m.sha) sumBad++; if (!m || m.name !== r.name) nameBad++; }
  ok(sumBad === 0, 'every file on disk matches its checksum, and the server reported the same checksum at upload');
  ok(nameBad === 0, 'every record points at the right file (name matches)');
  const ver = await get('/api/files/verify'); ok(ver.checked === 2 * N && ver.mismatched === 0, 'the server verify command checks all files and finds no mismatch');

  /* 2. a stale browser reuses an id that already belongs to another file: both must be kept */
  const victim = rows[0], extra = await upload('stale-browser.pdf', Buffer.from('a different file from a stale browser'));
  const before = (await docs()).length;
  const r2 = await push('stale', [{ op: 'row', doc: 'MX', key: 'docs', id: victim.id, set: { name: 'stale-browser.pdf', size: 38, fid: extra.id, sha: extra.sha256 } }]);
  const after = await docs(), kept = after.find(r => r.id === victim.id), added = after.find(r => r.fid === extra.id);
  ok(kept && kept.fid === victim.fid && kept.name === victim.name, 'the existing record was NOT overwritten by the clashing id');
  ok(added && added.id === 'DC-' + extra.id && after.length === before + 1, 'the new file was kept as its own record');
  ok(r2.conflicts && r2.conflicts.length === 1, 'the stale browser is told about the conflict');
  /* the same id arriving as a brand new record is also refused, never replaced */
  const r3 = await push('stale', [{ op: 'row', doc: 'MX', key: 'docs', id: victim.id, isNew: 1, set: { name: 'x.pdf', fid: 'f'.repeat(24) } }]);
  ok(r3.conflicts.length === 1 && (await docs()).find(r => r.id === victim.id).name === victim.name, 'a new record with an existing id is refused');

  /* 3. deleting keeps the file and the record can be restored */
  const del = rows[1], fp = path.join(DATA, 'files', del.fid);
  await post('/api/files/' + del.fid + '/delete', {});
  ok(fs.existsSync(fp), 'the old delete-file call no longer removes the file');
  await push('A', [{ op: 'del', doc: 'MX', key: 'docs', id: del.id }]);
  ok(!(await docs()).find(r => r.id === del.id) && fs.existsSync(fp), 'deleting a document removes the record but keeps the file');
  const bin = (await get('/api/trash')).list.find(x => x.doc === 'MX' && x.rid === del.id);
  ok(!!bin, 'the deleted document is in the Recycle bin');
  const au1 = await get('/api/files/audit'); ok(au1.orphans === 0 && au1.inRecycleBin === 1, 'a file in the Recycle bin is not counted as an orphan');
  await post('/api/trash/restore', { id: bin.id });
  ok(!!(await docs()).find(r => r.id === del.id && r.fid === del.fid), 'restoring brings the same record back');
  await push('A', [{ op: 'del', doc: 'MX', key: 'docs', id: del.id }]);
  const bin2 = (await get('/api/trash')).list.find(x => x.rid === del.id);
  await post('/api/trash/purge', { id: bin2.id });
  ok(!fs.existsSync(fp), 'only an explicit permanent deletion removes the file');

  /* 4. orphan files: an upload whose record never arrived. Recover adds a record, once */
  const orphan = await upload('lost-record.pdf', Buffer.from('record never saved'));
  const au2 = await get('/api/files/audit'); ok(au2.orphans === 1, 'the audit finds the file that has no record');
  const cnt0 = (await docs()).length, rec1 = await post('/api/files/recover', {});
  const d1 = await docs(), rr = d1.find(r => r.fid === orphan.id);
  ok(rec1.added === 1 && d1.length === cnt0 + 1 && rr && rr.name === 'lost-record.pdf' && rr.folder === 'Recovered files', 'recover adds one record with the original name in "Recovered files"');
  const rec2 = await post('/api/files/recover', {}); ok(rec2.added === 0 && (await docs()).length === d1.length, 'running recover again adds nothing');
  const tkOffice = null;

  /* 5. the nightly backup also copies the uploaded files, to a second place, without deleting anything */
  await post('/api/backups/run', {}); for (let i = 0; i < 80; i++) { const bi = await get('/api/backups'); if (!bi.running) break; await sleep(200); }
  const inCopy = fs.existsSync(path.join(COPY, 'uploads')) ? fs.readdirSync(path.join(COPY, 'uploads')).filter(f => /^[a-f0-9]{24}$/.test(f)).length : 0;
  const onDisk = fs.readdirSync(path.join(DATA, 'files')).filter(f => /^[a-f0-9]{24}$/.test(f)).length;
  ok(inCopy === onDisk && onDisk > 2 * N, 'the backup copied every uploaded file to the second place (' + inCopy + ' of ' + onDisk + ')');
  const sizesOk = fs.readdirSync(path.join(DATA, 'files')).filter(f => /^[a-f0-9]{24}$/.test(f)).every(f => fs.statSync(path.join(COPY, 'uploads', f)).size === fs.statSync(path.join(DATA, 'files', f)).size);
  ok(sizesOk, 'the copied files have the same sizes');

  /* 6. checksums can be added to old files that have none; existing checksums and file bytes are never touched */
  const fdir = path.join(DATA, 'files'), ids = fs.readdirSync(fdir).filter(f => /^[a-f0-9]{24}$/.test(f)), one = ids[0], two = ids[1];
  const m1 = JSON.parse(fs.readFileSync(path.join(fdir, one + '.json'), 'utf8')), real = sha(fs.readFileSync(path.join(fdir, one))); delete m1.sha256; fs.writeFileSync(path.join(fdir, one + '.json'), JSON.stringify(m1));
  const m2before = fs.readFileSync(path.join(fdir, two + '.json'), 'utf8'), bytesBefore = fs.readFileSync(path.join(fdir, one));
  const cs = await post('/api/files/checksums', {});
  ok(cs.added === 1 && cs.sums[one] === real, 'a file without a checksum gets the right one (' + cs.added + ' added)');
  ok(fs.readFileSync(path.join(fdir, two + '.json'), 'utf8') === m2before && Buffer.compare(bytesBefore, fs.readFileSync(path.join(fdir, one))) === 0, 'existing checksums and file bytes were not touched');
  const cs2 = await post('/api/files/checksums', {}); ok(cs2.added === 0, 'running it again adds nothing');
  const oc = await get('/api/files/odoo-check'); ok(typeof oc.odooDocuments === 'number' && oc.uploadedRecords > 2 * N, 'the Odoo document check runs (read only)');

  await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
