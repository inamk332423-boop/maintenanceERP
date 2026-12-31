'use strict';
/*
 * Odoo import test. Small made-up files, the real server.js, an in-memory stand-in for MongoDB. Never live data.
 *   node server/tests/odoo-import.test.js
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-odoo-');
const { TMP, DATA, WEBS, start, api, ready, stop, ok } = H;
const MIG = require('../migrate-odoo');

/* a fake mongodump, so "Back up now" works without MongoDB tools */
const FAKE_JS = path.join(TMP, 'fake-dump.js');
fs.writeFileSync(FAKE_JS, "const fs=require('fs'),a=process.argv.slice(2);if(a.includes('--version')){console.log('mongodump version: 100.9.4');process.exit(0)}const arch=(a.find(x=>x.startsWith('--archive='))||'').slice(10);fs.writeFileSync(arch,Buffer.from('FAKE'.repeat(100)));");
const FAKE = process.platform === 'win32' ? path.join(TMP, 'fake-mongodump.cmd') : path.join(TMP, 'fake-mongodump');
fs.writeFileSync(FAKE, process.platform === 'win32' ? '@echo off\r\nnode "%~dp0fake-dump.js" %*\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/fake-dump.js" "$@"\n', { mode: 0o755 });

const q = v => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (head, rows) => '\uFEFF' + [head].concat(rows.map(r => head.map((h, i) => r[i] == null ? '' : r[i]))).map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
const fixtures = (over) => {
  over = over || {};
  const f = {};
  f['10_chart_of_accounts.csv'] = csv(['Database ID', 'Code', 'Account Name', 'Type', 'Payment Reconciliation', 'Account Currency', 'Active'], [[1, '102011', 'Accounts Receivable', 'Receivable', 'True', '', 'True'], [2, '500001', 'Sales Account', 'Income', '', '', 'True'], [3, '201017', 'VAT Output', 'Current Liabilities', '', '', 'True'], [4, '101001', 'Bank', 'Bank and Cash', '', '', 'True'], [5, '400001', 'Cost of Goods Sold', 'Expenses', '', '', 'True']]);
  f['11_journals.csv'] = csv(['Database ID', 'Journal Name', 'Sequence Prefix', 'Type', 'Default Account', 'Currency', 'Active'], [[7, 'Sales', 'INV', 'Sales', '', '', 'True']]);
  f['12_taxes.csv'] = csv(['Database ID', 'Tax Name', 'Amount', 'Tax Computation', 'Tax Type', 'Price Include', 'Active'], [[5, '15%', '15.0', 'Percentage', 'Sales', '', 'True']]);
  f['01_contacts.csv'] = csv(['Database ID', 'Name', 'Reference', 'Is a Company', 'Related Company', 'Address Type', 'VAT Number', 'Company ID', 'Street', 'Street2', 'City', 'State', 'Zip', 'Country', 'Phone', 'Email', 'Website Link', 'Tags', 'Customer Rank', 'Supplier Rank', 'Active'], [
    [45, 'Petromin Express', '', 'True', '', 'Contact', '300000000000003', '', '', '', 'Jeddah', '', '', '', "'+966 55 482 3002", 'a@x.com', '', 'Sales', 2, 0, 'True'],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'VIP', '', '', ''],
    [58, 'مؤسسة النور', '', 'True', '', 'Contact', '', '', '', '', '', '', '', '', '', '', '', '', 1, 0, 'True'],
    [150, 'Tyre Supplier', '', 'True', '', 'Contact', '300000000000003', '', '', '', '', '', '', '', '', '', '', '', 0, 3, 'True'],
    [99, 'Nobody Ltd', '', 'True', '', 'Contact', '', '', '', '', '', '', '', '', '', '', '', '', 0, 0, 'True']]);
  f['02_products.csv'] = csv(['Database ID', 'Name', 'Internal Reference', 'Barcode', 'Product Type', 'Product Category', 'Sales Price', 'Cost', 'Unit', 'Sales Taxes', 'Purchase Taxes', 'Quantity On Hand', 'Sales Description', 'Sales', 'Purchase', 'Active'], [
    [10, 'Hydraulic Oil', 'HO-1', '', 'Goods', 'Oil', '18.0', '12.0', 'L', '15%', '15%', '5.0', '', 'True', 'True', 'True'],
    [11, 'Labour', '', '', 'Service', 'Services', '180.0', '0', 'h', '15%', '', '0', '', 'True', 'False', 'True']]);
  f['03_quotations_sales_orders.csv'] = csv(['Database ID', 'Order Reference', 'Order Date', 'Status', 'Customer', 'Customer / Database ID', 'Salesperson', 'Untaxed Amount', 'Taxes', 'Total', 'Invoice Status', 'Order Lines / Database ID', 'Order Lines / Product', 'Order Lines / Description', 'Order Lines / Quantity', 'Order Lines / Unit', 'Order Lines / Unit Price', 'Order Lines / Discount (%)', 'Order Lines / Taxes', 'Order Lines / Subtotal', 'Order Lines / Total'], [
    [275, 'S00275', '2026-12-28 15:34:41', 'Quotation', 'Petromin Express', 45, 'Qamar', '1304.0', '195.6', '1499.6', 'Nothing to Invoice', 1696, 'Hydraulic Oil', 'Hydraulic Oil', '3.0', 'L', '18.0', '0.0', '15%', '54.0', '62.1'],
    ['', '', '', '', '', '', '', '', '', '', '', 1697, '[HO-1] Hydraulic Oil', 'more', '2.0', 'L', '18.0', '0.0', '15%', '36.0', '41.4']]);
  f['04_purchase_orders.csv'] = csv(['Database ID', 'Order Reference', 'Order Deadline', 'Order Date', 'Status', 'Vendor', 'Vendor / Database ID', 'Untaxed Amount', 'Taxes', 'Total', 'Billing Status', 'Order Lines / Database ID', 'Order Lines / Product', 'Order Lines / Description', 'Order Lines / Quantity', 'Order Lines / Unit Price', 'Order Lines / Taxes', 'Order Lines / Subtotal'], [
    [481, 'P00481', '', '2026-12-24 12:26:37', 'Purchase Order', 'Tyre Supplier', 150, '137.38', '20.61', '157.99', 'Waiting Bills', 1110, 'Hydraulic Oil', 'Hydraulic Oil', '2.0', '12.0', '15%', '24.0']]);
  f['04_purchase_order_line_units.csv'] = csv(['Database ID', 'Purchase order', 'Product', 'Quantity', 'Unit'], [[1110, 'P00481', 'Hydraulic Oil', '2.0', 'L']]);
  f['05_customer_invoices_credit_notes.csv'] = csv(['Database ID', 'Number', 'Type', 'Status', 'Payment Status', 'Invoice/Bill Date', 'Due Date', 'Partner', 'Partner / Database ID', 'Reference', 'Origin', 'Journal', 'Untaxed Amount', 'Tax', 'Total', 'Amount Due', 'Currency', 'Invoice lines / Database ID', 'Invoice lines / Product', 'Invoice lines / Label', 'Invoice lines / Quantity', 'Invoice lines / Unit Price', 'Invoice lines / Discount (%)', 'Invoice lines / Taxes', 'Invoice lines / Account', 'Invoice lines / Subtotal'], [
    [1002, 'INV/2026/00143', 'Customer Invoice', 'Posted', 'Not Paid', '2026-12-27', '2026-12-27', 'Petromin Express', 45, 'S00275', 'S00275', 'Sales', '700.0', '105.0', '805.0', '805.0', 'SAR', 4867, 'Hydraulic Oil', 'Hydraulic Oil', '10.0', '70.0', '0.0', '15%', '500001 Sales Account', '700.0']]);
  f['06_vendor_bills_refunds.csv'] = csv(['Database ID', 'Number', 'Type', 'Status', 'Payment Status', 'Invoice/Bill Date', 'Due Date', 'Date', 'Partner', 'Partner / Database ID', 'Origin', 'Journal', 'Untaxed Amount', 'Tax', 'Total', 'Amount Due', 'Currency', 'Invoice lines / Database ID', 'Invoice lines / Product', 'Invoice lines / Label', 'Invoice lines / Quantity', 'Invoice lines / Unit Price', 'Invoice lines / Discount (%)', 'Invoice lines / Taxes', 'Invoice lines / Account', 'Invoice lines / Subtotal'], [
    [1000, 'INV.26.02066', 'Vendor Bill', 'Posted', 'Paid', '2026-12-19', '2026-12-24', '2026-12-24', 'Tyre Supplier', 150, 'P00481', 'Purchases', '137.38', '20.61', '157.99', '0.0', 'SAR', 4864, 'Hydraulic Oil', 'Hydraulic Oil', '2.0', '68.69', '0.0', '15%', '400001 Cost of Goods Sold', '137.38'],
    [1001, 'INV.26.01708', 'Vendor Bill', 'Posted', 'In Payment', '2026-12-20', '2026-12-25', '2026-12-25', 'Tyre Supplier', 150, 'P00482', 'Purchases', '450.0', '67.5', '517.5', '517.5', 'SAR', 4865, 'Hydraulic Oil', 'Hydraulic Oil', '1.0', '450.0', '0.0', '15%', '400001 Cost of Goods Sold', '450.0']]);
  f['07_payments.csv'] = csv(['Database ID', 'Number', 'Date', 'State', 'Payment Type', 'Partner Type', 'Customer/Vendor', 'Amount', 'Currency', 'Journal', 'Memo', 'Payment Reference'], [[628, 'PAY00628', '2026-12-24', 'Paid', 'Send', 'Vendor', 'Tyre Supplier', '157.99', 'SAR', 'Bank', 'INV.26.02066', '']]);
  f['08_journal_entries.csv'] = csv(['Database ID', 'Number', 'Date', 'Type', 'Status', 'Journal', 'Partner', 'Reference', 'Total'], [
    [1002, 'INV/2026/00143', '2026-12-27', 'Customer Invoice', 'Posted', 'Sales', 'Petromin Express', 'S00275', '805.0'],
    [1000, 'INV.26.02066', '2026-12-24', 'Vendor Bill', 'Posted', 'Purchases', 'Tyre Supplier', '', '157.99'],
    [1100, '', '2026-12-30', 'Journal Entry', 'Draft', 'Miscellaneous Operations', '', '', '0.0']]);
  f['09_journal_items.csv'] = csv(['Database ID', 'Journal Entry', 'Journal Entry / Database ID', 'Date', 'Journal', 'Account', 'Partner', 'Label', 'Debit', 'Credit', 'Balance', 'Amount in Currency', 'Currency', 'Taxes', 'Matching', 'Status'], [
    [1, 'INV/2026/00143', 1002, '2026-12-27', 'Sales', '102011 Accounts Receivable', 'Petromin Express', '', '805.0', '0.0', '805.0', '', 'SAR', '', '', 'Posted'],
    [2, 'INV/2026/00143', 1002, '2026-12-27', 'Sales', '500001 Sales Account', 'Petromin Express', 'Oil', '0.0', '700.0', '-700.0', '', 'SAR', '', '', 'Posted'],
    [3, 'INV/2026/00143', 1002, '2026-12-27', 'Sales', '201017 VAT Output', 'Petromin Express', 'VAT', '0.0', '105.0', '-105.0', '', 'SAR', '', '', 'Posted'],
    [4, 'INV.26.02066', 1000, '2026-12-24', 'Purchases', '400001 Cost of Goods Sold', 'Tyre Supplier', '', '157.99', '0.0', '157.99', '', 'SAR', '', '', 'Posted'],
    [5, 'INV.26.02066', 1000, '2026-12-24', 'Purchases', 'Traffic Voilations', 'Tyre Supplier', '', '0.0', '157.99', '-157.99', '', 'SAR', '', '', 'Posted']]);
  f['13_stock_transfers.csv'] = csv(['Database ID', 'Reference', 'Operation Type', 'Status', 'Contact', 'Source Document', 'Scheduled Date', 'Date of Transfer', 'Source Location', 'Destination Location', 'Stock Moves / Product', 'Stock Moves / Demand', 'Stock Moves / Quantity'], [
    [458, 'WH/IN/00280', 'Receipts', 'Done', 'Tyre Supplier', 'P00481', '2026-01-12', '2026-10-13', 'Vendors', 'WH/Stock', 'Hydraulic Oil', '0.0', '50.0'], ['', '', '', '', '', '', '', '', '', '', 'Hydraulic Oil', '0.0', '1.0']]);
  f['14_stock_on_hand.csv'] = csv(['Database ID', 'Product', 'Location', 'Lot/Serial Number', 'Quantity', 'Reserved Quantity'], [[1, 'Hydraulic Oil', 'WH/Stock', '', '7.0', '0.0'], [2, 'Hydraulic Oil', 'Vendors', '', '-7.0', '0.0']]);
  f['15_employees.csv'] = csv(['Database ID', 'Employee Name', 'Job Title', 'Department', 'Manager', 'Work Email', 'Work Phone', 'Work Mobile', 'Active'], [[17, 'Adeel Ahmad', 'Driver', '', '', '', "'+966537060775", '', 'True']]);
  f['16_expenses.csv'] = csv(['Database ID', 'Description', 'Date', 'Employee', 'Product', 'Total', 'Tax amount', 'Status', 'Reimbursement'], [[44, 'Internet', '2026-12-22', 'Adeel Ahmad', 'Internet', '677.4', '0.0', 'Posted', 'Employee']]);
  f['17_crm_leads.csv'] = csv(['Database ID', 'Opportunity', 'Type', 'Contact', 'Contact Name', 'Email', 'Phone', 'Stage', 'Expected Revenue', 'Salesperson', 'Notes', 'Active'], [[16, "Petromin opportunity", 'Opportunity', 'Petromin Express', '', 'i@x.com', "'+966 12 215 7000", 'New', '300.0', 'Qamar', '', 'True']]);
  f['18_documents_list.csv'] = csv(['Database ID', 'Name', 'Type', 'Folder', 'Contact', 'Owner', 'Mime Type', 'File Size', 'Created on'], [[2, 'Inbox', 'Folder', '', '', '', '', '0', '2026-01-31 07:13:58']]);
  f['19_attachment_index.csv'] = csv(['id', 'name', 'res_model', 'res_id', 'res_name', 'mimetype', 'file_size', 'type', 'create_date'], [[2928, 'Purchase Order - P00014.pdf', 'purchase.order', 14, 'P00014', 'application/pdf', 20, 'binary', '2026-01-01'], [2929, 'gone.pdf', 'purchase.order', 15, 'P00015', 'application/pdf', 20, 'binary', '2026-01-01'], [6045, 'style.css', 'ir.ui.view', 0, '', 'text/css', 5, 'binary', '2026-01-01']]);
  for (const [k, v] of Object.entries(over)) { if (v == null) delete f[k]; else f[k] = v; }
  return f;
};

