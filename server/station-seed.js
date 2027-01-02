'use strict';
/* Load the Petromin station list (PE stations, diesel, refuel) into the Stations collection.
   Only reads the workbook and the current data; planning writes nothing. Each station is matched on its code, so a second run adds nothing. */
const X = require('./xlsx-read');
/* c = column numbers in the sheet; id = how the station code is made; first = number of the first data row (NOS has a header one row lower) */
const SHEETS = [
  { sheet: 'PE Stations List', kind: 'Petromin Express', c: { num: 0, name: 1, co: 2, city: 3, mail: 4 }, id: n => 'BE-' + n },
  { sheet: 'Diesel Stations List', kind: 'Diesel', c: { num: 0, name: 1, co: 2, city: 3, mail: 4 }, id: n => 'BE-' + n },
  { sheet: 'Fuel Station', kind: 'Refuel', c: { num: 0, name: 1, co: 2, city: 3, mail: 4 }, id: n => 'PF-' + n, num: n => 'PF-' + n },
  { sheet: 'Nissan', kind: 'Nissan', c: { name: 0, city: 1, co: 2 }, seq: 'NS-' },
  { sheet: 'NOS', kind: 'NOS', skip: 1, c: { num: 0, name: 1, co: 13, city: 17, mail: 20 }, id: n => 'NOS-' + n, num: n => 'NOS-' + n },
  { sheet: 'Permanent Closed Stations', kind: 'Closed', closed: true, c: { num: 0, name: 1, co: 15, city: 17, on: 12, type: 18, note: 19 }, id: n => 'BE-' + n }
];
const TARGET = 'PETROMIN EXPRESS CAR SERVICES COMPANY';
const inSA = (la, ln) => isFinite(la) && isFinite(ln) && la >= 15 && la <= 33 && ln >= 34 && ln <= 56;
/* "21.545000, 39.195833", "24 41 52, 46 46 22" or "25 24 38 49 34 30" -> {lat,lng} or null */
function coords(s) {
  s = String(s == null ? '' : s).trim(); if (!s) return null;
  let m = s.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/); if (m) return { lat: +m[1], lng: +m[2] };
  m = s.match(/^(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s*[,;]?\s*(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)$/);
  return m ? { lat: +m[1] + m[2] / 60 + m[3] / 3600, lng: +m[4] + m[5] / 60 + m[6] / 3600 } : null;
}
const title = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s\-\/(])([a-z\u00c0-\u024f])/g, (a, b, c) => b + c.toUpperCase());
const r6 = n => String(Math.round(n * 1e6) / 1e6);
const cell = (r, i) => i == null || r[i] == null ? '' : String(r[i]).trim();
const iso = v => { const n = +v; return isFinite(n) && n > 20000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10) : ''; };
const sheetKey = (i, row) => 'SL-' + ('0' + (i + 1)).slice(-2) + '-' + ('000' + row).slice(-4);

/* existing = current Stations rows, branches = the customer's older nested branches, rawHave = ids already in the raw copy.
   Besides the stations, every row of every sheet is copied as it is (raw). */
function plan(buf, existing, branches, cust, rawHave) {
  const res = { ok: [], skip: [], warn: [], err: [], sheets: [], raw: [], rawSheets: [] };
  const wb = X.readWorkbook(buf), by = {}; wb.sheets.forEach(s => { by[s.name] = s; });
  const haveId = new Set(existing.map(s => String(s.id).toLowerCase())), haveNum = new Set(existing.filter(s => s.cust === cust.id).concat(branches).map(s => String(s.num || '').toLowerCase()).filter(Boolean));
  const names = new Set(existing.filter(s => s.cust === cust.id).concat(branches).map(s => String(s.name || '').toLowerCase())), seen = new Set(), have = rawHave || new Set();
  wb.sheets.forEach((sh, si) => {
    const all = [sh.head].concat(sh.rows); let n = 0;
    all.forEach((r, k) => { if (!r.some(v => String(v == null ? '' : v).trim() !== '')) return; const id = sheetKey(si, k + 1); n++; if (!have.has(id)) res.raw.push({ id, rec: { id, sheet: sh.name, sheetNo: si + 1, row: k + 1, vals: r.map(v => v == null ? '' : String(v)) } }); });
    res.rawSheets.push({ sheet: sh.name, rows: n });
  });
  for (const S of SHEETS) {
    const sh = by[S.sheet]; if (!sh || sh.skipped) { res.sheets.push({ sheet: S.sheet, found: false, n: 0 }); continue; }
    let n = 0, seq = 0; const c = S.c;
    sh.rows.slice(S.skip || 0).forEach((r, i) => {
      const row = S.sheet + ' row ' + (i + 2 + (S.skip || 0)), numRaw = cell(r, c.num); let nm = cell(r, c.name).replace(/\s+/g, ' ');
      if (!nm && !numRaw) return;
      if (!S.seq) {
        if (!numRaw) { res.skip.push({ row, msg: nm + ': no station number, kept in the raw copy only' }); return; }
        if (!nm) { nm = 'Station ' + numRaw; res.warn.push({ row, msg: numRaw + ': the file has no name, saved as "' + nm + '"' }); }
      } else if (!nm) return;
      n++; seq++;
      const id = S.seq ? S.seq + seq : S.id(numRaw), num = S.seq ? id : S.num ? S.num(numRaw) : numRaw, key = id.toLowerCase();
      if (seen.has(key)) { res.skip.push({ row, msg: nm + ' (' + id + ') is repeated in the file' }); return; } seen.add(key);
      if (haveId.has(key) || haveNum.has(num.toLowerCase())) { res.skip.push({ row, msg: nm + ' (' + id + ') already exists' }); return; }
      let name = nm; if (names.has(name.toLowerCase())) name = nm + ' (' + S.kind + ')'; if (names.has(name.toLowerCase())) name = nm + ' ' + id;
      if (names.has(name.toLowerCase())) { res.skip.push({ row, msg: nm + ' (' + id + ') clashes with an existing station name' }); return; }
      names.add(name.toLowerCase());
      const co = coords(cell(r, c.co)), pin = co && inSA(co.lat, co.lng);
      if (!S.closed) { if (!co) res.warn.push({ row, msg: name + ': no coordinates, added without a map location' }); else if (!pin) res.warn.push({ row, msg: name + ': coordinates are outside Saudi Arabia, added without a map location' }); }
      const mail = cell(r, c.mail).toLowerCase(), lat = pin ? r6(co.lat) : '', lng = pin ? r6(co.lng) : '', cityRaw = cell(r, c.city), city = /closed|^$/i.test(cityRaw) ? '-' : title(cityRaw);
      const rec = { id, cust: cust.id, name, num, city, region: '', address: '', contact: '', phone: '', lat, lng, mapUrl: pin ? 'https://www.google.com/maps?q=' + lat + ',' + lng : '', email: /^[^\s@]+@[^\s@]+$/.test(mail) ? mail : '', kind: S.kind, src: 'Station list workbook' };
      if (S.closed) { rec.closed = true; const d = iso(cell(r, c.on)); if (d) rec.closedOn = d; const t = cell(r, c.type); if (t) rec.kind = 'Closed (' + t + ')'; const nt = cell(r, c.note); if (nt) rec.note = nt; }
      res.ok.push({ id, label: name + ' \u00b7 ' + id + ' \u00b7 ' + (city === '-' ? S.kind : city), rec });
    });
    res.sheets.push({ sheet: S.sheet, found: true, n });
  }
  return res;
}
module.exports = { plan, coords, TARGET };
