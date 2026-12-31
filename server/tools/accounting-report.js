#!/usr/bin/env node
'use strict';
/*
 * READ-ONLY accounting and data report from a records backup (records-<time>.json.gz made by the server backup).
 * It never opens anything for writing except the optional --out report file (choose a path OUTSIDE the data folder).
 *
 *   node server/tools/accounting-report.js <records-backup.json.gz> [--year 2026] [--out report.md]
 *
 * It answers, with numbers from the backup itself:
 *   1  what the imported Odoo records hold (counts, open amounts) against what the ledger (journal items) holds
 *   2  the trial balance, receivable and payable accounts, and which customers/suppliers explain the difference
 *   3  profit this year against all time, and the entries that make up the gap
 *   4  the balance sheet: equity, negative asset accounts, whether an opening entry exists
 *   5  VAT: tax in the ledger against tax on the imported invoices, and revenue entries that carry no VAT line
 *   6  stock: parts to reorder, stock value, imported Odoo quantities against the app's quantities
 *   7  documents, duplicates and test data (lists only; nothing is changed)
 */
const fs = require('fs'), zlib = require('zlib');
const args = process.argv.slice(2), val = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : ''; };
const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--year' && args[i - 1] !== '--out');
if (!file) { console.error('Usage: node accounting-report.js <records-backup.json.gz> [--year 2026] [--out report.md]'); process.exit(2); }
const YEAR = val('--year') || String(new Date().getFullYear());
const SEP = '\u0001', snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')), items = new Map(snap.items);
const rows = (doc, key) => { const out = [], pre = doc + SEP + (key || '') + SEP; for (const [p, it] of items) if (it && it.t === 'row' && p.startsWith(pre)) out.push(Object.assign({ id: p.split(SEP)[2] }, it.d)); return out; };
const vals = doc => { const o = {}, pre = doc + SEP; for (const [p, it] of items) if (it && it.t === 'val' && p.startsWith(pre)) o[p.slice(pre.length)] = it.d; return o; };
const n2 = x => (Math.round((+x || 0) * 100) / 100), f2 = x => n2(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cents = x => Math.round(+x || 0), out = [];
const P = (...a) => out.push(a.join(' ')), H = t => P('\n## ' + t + '\n'), tbl = (head, list) => { P('| ' + head.join(' | ') + ' |'); P('|' + head.map(() => '---').join('|') + '|'); list.forEach(r => P('| ' + r.join(' | ') + ' |')); };
P('# ServicePro accounting and data report (read-only)'); P('Backup revision ' + snap.rev + ', file ' + file.split(/[\\/]/).pop() + ', year for "this year": ' + YEAR);

/* ---------- 1. what is held ---------- */
const kinds = {}; for (const [p, it] of items) if (it && it.t === 'row') { const s = p.split(SEP); const k = s[0] === 'ODOO' ? 'ODOO/' + s[1] : s[0] + (s[1] ? '/' + s[1] : ''); kinds[k] = (kinds[k] || 0) + 1; }
H('1. Records held'); tbl(['Kind', 'Records'], Object.keys(kinds).sort().map(k => [k, kinds[k]]));
const ci = rows('ODOO', 'custInvoices'), vb = rows('ODOO', 'vendorBills'), pay = rows('ODOO', 'payments');
/* amounts in the imported rows are stored in currency units (2 decimals) */
const unit = x => +x || 0;
const open = (list, sign) => list.filter(r => /posted/i.test(r.status || '') && Math.abs(unit(r.amountDue)) >= 0.005);
const ciOpen = open(ci), vbOpen = open(vb);
const dueSum = l => l.reduce((s, r) => s + (/refund|credit/i.test(r.type || '') ? -1 : 1) * unit(r.amountDue), 0);
H('2. Open amounts on the imported documents');
tbl(['', 'Posted with an amount due', 'Total due (SAR)'], [['Customer invoices (credit notes subtracted)', ciOpen.length, f2(dueSum(ciOpen))], ['Vendor bills (refunds subtracted)', vbOpen.length, f2(dueSum(vbOpen))]]);
P('\nThe app\'s Receivables and Supplier balances screens only read the app\'s own invoices (' + rows('invoices', '').length + ') and purchases, not these imported rows. That is why they show "all paid" / "nothing owed".');

/* ---------- 2. ledger ---------- */
const accs = rows('AC', 'accs'), A = {}; accs.forEach(a => A[a.code] = a);
const jes = rows('AC', 'jes'), bal = {}, byYear = {}, cnt = {};
const grp = a => { const t = ((a && a.otype) || '').toLowerCase(); if (/receivable/.test(t)) return 'receivable'; if (/payable/.test(t)) return 'payable'; if (/equity|capital|retained/.test(t)) return 'equity'; if (/income|revenue|sales/.test(t)) return 'income'; if (/expense|cost/.test(t)) return 'expense'; if (/bank|cash|liquid/.test(t)) return 'liquid'; if (/asset|inventory|stock|prepay/.test(t)) return 'asset'; if (/liabil|tax|vat/.test(t)) return 'liability'; return 'other'; };
for (const j of jes) { const y = String(j.date || '').slice(0, 4); for (const l of j.lines || []) { const d = n2(l.dr) - n2(l.cr); bal[l.acc] = n2((bal[l.acc] || 0) + d); cnt[l.acc] = (cnt[l.acc] || 0) + 1; const g = grp(A[l.acc]); if (g === 'income' || g === 'expense') byYear[y] = n2((byYear[y] || 0) - d); } }
let dr = 0, cr = 0; jes.forEach(j => (j.lines || []).forEach(l => { dr += n2(l.dr); cr += n2(l.cr); }));
H('3. Trial balance'); P('Entries: ' + jes.length + ', debit ' + f2(dr) + ', credit ' + f2(cr) + (Math.abs(dr - cr) < 0.005 ? ' (balanced)' : ' (**NOT balanced, difference ' + f2(dr - cr) + '**)'));
const G = {}; Object.keys(bal).forEach(c => { const g = grp(A[c]); G[g] = n2((G[g] || 0) + bal[c]); });
tbl(['Account type group', 'Balance (debit positive)'], Object.keys(G).sort().map(g => [g, f2(G[g])]));
const recv = Object.keys(bal).filter(c => grp(A[c]) === 'receivable'), payb = Object.keys(bal).filter(c => grp(A[c]) === 'payable');
const sumOf = l => n2(l.reduce((s, c) => s + bal[c], 0));
P('\nReceivable accounts in the ledger: ' + recv.map(c => c + ' ' + f2(bal[c])).join(', ') + ' => **' + f2(sumOf(recv)) + '** against imported invoices due **' + f2(dueSum(ciOpen)) + '** (difference ' + f2(sumOf(recv) - dueSum(ciOpen)) + ')');
P('Payable accounts in the ledger: ' + payb.map(c => c + ' ' + f2(bal[c])).join(', ') + ' => **' + f2(sumOf(payb)) + '** against imported bills due **' + f2(dueSum(vbOpen)) + '** (difference ' + f2(-sumOf(payb) - dueSum(vbOpen)) + ', payable shown as a credit)');
/* by partner: the entry memo carries "Type · Partner" */
const partnerOf = j => { const m = String(j.memo || '').split(' · '); return m.length > 1 ? m.slice(1).join(' · ') : '(no partner in memo)'; };
const byP = (accs2, sign) => { const m = {}; jes.forEach(j => (j.lines || []).forEach(l => { if (accs2.includes(l.acc)) { const p = partnerOf(j); m[p] = n2((m[p] || 0) + sign * (n2(l.dr) - n2(l.cr))); } })); return m; };
const dueP = list => { const m = {}; list.forEach(r => { const p = r.partner || '(none)'; m[p] = n2((m[p] || 0) + (/refund|credit/i.test(r.type || '') ? -1 : 1) * unit(r.amountDue)); }); return m; };
const diffTable = (title, led, doc) => { const keys = new Set(Object.keys(led).concat(Object.keys(doc))), l = [...keys].map(k => [k, n2(led[k] || 0), n2(doc[k] || 0), n2((led[k] || 0) - (doc[k] || 0))]).filter(r => Math.abs(r[3]) >= 0.005).sort((a, b) => Math.abs(b[3]) - Math.abs(a[3])); P('\n**' + title + '** (' + l.length + ' partners differ; largest 25)\n'); tbl(['Partner', 'Ledger', 'Imported documents due', 'Difference'], l.slice(0, 25).map(r => [r[0], f2(r[1]), f2(r[2]), f2(r[3])])); };
diffTable('Customers: ledger receivable against imported invoices due', byP(recv, 1), dueP(ciOpen));
diffTable('Suppliers: ledger payable against imported bills due', byP(payb, -1), dueP(vbOpen));
P('\nPayments on file: ' + pay.length + ' (' + pay.filter(p => /draft/i.test(p.state || '')).length + ' draft, ' + pay.filter(p => /cancel/i.test(p.state || '')).length + ' cancelled). Draft or unmatched payments are a usual reason why the ledger and the invoice list disagree.');

/* ---------- 3. profit ---------- */
H('4. Profit: this year against all time');
const years = Object.keys(byYear).sort(); tbl(['Year', 'Profit (income - expense)'], years.map(y => [y, f2(byYear[y])]));
const all = n2(years.reduce((s, y) => s + byYear[y], 0)); P('\nAll time ' + f2(all) + '; this year (' + YEAR + ') ' + f2(byYear[YEAR] || 0) + '; difference ' + f2(all - (byYear[YEAR] || 0)) + ' comes from the other years above.');
const odd = []; jes.forEach(j => { const y = String(j.date || '').slice(0, 4); if (y === YEAR) return; const pl = (j.lines || []).filter(l => ['income', 'expense'].includes(grp(A[l.acc]))); if (pl.length) odd.push([j.date, j.id, j.memo || '', f2(pl.reduce((s, l) => s + n2(l.cr) - n2(l.dr), 0))]); });
if (odd.length) { P('\nProfit-and-loss entries outside ' + YEAR + ' (' + odd.length + ', first 15):\n'); tbl(['Date', 'Entry', 'Memo', 'Profit effect'], odd.slice(0, 15)); }
const noDate = jes.filter(j => !j.date).length; if (noDate) P('\n**' + noDate + ' entries have no date.**');

/* ---------- 4. balance sheet ---------- */
H('5. Balance sheet checks');
const eq = Object.keys(bal).filter(c => grp(A[c]) === 'equity'); P('Equity accounts with entries: ' + (eq.length ? eq.map(c => c + ' ' + (A[c] || {}).name + ' ' + f2(bal[c])).join('; ') : '**none** (so Equity shows 0.00 until an opening/equity entry exists)'));
const neg = Object.keys(bal).filter(c => ['asset', 'liquid', 'receivable'].includes(grp(A[c])) && bal[c] < -0.005).sort((a, b) => bal[a] - bal[b]);
P('\nAsset accounts with a negative balance: ' + neg.length); if (neg.length) tbl(['Code', 'Name', 'Type', 'Balance', 'Entries'], neg.slice(0, 20).map(c => [c, (A[c] || {}).name || '?', (A[c] || {}).otype || '?', f2(bal[c]), cnt[c]]));
const dates = jes.map(j => j.date).filter(Boolean).sort(); P('\nEntries run from ' + (dates[0] || '-') + ' to ' + (dates[dates.length - 1] || '-') + '. ' + (jes.some(j => /opening|initial|balance b/i.test((j.memo || '') + (j.ref || ''))) ? 'An opening-balance entry exists.' : '**No entry looks like an opening balance.** Accounts that were funded before the first entry will look negative.'));
const cos = Object.keys(bal).filter(c => /cost of|cogs|direct cost/i.test((A[c] || {}).name || '') || /cost of revenue|direct costs/i.test((A[c] || {}).otype || '')); P('Cost-of-services accounts with entries: ' + (cos.length ? cos.map(c => c + ' ' + f2(bal[c])).join('; ') : '**none found** (profit and loss will show no cost of services)'));

/* ---------- 5. VAT ---------- */
H('6. VAT');
const taxAccs = Object.keys(bal).filter(c => /vat|tax/i.test((A[c] || {}).name || '') && !/withhold/i.test((A[c] || {}).name || '')); const tm = {};
jes.forEach(j => (j.lines || []).forEach(l => { if (taxAccs.includes(l.acc)) { const m = String(j.date || '').slice(0, 7); tm[l.acc] = tm[l.acc] || {}; tm[l.acc][m] = n2((tm[l.acc][m] || 0) + n2(l.cr) - n2(l.dr)); } }));
P('VAT accounts in the ledger: ' + (taxAccs.length ? taxAccs.map(c => c + ' ' + (A[c] || {}).name + ' net credit ' + f2(-bal[c])).join('; ') : '**none found**'));
const sumTax = l => n2(l.filter(r => /posted/i.test(r.status || '')).reduce((s, r) => s + (/refund|credit/i.test(r.type || '') ? -1 : 1) * unit(r.tax), 0));
P('\nTax on posted imported customer invoices: **' + f2(sumTax(ci)) + '**; on vendor bills: **' + f2(sumTax(vb)) + '**. The VAT return screen reads only the app\'s own invoices, so its sales boxes stay 0.00.');
const incAcc = Object.keys(bal).filter(c => grp(A[c]) === 'income'); let noVat = 0, noVatN = 0;
jes.forEach(j => { const ls = j.lines || []; const inc = ls.filter(l => incAcc.includes(l.acc)); if (!inc.length) return; if (!ls.some(l => taxAccs.includes(l.acc))) { noVatN++; noVat += inc.reduce((s, l) => s + n2(l.cr) - n2(l.dr), 0); } });
P('Revenue entries with no VAT line: ' + noVatN + ' entries, revenue ' + f2(noVat) + ' (compare the warning of -337,003.16).');

/* ---------- 6. stock ---------- */
H('7. Stock');
const parts = rows('parts', ''); const price = p => +p.price || +p.cost || 0;
const toR = parts.filter(p => (p.main || 0) <= (p.reorder || 0)), zz = parts.filter(p => !(p.main || 0) && !(p.reorder || 0));
const value = parts.reduce((s, p) => s + (p.main || 0) * price(p), 0);
tbl(['', 'Count / value'], [['Parts', parts.length], ['Parts to reorder (quantity at or below the reorder level)', toR.length], ['of which quantity 0 and reorder level 0 (no real reorder rule)', zz.length], ['Stock value at main warehouse (qty x price)', f2(value)]]);
const sk = rows('ODOO', 'stockRows').filter(r => /^WH\/Stock$/i.test(r.location || '')), skq = {}; sk.forEach(r => skq[(r.product || '').trim().toLowerCase()] = n2((skq[(r.product || '').trim().toLowerCase()] || 0) + (+r.qty || 0)));
const diffs = []; parts.forEach(p => { const k = String(p.name || '').trim().toLowerCase(); if (k in skq && n2(skq[k]) !== n2(p.main || 0)) diffs.push([p.sku, p.name, f2(p.main || 0), f2(skq[k])]); });
P('\nImported Odoo WH/Stock quantity total: ' + f2(Object.values(skq).reduce((s, x) => s + x, 0)) + ' over ' + Object.keys(skq).length + ' products; app main-warehouse total: ' + f2(parts.reduce((s, p) => s + (p.main || 0), 0)) + '. Products whose quantity differs: ' + diffs.length);
if (diffs.length) tbl(['SKU', 'Product', 'App quantity', 'Odoo quantity'], diffs.slice(0, 20));

/* ---------- 7. documents, duplicates, test data ---------- */
H('8. Documents, duplicates and test data (lists only)');
const docs = rows('MX', 'docs'); const fold = {}; docs.forEach(d => fold[d.folder || '(none)'] = (fold[d.folder || '(none)'] || 0) + 1);
P('Document records: ' + docs.length + ' (' + docs.filter(d => d.fid).length + ' with a server file, ' + docs.filter(d => d.ref).length + ' linked to a record). Folders: ' + Object.keys(fold).map(f => f + ' ' + fold[f]).join(', '));
P('Imported Odoo document list: ' + rows('ODOO', 'documents').length + ' names; attachments: ' + rows('ODOO', 'attachments').length);
const emps = rows('emps', ''), nameKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, ''); const en = {}; emps.forEach(e => (en[nameKey(e.name)] = en[nameKey(e.name)] || []).push(e));
const dupE = Object.values(en).filter(l => l.length > 1); P('\nEmployees that share a name: ' + dupE.length); dupE.slice(0, 10).forEach(l => P('- ' + l.map(e => (e.id || '?') + ' ' + e.name).join(' / ')));
const cus = rows('customers', ''), cn = {}; cus.forEach(c => (cn[nameKey(c.name)] = cn[nameKey(c.name)] || []).push(c)); const dupC = Object.values(cn).filter(l => l.length > 1); P('Customers that share a name: ' + dupC.length); dupC.slice(0, 10).forEach(l => P('- ' + l.map(c => c.id + ' ' + c.name).join(' / ')));
const test = rows('tickets', '').filter(t => /\btest\b/i.test([t.id, t.desc, t.title, t.cust, t.customer, t.subject].join(' '))); P('Jobs that look like test data: ' + test.length + (test.length ? ' (' + test.slice(0, 8).map(t => t.id).join(', ') + ')' : ''));
const outFile = val('--out'); const text = out.join('\n') + '\n'; if (outFile) { fs.writeFileSync(outFile, text); console.log('Report written to ' + outFile + ' (' + text.length + ' characters)'); } else process.stdout.write(text);
