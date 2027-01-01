#!/usr/bin/env node
'use strict';
/*
 * Counts what is inside an Odoo backup and compares it with the counts you gave. Read only. Shows counts and the names of tables, never the data itself,
 * so the report is safe to send.
 *
 *   node server/tools/odoo-dump-report.js <folder with dump.sql and filestore | dump.sql> [--out report.json]
 *
 * (Unzip the Odoo backup zip first. Use a copy; nothing in the folder is changed.)
 */
const fs = require('fs'), path = require('path');
const { scan, filestoreHas } = require('../odoo-dump');

/* what to count, and the number Odoo showed. tables: the name in the backup (first one present is used). where: optional filter on a row. */
const SPECS = [
  ['Vehicles', ['fleet_vehicle'], 10], ['Vehicle service records', ['fleet_vehicle_log_services'], 33], ['Vehicle contracts', ['fleet_vehicle_log_contract'], 2],
  ['Projects', ['project_project'], 31], ['Project tasks', ['project_task'], 144], ['Project updates', ['project_update'], 4], ['Planning shifts', ['planning_slot'], 10],
  ['Knowledge articles', ['knowledge_article'], 71], ['Repairs', ['repair_order'], 3], ['Maintenance requests', ['maintenance_request'], 1],
  ['Journal entries (type entry)', ['account_move'], 109, r => r.move_type === 'entry'], ['Journal lines', ['account_move_line'], 3246],
  ['Reconciliations (full)', ['account_full_reconcile'], 83], ['Reconciliations (partial)', ['account_partial_reconcile'], 83],
  ['Bank statement lines', ['account_bank_statement_line'], 29], ['Partner bank accounts', ['res_partner_bank'], 22],
  ['Analytic accounts', ['account_analytic_account'], 24], ['Analytic lines', ['account_analytic_line'], 99], ['Assets', ['account_asset', 'account_asset_asset'], 1],
  ['Taxes', ['account_tax'], 22], ['Payment terms', ['account_payment_term'], 10], ['Pricelists', ['product_pricelist'], 2],
  ['Product categories', ['product_category'], 141], ['Vendor prices', ['product_supplierinfo'], 1048], ['Lots and serials', ['stock_lot', 'stock_production_lot'], 37],
  ['Product images', ['product_image'], 219],
  ['Employees', ['hr_employee'], 14], ['Departments', ['hr_department'], 4], ['Job positions', ['hr_job'], 6], ['Employee contracts', ['hr_contract'], 14], ['Payslips', ['hr_payslip'], 6],
  ['Documents', ['documents_document'], 323], ['Messages (comments and emails)', ['mail_message'], 86, r => r.message_type === 'comment' || r.message_type === 'email'],
  ['Activities', ['mail_activity'], 81], ['Discussion channels', ['discuss_channel', 'mail_channel'], 3],
  ['Quotation templates', ['sale_order_template'], 1], ['Email templates', ['mail_template'], null],
  ['Contacts (all)', ['res_partner'], null], ['Child contacts', ['res_partner'], null, r => r.parent_id !== null],
  ['Customer invoices and credit notes', ['account_move'], null, r => /^out_(invoice|refund)$/.test(r.move_type)], ['Vendor bills and refunds', ['account_move'], null, r => /^in_(invoice|refund)$/.test(r.move_type)],
  ['Sales orders and quotations', ['sale_order'], null], ['Purchase orders', ['purchase_order'], null], ['Stock transfers', ['stock_picking'], null], ['Products (templates)', ['product_template'], null],
  ['Attachments (all)', ['ir_attachment'], null],
];
/* tables that are Odoo's own plumbing: not listed in "other tables with data" */
const NOISE = /^(ir_|res_(users|groups|lang|currency|company|country|config|partner_(category|title|industry)|bank$)|base_|bus_|mail_(tracking|followers|notification|message_subtype|alias|mail|compose|blacklist|thread|activity_type|channel_member|gateway)|web_|auth_|ir$|spreadsheet|digest|iap_|onboarding|calendar_|portal_|phone_|rating_|snailmail|uom_|format_address|report_|sms_|resource_calendar|wizard|account_(account_tag|chart|fiscal|report|tax_repartition|journal_|group|reconcile_model|move_line_|payment_method|account_|incoterms|cash|lock|unreconcile|resequence|move_send)|l10n_|sale_order_(alert|option|cancel)|product_(attribute|template_attribute|tag|public|style|ribbon|document))/;

