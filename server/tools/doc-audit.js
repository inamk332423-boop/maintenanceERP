#!/usr/bin/env node
'use strict';
/*
 * READ-ONLY check of Documents: the uploaded files on disk against the document records in a backup copy.
 * It opens nothing for writing inside the data folder: it never changes, moves or deletes a record or a file.
 *
 *   node server/tools/doc-audit.js <records-backup.json.gz> <files-folder> [--csv orphans.csv] [--sha]
 *
 *   records-backup.json.gz  a records-<time>.json.gz made by the server backup (data/backups/files)
 *   files-folder            the server's data/files folder (one plain file plus one .json per upload)
 *   --csv out.csv           write the files that no record points to (name, size, uploader, date, id) to out.csv (choose a path OUTSIDE the data folder)
 *   --sha                   also compute SHA-256 of every file (slow for many large files)
 *
 * Tip: run it on a COPY of the backup and of the files folder if you want to be extra careful.
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const args = process.argv.slice(2), flag = n => args.includes(n), val = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : ''; };
const pos = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--csv');
if (pos.length < 2) { console.error('Usage: node doc-audit.js <records-backup.json.gz> <files-folder> [--csv orphans.csv] [--sha]'); process.exit(2); }
const [bk, dir] = pos, SEP = '\u0001';
const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(bk)).toString('utf8'));
const items = new Map(snap.items), rows = [];
for (const [p, it] of items) { if (it && it.t === 'row' && p.startsWith('MX' + SEP + 'docs' + SEP)) rows.push(Object.assign({ id: p.split(SEP)[2] }, it.d)); }
const metaOf = id => { try { return JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8')); } catch (e) { return null; } };
const onDisk = fs.readdirSync(dir).filter(f => /^[a-f0-9]{24}$/.test(f));
let bytes = 0; for (const f of onDisk) bytes += fs.statSync(path.join(dir, f)).size;
const withFid = rows.filter(r => r.fid), noFid = rows.filter(r => !r.fid);
const byFid = new Map(); for (const r of withFid) (byFid.get(r.fid) || byFid.set(r.fid, []).get(r.fid)).push(r);
const shared = [...byFid.entries()].filter(([, l]) => l.length > 1);
const missing = withFid.filter(r => !onDisk.includes(r.fid));
const orphans = onDisk.filter(f => !byFid.has(f));
const mism = withFid.filter(r => onDisk.includes(r.fid) && metaOf(r.fid) && (metaOf(r.fid).name !== r.name || (r.size && metaOf(r.fid).size !== r.size)));
console.log('Records backup revision :', snap.rev);
console.log('Document records        :', rows.length, '(with a server file:', withFid.length + ', kept on a device only:', noFid.length + ')');
console.log('Files on disk           :', onDisk.length, '(' + (bytes / 1048576).toFixed(1) + ' MB)');
console.log('Records whose file is missing from disk :', missing.length);
console.log('Files that no record points to (orphans):', orphans.length);
console.log('Two or more records pointing to one file:', shared.length);
console.log('Records whose name/size differs from the file that was uploaded (possible overwrite):', mism.length);
if (flag('--sha')) { let bad = 0, none = 0; for (const f of onDisk) { const m = metaOf(f); if (!m || !m.sha256) { none++; continue; } const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex'); if (h !== m.sha256) bad++; } console.log('Checksums: files with a stored checksum that no longer matches:', bad, '| files with no stored checksum (uploaded before checksums existed):', none); }
const show = (t, l, f) => { if (l.length) { console.log('\n' + t + ' (first 10):'); l.slice(0, 10).forEach(x => console.log('  ' + f(x))); } };
show('Missing files', missing, r => r.id + '  ' + r.name + '  fid=' + r.fid);
show('Shared files', shared, ([fid, l]) => fid + '  <-  ' + l.map(r => r.id).join(', '));
show('Possible overwrites', mism, r => r.id + '  record says "' + r.name + '" but the uploaded file is "' + (metaOf(r.fid) || {}).name + '"');
show('Orphans', orphans, f => { const m = metaOf(f) || {}; return f + '  ' + (m.name || '?') + '  ' + (m.size || '') + ' bytes  ' + (m.by || '') + '  ' + (m.at ? new Date(m.at).toISOString() : ''); });
const out = val('--csv');
if (out) { const q = s => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; fs.writeFileSync(out, '\ufeff' + ['file id,name,type,size,uploaded by,uploaded at'].concat(orphans.map(f => { const m = metaOf(f) || {}; return [f, m.name, m.type, m.size, m.by, m.at ? new Date(m.at).toISOString() : ''].map(q).join(','); })).join('\r\n')); console.log('\nWrote', orphans.length, 'orphan files to', out); }
