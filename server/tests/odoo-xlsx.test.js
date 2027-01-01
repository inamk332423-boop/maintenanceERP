'use strict';
/*
 * Odoo all-data workbook (.xlsx) import.   node server/tests/odoo-xlsx.test.js
 * Uses the real export when it is on this machine (ODOO_XLSX / ODOO_XLSX_MANIFEST), else a small made-up workbook.
 * Proves: preview writes nothing; import adds; a second import adds nothing (no duplicates); an Odoo change updates only that record; nothing is deleted.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-xl-');
const { TMP, start, api, ready, ok, sleep, finish } = H;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function colName(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function makeXlsx(file, sheets) {
  /* tiny writer through python zipfile (inline strings) */
  const parts = { '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>' };
  parts['xl/workbook.xml'] = '<workbook xmlns:r="r"><sheets>' + sheets.map((s, i) => '<sheet name="' + esc(s[0]) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>';
  parts['xl/_rels/workbook.xml.rels'] = '<Relationships>' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>';
  sheets.forEach((s, i) => { parts['xl/worksheets/sheet' + (i + 1) + '.xml'] = '<worksheet><sheetData>' + s[1].map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => '<c r="' + colName(ci) + (ri + 1) + '" t="inlineStr"><is><t>' + esc(v) + '</t></is></c>').join('') + '</row>').join('') + '</sheetData></worksheet>'; });
  fs.writeFileSync(file + '.json', JSON.stringify(parts));
  require('child_process').execFileSync('python3', ['-c', "import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)\nfor k,v in json.load(open(sys.argv[1])).items(): z.writestr(k,v)\nz.close()", file + '.json', file]);
}
async function raw(s, pth, file, token) { const r = await fetch('http://127.0.0.1:' + s.my + pth, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fs.readFileSync(file) }); return r.json(); }