/* resolves { rep, text }; arg is the unzipped backup folder or the dump.sql file */
async function run(arg) {
  const isDir = fs.existsSync(arg) && fs.statSync(arg).isDirectory(), dump = isDir ? path.join(arg, 'dump.sql') : arg, fsDir = isDir ? path.join(arg, 'filestore') : path.join(path.dirname(arg), 'filestore');
  if (!fs.existsSync(dump)) throw new Error('dump.sql not found in ' + arg);
  const wanted = new Set(); SPECS.forEach(s => s[1].forEach(t => wanted.add(t)));
  const counts = SPECS.map(() => ({})), att = { rows: 0, stored: 0, missing: 0, missingList: [], bytes: 0 }, moveTypes = {}, msgTypes = {}, quants = new Map(), internal = new Set(), xTables = {};
  const cols = {};
  const res = await scan(dump, {
    table(t, c) { cols[t] = c; return wanted.has(t) || t === 'stock_quant' || t === 'stock_location' || t === 'ir_attachment'; },
    row(t, r) {
      SPECS.forEach((s, i) => { if (s[1].includes(t) && (!s[3] || s[3](r))) counts[i][t] = (counts[i][t] || 0) + 1; });
      if (t === 'account_move') moveTypes[r.move_type] = (moveTypes[r.move_type] || 0) + 1;
      if (t === 'mail_message') msgTypes[r.message_type] = (msgTypes[r.message_type] || 0) + 1;
      if (t === 'stock_location' && r.usage === 'internal') internal.add(r.id);
      if (t === 'stock_quant') quants.set(r.location_id, (quants.get(r.location_id) || 0) + 1);
      if (t === 'ir_attachment') { att.rows++; if (r.store_fname) { att.stored++; att.bytes += +r.file_size || 0; if (!filestoreHas(fsDir, r.store_fname)) { att.missing++; if (att.missingList.length < 200) att.missingList.push({ id: r.id, name: (r.name || '').slice(0, 60), model: r.res_model, res_id: r.res_id }); } } }
    },
  });
  for (const t of res.order) if (/^x_/.test(t)) xTables[t] = res.tables[t];
  const T = res.tables;
  /* each spec uses the first table of its list that exists in the backup */
  const lines = [], rep = { file: dump, tables: res.order.length, specs: [], internalQuants: 0, moveTypes, msgTypes, attachments: { rows: att.rows, stored: att.stored, missing: att.missing, missingList: att.missingList }, custom: xTables, otherTables: [] };
  let internalQ = 0; for (const [loc, n] of quants) if (internal.has(loc)) internalQ += n; rep.internalQuants = internalQ;
  const used = new Set();
  SPECS.forEach((s, i) => {
    const t = s[1].find(x => x in T), expect = s[2], got = t ? (counts[i][t] || 0) : null; if (t) used.add(t);
    const rawN = t ? T[t] : null;
    const state = !t ? 'NOT IN BACKUP' : expect == null ? 'info' : (got === expect || rawN === expect) ? 'match' : 'DIFFERENT';
    rep.specs.push({ label: s[0], table: t || s[1][0], odoo: expect, backup: got, tableRows: rawN, state });
  });
  rep.specs.push({ label: 'Internal stock rows', table: 'stock_quant', odoo: 71, backup: internalQ, tableRows: T.stock_quant == null ? null : T.stock_quant, state: !('stock_quant' in T) ? 'NOT IN BACKUP' : internalQ === 71 ? 'match' : 'DIFFERENT' });
  const stations = Object.entries(xTables).map(([t, n]) => t + ' (' + n + ')');
  rep.specs.push({ label: 'Stations (custom list, any x_ table)', table: stations.join(', ') || '-', odoo: 18, backup: Object.values(xTables).find(n => n === 18) || null, tableRows: null, state: Object.values(xTables).includes(18) ? 'match' : stations.length ? 'CHECK: which one is Stations?' : 'NOT IN BACKUP' });
  for (const t of res.order) if (T[t] > 0 && !used.has(t) && !NOISE.test(t) && !/^x_/.test(t)) rep.otherTables.push([t, T[t]]);
  rep.otherTables.sort((a, b) => b[1] - a[1]);
  const pad = (s, n) => String(s == null ? '-' : s).padEnd(n), num = v => v == null ? '-' : v;
  lines.push('Odoo backup report: ' + dump, 'Tables in the backup: ' + res.order.length, '');
  lines.push(pad('Type', 40) + pad('Odoo said', 11) + pad('In backup', 11) + pad('Table rows', 12) + 'Result');
  for (const r of rep.specs) lines.push(pad(r.label, 40) + pad(num(r.odoo), 11) + pad(num(r.backup), 11) + pad(num(r.tableRows), 12) + r.state);
  lines.push('', 'Journal entry types: ' + JSON.stringify(moveTypes), 'Message types: ' + JSON.stringify(msgTypes));
  lines.push('Attachments: ' + att.rows + ' records, ' + att.stored + ' stored as files, ' + att.missing + ' files missing from the filestore folder (' + (fs.existsSync(fsDir) ? fsDir : 'no filestore folder found') + ')');
  lines.push('', 'Other tables that hold data (check none of these is something you need):');
  for (const [t, n] of rep.otherTables.slice(0, 80)) lines.push('  ' + pad(t, 46) + n);
  return { rep, text: lines.join('\n') };
}
module.exports = { run, SPECS };

if (require.main === module) {
  const args = process.argv.slice(2), outIdx = args.indexOf('--out'), out = outIdx >= 0 ? args[outIdx + 1] : '', arg = args.find((a, i) => !a.startsWith('--') && i !== outIdx + 1);
  if (!arg) { console.error('Usage: node server/tools/odoo-dump-report.js <folder with dump.sql and filestore | dump.sql> [--out report.json]'); process.exit(2); }
  run(arg).then(r => { console.log(r.text); if (out) { fs.writeFileSync(out, JSON.stringify(r.rep, null, 1)); console.log('\nSaved ' + out); } }).catch(e => { console.error(e.message); process.exit(1); });
}
