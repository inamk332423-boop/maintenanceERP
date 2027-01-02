'use strict';
const fs = require('fs'), path = require('path');
const JSZip = require('/opt/node-tools/node_modules/jszip');
const cell = (r, c, v) => { const col = String.fromCharCode(65 + c); return typeof v === 'number' ? `<c r="${col}${r}"><v>${v}</v></c>` : `<c r="${col}${r}" t="inlineStr"><is><t>${String(v).replace(/&/g, '&amp;')}</t></is></c>`; };
module.exports = async function book(file, withClosed) {
  const sheet = rows => '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map((r, i) => `<row r="${i + 1}">` + r.map((v, c) => v === null ? '' : cell(i + 1, c, v)).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const H5 = ['BE#', 'Station Name', 'Coordinates', 'City', 'Station Email Address'];
  const pe = [H5, [1004, 'MACRONA 1', '21.545000, 39.195833', 'JEDDAH', 'j1004@x.me'], [1018, 'DAMMAM', '26.439444, 50.118333', 'Dammam', null], [1503, 'VAN SALES 1', null, 'VAN SALES', null], [2001, 'AL BURAIKI', '24.7, 46.7', 'Riyadh', null], [2002, 'AL BURAIKI', '24.8, 46.8', 'Riyadh', null], [3000, 'EXISTING ONE', '21.5, 39.1', 'Jeddah', null]];
  const dz = [H5, [1147, 'MEZAN', '21.415000, 39.333889', 'JEDDAH', 'j1147@x.me']], fu = [['PF NO', 'Station Name', 'Coordinates', 'City', 'Email'], [1, 'EXIT 14', '24 41 52, 46 46 22', 'RIYADH', 'e@x.com']], nis = [['Station Name'], ['SR-Hasa Branch']];
  const z = new JSZip(), names = ['PE Stations List', 'Diesel Stations List', 'Fuel Station', 'Nissan'], data = [pe, dz, fu, nis];
  if (withClosed) { const CH = ['BE#', 'Station Name', 'Current Status', 'Area Managers Name', 'Mobile #', 'Area Managers Email Address', 'Regions', 'Regional Manager Name', 'Mobile #', 'Regional Manager Email Address', 'Trainer Name', 'Trainer Email Address', 'Closing Date', 'Month', 'Year', 'Coordinates', 'Commission Date', 'City', 'PE / Diesel', 'Remarks'], cr = (c, n, d) => [c, n, 'PERMANENTLY CLOSED', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X', d, 'May', '2014', 'PERMANENTLY CLOSED', 40787, 'PERMANENTLY CLOSED', 'PE', null]; names.push('Permanent Closed Stations'); data.push([CH, cr(1152, 'DIRYIA', 41790), cr(1105, 'SFARSI', 42113), cr(1200, 'Dammam.', 41800), cr(1004, 'MACRONA 1', 41900)]); }
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  z.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map((n, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>');
  data.forEach((d, i) => z.file(`xl/worksheets/sheet${i + 1}.xml`, sheet(d)));
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, await z.generateAsync({ type: 'nodebuffer' }));
}
