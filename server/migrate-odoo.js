'use strict';
/*
 * Odoo data migration: reads the Odoo CSV exports and turns them into ServicePro records.
 *   build(files, ctx)  -> { report, ops, expected }   writes nothing (this is the dry run)
 *   verify(items, expected, SEP)                       compares what is stored with the CSV figures
 * server.js applies the ops inside an undo log (see odooApply there).
 *
 * Rules (agreed in docs/ODOO-MIGRATION-PLAN.md):
 *  - every record keeps its Odoo Database ID in `ext` ("odoo:<model>:<id>"), a rerun updates by ext and never duplicates
 *  - numbers, dates, statuses, taxes and totals are kept as in the files, nothing is recalculated or renumbered
 *  - invoices, bills, payments, transfers, orders are read-only history (doc ODOO): they never reach ZATCA and never post an entry
 *  - the imported journal entries are the only accounting record
 *  - stock comes only from 14_stock_on_hand (WH/Stock); transfers never change quantities
 *  - missing mobile / contact / VAT never blocks a record: it is flagged `needs`, never invented
 */
const zlib = require('zlib');

/* ---------- ZIP (read only, no dependency) ---------- */
function zipEntries(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('This is not a ZIP file.');
  const count = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The ZIP file is damaged.');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    if (!name.endsWith('/')) out.push({ name, method, csize, usize, off });
    p += 46 + nl + xl + cl;
  }
  return out;
}
function zipRead(buf, en) {
  const nl = buf.readUInt16LE(en.off + 26), xl = buf.readUInt16LE(en.off + 28), s = en.off + 30 + nl + xl, raw = buf.subarray(s, s + en.csize);
  if (en.method === 0) return Buffer.from(raw);
  if (en.method === 8) return zlib.inflateRawSync(raw);
  throw new Error('Unsupported ZIP method for ' + en.name);
}

/* ---------- CSV ---------- */
function parseCsv(t) {
  if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.length > 1 || (r[0] !== '' && r[0] != null));
}
const clean = v => { let s = v == null ? '' : String(v).trim(); if (s.charCodeAt(0) === 39) s = s.slice(1).trim(); return s; };   /* an added apostrophe in front of +9665... is removed */
const num = v => { const x = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(x) ? x : 0; };
const money = v => Math.round(num(v) * 100) / 100;
const cents = v => Math.round(num(v) * 100);
const lower = s => String(s || '').trim().toLowerCase();
function table(name, text) {
  const r = parseCsv(text), head = r[0] || [];
  return { name, head, rows: r.slice(1).map((a, i) => { const o = { _n: i + 2 }; head.forEach((k, j) => { o[k] = a[j] == null ? '' : a[j]; }); return o; }) };
}
/* rows with a blank first field belong to the record above; line columns start with prefix */
function group(t, prefix, rep) {
  const out = []; let cur = null;
  const lineKeys = t.head.filter(k => k.startsWith(prefix)), has = r => lineKeys.some(k => r[k] !== '');
  for (const r of t.rows) {
    if (r['Database ID'] !== '') { cur = { head: r, lines: [], n: r._n }; out.push(cur); }
    else if (!cur) { rep.err(r._n, 'Line row with no record above it'); continue; }
    if (has(r)) cur.lines.push(lineKeys.reduce((o, k) => (o[k.slice(prefix.length)] = r[k], o), { _n: r._n }));
  }
  return out;
}

/* ---------- mappings ---------- */
const HEAD_OF = { 'Current Assets': '1', 'Fixed Assets': '1', Receivable: '1', 'Bank and Cash': '1', Prepayments: '1', Payable: '2', 'Current Liabilities': '2', 'Credit Card': '2', 'Non-current Liabilities': '2', 'Current Year Earnings': '3', Equity: '3', Income: '4', 'Other Income': '4', 'Cost of Revenue': '5', Expenses: '5', Depreciation: '5' };
const KINDS = {
  custInvoices: { pre: 'CI', model: 'account.move' }, vendorBills: { pre: 'VB', model: 'account.move' }, payments: { pre: 'PY', model: 'account.payment' }, quotes: { pre: 'SO', model: 'sale.order' },
  purchaseOrders: { pre: 'PO', model: 'purchase.order' }, transfers: { pre: 'TR', model: 'stock.picking' }, expenses: { pre: 'EX', model: 'hr.expense' }, journals: { pre: 'JR', model: 'account.journal' },
  taxes: { pre: 'TX', model: 'account.tax' }, documents: { pre: 'DC', model: 'documents.document' }, attachments: { pre: 'AT', model: 'ir.attachment' }, stockRows: { pre: 'SK', model: 'stock.quant' }
};
const BUSINESS_MODELS = new Set(['purchase.order', 'account.move', 'product.template', 'product.product', 'sale.order', 'account.payment', 'hr.expense', 'hr.employee', 'hr.payslip', 'fleet.vehicle', 'stock.picking', 'documents.document', 'account.bank.statement', 'account.bank.statement.line', 'res.partner']);
const FILES = { '01': 'contacts', '02': 'products', '03': 'quotations', '04': 'purchase', '04u': 'units', '05': 'invoices', '06': 'bills', '07': 'payments', '08': 'entries', '09': 'items', '10': 'chart', '11': 'journals', '12': 'taxes', '13': 'transfers', '14': 'stock', '15': 'employees', '16': 'expenses', '17': 'leads', '18': 'documents', '19': 'attachments' };
const NEED = Object.keys(FILES).filter(k => k !== '04u');

/* which ZIP or loose file is which table */
function pick(files) {
  const by = {};
  for (const name of Object.keys(files)) {
    const base = name.split(/[\\/]/).pop(), m = /^(\d\d)_(.*)\.csv$/i.exec(base); if (!m) continue;
    const k = m[1] === '04' && /unit/i.test(m[2]) ? '04u' : m[1];
    if (FILES[k]) by[FILES[k]] = { file: base, text: typeof files[name] === 'string' ? files[name] : files[name].toString('utf8') };
  }
  return by;
}

