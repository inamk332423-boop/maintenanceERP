'use strict';
/*
 * Odoo "all data" workbook (one .xlsx, one sheet per Odoo list) -> ServicePro.  Writes nothing: build() returns a report and the records to store,
 * the server stores them inside an undo log (same as the CSV import).
 *
 *  - Every record keeps its Odoo ID: ext = "odoo:<model>:<id>". A rerun skips what is the same, updates what Odoo changed, adds what is new. Never deletes.
 *  - Sheets that the 30 Dec CSV import already covers (contacts, orders, invoices, payments, products ...) are only CHECKED here: the report says
 *    how many records of the sheet are not in ServicePro yet and lists their numbers. They are not touched.
 *  - Sheets that were never imported are stored as read-only history lists (doc ODOO). Each record has a few readable fields and `raw`: every
 *    non-empty column of the row exactly as Odoo exported it, so nothing is lost and the real screens can be built from it later.
 *  - The attachment manifest ("Expected Files") is stored as `attachExpected`, used to check the attachment ZIP file by file.
 */
const X = require('./xlsx-read');

/* sheet, key, id prefix, Odoo model, and where the readable fields come from */
const NEW = [
  ['Analytic Accounts', 'anAccounts', 'AA', 'account.analytic.account', { title: ['Analytic Account'], ref: ['Reference'], partner: ['Customer'], status: ['Plan'] }],
  ['Analytic Lines', 'anLines', 'AL', 'account.analytic.line', { title: ['Description'], date: ['Date'], partner: ['Partner'], ref: ['Project'], amount: ['Amount'] }],
  ['Assets', 'assets', 'AS', 'account.asset', { title: ['Asset Name'], status: ['Status'], date: ['Prorata Date'], amount: ['Original Value', 'Gross Increase Value'] }],
  ['Bank Transactions', 'bankLines', 'BL', 'account.bank.statement.line', { title: ['Label', 'Statement'], date: ['Date'], partner: ['Partner'], ref: ['Journal Entry'], amount: ['Amount'] }],
  ['Bank Accounts', 'bankAccounts', 'BA', 'res.partner.bank', { title: ['Account Number'], partner: ['Partner', 'Holder Name'], ref: ['Bank Name'] }],
  ['Product Categories', 'prodCats', 'PC', 'product.category', { title: ['Name'], ref: ['Parent Category'] }],
  ['Product Variants', 'variants', 'PV', 'product.product', { title: ['Product Template'], ref: ['Internal Reference', 'Barcode'], amount: ['Sales Price'] }],
  ['Warehouses', 'warehouses', 'WH', 'stock.warehouse', { title: ['Warehouse'], ref: ['Short Name'] }],
  ['Locations', 'locations', 'LC', 'stock.location', { title: ['Full Location Name', 'Location Name'], status: ['Location Type'] }],
  ['Employee Versions', 'empVersions', 'EV', 'hr.version', { title: ['Employee', 'Name'], date: ['Effective Date'] }],
  ['Departments', 'departments', 'DP', 'hr.department', { title: ['Department Name'], ref: ['Manager'] }],
  ['Job Positions', 'jobs', 'JB', 'hr.job', { title: ['Job Position'], ref: ['Department'] }],
  ['Payslips', 'payslips', 'PS', 'hr.payslip', { title: ['Payslip Name'], partner: ['Employee'], date: ['From'], status: ['Status'] }],
  ['Payslip Lines', 'payslipLines', 'PL', 'hr.payslip.line', { title: ['Name'], partner: ['Employee'], ref: ['Pay Slip'], amount: ['Total', 'Amount'] }],
  ['Vehicles', 'vehicles', 'VH', 'fleet.vehicle', { title: ['Name', 'License Plate'], ref: ['License Plate'], partner: ['Driver'] }],
  ['Vehicle Services', 'vehServices', 'VS', 'fleet.vehicle.log.services', { title: ['Description', 'Vehicle'], date: ['Date', 'Service Date'], ref: ['Vehicle'], amount: ['Cost'], status: ['Status'] }],
  ['Vehicle Contracts', 'vehContracts', 'VC', 'fleet.vehicle.log.contract', { title: ['Name', 'Vehicle'], date: ['Date', 'Start Date'], ref: ['Vehicle'], amount: ['Cost'], status: ['Status'] }],
  ['Projects', 'projects', 'PJ', 'project.project', { title: ['Name', 'Project'], partner: ['Customer'], status: ['Stage', 'Status'] }],
  ['Tasks', 'tasks', 'TK', 'project.task', { title: ['Title'], ref: ['Project'], status: ['Stage'], date: ['Deadline'] }],
  ['Planning', 'planning', 'PN', 'planning.slot', { title: ['Note', 'Role'], ref: ['Resources'], date: ['Start Date', 'Start'] }],
  ['Maintenance', 'maintRequests', 'MR', 'maintenance.request', { title: ['Subjects'], ref: ['Equipment'], status: ['Stage'] }],
  ['Repairs', 'repairs', 'RP', 'repair.order', { title: ['Repair Reference'], partner: ['Customer'], status: ['Status'] }],
  ['Knowledge', 'knowledge', 'KA', 'knowledge.article', { title: ['Title', 'Menu Article'], ref: ['Parent Article'], status: ['Section'] }],
  ['Companies', 'companies', 'CP', 'res.company', { title: ['Company Name'] }],
];
/* already imported on 30 Dec from the CSV exports: checked only. ext model tells how the earlier import named them. */
const COVERED = [
  ['Contacts', 'res.partner', ['Name']], ['CRM Leads', 'crm.lead', ['Opportunity']], ['Sales Orders', 'sale.order', ['Order Reference']], ['Purchase Orders', 'purchase.order', ['Order Reference']],
  ['Invoices and Entries', 'account.move', ['Number']], ['Payments', 'account.payment', ['Number']], ['Journals', 'account.journal', ['Journal Name']], ['Taxes', 'account.tax', ['Tax Name']],
  ['Products', 'product.template', ['Name']], ['Transfers', 'stock.picking', ['Reference']], ['Stock On Hand', 'stock.quant', ['Product']], ['Employees', 'hr.employee', ['Employee Name']],
  ['Expenses', 'hr.expense', ['Description']], ['Documents', 'documents.document', ['Name']], ['Attachment List', 'ir.attachment', ['Name']],
];
/* what Odoo showed you (active records), per sheet */
const EXPECT = { Vehicles: 10, 'Vehicle Services': 33, 'Vehicle Contracts': 2, Projects: 31, Tasks: 144, Planning: 10, Maintenance: 1, Repairs: 3, Knowledge: 71, 'Analytic Accounts': 24, 'Analytic Lines': 99, Assets: 1,
  'Bank Transactions': 29, 'Bank Accounts': 22, Taxes: 22, 'Product Categories': 141, Employees: 14, Departments: 4, 'Job Positions': 6, Payslips: 6, Documents: 323, 'Journal Items': 3246, 'Stock On Hand': null };
