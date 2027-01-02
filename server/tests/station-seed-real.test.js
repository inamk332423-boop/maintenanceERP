'use strict';
/* The station file that ships with the project reads correctly: 701 stations, unique codes, map links from coordinates.
   node server/tests/station-seed-real.test.js */
const fs = require('fs'), path = require('path');
const { plan } = require('../station-seed');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok     ' : 'FAILED ') + m); if (!c) fails++; };
const buf = fs.readFileSync(path.join(__dirname, '..', 'seed', 'All_business_Location.xlsx'));
const r = plan(buf, [], [], { id: 'C-X' });
ok(r.ok.length === 701 && r.err.length === 0, 'all 701 stations are read with no errors (' + r.ok.length + ' new, ' + r.err.length + ' errors)');
ok(new Set(r.ok.map(x => x.id)).size === r.ok.length && new Set(r.ok.map(x => x.rec.name.toLowerCase())).size === r.ok.length, 'codes and names are unique');
ok(r.warn.length === 7, '7 stations have no coordinates and are listed (' + r.warn.length + ')');
const m = r.ok.find(x => x.id === 'BE-1004'), p = r.ok.find(x => x.id === 'PF-1');
ok(m && /^https:\/\/www\.google\.com\/maps\?q=[\d.]+,[\d.]+$/.test(m.rec.mapUrl) && m.rec.city === 'Jeddah', 'BE-1004 has its Google Maps link and city');
ok(p && p.rec.lat && p.rec.mapUrl, 'PF-1 (degrees) has a map link');
ok(r.sheets.every(s => s.found), 'the three station sheets are found');
const again = plan(buf, r.ok.map(x => x.rec), [], { id: 'C-X' });
ok(again.ok.length === 0 && again.skip.length === 701, 'a second run would add nothing');
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