function build(files, ctx) {
  ctx = ctx || {};
  const T = pick(files), report = { files: [], missing: [], totals: {}, duplicates: [], skippedContacts: [], needs: {}, unmapped: { items: 0, names: [] }, attachments: null, ok: true };
  const FR = {};
  const frOf = (key, file) => FR[key] || (FR[key] = { key, file: file || key, rows: 0, records: 0, created: 0, updated: 0, same: 0, edited: 0, errors: 0, warnings: 0, errList: [], warnList: [] });
  const mk = key => { const f = frOf(key, T[key] && T[key].file); return { err: (row, msg) => { f.errors++; if (f.errList.length < 2000) f.errList.push({ file: f.file, row, msg }); }, warn: (row, msg) => { f.warnings++; if (f.warnList.length < 2000) f.warnList.push({ file: f.file, row, msg }); }, f }; };
  const ops = [], expected = { counts: {}, sums: {}, accounts: {}, stock: {} };
  const ext = (model, id) => 'odoo:' + model + ':' + id;
  const want = (doc, key, id, set, e, rp, label) => ops.push({ doc, key, id, set: Object.assign({ ext: e, imp: 'odoo' }, set), e, rp, label });

  for (const k of NEED) if (!T[FILES[k]]) report.missing.push(k + '_' + FILES[k] + '.csv');
  const tab = key => T[key] ? table(T[key].file, T[key].text) : { name: key, head: [], rows: [] };
  const need = (t, key, cols, rp) => { const miss = cols.filter(c => !t.head.includes(c)); if (miss.length && T[key]) rp.err(1, 'Missing columns: ' + miss.join(', ')); return !miss.length; };
  const needsOf = (o, fields) => fields.filter(f => !o[f]);
  const bump = (what, n) => { report.needs[what] = (report.needs[what] || 0) + (n == null ? 1 : n); };

  /* 1. chart of accounts, journals, taxes */
  const accByName = new Map(), codes = new Set();
  { const t = tab('chart'), rp = mk('chart'); rp.f.rows = t.rows.length;
    if (need(t, 'chart', ['Database ID', 'Code', 'Account Name', 'Type'], rp)) for (const r of t.rows) {
      let code = clean(r.Code); const id = clean(r['Database ID']);
      if (!id) { rp.err(r._n, 'No Database ID'); continue; }
      if (!code) { code = 'OD' + id; rp.warn(r._n, 'Account has no code, saved as ' + code); }
      if (codes.has(code)) { rp.err(r._n, 'Duplicate account code ' + code); continue; }
      codes.add(code); accByName.set(code + ' ' + clean(r['Account Name']), code); accByName.set(code, code);
      const head = HEAD_OF[clean(r.Type)] || '1'; if (!HEAD_OF[clean(r.Type)]) rp.warn(r._n, 'Unknown account type "' + r.Type + '", treated as an asset');
      want('AC', 'accs', code, { code, name: clean(r['Account Name']), ar: '', active: clean(r.Active) === 'True', head, otype: clean(r.Type), reconcile: clean(r['Payment Reconciliation']) === 'True' }, ext('account.account', id), rp, code); rp.f.records++;
    }
  }
  { const t = tab('journals'), rp = mk('journals'); rp.f.rows = t.rows.length;
    if (need(t, 'journals', ['Database ID', 'Journal Name'], rp)) for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; } want('ODOO', 'journals', 'JR' + id, { name: clean(r['Journal Name']), prefix: clean(r['Sequence Prefix']), type: clean(r.Type), defaultAccount: clean(r['Default Account']), currency: clean(r.Currency), active: clean(r.Active) === 'True' }, ext('account.journal', id), rp); rp.f.records++; }
  }
  { const t = tab('taxes'), rp = mk('taxes'); rp.f.rows = t.rows.length;
    if (need(t, 'taxes', ['Database ID', 'Tax Name', 'Amount'], rp)) for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; } want('ODOO', 'taxes', 'TX' + id, { name: clean(r['Tax Name']), amount: num(r.Amount), compute: clean(r['Tax Computation']), type: clean(r['Tax Type']), included: clean(r['Price Include']) === 'True', active: clean(r.Active) === 'True' }, ext('account.tax', id), rp); rp.f.records++; }
  }

  /* 2. contacts: customers and suppliers */
  const custIds = new Set(), supIds = new Set(), partnerRow = new Map();   /* odoo id -> ServicePro row id */
  const sales = tab('quotations'), purch = tab('purchase'), invT = tab('invoices'), billT = tab('bills');
  const SO = group(sales, 'Order Lines / ', mk('quotations')), PO = group(purch, 'Order Lines / ', mk('purchase')), INV = group(invT, 'Invoice lines / ', mk('invoices')), BILL = group(billT, 'Invoice lines / ', mk('bills'));
  SO.forEach(g => custIds.add(clean(g.head['Customer / Database ID']))); INV.forEach(g => custIds.add(clean(g.head['Partner / Database ID'])));
  PO.forEach(g => supIds.add(clean(g.head['Vendor / Database ID']))); BILL.forEach(g => supIds.add(clean(g.head['Partner / Database ID'])));
  { const t = tab('contacts'), rp = mk('contacts'); rp.f.rows = t.rows.length;
    const list = []; let last = null;
    if (need(t, 'contacts', ['Database ID', 'Name'], rp)) for (const r of t.rows) { if (r['Database ID'] === '') { if (last && r.Tags) last.tags2.push(clean(r.Tags)); continue; } last = { r, tags2: [] }; list.push(last); }
    const vat = new Map(), nm = new Map();
    for (const { r, tags2 } of list) {
      const id = clean(r['Database ID']), isC = num(r['Customer Rank']) > 0 || custIds.has(id), isS = num(r['Supplier Rank']) > 0 || supIds.has(id);
      if (!isC && !isS) { report.skippedContacts.push({ id, name: clean(r.Name), vat: clean(r['VAT Number']), phone: clean(r.Phone), active: clean(r.Active) }); continue; }
      const common = { name: clean(r.Name), phone: clean(r.Phone), email: clean(r.Email), vat: clean(r['VAT Number']), street: clean(r.Street), city: clean(r.City), postal: clean(r.Zip), country: clean(r.Country), company: clean(r['Is a Company']) === 'True', tags: [clean(r.Tags)].concat(tags2).filter(Boolean).join(', '), active: clean(r.Active) === 'True', parent: clean(r['Related Company']) };
      const lack = [!common.phone && 'mobile', !common.vat && 'vat'].filter(Boolean);
      if (isC) { const rid = 'C-OD' + id; partnerRow.set('c' + id, rid); const needs = lack.concat(['contact']); lack.forEach(x => bump('customer ' + x)); bump('customer contact'); want('customers', '', rid, Object.assign({ id: rid, contact: '', type: common.vat ? 'B2B' : 'B2C', building: '', district: '', additional: '', short: '', needs }, common), ext('res.partner', id) + ':c', rp, common.name); }
      if (isS) { const rid = 'S-OD' + id; partnerRow.set('s' + id, rid); lack.forEach(x => bump('supplier ' + x)); bump('supplier contact'); want('suppliers', '', rid, Object.assign({ id: rid, nameAr: '', contact: '', cr: '', building: '', district: '', additional: '', short: '', needs: lack.concat(['contact']) }, common), ext('res.partner', id) + ':s', rp, common.name); }
      rp.f.records += (isC ? 1 : 0) + (isS ? 1 : 0);
      if (common.vat) { (vat.get(common.vat) || vat.set(common.vat, []).get(common.vat)).push(common.name); }
      const k = lower(common.name); if (k) (nm.get(k) || nm.set(k, []).get(k)).push(id);
    }
    for (const [v, a] of vat) if (a.length > 1) report.duplicates.push({ kind: 'contacts, same VAT number', key: v, items: a });
    for (const [v, a] of nm) if (a.length > 1) report.duplicates.push({ kind: 'contacts, same name', key: v, items: a });
    if (report.skippedContacts.length) rp.warn(0, report.skippedContacts.length + ' contacts are neither a customer nor a supplier (no rank, never used). Not imported, listed in the report.');
    expected.counts.customers = list.filter(x => num(x.r['Customer Rank']) > 0 || custIds.has(clean(x.r['Database ID']))).length;
    expected.counts.suppliers = list.filter(x => num(x.r['Supplier Rank']) > 0 || supIds.has(clean(x.r['Database ID']))).length;
  }

  /* 3. products and employees */
  const byRef = new Map(), byName = new Map(), prodRow = new Map(); /* ref/name -> [odoo id] */
  { const t = tab('products'), rp = mk('products'); rp.f.rows = t.rows.length; const refs = new Map();
    if (need(t, 'products', ['Database ID', 'Name', 'Product Type'], rp)) for (const r of t.rows) {
      if (r['Database ID'] === '') { rp.err(r._n, 'No Database ID'); continue; }
      const id = clean(r['Database ID']), name = clean(r.Name), ref = clean(r['Internal Reference']), service = clean(r['Product Type']) === 'Service';
      (byName.get(lower(name)) || byName.set(lower(name), []).get(lower(name))).push(id);
      if (ref) { (byRef.get(ref) || byRef.set(ref, []).get(ref)).push(id); (refs.get(ref) || refs.set(ref, []).get(ref)).push(id); }
      let sku = ref || 'OD-' + id; if (ref && refs.get(ref).length > 1) sku = 'OD-' + id;
      prodRow.set(id, { sku, service });
      const base = { sku, name, price: money(r['Sales Price']), cost: money(r.Cost), barcode: clean(r.Barcode), category: clean(r['Product Category']), unit: clean(r.Unit), salesTaxes: clean(r['Sales Taxes']), purchaseTaxes: clean(r['Purchase Taxes']), active: clean(r.Active) === 'True', odooQty: num(r['Quantity On Hand']), ref };
      if (service) want('svcItems', '', sku, base, ext('product.template', id), rp, name);
      else want('parts', '', sku, Object.assign({ main: 0, van: {}, reorder: 0, lots: [] }, base), ext('product.template', id), rp, name);
      rp.f.records++;
    }
    for (const [ref, a] of refs) if (a.length > 1) { report.duplicates.push({ kind: 'products, same internal reference', key: ref, items: a }); rp.warn(0, 'Internal reference ' + ref + ' is used by ' + a.length + ' products. Each is saved with its own OD-<id> code.'); }
  }
  const findProd = txt => { const s = clean(txt); if (!s) return null; const m = /^\[([^\]]*)\]\s*(.*)$/.exec(s); if (m) { const a = byRef.get(m[1]); if (a && a.length === 1) return a[0]; } const nm = m ? m[2] : s, a = byName.get(lower(nm)) || byName.get(lower(s)); return a && a.length === 1 ? a[0] : (a && a.length > 1 ? 'ambiguous' : null); };
  { const t = tab('employees'), rp = mk('employees'); rp.f.rows = t.rows.length;
    if (need(t, 'employees', ['Database ID', 'Employee Name'], rp)) for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; } const phone = clean(r['Work Mobile']) || clean(r['Work Phone']); ['nationality', 'ID number', 'joining date', 'salary', 'IBAN'].forEach(x => bump('employee ' + x));
      want('emps', '', 'E-OD' + id, { id: 'E-OD' + id, name: clean(r['Employee Name']), nameAr: '', title: clean(r['Job Title']), dept: clean(r.Department), manager: clean(r.Manager), email: clean(r['Work Email']), phone, nat: '', idNo: '', joined: '', basic: 0, house: 0, trans: 0, other: 0, tech: '', iban: '', bank: '', active: clean(r.Active) === 'True', adv: { bal: 0, inst: 0 }, needs: ['nationality', 'idNo', 'joined', 'salary', 'iban'].concat(phone ? [] : ['mobile']) }, ext('hr.employee', id), rp, clean(r['Employee Name'])); rp.f.records++; }
  }

  /* 4. orders */
  const lineOf = (l, qCol, pCol, tCol, sCol) => ({ id: clean(l['Database ID']), product: clean(l.Product), productExt: (() => { const p = findProd(l.Product); return p && p !== 'ambiguous' ? ext('product.template', p) : ''; })(), d: clean(l.Description || l.Label), q: num(l[qCol]), unit: clean(l.Unit), p: num(l[pCol]), disc: num(l['Discount (%)']), taxes: clean(l[tCol]), sub: money(l[sCol]), total: l.Total != null ? money(l.Total) : undefined, account: clean(l.Account) });
  const unitOf = new Map();
  { const t = tab('units'), rp = mk('purchase'); for (const r of t.rows) unitOf.set(clean(r['Database ID']), clean(r.Unit)); }
  const unresolved = { n: 0 };
  { const rp = mk('quotations'); rp.f.rows = sales.rows.length;
    for (const g of SO) { const h = g.head, id = clean(h['Database ID']), cid = clean(h['Customer / Database ID']); if (cid && !partnerRow.has('c' + cid)) rp.err(g.n, 'Customer ' + cid + ' not found in contacts');
      want('ODOO', 'quotes', 'SO' + id, { number: clean(h['Order Reference']), date: clean(h['Order Date']), status: clean(h.Status), customer: clean(h.Customer), customerExt: ext('res.partner', cid) + ':c', salesperson: clean(h.Salesperson), untaxed: money(h['Untaxed Amount']), tax: money(h.Taxes), total: money(h.Total), invoiceStatus: clean(h['Invoice Status']), lines: g.lines.map(l => lineOf(l, 'Quantity', 'Unit Price', 'Taxes', 'Subtotal')) }, ext('sale.order', id), rp, clean(h['Order Reference'])); rp.f.records++; }
    expected.counts.quotes = SO.length; expected.sums.quotesTotal = SO.reduce((s, g) => s + cents(g.head.Total), 0);
  }
  { const rp = mk('purchase'); rp.f.rows = purch.rows.length;
    for (const g of PO) { const h = g.head, id = clean(h['Database ID']), vid = clean(h['Vendor / Database ID']); if (vid && !partnerRow.has('s' + vid)) rp.err(g.n, 'Vendor ' + vid + ' not found in contacts');
      want('ODOO', 'purchaseOrders', 'PO' + id, { number: clean(h['Order Reference']), deadline: clean(h['Order Deadline']), date: clean(h['Order Date']), status: clean(h.Status), vendor: clean(h.Vendor), vendorExt: ext('res.partner', vid) + ':s', untaxed: money(h['Untaxed Amount']), tax: money(h.Taxes), total: money(h.Total), billing: clean(h['Billing Status']), lines: g.lines.map(l => { const x = lineOf(l, 'Quantity', 'Unit Price', 'Taxes', 'Subtotal'); if (!x.unit && unitOf.has(x.id)) x.unit = unitOf.get(x.id); return x; }) }, ext('purchase.order', id), rp, clean(h['Order Reference'])); rp.f.records++; }
    expected.counts.purchaseOrders = PO.length; expected.sums.purchaseTotal = PO.reduce((s, g) => s + cents(g.head.Total), 0);
    const lineIds = new Set(); PO.forEach(g => g.lines.forEach(l => lineIds.add(clean(l['Database ID'])))); let noUnit = 0; for (const id of lineIds) if (!unitOf.has(id)) noUnit++;
    if (T.units && noUnit) rp.warn(0, noUnit + ' purchase lines have no row in the line units file');
  }

  /* 5. invoices, bills, expenses */
  const docsByNo = new Map();
  const doInv = (G, T0, key, kind, partnerKey) => { const rp = mk(key); rp.f.rows = T0.rows.length;
    for (const g of G) { const h = g.head, id = clean(h['Database ID']), pid = clean(h['Partner / Database ID']); if (pid && !partnerRow.has(partnerKey + pid)) rp.err(g.n, 'Partner ' + pid + ' not found in contacts');
      const no = clean(h.Number); if (no) docsByNo.set(no, kind + id);
      const sub = g.lines.reduce((s, l) => s + cents(l.Subtotal), 0); if (g.lines.length && Math.abs(sub - cents(h['Untaxed Amount'])) > 1 && clean(h.Status) === 'Posted') rp.warn(g.n, 'Lines add up to ' + (sub / 100) + ', file says untaxed ' + h['Untaxed Amount'] + ' (kept as in the file)');
      if (kind === 'CI') bump('imported invoice not sent to ZATCA', 0);
      want('ODOO', kind === 'CI' ? 'custInvoices' : 'vendorBills', kind + id, { number: no, type: clean(h.Type), status: clean(h.Status), payStatus: clean(h['Payment Status']), date: clean(h['Invoice/Bill Date']), dueDate: clean(h['Due Date']), postDate: clean(h.Date), partner: clean(h.Partner), partnerExt: ext('res.partner', pid) + ':' + partnerKey, ref: clean(h.Reference), origin: clean(h.Origin), journal: clean(h.Journal), untaxed: money(h['Untaxed Amount']), tax: money(h.Tax), total: money(h.Total), amountDue: money(h['Amount Due']), currency: clean(h.Currency), zatca: 'history', lines: g.lines.map(l => lineOf(l, 'Quantity', 'Unit Price', 'Taxes', 'Subtotal')) }, ext('account.move', id), rp, no); rp.f.records++; }
    expected.counts[key] = G.length; expected.sums[key + 'Total'] = G.reduce((s, g) => s + cents(g.head.Total), 0); expected.sums[key + 'Tax'] = G.reduce((s, g) => s + cents(g.head.Tax), 0); expected.sums[key + 'Due'] = G.reduce((s, g) => s + cents(g.head['Amount Due']), 0);
  };
  doInv(INV, invT, 'invoices', 'CI', 'c'); doInv(BILL, billT, 'bills', 'VB', 's');
  { const t = tab('expenses'), rp = mk('expenses'); rp.f.rows = t.rows.length;
    if (need(t, 'expenses', ['Database ID', 'Description', 'Total'], rp)) for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; } want('ODOO', 'expenses', 'EX' + id, { description: clean(r.Description), date: clean(r.Date), employee: clean(r.Employee), product: clean(r.Product), total: money(r.Total), tax: money(r['Tax amount']), status: clean(r.Status), reimbursement: clean(r.Reimbursement), je: '' }, ext('hr.expense', id), rp, clean(r.Description)); rp.f.records++; }
    expected.counts.expenses = t.rows.length; expected.sums.expensesTotal = t.rows.reduce((s, r) => s + cents(r.Total), 0);
  }

  /* 6. payments and journal entries */
  { const t = tab('payments'), rp = mk('payments'); rp.f.rows = t.rows.length; let unmatched = 0;
    const nos = [...docsByNo.keys()].sort((a, b) => b.length - a.length);
    if (need(t, 'payments', ['Database ID', 'Amount'], rp)) for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; }
      const memo = clean(r.Memo), hit = nos.find(n => memo.includes(n)); if (!hit) unmatched++;
      want('ODOO', 'payments', 'PY' + id, { number: clean(r.Number), date: clean(r.Date), state: clean(r.State), type: clean(r['Payment Type']), partnerType: clean(r['Partner Type']), partner: clean(r['Customer/Vendor']), amount: money(r.Amount), currency: clean(r.Currency), journal: clean(r.Journal), memo, reference: clean(r['Payment Reference']), forDocument: hit || '', forDocumentExt: hit ? ext('account.move', docsByNo.get(hit).slice(2)) : '' }, ext('account.payment', id), rp, clean(r.Number)); rp.f.records++; }
    if (unmatched) rp.warn(0, unmatched + ' payments could not be linked to an invoice or bill by their memo (the file has no invoice link). They are kept with their journal and partner.');
    expected.counts.payments = t.rows.length; expected.sums.paymentsTotal = t.rows.reduce((s, r) => s + cents(r.Amount), 0);
  }
  { const te = tab('entries'), ti = tab('items'), re = mk('entries'), ri = mk('items'); re.f.rows = te.rows.length; ri.f.rows = ti.rows.length;
    const byEntry = new Map(); let dr = 0, cr = 0; const unmapped = new Set();
    if (need(ti, 'items', ['Journal Entry / Database ID', 'Account', 'Debit', 'Credit'], ri)) for (const r of ti.rows) {
      const eid = clean(r['Journal Entry / Database ID']); if (!eid) { ri.err(r._n, 'Item has no journal entry'); continue; }
      let acc = clean(r.Account), code = accByName.get(acc);
      if (!code) { const first = acc.split(' ')[0]; code = codes.has(first) ? first : null; }
      if (!code) { code = 'OD-UNMAPPED'; report.unmapped.items++; unmapped.add(acc || '(empty)'); }
      const d = money(r.Debit), c = money(r.Credit); dr += cents(r.Debit); cr += cents(r.Credit);
      expected.accounts[code] = (expected.accounts[code] || 0) + cents(r.Debit) - cents(r.Credit);
      (byEntry.get(eid) || byEntry.set(eid, []).get(eid)).push({ acc: code, dr: d, cr: c, label: clean(r.Label), partner: clean(r.Partner), matching: clean(r.Matching), st: clean(r.Status), accName: acc });
      ri.f.records++;
    }
    expected.sums.debit = dr; expected.sums.credit = cr;
    if (unmapped.size) { report.unmapped.names = [...unmapped]; ri.warn(0, report.unmapped.items + ' journal items have an empty or unknown account (' + [...unmapped].join(' | ') + '). They are posted to account OD-UNMAPPED (Unmapped Odoo)  so debits and credits still balance.'); want('AC', 'accs', 'OD-UNMAPPED', { code: 'OD-UNMAPPED', name: 'Unmapped (Odoo)', ar: '', active: true, head: '1', otype: 'Unmapped' }, ext('account.account', 'unmapped'), ri, 'OD-UNMAPPED'); }
    if (dr !== cr) ri.err(0, 'Total debit ' + dr / 100 + ' is not equal to total credit ' + cr / 100);
    const ids = new Set(); let used = 0; const usedIds = new Set(); const idFor = new Map();
    if (need(te, 'entries', ['Database ID', 'Number', 'Date'], re)) for (const r of te.rows) {
      const id = clean(r['Database ID']); if (!id) { re.err(r._n, 'No Database ID'); continue; } if (ids.has(id)) { re.err(r._n, 'Duplicate entry id ' + id); continue; } ids.add(id);
      let jid = clean(r.Number); if (!jid || usedIds.has(jid)) jid = 'OD-JE-' + id; usedIds.add(jid); idFor.set(id, jid);
      const lines = (byEntry.get(id) || []); const bal = lines.reduce((s, l) => s + cents(l.dr) - cents(l.cr), 0);
      if (bal !== 0) re.err(r._n, 'Entry ' + jid + ' is not balanced (difference ' + bal / 100 + ')');
      if (!lines.length) re.warn(r._n, 'Entry ' + jid + ' (' + clean(r.Status) + ') has no items, saved as an empty entry');
      const tot = lines.reduce((s, l) => s + cents(l.dr), 0); if (lines.length && num(r.Total) && Math.abs(tot - cents(r.Total)) > 1) re.warn(r._n, 'Entry ' + jid + ': items add up to ' + tot / 100 + ', file says total ' + r.Total);
      const st = { Posted: 'posted', Draft: 'draft', Cancelled: 'cancelled' }[clean(r.Status)] || 'posted';
      want('AC', 'jes', jid, { id: jid, date: clean(r.Date).slice(0, 10), memo: [clean(r.Type), clean(r.Partner)].filter(Boolean).join(' · '), ref: clean(r.Reference), by: 'Odoo import', lines: lines.map(l => ({ acc: l.acc, dr: l.dr, cr: l.cr, label: l.label, partner: l.partner, matching: l.matching })), rev: null, revOf: null, auto: false, st, journal: clean(r.Journal), jtype: clean(r.Type), partner: clean(r.Partner), odooTotal: money(r.Total) }, ext('account.move', id), re, jid); re.f.records++; used += lines.length;
    }
    for (const eid of byEntry.keys()) if (!ids.has(eid)) ri.err(0, 'Journal items refer to entry ' + eid + ', which is not in the journal entries file');
    expected.counts.entries = ids.size; expected.counts.items = ti.rows.length;
  }

  /* 7. stock, transfers, leads */
  { const t = tab('stock'), rp = mk('stock'); rp.f.rows = t.rows.length; const q = new Map(), lots = new Map(); let loose = 0;
    if (need(t, 'stock', ['Database ID', 'Product', 'Location', 'Quantity'], rp)) for (const r of t.rows) {
      const id = clean(r['Database ID']), p = findProd(r.Product);
      want('ODOO', 'stockRows', 'SK' + id, { product: clean(r.Product), location: clean(r.Location), lot: clean(r['Lot/Serial Number']), qty: num(r.Quantity), reserved: num(r['Reserved Quantity']), productExt: p && p !== 'ambiguous' ? ext('product.template', p) : '' }, ext('stock.quant', id), rp, clean(r.Product)); rp.f.records++;
      if (clean(r.Location) !== 'WH/Stock') continue;
      if (!p || p === 'ambiguous') { loose++; rp.warn(r._n, 'Product "' + clean(r.Product) + '" ' + (p ? 'matches more than one product' : 'was not found in the products file') + '; quantity not applied'); continue; }
      const row = prodRow.get(p); if (!row || row.service) { rp.warn(r._n, 'Stock row for a service product "' + clean(r.Product) + '" ignored'); continue; }
      q.set(row.sku, (q.get(row.sku) || 0) + num(r.Quantity)); if (clean(r['Lot/Serial Number'])) (lots.get(row.sku) || lots.set(row.sku, []).get(row.sku)).push(clean(r['Lot/Serial Number']));
    }
    for (const [sku, n] of q) { const o = ops.find(x => x.doc === 'parts' && x.id === sku); if (o) { o.set.main = n; o.set.lots = lots.get(sku) || []; if (n < 0) rp.warn(0, 'Product ' + sku + ' has a negative stock quantity (' + n + ') in Odoo. Kept as in the file.'); } expected.stock[sku] = Math.round(n * 1000) / 1000; }
    for (const o of ops) if (o.doc === 'parts' && o.set.odooQty !== (o.set.main || 0) && o.set.odooQty) { /* 02 and 14 disagree: file 14 wins */ report.stockDiff = (report.stockDiff || 0) + 1; }
    expected.counts.stockRows = t.rows.length; expected.sums.stockQty = Math.round([...q.values()].reduce((s, x) => s + x, 0) * 1000) / 1000;
  }
  { const t = tab('transfers'), rp = mk('transfers'); const G = group(t, 'Stock Moves / ', rp); rp.f.rows = t.rows.length;
    for (const g of G) { const h = g.head, id = clean(h['Database ID']); want('ODOO', 'transfers', 'TR' + id, { number: clean(h.Reference), operation: clean(h['Operation Type']), status: clean(h.Status), contact: clean(h.Contact), source: clean(h['Source Document']), scheduled: clean(h['Scheduled Date']), done: clean(h['Date of Transfer']), from: clean(h['Source Location']), to: clean(h['Destination Location']), moves: g.lines.map(l => ({ product: clean(l.Product), demand: num(l.Demand), qty: num(l.Quantity) })), countsInStock: false }, ext('stock.picking', id), rp, clean(h.Reference)); rp.f.records++; }
    expected.counts.transfers = G.length;
  }
  { const t = tab('leads'), rp = mk('leads'); rp.f.rows = t.rows.length; const st = { New: 'new' };
    if (need(t, 'leads', ['Database ID', 'Opportunity'], rp)) for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; }
      want('ERP', 'leads', 'ENQ-OD' + id, { id: 'ENQ-OD' + id, date: '', name: clean(r.Contact), contact: clean(r['Contact Name']), phone: clean(r.Phone), email: clean(r.Email), source: 'Odoo', subject: clean(r.Opportunity), value: num(r['Expected Revenue']), status: st[clean(r.Stage)] || 'new', stage: clean(r.Stage), salesperson: clean(r.Salesperson), follow: '', note: clean(r.Notes), active: clean(r.Active) !== 'False' }, ext('crm.lead', id), rp, clean(r.Opportunity)); rp.f.records++; }
    expected.counts.leads = t.rows.length;
  }

  /* 8. documents and attachments */
  { const t = tab('documents'), rp = mk('documents'); rp.f.rows = t.rows.length;
    for (const r of t.rows) { const id = clean(r['Database ID']); if (!id) { rp.err(r._n, 'No Database ID'); continue; } want('ODOO', 'documents', 'DC' + id, { name: clean(r.Name), type: clean(r.Type), folder: clean(r.Folder), contact: clean(r.Contact), owner: clean(r.Owner), mime: clean(r['Mime Type']), size: num(r['File Size']), created: clean(r['Created on']) }, ext('documents.document', id), rp, clean(r.Name)); rp.f.records++; }
    expected.counts.documents = t.rows.length;
  }
  const attFiles = ctx.attachmentNames || null, haveAtt = new Map();
  if (attFiles) for (const n of attFiles) { const m = /^[^/]+\/\d+_(\d+)_/.exec(n); if (m) haveAtt.set(m[1], n); }
  { const t = tab('attachments'), rp = mk('attachments'); rp.f.rows = t.rows.length; let biz = 0, found = 0; const missing = [];
    for (const r of t.rows) { const id = clean(r.id); if (!id) { rp.err(r._n, 'No id'); continue; }
      if (/\uFFFD/.test(r.name)) rp.warn(r._n, 'The file name contains characters that could not be read (' + id + ')');
      const model = clean(r.res_model), isBiz = BUSINESS_MODELS.has(model) && clean(r.type) === 'binary'; if (isBiz) { biz++; if (haveAtt.has(id)) found++; else if (attFiles) missing.push({ id, name: clean(r.name), model, res: clean(r.res_name) }); }
      want('ODOO', 'attachments', 'AT' + id, { name: clean(r.name), model, resId: clean(r.res_id), resName: clean(r.res_name), mime: clean(r.mimetype), size: num(r.file_size), type: clean(r.type), created: clean(r.create_date), target: model && clean(r.res_id) ? ext(model === 'product.template' ? 'product.template' : model, clean(r.res_id)) : '', business: isBiz, stored: isBiz && haveAtt.has(id), fileKey: isBiz && haveAtt.has(id) ? 'odoo-att-' + id : '' }, ext('ir.attachment', id), rp, clean(r.name)); rp.f.records++; }
    report.attachments = { listed: t.rows.length, business: biz, supplied: attFiles ? attFiles.length : null, found: attFiles ? found : null, missing: attFiles ? missing.length : null, missingList: missing.slice(0, 3000) };
    if (!attFiles) rp.warn(0, 'No attachment ZIP supplied: files are not linked. The ' + biz + ' business attachments are listed only.');
    else if (missing.length) rp.warn(0, missing.length + ' of ' + biz + ' business attachments are listed in the index but are not in the ZIP.');
    expected.counts.attachments = t.rows.length; expected.attachmentFiles = attFiles ? found : 0;
  }

  /* compare with what is already stored: create / update / same / skipped because edited in ServicePro */
  const byE = ctx.byExt || (() => new Map());
  const keyOf = (o) => o.doc + '|' + o.key + '|' + o.e;
  const seen = new Set();
  for (const o of ops) {
    const pk = o.doc + '|' + o.key + '|' + o.id; if (seen.has(pk)) { o.rp.err(0, 'Two Odoo records would be saved under the same id ' + o.id + ' (' + o.label + ')'); o.action = 'skip'; continue; } seen.add(pk);
    const k = keyOf(o); if (seen.has(k)) { o.rp.err(0, 'The same Odoo record appears twice: ' + o.e); o.action = 'skip'; continue; } seen.add(k);
    const ex = ctx.byExt ? ctx.byExt.get(k) : null;
    if (ex) {
      o.id = ex.id;
      if (ex.d.impRev != null && ex.m > ex.d.impRev) { o.action = 'edited'; o.rp.f.edited++; o.rp.warn(0, o.label + ': changed in ServicePro after the import, not overwritten'); continue; }
      const strip = d => { const c = Object.assign({}, d); delete c.impRev; return JSON.stringify(Object.keys(o.set).sort().map(f => [f, c[f]])); };
      const same = strip(ex.d) === JSON.stringify(Object.keys(o.set).sort().map(f => [f, o.set[f]]));
      if (same) { o.action = 'same'; o.rp.f.same++; } else { o.action = 'update'; o.rp.f.updated++; }
    } else {
      if (ctx.hasId && ctx.hasId(o.doc, o.key, o.id)) { /* a record that is not from Odoo already uses this id */
        if (o.doc === 'parts' || o.doc === 'svcItems') { const alt = 'OD-' + o.e.split(':')[2]; if (alt !== o.id && !ctx.hasId(o.doc, o.key, alt)) { o.id = alt; o.set.sku = alt; o.rp.warn(0, 'Code ' + o.label + ' is already used by another product, saved as ' + alt); } }
        if (ctx.hasId(o.doc, o.key, o.id)) { o.rp.err(0, 'The id ' + o.id + ' is already used by a record that is not from Odoo (' + o.label + ')'); o.action = 'skip'; continue; }
      }
      o.action = 'create'; o.rp.f.created++;
    }
  }
  for (const f of Object.values(FR)) { report.files.push({ key: f.key, file: f.file, rows: f.rows, records: f.records, created: f.created, updated: f.updated, same: f.same, edited: f.edited, errors: f.errors, warnings: f.warnings, errList: f.errList, warnList: f.warnList }); }
  report.totals = ops.reduce((o, x) => { o[x.action || 'skip'] = (o[x.action || 'skip'] || 0) + 1; return o; }, {});
  report.errors = report.files.reduce((s, f) => s + f.errors, 0); report.warnings = report.files.reduce((s, f) => s + f.warnings, 0);
  if (report.missing.length) { report.errors++; }
  report.ok = report.errors === 0;
  return { report, ops: ops.filter(o => o.action === 'create' || o.action === 'update'), expected };
}

