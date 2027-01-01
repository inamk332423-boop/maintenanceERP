'use strict';
/* index.html is one script: a second function or handler with the same name silently replaces the first.   node server/tests/no-name-clash.test.js
 * Known older repeats (the later one is meant to win) are listed; any NEW repeat fails this test. */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-nc-'); const { ok, finish } = H;
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const dups = re => { const m = {}; let x; while ((x = re.exec(src))) m[x[1]] = (m[x[1]] || 0) + 1; return Object.keys(m).filter(k => m[k] > 1); };
const KNOWN = new Set(['A.punch', 'A.qOpen', 'later']);
const all = [...dups(/^function ([A-Za-z0-9_]+)\(/gm), ...dups(/^(A\.[A-Za-z0-9_]+)=/gm), ...dups(/^(C\.[A-Za-z0-9_]+)=/gm)].filter(n => !KNOWN.has(n));
ok(all.length === 0, 'no new repeated function or handler names' + (all.length ? ': ' + all.join(', ') : ''));
finish();