/* never shown to office users: pay data */
const SENSITIVE = new Set(['payslips', 'payslipLines', 'empVersions']);

const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const first = (o, cols) => { for (const c of cols || []) if (clean(o[c]) !== '') return clean(o[c]); return ''; };
const numOf = v => { const n = parseFloat(String(v).replace(/,/g, '')); return isNaN(n) ? 0 : n; };
const isActive = r => r.Active === undefined ? null : /^(true|yes|1)$/i.test(clean(r.Active));
const CAP = 4000; /* one cell is cut at this length (knowledge articles are longer and are stored whole below) */

function build(wb, ctx) {
  ctx = ctx || {}; const byExt = ctx.byExt || new Map(), allExt = ctx.allExt || new Set();
  const sheets = {}; wb.sheets.forEach(s => { sheets[s.name] = s; });
  const report = { sheets: [], missingSheets: [], totals: { new: 0, changed: 0, same: 0 }, ok: true, warnings: [] };
  const ops = [], expected = { counts: {} };

  /* 1. sheets never imported before: stored as history lists */
  for (const [name, key, pre, model, f] of NEW) {
    const sh = sheets[name]; const row = { sheet: name, kind: 'new history list', key, odoo: 0, active: null, expect: EXPECT[name] == null ? null : EXPECT[name], created: 0, changed: 0, same: 0, errors: 0, errList: [] };
    report.sheets.push(row);
    if (!sh) { row.state = 'SHEET NOT IN FILE'; report.missingSheets.push(name); continue; }
    const o = X.objects(sh); row.odoo = o.rows.length; const act = o.rows.map(isActive); row.active = act[0] === null ? null : act.filter(Boolean).length;
    const seen = new Set();
    for (const r of o.rows) {
      const id = clean(r.ID); if (!id || !/^\d+$/.test(id)) { row.errors++; if (row.errList.length < 50) row.errList.push({ row: r._n, msg: 'No Odoo ID' }); continue; }
      if (seen.has(id)) { row.errors++; if (row.errList.length < 50) row.errList.push({ row: r._n, msg: 'Odoo ID ' + id + ' twice' }); continue; } seen.add(id);
      const raw = {}; for (const k of o.keys) { const v = r[k]; if (v !== '' && k !== 'ID' && k !== '_n') raw[k] = key === 'knowledge' && k === 'Body' ? v : String(v).length > CAP ? String(v).slice(0, CAP) : v; }
      const set = { title: first(r, f.title), date: first(r, f.date).slice(0, 19), status: first(r, f.status), partner: first(r, f.partner), ref: first(r, f.ref), amount: f.amount ? numOf(first(r, f.amount)) : 0, active: isActive(r) !== false, odooId: id, sheet: name, raw };
      const e = 'odoo:' + model + ':' + id, ex = byExt.get('ODOO|' + key + '|' + e);
      if (ex) { const same = JSON.stringify(Object.assign({}, ex.d, { impRev: undefined })) === JSON.stringify(Object.assign({ ext: e, imp: 'odoo' }, set, { impRev: undefined })); if (same) { row.same++; continue; } row.changed++; }
      else row.created++;
      ops.push({ doc: 'ODOO', key, id: pre + id, set: Object.assign({ ext: e, imp: 'odoo' }, set), e, label: name + ' ' + (set.title || id) });
    }
    row.state = row.errors ? 'ERRORS' : 'ok'; expected.counts[key] = row.odoo;
  }

  /* 2. the attachment manifest of the attachments ZIP */
  const man = ctx.manifest;
  if (man) {
    const row = { sheet: 'Expected Files (attachment manifest)', kind: 'new history list', key: 'attachExpected', odoo: man.rows.length, active: null, expect: null, created: 0, changed: 0, same: 0, errors: 0, errList: [], state: 'ok' };
    report.sheets.push(row); const seen = new Set();
    for (const r of man.rows) {
      const id = clean(r['Attachment ID']); if (!/^\d+$/.test(id) || seen.has(id)) { row.errors++; if (row.errList.length < 50) row.errList.push({ row: r._n, msg: 'Bad or repeated Attachment ID ' + id }); continue; } seen.add(id);
      const set = { title: clean(r['Expected file name']), zipPath: clean(r['Path in ZIP']), folder: clean(r.Folder), origName: clean(r['Original name']), recType: clean(r['Record type']), recId: clean(r['Record ID']), recName: clean(r['Record name']), field: clean(r.Field), mime: clean(r['File type']), sizeKb: numOf(r['Size (KB)']), odooId: id, sheet: 'Expected Files' };
      const e = 'odoo:ir.attachment:' + id + ':expected', ex = byExt.get('ODOO|attachExpected|' + e);
      if (ex) { if (JSON.stringify(Object.assign({}, ex.d, { impRev: undefined })) === JSON.stringify(Object.assign({ ext: e, imp: 'odoo' }, set, { impRev: undefined }))) { row.same++; continue; } row.changed++; } else row.created++;
      ops.push({ doc: 'ODOO', key: 'attachExpected', id: 'AE' + id, set: Object.assign({ ext: e, imp: 'odoo' }, set), e, label: 'Attachment file ' + set.title });
    }
    if (row.errors) row.state = 'ERRORS'; expected.counts.attachExpected = row.odoo;
    const al = sheets['Attachment List'];
    if (al) { const ids = new Set(X.objects(al).rows.map(r => clean(r.ID))); const mids = new Set(man.rows.map(r => clean(r['Attachment ID']))); row.note = 'In the attachment list but not in the manifest: ' + [...ids].filter(i => !mids.has(i)).length + '. In the manifest but not in the attachment list: ' + [...mids].filter(i => !ids.has(i)).length + ' (Odoo system files such as flags and icons are expected here).'; }
  }

  /* 3. sheets the 30 Dec import covers: only checked */
  for (const [name, model, tcols] of COVERED) {
    const sh = sheets[name]; const row = { sheet: name, kind: 'already imported, checked only', key: '', odoo: 0, active: null, expect: EXPECT[name] == null ? null : EXPECT[name], created: 0, changed: 0, same: 0, errors: 0, errList: [], missing: [] };
    report.sheets.push(row);
    if (!sh) { row.state = 'SHEET NOT IN FILE'; report.missingSheets.push(name); continue; }
    const o = X.objects(sh); row.odoo = o.rows.length; const act = o.rows.map(isActive); row.active = act[0] === null ? null : act.filter(Boolean).length;
    for (const r of o.rows) { const id = clean(r.ID); if (!id) continue; if (allExt.has('odoo:' + model + ':' + id)) row.same++; else { row.created++; if (row.missing.length < 300) row.missing.push({ id, name: first(r, tcols), date: first(r, ['Date', 'Order Date', 'Created on']).slice(0, 10) }); } }
    row.state = row.created ? row.created + ' not in ServicePro yet' : 'all already in ServicePro';
  }
  /* 4. inquiries (crm.lead) already imported on 30 Dec: ADD the fields that import did not carry (priority, tags, expected closing, lost reason).
   *    Only fields that are still empty are filled; anything already on the record, or typed by staff, is never overwritten. */
  { const sh = sheets['CRM Leads'];
    if (sh) {
      const o = X.objects(sh), PR = { low: 0, medium: 1, high: 2, 'very high': 3 }; const row = { sheet: 'CRM Leads (priority, tags and lost reason added to inquiries)', kind: 'adds missing fields only', key: 'leads', odoo: o.rows.length, active: null, expect: null, created: 0, changed: 0, same: 0, errors: 0, errList: [], state: 'ok' };
      report.sheets.push(row);
      for (const r of o.rows) {
        const id = clean(r.ID); if (!id) continue; const e = 'odoo:crm.lead:' + id, ex = byExt.get('ERP|leads|' + e); if (!ex) continue;
        const want = {}, d = ex.d;
        const pr = PR[clean(r.Priority).toLowerCase()]; if (pr !== undefined && d.prio === undefined) want.prio = pr;
        const tags = clean(r.Tags).split(',').map(x => x.trim()).filter(Boolean); if (tags.length && d.tags === undefined) want.tags = tags;
        if (clean(r['Expected Closing']) && d.expClose === undefined) want.expClose = clean(r['Expected Closing']).slice(0, 10);
        if (clean(r['Lost Reason']) && d.lostReason === undefined) want.lostReason = clean(r['Lost Reason']);
        if (clean(r.Salesperson) && !d.salesperson) want.salesperson = clean(r.Salesperson);
        if (!Object.keys(want).length) { row.same++; continue; }
        row.changed++; ops.push({ doc: 'ERP', key: 'leads', id: ex.id, set: want, e, label: 'Inquiry ' + clean(r.Opportunity) });
      }
    } }
  for (const s of report.sheets) { const w = s.kind === 'new history list' || s.kind === 'adds missing fields only'; report.totals.new += w ? s.created : 0; report.totals.changed += w ? s.changed : 0; report.totals.same += w ? s.same : 0; if (s.errors) report.ok = false; }
  const known = new Set([...NEW.map(n => n[0]), ...COVERED.map(c => c[0]), 'Journal Items', 'Sales Lines', 'Purchase Lines', 'Stock Moves', 'Chart of Accounts']);
  report.unlisted = wb.sheets.filter(s => !known.has(s.name)).map(s => s.name + ' (' + s.rows.length + ')');
  return { report, ops, expected };
}
/* what is stored now, per key, against what the file said (run after the import) */
function verify(items, expected, SEP) {
  const counts = {}; for (const [p, it] of items) { if (it.t !== 'row' || !p.startsWith('ODOO' + SEP)) continue; const k = p.split(SEP)[1]; if (expected.counts[k] != null && it.d && it.d.imp === 'odoo' && /^odoo:/.test(it.d.ext || '')) counts[k] = (counts[k] || 0) + 1; }
  const checks = Object.keys(expected.counts).map(k => ({ key: k, file: expected.counts[k], stored: counts[k] || 0, ok: (counts[k] || 0) >= expected.counts[k] }));
  return { ok: checks.every(c => c.ok), checks };
}
module.exports = { build, verify, NEW, COVERED, SENSITIVE, EXPECT };