/* ---------- after the import: compare the stored data with the CSV figures ---------- */
function verify(items, expected, SEP, attachmentFilesStored) {
  const rows = (doc, key) => { const out = []; for (const [p, it] of items) { if (it.t !== 'row' || !it.d || it.d.imp !== 'odoo') continue; const a = p.split(SEP); if (a[0] === doc && a[1] === key) out.push(it.d); } return out; };
  const out = [], add = (what, exp, got, tol) => out.push({ what, expected: exp, stored: got, ok: Math.abs(exp - got) <= (tol || 0) });
  const cnt = (what, n, doc, key) => { if (n != null) add('Records: ' + what, n, rows(doc, key).length); };
  const c = expected.counts;
  cnt('customers', c.customers, 'customers', ''); cnt('suppliers', c.suppliers, 'suppliers', ''); cnt('sales quotations and orders', c.quotes, 'ODOO', 'quotes'); cnt('purchase orders', c.purchaseOrders, 'ODOO', 'purchaseOrders');
  cnt('customer invoices and credit notes', c.invoices, 'ODOO', 'custInvoices'); cnt('vendor bills and refunds', c.bills, 'ODOO', 'vendorBills'); cnt('payments', c.payments, 'ODOO', 'payments'); cnt('journal entries', c.entries, 'AC', 'jes');
  cnt('stock rows', c.stockRows, 'ODOO', 'stockRows'); cnt('stock transfers', c.transfers, 'ODOO', 'transfers'); cnt('expenses', c.expenses, 'ODOO', 'expenses'); cnt('CRM leads', c.leads, 'ERP', 'leads'); cnt('documents', c.documents, 'ODOO', 'documents'); cnt('attachments', c.attachments, 'ODOO', 'attachments');
  const sum = (arr, f) => arr.reduce((s, r) => s + Math.round((+r[f] || 0) * 100), 0);
  const ci = rows('ODOO', 'custInvoices'), vb = rows('ODOO', 'vendorBills'), py = rows('ODOO', 'payments');
  if (c.invoices != null) { add('Customer invoices: total', expected.sums.invoicesTotal / 100, sum(ci, 'total') / 100); add('Customer invoices: tax', expected.sums.invoicesTax / 100, sum(ci, 'tax') / 100); add('Customer invoices: amount due', expected.sums.invoicesDue / 100, sum(ci, 'amountDue') / 100); }
  if (c.bills != null) { add('Vendor bills: total', expected.sums.billsTotal / 100, sum(vb, 'total') / 100); add('Vendor bills: tax', expected.sums.billsTax / 100, sum(vb, 'tax') / 100); add('Vendor bills: amount due', expected.sums.billsDue / 100, sum(vb, 'amountDue') / 100); }
  if (c.payments != null) add('Payments: total', expected.sums.paymentsTotal / 100, sum(py, 'amount') / 100);
  if (c.quotes != null) add('Sales orders: total', expected.sums.quotesTotal / 100, sum(rows('ODOO', 'quotes'), 'total') / 100);
  if (c.purchaseOrders != null) add('Purchase orders: total', expected.sums.purchaseTotal / 100, sum(rows('ODOO', 'purchaseOrders'), 'total') / 100);
  if (c.expenses != null) add('Expenses: total', expected.sums.expensesTotal / 100, sum(rows('ODOO', 'expenses'), 'total') / 100);
  const jes = rows('AC', 'jes'); let dr = 0, cr = 0; const bal = {};
  for (const j of jes) for (const l of j.lines || []) { dr += Math.round((+l.dr || 0) * 100); cr += Math.round((+l.cr || 0) * 100); bal[l.acc] = (bal[l.acc] || 0) + Math.round((+l.dr || 0) * 100) - Math.round((+l.cr || 0) * 100); }
  if (expected.sums.debit != null) { add('Journal: total debit', expected.sums.debit / 100, dr / 100); add('Journal: total credit', expected.sums.credit / 100, cr / 100); add('Journal: debit minus credit', 0, (dr - cr) / 100); }
  let badAcc = [];
  for (const code of new Set([...Object.keys(expected.accounts), ...Object.keys(bal)])) { const e = expected.accounts[code] || 0, g = bal[code] || 0; if (e !== g) badAcc.push({ code, expected: e / 100, stored: g / 100 }); }
  add('Accounts with a different balance', 0, badAcc.length); out.accountDiffs = badAcc; add('Account balances checked', Object.keys(expected.accounts).length, Object.keys(expected.accounts).length);
  const parts = rows('parts', ''); let bad = []; const q = {}; parts.forEach(p => { q[p.sku] = p.main; });
  for (const [sku, n] of Object.entries(expected.stock)) if ((q[sku] || 0) !== n) bad.push({ sku, expected: n, stored: q[sku] || 0 });
  if (Object.keys(expected.stock).length || expected.counts.stockRows != null) { add('Stock: products with a different quantity', 0, bad.length); add('Stock: total quantity in WH/Stock', expected.sums.stockQty || 0, Math.round(parts.reduce((s, p) => s + (+p.main || 0), 0) * 1000) / 1000, 0.0005); }
  out.stockDiffs = bad;
  if (expected.attachmentFiles != null && attachmentFilesStored != null) add('Attachment files stored', expected.attachmentFiles, attachmentFilesStored);
  return { checks: out, ok: out.every(x => x.ok), accountDiffs: badAcc, stockDiffs: bad };
}

const esc = v => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function errorCsv(report) {
  const lines = ['\uFEFFseverity,file,row,message'];
  for (const f of report.files) { for (const e of f.errList) lines.push(['error', e.file, e.row, e.msg].map(esc).join(',')); for (const e of f.warnList) lines.push(['warning', e.file, e.row, e.msg].map(esc).join(',')); }
  for (const m of report.missing) lines.push(['error', m, '', 'File not supplied'].map(esc).join(','));
  for (const d of report.duplicates) lines.push(['warning', d.kind, '', d.key + ': ' + d.items.join(' | ')].map(esc).join(','));
  for (const s of report.skippedContacts) lines.push(['warning', '01_contacts', '', 'Not imported (neither customer nor supplier): ' + s.id + ' ' + s.name].map(esc).join(','));
  if (report.attachments) for (const m of report.attachments.missingList || []) lines.push(['warning', '19_attachment_index', '', 'File not in the attachment ZIP: ' + m.id + ' ' + m.name + ' (' + m.model + ' ' + m.res + ')'].map(esc).join(','));
  return lines.join('\r\n');
}

module.exports = { zipEntries, zipRead, parseCsv, build, verify, errorCsv, pick, FILES, KINDS };
