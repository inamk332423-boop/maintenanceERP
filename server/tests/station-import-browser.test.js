'use strict';
/* Import the Petromin station list workbook into a customer's branches: preview, confirm, no duplicates on a second run.
   node server/tests/station-import-browser.test.js  (set STATION_XLSX to a workbook; the test builds a small one when it is not set) */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-stx-'); const { TMP, ROOT, start, ready, ok, finish } = H;
const { chromium } = require('playwright');
const JSZIP = ['/opt/node-tools/node_modules/jszip/dist/jszip.min.js'].find(p => fs.existsSync(p));
function cell(r, c, v) { const col = String.fromCharCode(65 + c); return typeof v === 'number' ? `<c r="${col}${r}"><v>${v}</v></c>` : `<c r="${col}${r}" t="inlineStr"><is><t>${String(v).replace(/&/g, '&amp;')}</t></is></c>`; }
async function makeBook(file) {
  const JSZip = require('/opt/node-tools/node_modules/jszip');
  const sheet = rows => '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map((r, i) => `<row r="${i + 1}">` + r.map((v, c) => v === null ? '' : cell(i + 1, c, v)).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const pe = [['BE#', 'Station Name', 'Coordinates', 'City', 'Station Email Address'], [1004, 'MACRONA 1', '21.545000, 39.195833', 'JEDDAH', 'j1004@x.me'], [1018, 'DAMMAM', '26.439444, 50.118333', 'Dammam', null], [1503, 'VAN SALES 1', null, 'VAN SALES', null], [2001, 'AL BURAIKI', '24.7, 46.7', 'Riyadh', null], [2002, 'AL BURAIKI', '24.8, 46.8', 'Riyadh', null]];
  const dz = [['BE#', 'Station Name', 'Coordinates', 'City', 'Station Email Address'], [1147, 'MEZAN', '21.415000, 39.333889', 'JEDDAH', 'j1147@x.me']];
  const fu = [['PF NO', 'Station Name', 'Coordinates', 'City', 'Email'], [1, 'EXIT 14', '24 41 52, 46 46 22', 'RIYADH', 'e@x.com'], [2, 'SAHAFA', '21 33 10, 39 12 35', 'Jeddah', 'f@x.com']];
  const nis = [['Station Name', 'City', 'Coordinates'], ['SR-Hasa Branch', 'Hasa', '25 24 38 49 34 30']];
  const z = new JSZip(), names = ['PE Stations List', 'Diesel Stations List', 'Fuel Station', 'Nissan'], data = [pe, dz, fu, nis];
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>');
  z.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map((n, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>');
  data.forEach((d, i) => z.file(`xl/worksheets/sheet${i + 1}.xml`, sheet(d)));
  fs.writeFileSync(file, await z.generateAsync({ type: 'nodebuffer' }));
}
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const real = process.env.STATION_XLSX, book = real || path.join(TMP, 'stations.xlsx'); if (!real) await makeBook(book);
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route('**/jszip.min.js', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(JSZIP) }));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForTimeout(1500); if (errs.length) console.log('ERRS', errs); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  const cid = await T("customers[0].id"), n0 = await T("brOf(customers[0]).length");
  await T("state.view='office';state.page='customers';state.cbr='" + cid + "';render();0"); await pg.waitForTimeout(300);
  ok(/Import station list/.test(await pg.innerText('main')), 'the Branches page has an Import station list button');
  await pg.setInputFiles('#stxin', book); await pg.waitForSelector('#stx-imp', { timeout: 20000 });
  const txt = await pg.innerText('#stxprev');
  ok(/Nothing is saved yet/.test(txt) && await T("brOf(customers[0]).length") === n0, 'the preview is shown and nothing is saved yet');
  ok(!/Nissan/.test(txt) && !/SR-Hasa/.test(txt), 'the Nissan sheet is not read');
  const nNew = await T("state.stx.res.ok.length");
  ok(real ? nNew > 600 : nNew === 8, 'the expected number of new stations is shown (' + nNew + ')');
  await pg.fill('#stx-imp', 'IMPORT'); await pg.click('[data-act=stxApply]'); await pg.waitForTimeout(400);
  ok(await T("brOf(customers[0]).length") === n0 + nNew, 'all previewed stations were added to the customer');
  const L = name => T("JSON.stringify(brOf(customers[0]).find(function(b){return b.name==='" + name + "'})||null)").then(JSON.parse);
  const m = await L('MACRONA 1');
  ok(m && m.num === '1004' && m.city === 'Jeddah' && m.lat === '21.545' && m.lng === '39.195833' && m.mapUrl === 'https://www.google.com/maps?q=21.545,39.195833' && /^j1004.*@/.test(m.email), 'a station gets its number, city, coordinates, Google Maps link and email');
  const ex = await L('EXIT 14'); ok(ex && ex.num === 'PF-1' && Math.abs(parseFloat(ex.lat) - 24.697778) < 1e-5 && Math.abs(parseFloat(ex.lng) - 46.772778) < 1e-5, 'degree-minute-second coordinates are converted (' + (ex && ex.lat) + ',' + (ex && ex.lng) + ')');
  const v = await L('VAN SALES 1'); ok(v && v.lat === '' && v.mapUrl === '', 'a row without coordinates is added without a map location');
  const names = await T("JSON.stringify(brOf(customers[0]).map(function(b){return b.name}))").then(JSON.parse);
  ok(new Set(names).size === names.length, 'station names stay unique (the two Al Buraiki rows are kept apart)');
  await T("render();0"); await pg.setInputFiles('#stxin', book); await pg.waitForSelector('#stxprev .card', { timeout: 20000 }); await pg.waitForTimeout(400);
  ok(await T("state.stx.res.ok.length") === 0 && !(await pg.$('#stx-imp')), 'a second run finds nothing new');
  ok(await T("brOf(customers[0]).length") === n0 + nNew, 'a second run added no duplicates');
  ok(await T("STATIONS.length") === nNew && await T("(customers[0].branches||[]).length") === n0, 'the stations are rows of their own, not packed into the customer record');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