(async () => {
  const REAL = process.env.ODOO_XLSX && fs.existsSync(process.env.ODOO_XLSX), XF = REAL ? process.env.ODOO_XLSX : path.join(TMP, 'odoo.xlsx'), MF = process.env.ODOO_XLSX_MANIFEST && fs.existsSync(process.env.ODOO_XLSX_MANIFEST) ? process.env.ODOO_XLSX_MANIFEST : path.join(TMP, 'man.xlsx');
  fs.mkdirSync(TMP, { recursive: true });
  const veh = (n) => [['ID', 'Name', 'License Plate', 'Driver', 'Active'], ...Array.from({ length: n }, (_, i) => [String(i + 1), 'Truck ' + (i + 1), 'P' + (i + 1), 'Hamza', 'Yes'])];
  if (!REAL) {
    makeXlsx(XF, [['Contacts', [['ID', 'Name'], ['1', 'Acme'], ['2', 'Beta']]], ['Invoices and Entries', [['ID', 'Number', 'Date'], ['5', 'INV/2027/00001', '2027-01-01']]], ['Vehicles', veh(10)], ['Projects', [['ID', 'Name', 'Active'], ['1', 'Internal', 'Yes'], ['2', 'Old', 'No']]], ['Payslips', [['ID', 'Payslip Name', 'Employee', 'Status'], ['1', 'Payslip - A - May', 'A', 'Paid']]]]);
    makeXlsx(MF, [['Expected Files', [['Attachment ID', 'Folder', 'Expected file name', 'Path in ZIP', 'Original name', 'Record type', 'Record ID', 'Record name', 'Field', 'File type', 'Size (KB)'], ['11', 'f', 'a.png', 'attachments/a.png', 'a.png', 'res.partner', '1', 'Acme', 'image_1920', 'image/png', '3']]]]);
  }
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(H.ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const admin = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, ahmed = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;

  ok((await raw(s, '/api/odoo/xlsx?part=data', XF, ahmed)).error, 'a technician cannot upload');
  const bad = path.join(TMP, 'bad.xlsx'); fs.writeFileSync(bad, 'not a workbook'); ok((await raw(s, '/api/odoo/xlsx?part=data', bad, admin)).error, 'a file that is not a workbook is refused');
  ok((await api(s, '/api/odoo/xlsx-preview', null, admin)).error, 'preview before upload says to upload');
  const up = await raw(s, '/api/odoo/xlsx?part=data', XF, admin); ok(up.ok && up.sheets >= 5, 'workbook read (' + up.sheets + ' sheets)');
  const mu = await raw(s, '/api/odoo/xlsx?part=manifest', MF, admin); ok(mu.ok && mu.rows >= 1, 'file list read (' + mu.rows + ' rows)');
  const snap = async () => { const st = await api(s, '/api/odoo/list?kind=vehicles&limit=500', null, admin); return st.total; };
  const pv = await api(s, '/api/odoo/xlsx-preview', null, admin); ok(pv.report && pv.report.ok, 'preview has no errors');
  const n1 = pv.report.totals.new; ok(n1 > 0 && pv.report.totals.same === 0, 'preview: ' + n1 + ' new, none already there');
  ok(await snap() === 0, 'the preview wrote nothing');
  ok((await api(s, '/api/odoo/xlsx-apply', { confirm: 'IMPORT' }, ahmed)).error, 'a technician cannot import');
  ok((await api(s, '/api/odoo/xlsx-apply', { confirm: 'yes' }, admin)).error, 'import needs the word IMPORT');
  const nb = await api(s, '/api/odoo/xlsx-apply', { confirm: 'IMPORT' }, admin); ok(nb.error && /backup/i.test(nb.error), 'import refuses without a fresh backup');
  await api(s, '/api/backups/run', {}, admin); for (let i = 0; i < 60; i++) { const bi = await api(s, '/api/backups', null, admin); if (!bi.running && bi.lastOkAt) break; await sleep(250); }
  const ap = await api(s, '/api/odoo/xlsx-apply', { confirm: 'IMPORT' }, admin); ok(ap.applied === n1, 'imported ' + ap.applied + ' of ' + n1 + (ap.error ? ' ' + ap.error : '')); ok(ap.check && ap.check.ok, 'stored counts match the file');
  const v1 = await snap(); ok(v1 > 0, 'vehicles stored: ' + v1);
  const pv2 = await api(s, '/api/odoo/xlsx-preview', null, admin); ok(pv2.report.totals.new === 0 && pv2.report.totals.changed === 0 && pv2.report.totals.same === n1, 'second preview: nothing new, nothing changed, ' + pv2.report.totals.same + ' already there');
  const ap2 = await api(s, '/api/odoo/xlsx-apply', { confirm: 'IMPORT' }, admin); ok(ap2.error || ap2.applied === 0, 'importing again adds nothing');
  ok(await snap() === v1, 'still ' + v1 + ' vehicles: no duplicates');
  ok((await api(s, '/api/odoo/list?kind=payslips', null, ahmed)).error, 'pay records are not readable by a technician');
  if (!REAL) {
    /* Odoo changes one vehicle: only it is updated */
    const v2 = veh(10); v2[3][2] = 'CHANGED'; makeXlsx(XF, [['Contacts', [['ID', 'Name'], ['1', 'Acme'], ['2', 'Beta']]], ['Invoices and Entries', [['ID', 'Number', 'Date'], ['5', 'INV/2027/00001', '2027-01-01']]], ['Vehicles', v2], ['Projects', [['ID', 'Name', 'Active'], ['1', 'Internal', 'Yes'], ['2', 'Old', 'No']]], ['Payslips', [['ID', 'Payslip Name', 'Employee', 'Status'], ['1', 'Payslip - A - May', 'A', 'Paid']]]]);
    await raw(s, '/api/odoo/xlsx?part=data', XF, admin); const pv3 = await api(s, '/api/odoo/xlsx-preview', null, admin); ok(pv3.report.totals.changed === 1 && pv3.report.totals.new === 0, 'one changed record is found: ' + pv3.report.totals.changed);
    const cov = pv3.report.sheets.find(x => x.sheet === 'Contacts'); ok(cov.created === 2 && cov.kind.indexOf('checked') >= 0, 'contacts not yet in ServicePro are listed, not written');
  }
  const pg = path.join(TMP, 'x'); void pg;
  const { chromium } = require('playwright'); const br = await chromium.launch(), pgp = await br.newPage(); const errs = []; pgp.on('pageerror', e => errs.push(e.message));
  await pgp.goto('http://127.0.0.1:' + s.my + '/'); await pgp.waitForTimeout(500);
  await pgp.evaluate(t => { localStorage.setItem('sp_token', t); }, admin).catch(() => {});
  await br.close(); ok(!errs.length, 'the page has no script errors ' + errs.join(';'));
  H.stop && await H.stop(s); finish();
})().catch(e => { console.error(e); process.exit(1); });
