'use strict';
/*
 * Odoo backup reader and count report (read only).   node server/tests/odoo-dump.test.js
 * Builds a small made-up backup folder (dump.sql in PostgreSQL COPY format plus a filestore) and checks the reader and the report.
 */
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const { scan, unescapeCopy } = require('../odoo-dump');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok     ' : 'FAILED ') + m); if (!c) fails++; };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-od-')), DIR = path.join(TMP, 'backup'); fs.mkdirSync(path.join(DIR, 'filestore', 'ab'), { recursive: true });

const copy = (t, cols, rows) => 'COPY public.' + t + ' (' + cols.join(', ') + ') FROM stdin;\n' + rows.map(r => r.map(v => v === null ? '\\N' : String(v)).join('\t')).join('\n') + (rows.length ? '\n' : '') + '\\.\n\n';
let sql = '-- PostgreSQL database dump\nSET statement_timeout = 0;\nCREATE TABLE public.res_partner (id integer, name text);\n';
sql += copy('res_partner', ['id', 'name', 'parent_id'], [[1, 'Al Waha Hotel', null], [2, 'Ahmed\\tAl-Harbi', 1], [3, 'مؤسسة القمر\\nالكبرى', null], [4, 'back\\\\slash', 1]]);
sql += copy('fleet_vehicle', ['id', 'license_plate'], Array.from({ length: 10 }, (_, i) => [i + 1, 'ABC ' + i]));
sql += copy('account_move', ['id', 'move_type', 'name'], [[1, 'entry', 'MISC/1'], [2, 'entry', 'MISC/2'], [3, 'out_invoice', 'INV/2027/00001'], [4, 'in_invoice', 'BILL/1'], [5, 'out_refund', 'RINV/1']]);
sql += copy('mail_message', ['id', 'message_type'], [[1, 'comment'], [2, 'email'], [3, 'notification'], [4, 'comment']]);
sql += copy('stock_location', ['id', 'usage'], [[1, 'internal'], [2, 'supplier'], [3, 'internal']]);
sql += copy('stock_quant', ['id', 'location_id'], [[1, 1], [2, 1], [3, 2], [4, 3]]);
sql += copy('ir_attachment', ['id', 'name', 'store_fname', 'file_size', 'res_model', 'res_id'], [[1, 'a.pdf', 'ab/abc123', 100, 'res.partner', 1], [2, 'b.pdf', 'ab/gone', 50, 'res.partner', 2], [3, 'web.js', null, 5, null, null]]);
sql += copy('x_stations', ['id', 'x_name'], Array.from({ length: 18 }, (_, i) => [i + 1, 'Station ' + i]));
sql += copy('hr_employee', ['id', 'name'], []);
sql += copy('weird_module_table', ['id'], [[1], [2], [3]]);
fs.writeFileSync(path.join(DIR, 'dump.sql'), sql); fs.writeFileSync(path.join(DIR, 'filestore', 'ab', 'abc123'), 'x');

(async () => {
  ok(unescapeCopy('a\\tb\\nc\\\\d\\x41\\101') === 'a\tb\nc\\dAA' && unescapeCopy('\\N') === null && unescapeCopy('plain') === 'plain', 'COPY escapes and nulls are read correctly');
  const rows = {}; const r = await scan(path.join(DIR, 'dump.sql'), { table: t => t === 'res_partner', row: (t, o) => (rows[o.id] = o) });
  ok(r.tables.res_partner === 4 && r.tables.fleet_vehicle === 10 && r.tables.hr_employee === 0 && r.order.includes('x_stations'), 'every table is counted, including an empty one');
  ok(rows[2].name === 'Ahmed\tAl-Harbi' && rows[3].name === 'مؤسسة القمر\nالكبرى' && rows[4].name === 'back\\slash' && rows[1].parent_id === null && rows[2].parent_id === '1', 'text, Arabic, tabs, new lines and nulls survive');
  const rep = path.join(TMP, 'rep.json');
  const o = cp.spawnSync('node', [path.join(__dirname, '..', 'tools', 'odoo-dump-report.js'), DIR, '--out', rep], { encoding: 'utf8' });
  const R = JSON.parse(fs.readFileSync(rep, 'utf8')), by = l => R.specs.find(x => x.label === l);
  ok(o.status === 0 && by('Vehicles').state === 'match' && by('Vehicles').backup === 10, 'the report matches the vehicle count (10)');
  ok(by('Journal entries (type entry)').backup === 2 && by('Journal entries (type entry)').tableRows === 5 && by('Journal entries (type entry)').state === 'DIFFERENT', 'journal entries are counted by type and a difference is flagged');
  ok(by('Customer invoices and credit notes').backup === 2 && by('Vendor bills and refunds').backup === 1 && R.moveTypes.entry === 2, 'invoices, bills and entries are told apart');
  ok(by('Messages (comments and emails)').backup === 3, 'only comments and emails are counted as messages');
  ok(by('Internal stock rows').backup === 3, 'only stock rows in internal locations are counted');
  ok(by('Child contacts').backup === 2 && by('Contacts (all)').backup === 4, 'child contacts are counted');
  ok(R.attachments.stored === 2 && R.attachments.missing === 1 && R.attachments.missingList[0].name === 'b.pdf', 'attachments with no file in the filestore are listed');
  ok(by('Stations (custom list, any x_ table)').state === 'match', 'the custom Stations list is found by its 18 rows');
  ok(by('Employees').state === 'DIFFERENT' && by('Planning shifts').state === 'NOT IN BACKUP', 'a wrong count and a table missing from the backup are both said plainly');
  ok(R.otherTables.some(t => t[0] === 'weird_module_table'), 'tables the report does not know are listed so nothing is missed');
  ok(!/Al Waha|Ahmed|back.slash/.test(o.stdout + fs.readFileSync(rep, 'utf8')), 'the report holds counts and table names only, none of the data');
  ok(fs.readFileSync(path.join(DIR, 'dump.sql'), 'utf8') === sql, 'the backup file was not changed');
  fs.rmSync(TMP, { recursive: true, force: true }); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
