'use strict';
/*
 * Data migration page: "Check the Odoo backup" (read only).   node server/tests/odoo-backup-scan.test.js
 * A made-up unzipped backup is put in the folder the server is allowed to read; the admin counts it from the page.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-bs-');
const { TMP, ROOT, WEBS, start, api, ready, ok, sleep, finish } = H;
const { chromium } = require('playwright');

(async () => {
  const BK = path.join(TMP, 'odoo-backup'); fs.mkdirSync(path.join(BK, 'filestore'), { recursive: true });
  const copy = (t, cols, rows) => 'COPY public.' + t + ' (' + cols.join(', ') + ') FROM stdin;\n' + rows.map(r => r.join('\t')).join('\n') + '\n\\.\n\n';
  const sql = copy('fleet_vehicle', ['id', 'license_plate'], Array.from({ length: 10 }, (_, i) => [i + 1, 'P' + i])) + copy('project_project', ['id', 'name'], [[1, 'A'], [2, 'B']]);
  fs.writeFileSync(path.join(BK, 'dump.sql'), sql);
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1', ODOO_BACKUP_DIR: BK }); await ready(s);
  const admin = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, ahmed = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;
  ok((await api(s, '/api/odoo/backup-scan', null, ahmed)).error, 'only an admin can open it');
  ok((await api(s, '/api/odoo/backup-scan', { dir: '/etc' }, admin)).error, 'a folder that is not meant for backups is refused');
  ok((await api(s, '/api/odoo/backup-scan', { dir: BK + '/../../etc' }, admin)).error, 'a path that climbs out of the folder is refused');
  const before = fs.readFileSync(path.join(BK, 'dump.sql'), 'utf8');
  const st = await api(s, '/api/odoo/backup-scan', {}, admin); ok(st.ok, 'the count starts');
  let j; for (let k = 0; k < 40; k++) { j = (await api(s, '/api/odoo/backup-scan', null, admin)).job; if (j && j.state !== 'running') break; await sleep(250); }
  const by = l => j.rep.specs.find(x => x.label === l);
  ok(j.state === 'done' && by('Vehicles').state === 'match' && by('Projects').backup === 2 && by('Projects').state === 'DIFFERENT' && by('Employees').state === 'NOT IN BACKUP', 'the page gets the counts: a match, a difference and a missing table');
  ok(fs.readFileSync(path.join(BK, 'dump.sql'), 'utf8') === before, 'the backup was not changed');
  const br = await chromium.launch(), p = await (await br.newContext({ viewport: { width: 1200, height: 900 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:' + s.my + '/'); await p.waitForSelector('input[type=password]'); await p.fill('#lg-u', 'admin'); await p.fill('#lg-p', 'Test#Admin2026'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-p="home"]', { timeout: 20000 }); await sleep(1500);
  await p.evaluate(() => window.__t("state.page='odoo';render();0"));
  for (let k = 0; k < 20 && !(await p.$('[data-act=bkScan]')); k++) await sleep(300);
  ok(await p.$('[data-act=bkScan]') !== null, 'the Data migration page has the "Check the Odoo backup" card');
  await sleep(1500); const txt = await p.innerText('main');
  ok(/Vehicles/.test(txt) && /Match/.test(txt) && /NOT IN BACKUP/.test(txt), 'the card shows the result on the page');
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
