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
  const BK = path.join(TMP, 'odoo-backup'), SRC = path.join(TMP, 'src'); fs.mkdirSync(path.join(SRC, 'filestore'), { recursive: true });
  const copy = (t, cols, rows) => 'COPY public.' + t + ' (' + cols.join(', ') + ') FROM stdin;\n' + rows.map(r => r.join('\t')).join('\n') + '\n\\.\n\n';
  const sql = copy('fleet_vehicle', ['id', 'license_plate'], Array.from({ length: 10 }, (_, i) => [i + 1, 'P' + i])) + copy('project_project', ['id', 'name'], [[1, 'A'], [2, 'B']]);
  fs.writeFileSync(path.join(SRC, 'dump.sql'), sql); fs.writeFileSync(path.join(SRC, 'filestore', 'f1'), 'x');
  require('child_process').execFileSync('python3', ['-c', "import zipfile,os,sys\nz=zipfile.ZipFile(sys.argv[1],'w')\nfor r,d,f in os.walk(sys.argv[2]):\n  for n in f:\n    p=os.path.join(r,n); z.write(p, os.path.relpath(p,sys.argv[2]))\nz.writestr('../evil.txt','x')\nz.close()", path.join(TMP, 'odoo-backup.zip'), SRC]);
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1', ODOO_BACKUP_DIR: BK }); await ready(s);
  const admin = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, ahmed = (await api(s, '/api/login', { username: 'ahmed', password: 'Tech@123' })).token;
  ok((await api(s, '/api/odoo/backup-scan', null, ahmed)).error, 'only an admin can open it');
  ok((await api(s, '/api/odoo/backup-scan', { dir: '/etc' }, admin)).error, 'a folder that is not meant for backups is refused');
  ok((await api(s, '/api/odoo/backup-scan', { dir: BK + '/../../etc' }, admin)).error, 'a path that climbs out of the folder is refused');
  const list = await api(s, '/api/odoo/backup-scan', null, admin);
  ok(list.zips.some(z => z.name === 'odoo-backup.zip') && !list.unzipped, 'the page lists the zip and says nothing is unzipped yet');
  ok((await api(s, '/api/odoo/backup-scan', {}, admin)).error, 'counting before unzipping says to unzip first');
  ok((await api(s, '/api/odoo/backup-unzip', { zip: '/etc/passwd' }, admin)).error && (await api(s, '/api/odoo/backup-unzip', { zip: path.join(TMP, 'x.zip') }, admin)).error, 'only a zip from the list can be unzipped');
  ok((await api(s, '/api/odoo/backup-unzip', { zip: path.join(TMP, 'odoo-backup.zip') }, ahmed)).error, 'a technician cannot unzip');
  const uz = await api(s, '/api/odoo/backup-unzip', { zip: path.join(TMP, 'odoo-backup.zip') }, admin); ok(uz.ok, 'unzip starts');
  let u; for (let k = 0; k < 40; k++) { u = (await api(s, '/api/odoo/backup-scan', null, admin)); if (u.unzip && u.unzip.state !== 'running') break; await sleep(250); }
  ok(u.unzip.state === 'done' && fs.existsSync(path.join(BK, 'dump.sql')) && fs.existsSync(path.join(BK, 'filestore', 'f1')), 'the backup is unzipped with its filestore (' + (u.unzip.err || u.unzip.state) + ')');
  ok(!fs.existsSync(path.join(TMP, 'evil.txt')), 'a file named ../ in the zip is not written outside the folder');
  ok((await api(s, '/api/odoo/backup-unzip', { zip: path.join(TMP, 'odoo-backup.zip') }, admin)).error, 'unzipping again is refused (nothing is overwritten)');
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
