'use strict';
/* ---------- reads an .xlsx workbook (read only, no packages) ----------
 * An .xlsx is a ZIP of XML files. readWorkbook(buffer) returns { sheets: [{ name, head: [..], rows: [[..], ..] }] }: the first row is the header,
 * every other row is an array of strings (numbers and dates exactly as Excel stored them; empty cells are ''). */
const zlib = require('zlib');
const { zipEntries, zipRead } = require('./migrate-odoo');

const unxml = s => s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, c) => c === 'lt' ? '<' : c === 'gt' ? '>' : c === 'amp' ? '&' : c === 'quot' ? '"' : c === 'apos' ? "'" : c[1] === 'x' ? String.fromCodePoint(parseInt(c.slice(2), 16)) : String.fromCodePoint(+c.slice(1)));
/* text of the <t> pieces inside one <si> or <is> */
const textOf = x => { let o = '', m; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\/>/g; while ((m = re.exec(x))) o += m[1] ? unxml(m[1]) : ''; return o; };
const colIndex = ref => { let n = 0; for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i); if (c < 65) break; n = n * 26 + (c - 64); } return n - 1; };

function sharedStrings(xml) {
  const out = []; if (!xml) return out; const re = /<si>([\s\S]*?)<\/si>|<si\/>/g; let m;
  while ((m = re.exec(xml))) out.push(m[1] ? textOf(m[1]) : '');
  return out;
}
function sheetRows(xml, ss) {
  const rows = []; const rre = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g; let rm;
  while ((rm = rre.exec(xml))) {
    const body = rm[1]; if (!body) { rows.push([]); continue; }
    const arr = []; const cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let cm;
    while ((cm = cre.exec(body))) {
      const at = cm[1], inner = cm[2] || '', ref = /\br="([A-Z]+)\d+"/.exec(at), t = /\bt="(\w+)"/.exec(at), idx = ref ? colIndex(ref[1]) : arr.length;
      let v = '';
      if (t && t[1] === 'inlineStr') v = textOf(inner);
      else { const vm = /<v>([\s\S]*?)<\/v>/.exec(inner); if (vm) v = t && t[1] === 's' ? (ss[+vm[1]] == null ? '' : ss[+vm[1]]) : t && t[1] === 'b' ? (vm[1] === '1' ? 'True' : 'False') : unxml(vm[1]); }
      while (arr.length < idx) arr.push(''); arr[idx] = v;
    }
    rows.push(arr);
  }
  return rows;
}
function readWorkbook(buf, only) {
  const en = zipEntries(buf), by = {}; en.forEach(e => { by[e.name] = e; });
  const rd = n => by[n] ? zipRead(buf, by[n]).toString('utf8') : '';
  const wb = rd('xl/workbook.xml'), rels = rd('xl/_rels/workbook.xml.rels'), relT = {};
  let m; const rr = /<Relationship\b[^>]*>/g; while ((m = rr.exec(rels))) { const id = /\bId="([^"]+)"/.exec(m[0]), tg = /\bTarget="([^"]+)"/.exec(m[0]); if (id && tg) relT[id[1]] = tg[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/'); }
  const sheets = [], sr = /<sheet\b[^>]*>/g;
  const list = []; while ((m = sr.exec(wb))) { const nm = /\bname="([^"]*)"/.exec(m[0]), id = /\br:id="([^"]+)"/.exec(m[0]); if (nm && id) list.push({ name: unxml(nm[1]), file: relT[id[1]] }); }
  const ss = sharedStrings(rd('xl/sharedStrings.xml'));
  for (const s of list) {
    if (only && !only.includes(s.name)) { sheets.push({ name: s.name, head: [], rows: [], skipped: true }); continue; }
    const rows = sheetRows(rd(s.file), ss), head = (rows.shift() || []).map(x => String(x == null ? '' : x).trim());
    sheets.push({ name: s.name, head, rows: rows.filter(r => r.some(c => c !== '' && c != null)) });
  }
  return { sheets };
}
/* rows as objects keyed by header; duplicate header names get " 2", " 3" */
function objects(sheet) {
  const keys = []; const seen = {};
  sheet.head.forEach((h, i) => { let k = h || ('col' + (i + 1)); if (seen[k]) { seen[k]++; k += ' ' + seen[k]; } else seen[k] = 1; keys.push(k); });
  return { keys, rows: sheet.rows.map((r, n) => { const o = { _n: n + 2 }; keys.forEach((k, i) => { o[k] = r[i] == null ? '' : r[i]; }); return o; }) };
}
module.exports = { readWorkbook, objects };
