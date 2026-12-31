#!/usr/bin/env node
'use strict';
/*
 * READ-ONLY proof after a change: compares two records backups (before and after) and reports, per kind of record,
 * how many were added, removed or changed. Nothing is written except the optional --csv file.
 *
 *   node server/tools/snapshot-compare.js <before.json.gz> <after.json.gz> [--csv changes.csv]
 *
 * "Removed" or "changed" rows that you did not expect are a reason to stop and restore the backup.
 */
const fs = require('fs'), zlib = require('zlib');
const args = process.argv.slice(2), pos = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--csv'), ci = args.indexOf('--csv');
if (pos.length < 2) { console.error('Usage: node snapshot-compare.js <before.json.gz> <after.json.gz> [--csv changes.csv]'); process.exit(2); }
const SEP = '\u0001', load = f => new Map(JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')).items);
const A = load(pos[0]), B = load(pos[1]), kind = p => { const s = p.split(SEP); return s[0] + (s[1] ? '/' + s[1] : ''); };
const stat = {}, bump = (k, f) => { (stat[k] = stat[k] || { before: 0, after: 0, added: 0, removed: 0, changed: 0 })[f]++; }, log = [];
const body = it => JSON.stringify(it && it.d);
for (const [p, it] of A) { if (it.t === 'row') bump(kind(p), 'before'); const b = B.get(p); if (!b) { bump(kind(p), 'removed'); log.push(['removed', p]); } else if (body(b) !== body(it)) { bump(kind(p), 'changed'); log.push(['changed', p]); } }
for (const [p, it] of B) { if (it.t === 'row') bump(kind(p), 'after'); if (!A.has(p)) { bump(kind(p), 'added'); log.push(['added', p]); } }
const keys = Object.keys(stat).sort(), tot = { removed: 0, changed: 0, added: 0 };
console.log('Kind'.padEnd(34) + 'before'.padStart(8) + 'after'.padStart(8) + 'added'.padStart(8) + 'removed'.padStart(9) + 'changed'.padStart(9));
for (const k of keys) { const s = stat[k]; tot.removed += s.removed; tot.changed += s.changed; tot.added += s.added; if (!(s.added || s.removed || s.changed) && !process.env.ALL) continue; console.log(k.padEnd(34) + String(s.before).padStart(8) + String(s.after).padStart(8) + String(s.added).padStart(8) + String(s.removed).padStart(9) + String(s.changed).padStart(9)); }
console.log('\nTotal: added ' + tot.added + ', removed ' + tot.removed + ', changed ' + tot.changed + (tot.removed || tot.changed ? '  <-- check these before going on' : '  (nothing removed or changed)'));
if (ci >= 0 && args[ci + 1]) { fs.writeFileSync(args[ci + 1], 'change,path\r\n' + log.map(l => l[0] + ',"' + l[1].split(SEP).join(' | ').replace(/"/g, '""') + '"').join('\r\n')); console.log('Wrote ' + log.length + ' lines to ' + args[ci + 1]); }