/* a tiny ZIP writer (stored, no compression) to test the ZIP upload */
function zip(files) {
  const crc = b => { let c, t = zip.t || (zip.t = Array.from({ length: 256 }, (_, n) => { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; })); let x = 0xFFFFFFFF; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; };
  const loc = [], cen = []; let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const nb = Buffer.from(name), d = Buffer.isBuffer(data) ? data : Buffer.from(data), c = crc(d);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt32LE(c, 14); lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(d.length, 22); lh.writeUInt16LE(nb.length, 26);
    loc.push(lh, nb, d);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt32LE(c, 16); ch.writeUInt32LE(d.length, 20); ch.writeUInt32LE(d.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    cen.push(ch, nb); off += 30 + nb.length + d.length;
  }
  const cd = Buffer.concat(cen), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat(loc.concat([cd, end]));
}

(async () => {
  const env = { MONGODUMP_BIN: FAKE, BACKUP_HOUR: '23' };
  let s = start(WEBS[0], env); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const B = 'http://127.0.0.1:' + s.my, H0 = { Authorization: 'Bearer ' + tk };
  const post = (p, body) => api(s, p, body, tk);
  const state = () => api(s, '/api/state', null, tk);
  const rows = (st, doc, key) => ((st.docs[doc] || { rows: {} }).rows[key] || []).map(r => Object.assign({ id: r.id }, r.d));
  const count = async () => (await api(s, '/api/health')).records;

  /* 0. access */
  ok((await fetch(B + '/api/odoo/status')).status === 401, 'not signed in: refused');

  /* 1. engine on the made-up files (no server): counts, apostrophes, continuation rows, flags */
  const F = fixtures();
  const eng = MIG.build(F, {});
  ok(eng.report.ok && eng.report.errors === 0, 'made-up files: no critical error (' + eng.report.errors + ')');
  const op = (doc, key, id) => eng.ops.find(o => o.doc === doc && o.key === key && o.id === id);
  ok(op('customers', '', 'C-OD45') && op('customers', '', 'C-OD45').set.phone === '+966 55 482 3002', 'apostrophe in front of the phone number is removed');
  ok(op('customers', '', 'C-OD45').set.tags === 'Sales, VIP', 'a tag row with a blank ID joins the contact above');
  ok(op('customers', '', 'C-OD58') && op('customers', '', 'C-OD58').set.needs.includes('mobile') && op('customers', '', 'C-OD58').set.needs.includes('vat'), 'a customer with no mobile and no VAT is imported and flagged "needs"');
  ok(op('customers', '', 'C-OD58').set.phone === '', 'a missing mobile is left empty, not invented');
  ok(!!op('suppliers', '', 'S-OD150') && !op('customers', '', 'C-OD150'), 'a contact used only on purchases is a supplier only');
  ok(eng.report.skippedContacts.length === 1 && eng.report.skippedContacts[0].id === '99', 'a contact that is neither is listed, not imported');
  ok(eng.report.duplicates.some(d => d.kind.includes('VAT') && d.items.length === 2), 'the shared VAT number is reported, nothing merged');
  const so = op('ODOO', 'quotes', 'SO275');
  ok(so && so.set.lines.length === 2 && so.set.lines[1].d === 'more', 'order: continuation rows become lines 2.. of the order above');
  ok(so.set.total === 1499.6 && so.set.number === 'S00275', 'order keeps the Odoo number and total as in the file');
  ok(so.set.lines[1].productExt === 'odoo:product.template:10', 'a line is linked to its product by reference');
  ok(op('ODOO', 'purchaseOrders', 'PO481').set.lines[0].unit === 'L', 'purchase line unit comes from the line units file');
  const ci = op('ODOO', 'custInvoices', 'CI1002');
  ok(ci && ci.set.number === 'INV/2026/00143' && ci.set.total === 805 && ci.set.zatca === 'history', 'invoice keeps its number and total and is marked history (never sent to ZATCA)');
  ok(!eng.ops.some(o => o.doc === 'invoices'), 'no record is created in the ServicePro invoices list');
  const je = eng.ops.filter(o => o.doc === 'AC' && o.key === 'jes');
  ok(je.length === 3 && je.some(o => o.id === 'INV/2026/00143') && je.some(o => o.id === 'OD-JE-1100' && o.set.st === 'draft'), 'journal entries keep their Odoo number; an entry with no number gets OD-JE-<id>');
  ok(eng.report.unmapped.items === 1 && eng.ops.some(o => o.doc === 'AC' && o.key === 'accs' && o.id === 'OD-UNMAPPED'), 'an unknown account goes to OD-UNMAPPED and is reported');
  ok(op('parts', '', 'HO-1').set.main === 7, 'stock quantity is the WH/Stock row of file 14 (not the 5 of file 02)');
  ok(!eng.ops.some(o => o.doc === 'ODOO' && o.key === 'transfers' && o.set.countsInStock), 'transfers are history only');
  ok(eng.report.attachments.business === 2 && eng.report.attachments.missing === null, 'attachments: business files counted, program files ignored');

  /* 1b. broken files are caught before anything is written */
  const bad = fixtures({ '09_journal_items.csv': F['09_journal_items.csv'].replace('0.0,157.99,-157.99', '0.0,150.00,-150.0') });
  const b = MIG.build(bad, {});
  ok(!b.report.ok && b.report.files.find(f => f.key === 'entries').errList.some(e => /not balanced/.test(e.msg)), 'an unbalanced journal entry is a critical error');
  const miss = MIG.build(fixtures({ '09_journal_items.csv': null }), {});
  ok(!miss.report.ok && miss.report.missing.length === 1, 'a missing file is reported');
  ok(/error,.*not balanced/.test(MIG.errorCsv(b.report)), 'the error file lists the problem');

  /* 2. dry run on the server writes nothing */
  const before = await count();
  const up = await post('/api/odoo/files', { files: F });
  ok(up.files === 20, 'loose files uploaded together (' + up.files + ')');
  const dry = await post('/api/odoo/dryrun', {});
  ok(dry.report && dry.report.ok && dry.report.totals.create > 20, 'dry run: ' + (dry.report && dry.report.totals.create) + ' records would be created');
  ok(await count() === before, 'dry run writes nothing');
  const apply0 = await api(s, '/api/odoo/apply', { confirm: 'IMPORT' }, tk);
  ok(/backup/i.test(apply0.error || ''), 'import without a recent backup is refused');
  ok((await api(s, '/api/odoo/apply', { confirm: 'no' }, tk)).error, 'import needs the typed confirmation');

  /* 3. real import */
  await post('/api/backups/run', {}); for (let i = 0; i < 60; i++) { const bi = await api(s, '/api/backups', null, tk); if (!bi.running && bi.lastOkAt) break; await H.sleep(200); }
  const done = await post('/api/odoo/apply', { confirm: 'IMPORT' });
  ok(done.applied > 20 && done.check && done.check.ok, 'import applied and every check passed (' + done.applied + ' records)');
  ok(done.check.checks.some(c => /Journal: total debit/.test(c.what) && c.ok) && done.check.checks.some(c => /Stock/.test(c.what) && c.ok), 'checks cover journal totals and stock');
  let st = await state();
  ok(rows(st, 'customers', '').some(c => c.id === 'C-OD45') && rows(st, 'suppliers', '').some(c => c.id === 'S-OD150'), 'customers and suppliers are in the live data');
  ok(rows(st, 'AC', 'jes').filter(j => j.imp === 'odoo').length === 3 && rows(st, 'AC', 'accs').some(a => a.code === '102011' && a.head === '1'), 'accounts and journal entries are in the live data');
  ok(!st.docs.ODOO, 'the history lists are not sent to phones and screens');
  ok(rows(st, 'invoices', '').length === 0, 'no invoice was created in ServicePro');
  ok(rows(st, 'AC', 'jes').length === 3, 'invoices and payments created no journal entries of their own');
  const lst = await api(s, '/api/odoo/list?kind=custInvoices', null, tk);
  ok(lst.total === 1 && lst.rows[0].number === 'INV/2026/00143', 'imported invoices can be listed');
  const nums = await api(s, '/api/odoo/numbers?kind=custInvoices', null, tk);
  ok(nums.numbers.length === 1 && nums.numbers[0] === 'INV/2026/00143', 'document numbers can be listed so files can be matched to records');
  const opn = await api(s, '/api/odoo/list?kind=custInvoices&open=1', null, tk);
  ok(opn.total === lst.rows.filter(r => /posted/i.test(r.status || '') && Math.abs(+r.amountDue || 0) >= 0.005).length && typeof opn.sums.amountDue === 'number', 'open filter returns posted invoices with an amount due, with their total');
  const nf = await api(s, '/api/odoo/list?kind=custInvoices&f=partner&has=zzzz-none', null, tk);
  ok(nf.total === 0, 'field filter narrows the list');
  const sm = await api(s, '/api/odoo/summary?kind=custInvoices&by=partner', null, tk);
  const sg = Object.values(sm.groups || {}); ok(sg.length >= 1 && sg.reduce((t, g) => t + g.n, 0) === lst.total, 'summary counts every imported invoice per customer');
  const ex = await api(s, '/api/odoo/list?kind=custInvoices&f=partner&has=' + encodeURIComponent(lst.rows[0].partner.toUpperCase()) + '&exact=1', null, tk);
  ok(ex.total >= 1, 'exact name filter ignores case');
  const ex2 = await api(s, '/api/odoo/list?kind=custInvoices&f=partner&has=' + encodeURIComponent(lst.rows[0].partner.slice(0, 3)) + '&exact=1', null, tk);
  ok(ex2.total === 0, 'exact filter does not match part of a name');
  const srch = await api(s, '/api/odoo/search?q=' + encodeURIComponent('inv/2026/00143'), null, tk);
  ok(srch.rows.length >= 1 && srch.rows.some(r => r.kind === 'custInvoices' && r.number === 'INV/2026/00143'), 'global search finds an imported invoice by its number');
  const srch2 = await api(s, '/api/odoo/search?q=P00481', null, tk); ok(srch2.rows.some(r => r.kind === 'purchaseOrders'), 'global search finds an imported purchase order by its number');
  ok((await api(s, '/api/odoo/search?q=a', null, tk)).rows.length === 0, 'a one-letter search returns nothing');
  const sc = await api(s, '/api/odoo/stockcheck', null, tk);
  ok(sc.parts >= 1 && sc.odooProducts >= 1 && sc.differ === 0 && sc.appQty === sc.odooQty, 'the stock check agrees on the imported stock (' + sc.appQty + ' = ' + sc.odooQty + ')');
  const trl = await api(s, '/api/odoo/list?kind=transfers', null, tk); ok(trl.total >= 1 && Array.isArray(trl.rows[0].moves), 'imported stock transfers are listed with their products');
  const dp = await api(s, '/api/odoo/duplicates', null, tk); ok(Array.isArray(dp.payments) && Array.isArray(dp.expenses), 'the duplicate check runs and only reports (read only)');
  const vb = await api(s, '/api/odoo/list?kind=vendorBills&limit=50', null, tk);
  ok(Math.abs(vb.sums.amountDue - vb.sums.due - 517.5) < 0.005, 'a bill marked In Payment is not counted as owed (listed due ' + vb.sums.amountDue + ', owed ' + vb.sums.due + ')');
  const vo = await api(s, '/api/odoo/list?kind=vendorBills&open=1', null, tk); ok(!vo.rows.some(r => r.number === 'INV.26.01708'), 'the open filter leaves out a bill that is In Payment');
  const sm2 = await api(s, '/api/odoo/summary?kind=vendorBills&by=partner', null, tk); ok(Math.abs((sm2.groups['tyre supplier'] || {}).due || 0) < 0.005, 'the supplier total does not show we owe the In Payment bill');
  const pc = await api(s, '/api/odoo/paycheck?kind=vendorBills', null, tk);
  ok(pc.differs === 1 && Math.abs(pc.dueBefore - pc.dueAfter - 517.5) < 0.005 && pc.rows.some(r => r.number === 'INV.26.01708'), 'the payment check lists the In Payment bill that still has an amount due (' + pc.differs + ')');
  const badK = await api(s, '/api/odoo/list?kind=../x', null, tk);
  ok(badK && badK.error, 'a bad kind is refused');
  ok(rows(st, 'parts', '').find(p => p.sku === 'HO-1').main === 7, 'stock on hand is 7');

  /* 4. run again: nothing new, nothing duplicated */
  const n1 = await count();
  const dry2 = await post('/api/odoo/dryrun', {});
  ok(!dry2.report.totals.create && !dry2.report.totals.update && dry2.report.totals.same === dry.report.totals.create, 'second dry run: everything unchanged (same ' + dry2.report.totals.same + ')');
  const again = await post('/api/odoo/apply', { confirm: 'IMPORT' });
  ok(again.applied === 0 && await count() === n1, 'running twice creates no duplicates');
  /* a changed file updates by id */
  const F2 = fixtures(); F2['01_contacts.csv'] = F2['01_contacts.csv'].replace('Petromin Express', 'Petromin Express LLC');
  await post('/api/odoo/files', { files: F2 }); const d3 = await post('/api/odoo/dryrun', {});
  ok(d3.report.totals.update === 1 && !d3.report.totals.create, 'a changed name is an update, not a new record');
  await post('/api/odoo/apply', { confirm: 'IMPORT' }); st = await state();
  ok(rows(st, 'customers', '').filter(c => c.ext === 'odoo:res.partner:45:c').length === 1 && rows(st, 'customers', '').find(c => c.id === 'C-OD45').name === 'Petromin Express LLC', 'the record was updated in place');
  /* edited in ServicePro: not overwritten */
  await post('/api/push', { client: 't', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C-OD45', set: { contact: 'Khalid' } }] });
  const F3 = fixtures(); F3['01_contacts.csv'] = F3['01_contacts.csv'].replace('Petromin Express', 'Petromin Express Co');
  await post('/api/odoo/files', { files: F3 }); const d4 = await post('/api/odoo/dryrun', {});
  ok(d4.report.totals.edited === 1 || (d4.report.files.find(f => f.key === 'contacts').edited === 1), 'a record changed in ServicePro is skipped and reported');
  await post('/api/backups/run', {}); for (let i = 0; i < 60; i++) { const bi = await api(s, '/api/backups', null, tk); if (!bi.running) break; await H.sleep(200); }
  await post('/api/odoo/apply', { confirm: 'IMPORT' }); st = await state();
  ok(rows(st, 'customers', '').find(c => c.id === 'C-OD45').contact === 'Khalid' && rows(st, 'customers', '').find(c => c.id === 'C-OD45').name === 'Petromin Express LLC', 'the edit was kept, the file did not overwrite it');

  /* 5. critical error: nothing imported */
  await post('/api/odoo/files', { files: bad }); const n2 = await count();
  const ap = await api(s, '/api/odoo/apply', { confirm: 'IMPORT' }, tk);
  ok(ap.error && /errors/.test(ap.error) && await count() === n2, 'a file with a critical error imports nothing');

  /* 6. ZIP upload with an attachment ZIP */
  await post('/api/odoo/clear', {});
  const zr = await fetch(B + '/api/odoo/zip', { method: 'POST', headers: H0, body: zip(Object.fromEntries(Object.entries(F).map(([k, v]) => ['AlQamar_Odoo_CSV/' + k, v]))) }).then(r => r.json());
  ok(zr.files === 20, 'one ZIP with all 20 files is accepted');
  const az = await fetch(B + '/api/odoo/zip?part=attachments', { method: 'POST', headers: H0, body: zip({ 'purchase_order/14_2928_Purchase Order - P00014.pdf': 'PDF-DATA' }) }).then(r => r.json());
  const d5 = await post('/api/odoo/dryrun', {});
  ok(az.files === 1 && d5.report.attachments.found === 1 && d5.report.attachments.missing === 1, 'attachment ZIP: 1 found, 1 missing is reported');

  /* 7. access: a technician cannot reach it */
  const csvr = await fetch(B + '/api/odoo/report.csv', { headers: H0 }); const text = await csvr.text();
  ok(csvr.status === 200 && /severity,file,row,message/.test(text), 'the error file downloads as CSV');

  /* 8. the server stops half way: everything is put back at the next start */
  await stop(s);
  fs.rmSync(path.join(H.TMP, 'stub-db.json'), { force: true }); fs.rmSync(DATA, { recursive: true, force: true });
  s = start(WEBS[0], Object.assign({ ODOO_TEST_CRASH_AFTER: '8' }, env)); await ready(s);
  const t2 = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  await api(s, '/api/push', { client: 't', changes: [{ op: 'row', doc: 'customers', key: '', id: 'C-OWN', set: { name: 'Own customer' }, isNew: true }] }, t2);
  await api(s, '/api/odoo/files', { files: F }, t2); await api(s, '/api/odoo/dryrun', {}, t2);
  await api(s, '/api/backups/run', {}, t2); for (let i = 0; i < 60; i++) { const bi = await api(s, '/api/backups', null, t2); if (!bi.running && bi.lastOkAt) break; await H.sleep(200); }
  const base = (await api(s, '/api/health')).records;
  await fetch('http://127.0.0.1:' + s.my + '/api/odoo/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t2 }, body: JSON.stringify({ confirm: 'IMPORT' }) }).catch(() => {});
  const code = await Promise.race([s.exited, H.sleep(5000).then(() => 'still running')]);
  ok(code === 7, 'test: the server stopped half way through the import');
  s = start(WEBS[0], env); await ready(s);
  const t3 = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const after = await api(s, '/api/health');
  ok(after.records === base, 'at the next start every record is put back (' + after.records + ' = ' + base + ')');
  const stt = await api(s, '/api/state', null, t3);
  ok(rows(stt, 'customers', '').length === 1 && rows(stt, 'customers', '')[0].id === 'C-OWN', 'the company\'s own records are untouched');
  const stat = await api(s, '/api/odoo/status', null, t3);
  ok(stat.runs[0] && stat.runs[0].status === 'rolled-back', 'the import log shows the run was rolled back');

  /* 9. a finished import can be rolled back by the admin */
  await api(s, '/api/odoo/files', { files: F }, t3); await api(s, '/api/odoo/dryrun', {}, t3);
  await api(s, '/api/backups/run', {}, t3); for (let i = 0; i < 60; i++) { const bi = await api(s, '/api/backups', null, t3); if (!bi.running) break; await H.sleep(200); }
  const d6 = await api(s, '/api/odoo/apply', { confirm: 'IMPORT' }, t3);
  ok(d6.check && d6.check.ok && (await api(s, '/api/health')).records > base, 'imported again after the restart');
  const rb = await api(s, '/api/odoo/rollback', { confirm: 'ROLLBACK' }, t3);
  ok(rb.ok && (await api(s, '/api/health')).records === base, 'Roll back removes everything the import added');
  const log = fs.readFileSync(path.join(DATA, 'odoo', 'import-log.jsonl'), 'utf8');
  ok(/import done/.test(log) && /rolled back/.test(log) && /dry run/.test(log), 'the import log records dry runs, imports and roll backs');

  await stop(s);
  H.finish();
})().catch(e => { console.error(e); process.exit(1); });
