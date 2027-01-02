'use strict';
/* Load the Petromin station list (PE stations, diesel, refuel) into the Stations collection.
   Only reads the workbook and the current data; planning writes nothing. Each station is matched on its code, so a second run adds nothing. */
const X = require('./xlsx-read');
const SHEETS = [{ sheet: 'PE Stations List', kind: 'Petromin Express', pre: '' }, { sheet: 'Diesel Stations List', kind: 'Diesel', pre: '' }, { sheet: 'Fuel Station', kind: 'Refuel', pre: 'PF-' }];
const TARGET = 'PETROMIN EXPRESS CAR SERVICES COMPANY';
const inSA = (la, ln) => isFinite(la) && isFinite(ln) && la >= 15 && la <= 33 && ln >= 34 && ln <= 56;
/* "21.545000, 39.195833" or "24 41 52, 46 46 22" -> {lat,lng} or null */
function coords(s) {
  s = String(s == null ? '' : s).trim(); if (!s) return null;
  let m = s.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/); if (m) return { lat: +m[1], lng: +m[2] };
  m = s.match(/^(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s*[,;]\s*(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)$/);
  return m ? { lat: +m[1] + m[2] / 60 + m[3] / 3600, lng: +m[4] + m[5] / 60 + m[6] / 3600 } : null;
}
const title = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s\-\/(])([a-z\u00c0-\u024f])/g, (a, b, c) => b + c.toUpperCase());
const r6 = n => String(Math.round(n * 1e6) / 1e6);

/* stations = current Stations rows ([{id, cust, name, num}]), branches = the customer's older nested branches ([{name, num}]) */
function plan(buf, existing, branches, cust) {
  const res = { ok: [], skip: [], warn: [], err: [], sheets: [] };
  const wb = X.readWorkbook(buf, SHEETS.map(s => s.sheet)), by = {}; wb.sheets.forEach(s => { by[s.name] = s; });
  const haveId = new Set(existing.map(s => String(s.id).toLowerCase())), haveNum = new Set(existing.filter(s => s.cust === cust.id).concat(branches).map(s => String(s.num || '').toLowerCase()).filter(Boolean));
  const names = new Set(existing.filter(s => s.cust === cust.id).concat(branches).map(s => String(s.name || '').toLowerCase())), seen = new Set();
  for (const S of SHEETS) {
    const sh = by[S.sheet]; if (!sh || sh.skipped) { res.sheets.push({ sheet: S.sheet, found: false, n: 0 }); continue; }
    let n = 0;
    sh.rows.forEach((r, i) => {
      const row = S.sheet + ' row ' + (i + 2), numRaw = String(r[0] == null ? '' : r[0]).trim(), nm = String(r[1] == null ? '' : r[1]).trim().replace(/\s+/g, ' ');
      if (!nm) { res.err.push({ row, msg: 'station name is empty' }); return; }
      if (!numRaw) { res.err.push({ row, msg: nm + ': station number is empty' }); return; }
      n++;
      const num = S.pre + numRaw, id = (S.pre ? '' : 'BE-') + num, key = id.toLowerCase();
      if (seen.has(key)) { res.skip.push({ row, msg: nm + ' (' + id + ') is repeated in the file' }); return; } seen.add(key);
      if (haveId.has(key) || haveNum.has(num.toLowerCase())) { res.skip.push({ row, msg: nm + ' (' + id + ') already exists' }); return; }
      let name = nm; if (names.has(name.toLowerCase())) name = nm + ' (' + S.kind + ')'; if (names.has(name.toLowerCase())) name = nm + ' ' + id;
      if (names.has(name.toLowerCase())) { res.skip.push({ row, msg: nm + ' (' + id + ') clashes with an existing station name' }); return; }
      names.add(name.toLowerCase());
      const co = coords(r[2]), pin = co && inSA(co.lat, co.lng);
      if (!co) res.warn.push({ row, msg: name + ': no coordinates, added without a map location' }); else if (!pin) res.warn.push({ row, msg: name + ': coordinates are outside Saudi Arabia, added without a map location' });
      const mail = String(r[4] == null ? '' : r[4]).trim().toLowerCase();
      const lat = pin ? r6(co.lat) : '', lng = pin ? r6(co.lng) : '';
      res.ok.push({ id, label: name + ' · ' + id + ' · ' + title(r[3]), rec: { id, cust: cust.id, name, num, city: title(r[3]) || '-', region: '', address: '', contact: '', phone: '', lat, lng, mapUrl: pin ? 'https://www.google.com/maps?q=' + lat + ',' + lng : '', email: mail.includes('@') ? mail : '', kind: S.kind, src: 'Station list workbook' } });
    });
    res.sheets.push({ sheet: S.sheet, found: true, n });
  }
  return res;
}
module.exports = { plan, coords, TARGET };
