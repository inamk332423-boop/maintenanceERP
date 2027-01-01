'use strict';
/* ---------- Odoo data migration, server side (engine: migrate-odoo.js) ----------
 * Admin only. The ZIP or files are read into memory, a dry run writes nothing, and the real import
 *  - needs a backup from the last hour,
 *  - saves a safety copy, then an undo log (the previous state of every record it touches) in <data>/odoo/run-*.json,
 *  - is applied in one pass; any error, or a crash half way (found at the next start), puts every record back. */
const fs = require('fs'), path = require('path');
const MIG = require('./migrate-odoo');
const XLS = require('./xlsx-read'), MX = require('./migrate-xlsx');

module.exports = function (X) {
  const { DATA, log, items, SEP, P, applyChange, record, announce, safetyCopy, nextRev, DB, BK, readJson, writeJsonAtomic } = X;
  const ODIR = path.join(DATA, 'odoo');
  let OSESS = null;          // what the admin uploaded: { files, report, attBuf, attEntries, attNames }
  let OBUSY = false;
  let BSCAN = null, UZ = null, XSESS = null;
  /* zip files the page may unzip: *.zip directly inside the folders that hold (or sit beside) the backup folders, never a path typed by the user */
  const zipDirs = () => [...new Set([DATA, ...backupDirs().map(d => path.dirname(d)), ...backupDirs()])];
  const zipList = () => { const out = []; for (const d of zipDirs()) { let l = []; try { l = fs.readdirSync(d); } catch (e) {} for (const f of l) if (/\.zip$/i.test(f)) { try { const fp = path.join(d, f), st = fs.statSync(fp); if (st.isFile()) out.push({ path: fp, name: f, size: st.size }); } catch (e) {} } } return out; };
  /* dump.sql may sit in the folder itself or one folder down (a zip made with a top folder) */
  const findDump = base => { try { if (fs.existsSync(path.join(base, 'dump.sql'))) return base; for (const f of fs.readdirSync(base, { withFileTypes: true })) if (f.isDirectory() && fs.existsSync(path.join(base, f.name, 'dump.sql'))) return path.join(base, f.name); } catch (e) {} return ''; };
  const backupDirs = () => [...new Set([process.env.ODOO_BACKUP_DIR, path.join(DATA, 'odoo-backup'), '/root/odoo-backup'].filter(Boolean).map(d => path.resolve(d)))];
  const lower1 = s => String(s || '').trim().toLowerCase();
  /* a bill or invoice that Odoo marks Paid or In Payment is not owed any more, even if the export still lists the old amount due */
  const isPaidState = d => /^(in payment|paid)$/i.test(String((d && d.payStatus) || '').trim());
  const dueOf = d => isPaidState(d) ? 0 : (+(d && d.amountDue) || 0);
  const odooLog = line => { try { fs.mkdirSync(ODIR, { recursive: true }); fs.appendFileSync(path.join(ODIR, 'import-log.jsonl'), JSON.stringify(Object.assign({ at: Date.now() }, line)) + '\n'); } catch (e) { log('Odoo import log failed', e.message); } };

  function index() {
    const byExt = new Map();
    for (const [p, it] of items) { if (it.t !== 'row' || !it.d || it.d.imp !== 'odoo' || !it.d.ext) continue; const [doc, key, id] = p.split(SEP); byExt.set(doc + '|' + key + '|' + it.d.ext, { id, d: it.d, m: it.m }); }
    return byExt;
  }
  function build() {
    if (!OSESS || !OSESS.files) throw new Error('Upload the Odoo files first.');
    return MIG.build(OSESS.files, { byExt: index(), hasId: (doc, key, id) => items.has(P(doc, key, id)), attachmentNames: OSESS.attNames || null });
  }
  function rollback(undo, why) {
    for (const [p, prev] of undo) {
      const [doc, key, id] = p.split(SEP), cur = items.get(p);
      const e = { doc, key, c: 'server' }; if (id != null) e.id = id;
      if (!prev) { if (!cur) continue; e.op = 'del'; }
      else if (prev.t === 'val') { e.op = 'val'; e.v = prev.d; e.max = false; }
      else { e.op = 'row'; e.set = prev.d; e.unset = []; if (cur) cur.d = {}; }    // a plain restore, not a merge
      e.rev = nextRev();
      applyChange(e); record(e);
    }
    announce(); log('Odoo import rolled back (' + why + '): ' + undo.length + ' records restored');
  }
  function recover() {
    try {
      if (!fs.existsSync(ODIR)) return;
      for (const f of fs.readdirSync(ODIR).filter(n => /^run-.*\.json$/.test(n))) {
        const file = path.join(ODIR, f), r = readJson(file, null);
        if (r && r.status === 'applying') { rollback(r.undo, 'the server stopped during the import'); r.status = 'rolled-back'; r.note = 'The server stopped during the import. Every record was put back.'; delete r.undo; writeJsonAtomic(file, r); odooLog({ run: r.id, event: 'rolled back after a stop', by: r.by }); }
      }
    } catch (e) { log('Odoo import recovery failed:', e.message); }
  }
  const runs = () => { try { return fs.readdirSync(ODIR).filter(n => /^run-.*\.json$/.test(n)).sort().map(n => readJson(path.join(ODIR, n), null)).filter(Boolean); } catch (e) { return []; } };
  const trim = r => Object.assign({}, r, { files: r.files.map(f => Object.assign({}, f, { errList: f.errList.slice(0, 200), warnList: f.warnList.slice(0, 200) })), attachments: r.attachments && Object.assign({}, r.attachments, { missingList: (r.attachments.missingList || []).slice(0, 300) }) });

  async function apply(user, src) {
    if (OBUSY) throw new Error('An import is already running.');
    OBUSY = true;
    try {
      if (!src && !OSESS) throw new Error('Upload the Odoo files first.');
      const bk = BK() ? await BK().info() : null;
      if (!bk || !bk.lastOkAt || Date.now() - bk.lastOkAt > 3600 * 1000) throw Object.assign(new Error('Make a backup first (Backup page, Back up now). The last good backup must be less than one hour old.'), { code: 409 });
      const built = src ? src.built : build();
      if (!built.report.ok) throw Object.assign(new Error('The files have errors. Fix them and run the dry run again. Nothing was imported.'), { code: 422, report: built.report });
      safetyCopy('before-odoo-import');
      const id = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19), file = path.join(ODIR, 'run-' + id + '.json');
      fs.mkdirSync(ODIR, { recursive: true });
      const undo = []; for (const o of built.ops) { const p = P(o.doc, o.key, o.id), it = items.get(p); undo.push([p, it ? JSON.parse(JSON.stringify(it)) : null]); }
      const run = { id, by: user.username, at: Date.now(), status: 'applying', counts: built.report.totals, undo };
      writeJsonAtomic(file, run); odooLog({ run: id, event: 'import started', by: user.username, counts: built.report.totals });
      let stored = 0;
      try {
        let count = 0;
        for (const o of built.ops) {
          const r = nextRev(), e = { rev: r, op: 'row', doc: o.doc, key: o.key, id: o.id, c: 'server', set: Object.assign({}, o.set, { impRev: r }), unset: [] };
          if (DB.refuse(e)) throw new Error('The database refused a record (' + o.label + ')');
          applyChange(e); record(e);
          if (process.env.ODOO_TEST_CRASH_AFTER && ++count === +process.env.ODOO_TEST_CRASH_AFTER) process.exit(7);   // used by the tests only: the server stops half way
        }
        if (!src && OSESS.attBuf) for (const o of built.ops) if (o.doc === 'ODOO' && o.key === 'attachments' && o.set.fileKey) {
          const n = OSESS.attNames.find(nm => new RegExp('^[^/]+/\\d+_' + o.e.split(':')[2] + '_').test(nm)), en = n && OSESS.attEntries.find(x => x.name === n);
          if (en) { await DB.putPhoto(o.set.fileKey, MIG.zipRead(OSESS.attBuf, en)); stored++; }
        }
        await DB.flush();
      } catch (e) {
        rollback(undo, e.message); await DB.flush().catch(() => {});
        run.status = 'rolled-back'; run.note = 'Error: ' + e.message + '. Every record was put back.'; delete run.undo; writeJsonAtomic(file, run); odooLog({ run: id, event: 'import failed and was rolled back', error: e.message });
        throw Object.assign(new Error('The import failed and was rolled back. Nothing changed. ' + e.message), { code: 500 });
      }
      const after = src ? Object.assign({ accountDiffs: [], stockDiffs: [] }, MX.verify(items, built.expected, SEP)) : MIG.verify(items, built.expected, SEP, OSESS.attBuf ? stored : null);
      run.status = 'done'; run.doneAt = Date.now(); run.stored = stored; run.check = { ok: after.ok, checks: after.checks, accountDiffs: after.accountDiffs.slice(0, 200), stockDiffs: after.stockDiffs.slice(0, 200) }; run.report = src ? built.report : trim(built.report);
      writeJsonAtomic(file, run); DB.audit({ at: Date.now(), by: user.username, role: user.role, op: 'import', doc: 'odoo', key: '', id, f: {} });
      odooLog({ run: id, event: 'import done', by: user.username, check: after.ok ? 'all figures match' : 'DIFFERENCES FOUND', counts: built.report.totals });
      announce(); log('Odoo import ' + id + ' done by ' + user.username + ': ' + built.ops.length + ' records, check ' + (after.ok ? 'passed' : 'FOUND DIFFERENCES'));
      return { id, applied: built.ops.length, counts: built.report.totals, check: run.check };
    } finally { OBUSY = false; }
  }

  async function route(req, res, url, body, user, json, fail) {
    const p = url.pathname, m = req.method;
    /* office users with the Limited role may READ the imported history (list, numbers, files); everything else here is admin only */
    const readOnly = m === 'GET' && (p === '/api/odoo/list' || p === '/api/odoo/numbers' || p === '/api/odoo/summary' || p === '/api/odoo/paycheck' || p === '/api/odoo/duplicates' || p === '/api/odoo/stockcheck' || p === '/api/odoo/search' || p.startsWith('/api/odoo/file/'));
    if (user.role !== 'admin' && !(readOnly && user.role === 'limited')) return fail(403, 'Admin only');
    if (user.role !== 'admin' && MX.SENSITIVE.has(String(url.searchParams.get('kind') || ''))) return fail(403, 'Pay records are for the administrator only');
    try {
      if (p === '/api/odoo/zip' && m === 'POST') {
        const part = url.searchParams.get('part') === 'attachments' ? 'att' : 'main', buf = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
        let ens; try { ens = MIG.zipEntries(buf); } catch (e) { return fail(400, e.message); }
        OSESS = OSESS || {};
        if (part === 'att') { OSESS.attBuf = buf; OSESS.attEntries = ens; OSESS.attNames = ens.map(x => x.name); OSESS.report = null; return json(200, { ok: true, files: ens.length }); }
        const files = {}; for (const en of ens) if (/\.csv$/i.test(en.name) && en.usize < 200 * 1024 * 1024) files[en.name] = MIG.zipRead(buf, en).toString('utf8');
        OSESS.files = files; OSESS.report = null; return json(200, { ok: true, files: Object.keys(files).length, names: Object.keys(files).sort() });
      }
      if (p === '/api/odoo/files' && m === 'POST') {
        const f = (body || {}).files; if (!f || typeof f !== 'object') return fail(400, 'No files');
        OSESS = OSESS || {}; OSESS.files = Object.assign(OSESS.files || {}, f); OSESS.report = null;
        return json(200, { ok: true, files: Object.keys(OSESS.files).length, names: Object.keys(OSESS.files).sort() });
      }
      /* the one-workbook export (.xlsx, a sheet per Odoo list): upload, preview (writes nothing), apply */
      if (p === '/api/odoo/xlsx' && m === 'POST') {
        const part = url.searchParams.get('part') === 'manifest' ? 'manifest' : 'data', buf = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
        let wb; try { wb = XLS.readWorkbook(buf); } catch (e) { return fail(400, 'This is not a readable .xlsx file (' + e.message + ')'); }
        XSESS = XSESS || {};
        if (part === 'manifest') { const sh = wb.sheets.find(x => x.head.includes('Attachment ID')); if (!sh) return fail(400, 'No "Attachment ID" column found. This is not the Expected Files list.'); XSESS.manifest = XLS.objects(sh); XSESS.built = null; return json(200, { ok: true, part, rows: XSESS.manifest.rows.length }); }
        if (!wb.sheets.some(x => x.name === 'Contacts') || !wb.sheets.some(x => x.name === 'Invoices and Entries')) return fail(400, 'This does not look like the Odoo all-data workbook (no Contacts or Invoices and Entries sheet).');
        XSESS.wb = wb; XSESS.built = null; XSESS.at = Date.now(); return json(200, { ok: true, part, sheets: wb.sheets.length, rows: wb.sheets.reduce((t, x) => t + x.rows.length, 0) });
      }
      if (p === '/api/odoo/xlsx-preview' && m === 'GET') {
        if (!XSESS || !XSESS.wb) return fail(400, 'Upload the Odoo workbook first.');
        const allExt = new Set(); for (const [pp, it] of items) if (it.t === 'row' && it.d && it.d.ext && /^odoo:/.test(it.d.ext)) allExt.add(it.d.ext);
        XSESS.built = MX.build(XSESS.wb, { byExt: index(), allExt, manifest: XSESS.manifest || null });
        return json(200, { report: XSESS.built.report, manifest: !!XSESS.manifest, at: XSESS.at });
      }
      if (p === '/api/odoo/xlsx-apply' && m === 'POST') {
        if (String((body || {}).confirm || '') !== 'IMPORT') return fail(400, 'Type IMPORT to confirm.');
        if (!XSESS || !XSESS.built) return fail(400, 'Show the preview first.');
        return json(200, await apply(user, { built: XSESS.built }));
      }
      /* counts what is inside an unzipped Odoo backup (read only). Only folders meant for it may be read. */
      if (p === '/api/odoo/backup-scan' && m === 'GET') return json(200, { job: BSCAN ? { state: BSCAN.state, at: BSCAN.at, dir: BSCAN.dir, err: BSCAN.err || '', rep: BSCAN.rep || null } : null, dirs: backupDirs(), unzipped: backupDirs().map(findDump).find(Boolean) || '', zips: zipList(), unzip: UZ ? { state: UZ.state, zip: UZ.zip, to: UZ.to, at: UZ.at, err: UZ.err || '', files: UZ.files || 0 } : null });
      if (p === '/api/odoo/backup-unzip' && m === 'POST') {
        if (UZ && UZ.state === 'running') return json(200, { ok: true, running: true });
        const zip = zipList().find(z => z.path === String((body || {}).zip || ''));
        if (!zip) return fail(400, 'Choose one of the zip files listed on the page');
        const to = zip.path.startsWith('/root/') ? '/root/odoo-backup' : (process.env.ODOO_BACKUP_DIR ? path.resolve(process.env.ODOO_BACKUP_DIR) : path.join(DATA, 'odoo-backup'));
        if (findDump(to)) return fail(400, 'The backup is already unzipped in ' + to + '. Nothing is overwritten.');
        fs.mkdirSync(to, { recursive: true });
        let free = 0; try { const sf = fs.statfsSync(to); free = sf.bavail * sf.bsize; } catch (e) {}
        if (free && free < zip.size * 1.6) return fail(400, 'Not enough free disk space (' + Math.round(free / 1048576) + ' MB free, about ' + Math.round(zip.size * 1.6 / 1048576) + ' MB needed)');
        UZ = { state: 'running', zip: zip.path, to, at: Date.now() };
        const cp = require('child_process'), tryRun = (cmd, args, next) => { const c = cp.spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let er = ''; c.stderr.on('data', d => { if (er.length < 400) er += d; }); c.on('error', e => next ? next() : (UZ.state = 'failed', UZ.err = e.message)); c.on('close', code => { if (code === 0 || (cmd === 'unzip' && code === 1)) { UZ.state = 'done'; UZ.done = Date.now(); const dd = findDump(to); odooLog({ ev: 'backup-unzip', zip: zip.path, to, ok: !!dd }); if (!dd) { UZ.state = 'failed'; UZ.err = 'The zip was unzipped but has no dump.sql. Is it a full Odoo backup (with the database)?'; } } else if (next) next(); else { UZ.state = 'failed'; UZ.err = ('unzip failed (' + code + '): ' + er).slice(0, 300); } }); };
        /* never overwrite (-n); the tools themselves drop any ../ in names */
        tryRun('unzip', ['-n', '-q', zip.path, '-d', to], () => tryRun('python3', ['-c', 'import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zip.path, to], null));
        return json(200, { ok: true, running: true });
      }
      if (p === '/api/odoo/backup-scan' && m === 'POST') {
        if (BSCAN && BSCAN.state === 'running') return json(200, { ok: true, running: true });
        const want = String((body || {}).dir || '').trim(), dir = want ? path.resolve(want) : backupDirs().map(findDump).find(Boolean);
        if (!dir || !backupDirs().some(b => dir === b || dir.startsWith(b + path.sep))) return fail(400, 'Put the unzipped backup in ' + backupDirs().join(' or ') + ' and try again');
        const real = findDump(dir); if (!real) return fail(400, 'dump.sql was not found in ' + dir + '. Unzip the Odoo backup first.');
        BSCAN = { state: 'running', at: Date.now(), dir: real };
        require('./tools/odoo-dump-report').run(real).then(r => { BSCAN.state = 'done'; BSCAN.rep = r.rep; BSCAN.done = Date.now(); odooLog({ ev: 'backup-scan', dir: real, tables: r.rep.tables }); }, e => { BSCAN.state = 'failed'; BSCAN.err = String(e && e.message || e).slice(0, 300); });
        return json(200, { ok: true, running: true });
      }
      if (p === '/api/odoo/clear' && m === 'POST') { OSESS = null; return json(200, { ok: true }); }
      if (p === '/api/odoo/dryrun' && m === 'POST') {
        const built = build(); OSESS.report = built.report;
        odooLog({ event: 'dry run', by: user.username, counts: built.report.totals, errors: built.report.errors, warnings: built.report.warnings });
        return json(200, { report: trim(built.report), backupAt: BK() ? (await BK().info()).lastOkAt || 0 : 0 });
      }
      if (p === '/api/odoo/report.csv' && m === 'GET') {
        const r = OSESS && OSESS.report, rr = r || (() => { const l = runs().filter(x => x.report); return l.length ? l[l.length - 1].report : null; })();
        if (!rr) return fail(404, 'Run the dry run first.');
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="odoo-import-problems.csv"', 'Cache-Control': 'no-store' }); return res.end(MIG.errorCsv(rr));
      }
      if (p === '/api/odoo/apply' && m === 'POST') {
        if (String((body || {}).confirm || '') !== 'IMPORT') return fail(400, 'Type IMPORT to confirm.');
        return json(200, await apply(user));
      }
      if (p === '/api/odoo/status' && m === 'GET') {
        const bk = BK() ? await BK().info() : null;
        return json(200, { loaded: !!(OSESS && OSESS.files), files: OSESS && OSESS.files ? Object.keys(OSESS.files).sort() : [], attachments: !!(OSESS && OSESS.attBuf), runs: runs().map(r => ({ id: r.id, by: r.by, at: r.at, status: r.status, note: r.note || '', counts: r.counts, check: r.check ? { ok: r.check.ok, checks: r.check.checks } : null })).reverse().slice(0, 10), backupAt: bk ? bk.lastOkAt || 0 : 0, busy: OBUSY });
      }
      if (p === '/api/odoo/rollback' && m === 'POST') {
        if (String((body || {}).confirm || '') !== 'ROLLBACK') return fail(400, 'Type ROLLBACK to confirm.');
        const last = runs().filter(r => r.status === 'done').pop(); if (!last) return fail(404, 'No finished import to roll back.');
        const file = path.join(ODIR, 'run-' + last.id + '.json'), full = readJson(file, null); if (!full || !full.undo) return fail(404, 'The undo log of this import is gone.');
        safetyCopy('before-odoo-rollback'); rollback(full.undo, 'asked by ' + user.username); await DB.flush();
        full.status = 'rolled-back'; full.note = 'Rolled back by ' + user.username; delete full.undo; writeJsonAtomic(file, full); odooLog({ run: last.id, event: 'rolled back by admin', by: user.username });
        return json(200, { ok: true });
      }
      if (p === '/api/odoo/paycheck' && m === 'GET') {
        /* read only: bills and invoices whose payment status and amount due do not agree, with the totals before and after the "in payment" rule */
        const rows = []; let before = 0, after = 0, n = 0; const kind = url.searchParams.get('kind') === 'vendorBills' ? 'vendorBills' : 'custInvoices';
        for (const [pp, it] of items) { if (it.t !== 'row' || !pp.startsWith('ODOO' + SEP + kind + SEP)) continue; const d = it.d; if (!/posted/i.test(d.status || '')) continue; n++;
          const sg = /refund|credit/i.test(d.type || '') ? -1 : 1, raw = +d.amountDue || 0, eff = dueOf(d), ps = String(d.payStatus || '').trim();
          before += sg * raw; after += sg * eff;
          let why = ''; if (isPaidState(d) && Math.abs(raw) >= 0.005) why = 'Marked "' + ps + '" but Odoo still lists an amount due'; else if (/not paid/i.test(ps) && Math.abs(raw) < 0.005 && Math.abs(+d.total || 0) >= 0.005) why = 'Marked "Not Paid" but nothing is due';
          else if (Math.abs(raw) > Math.abs(+d.total || 0) + 0.005) why = 'The amount due is more than the invoice total';
          if (why) rows.push({ number: d.number, partner: d.partner, date: d.date, payStatus: ps, total: +d.total || 0, amountDue: raw, why }); }
        const r2 = x => Math.round(x * 100) / 100;
        return json(200, { kind, posted: n, dueBefore: r2(before), dueAfter: r2(after), differs: rows.filter(r => /still lists/.test(r.why)).length, issues: rows.length, rows: rows.slice(0, 500) });
      }
      if (p === '/api/odoo/list' && m === 'GET') {
        const kind = String(url.searchParams.get('kind') || ''); if (!/^[A-Za-z]+$/.test(kind)) return fail(400, 'Bad kind');
        const q = lower1(url.searchParams.get('q')), off = Math.max(0, +url.searchParams.get('offset') || 0), lim = Math.min(500, Math.max(1, +url.searchParams.get('limit') || 50)), out = [];
        const onlyOpen = url.searchParams.get('open') === '1', fld = /^[A-Za-z]+$/.test(url.searchParams.get('f') || '') ? url.searchParams.get('f') : '', has = lower1(url.searchParams.get('has'));
        for (const [pp, it] of items) { if (it.t !== 'row' || !pp.startsWith('ODOO' + SEP + kind + SEP)) continue; if (q && !JSON.stringify(it.d).toLowerCase().includes(q)) continue;
          if (onlyOpen && !(/posted/i.test(it.d.status || '') && Math.abs(dueOf(it.d)) >= 0.005)) continue; if (fld && has) { const fv = String(it.d[fld] == null ? '' : it.d[fld]).toLowerCase().replace(/\s+/g, ' ').trim(); if (url.searchParams.get('exact') === '1' ? fv !== has.replace(/\s+/g, ' ').trim() : !fv.includes(has)) continue; }
          out.push(Object.assign({ id: pp.split(SEP)[2] }, it.d)); }
        out.sort((a, b) => String(b.date || b.created || b.done || b.scheduled || b.number || '').localeCompare(String(a.date || a.created || a.done || a.scheduled || a.number || '')));
        const sum = f => Math.round(out.reduce((t, r) => t + (/refund|credit/i.test(r.type || '') ? -1 : 1) * (+r[f] || 0), 0) * 100) / 100;
        return json(200, { total: out.length, rows: out.slice(off, off + lim), sums: { total: sum('total'), amountDue: sum('amountDue'), due: Math.round(out.reduce((t, r) => t + (/posted/i.test(r.status || '') ? (/refund|credit/i.test(r.type || '') ? -1 : 1) * dueOf(r) : 0), 0) * 100) / 100, tax: sum('tax'), amount: sum('amount') } });
      }
      if (p === '/api/odoo/search' && m === 'GET') {
        /* one search over all imported history (read only): every word must appear in the record */
        const words = String(url.searchParams.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean); if (!words.length || words.join('').length < 2) return json(200, { rows: [] });
        const kinds = ['custInvoices', 'vendorBills', 'quotes', 'purchaseOrders', 'payments', 'expenses'], got = {}, out = [];
        for (const [pp, it] of items) { if (it.t !== 'row' || !pp.startsWith('ODOO' + SEP)) continue; const sp = pp.split(SEP), kind = sp[1]; if (!kinds.includes(kind) || (got[kind] || 0) >= 6) continue;
          const hay = JSON.stringify([it.d.number, it.d.partner, it.d.customer, it.d.vendor, it.d.ref, it.d.origin, it.d.memo, it.d.description, it.d.employee, it.d.reference]).toLowerCase(); if (!words.every(w => hay.includes(w))) continue;
          got[kind] = (got[kind] || 0) + 1; out.push({ kind, id: sp[2], number: it.d.number || it.d.description || '', partner: it.d.partner || it.d.customer || it.d.vendor || it.d.employee || '', date: it.d.date || '', total: it.d.total != null ? it.d.total : it.d.amount, status: it.d.status || it.d.state || '' }); }
        return json(200, { rows: out });
      }
      if (p === '/api/odoo/stockcheck' && m === 'GET') {
        /* stock in ServicePro (main warehouse) against the Odoo WH/Stock file. Read only; nothing is changed. */
        const nk = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(), parts = [], odoo = new Map();
        for (const [pp, it] of items) { if (it.t !== 'row') continue; if (pp.startsWith('parts' + SEP + SEP)) parts.push(Object.assign({ id: pp.split(SEP)[2] }, it.d));
          else if (pp.startsWith('ODOO' + SEP + 'stockRows' + SEP) && /^WH\/Stock$/i.test(it.d.location || '')) { const m1 = /^\[([^\]]+)\]\s*(.*)$/.exec(String(it.d.product || '')), key = m1 ? nk(m1[1]) : nk(it.d.product), e = odoo.get(key) || { sku: m1 ? m1[1] : '', name: m1 ? m1[2] : String(it.d.product || ''), qty: 0 }; e.qty += +it.d.qty || 0; odoo.set(key, e); } }
        const byName = new Map(); for (const [k, e] of odoo) byName.set(nk(e.name), k);
        const diff = [], seen = new Set(); let appQty = 0, odQty = 0, appVal = 0, odVal = 0, noRule = 0, low = 0, lowOld = 0, neg = [];
        for (const pt of parts) { const main = +pt.main || 0, cost = +pt.cost || 0; appQty += main; appVal += main * cost; if (!(+pt.reorder > 0)) noRule++; if (+pt.reorder > 0 && main <= pt.reorder) low++; if (main <= (+pt.reorder || 0)) lowOld++;
          const k = odoo.has(nk(pt.sku)) ? nk(pt.sku) : byName.get(nk(pt.name)); const o = k ? odoo.get(k) : null; if (k) seen.add(k);
          const oq = o ? o.qty : 0; odQty += oq; odVal += oq * cost; if (main < 0) neg.push({ sku: pt.sku, name: pt.name, qty: main });
          if (Math.abs(main - oq) > 0.0005) diff.push({ sku: pt.sku, name: pt.name, app: main, odoo: o ? oq : null, cost }); }
        const onlyOdoo = [...odoo].filter(([k]) => !seen.has(k)).map(([, e]) => ({ sku: e.sku, name: e.name, odoo: e.qty }));
        const r2 = x => Math.round(x * 100) / 100;
        return json(200, { parts: parts.length, odooProducts: odoo.size, appQty: r2(appQty), odooQty: r2(odQty), appValue: r2(appVal), odooValueAtAppCost: r2(odVal), differ: diff.length, notInOdoo: diff.filter(d => d.odoo == null).length, onlyInOdoo: onlyOdoo.length, noReorderRule: noRule, toReorder: low, toReorderBefore: lowOld, negative: neg.length, differences: diff.slice(0, 500), onlyOdoo: onlyOdoo.slice(0, 200), negatives: neg.slice(0, 100) });
      }
      if (p === '/api/odoo/duplicates' && m === 'GET') {
        /* imported payments and expenses that look like the same thing entered twice (read only; nothing is changed) */
        const nk = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(), P = {}, E = {};
        for (const [pp, it] of items) { if (it.t !== 'row') continue; const d = it.d;
          if (pp.startsWith('ODOO' + SEP + 'payments' + SEP)) { if (/cancel|draft/i.test(d.state || '')) continue; const k = [nk(d.partner), d.date, d.amount, nk(d.type)].join('|'); (P[k] = P[k] || []).push({ id: pp.split(SEP)[2], number: d.number, partner: d.partner, date: d.date, amount: d.amount, journal: d.journal, memo: d.memo }); }
          else if (pp.startsWith('ODOO' + SEP + 'expenses' + SEP)) { const k = [nk(d.employee), String(d.date || '').slice(0, 10), d.total, nk(d.description)].join('|'); (E[k] = E[k] || []).push({ id: pp.split(SEP)[2], description: d.description, date: d.date, employee: d.employee, total: d.total, status: d.status }); } }
        const pick = o => Object.values(o).filter(g => g.length > 1).sort((a, b) => b.length - a.length).slice(0, 100);
        return json(200, { payments: pick(P), expenses: pick(E) });
      }
      if (p === '/api/odoo/summary' && m === 'GET') {
        /* per customer / supplier totals of one kind of imported record (read only) */
        const kind = String(url.searchParams.get('kind') || ''), by = String(url.searchParams.get('by') || ''); if (!/^[A-Za-z]+$/.test(kind) || !/^[A-Za-z]+$/.test(by)) return fail(400, 'Bad request');
        const norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(), g = {};
        for (const [pp, it] of items) { if (it.t !== 'row' || !pp.startsWith('ODOO' + SEP + kind + SEP)) continue; const d = it.d, nm = d[by]; if (!nm) continue; if (kind === 'payments' && /cancel|draft/i.test(d.state || '')) continue; const k = norm(nm), e = g[k] || (g[k] = { name: String(nm), n: 0, total: 0, due: 0, amount: 0 });
          const sg = /refund|credit/i.test(d.type || '') ? -1 : 1; e.n++; e.total += sg * (+d.total || 0); e.amount += (+d.amount || 0);
          if (/posted/i.test(d.status || '')) e.due += sg * dueOf(d); }
        for (const k of Object.keys(g)) { g[k].total = Math.round(g[k].total * 100) / 100; g[k].due = Math.round(g[k].due * 100) / 100; g[k].amount = Math.round(g[k].amount * 100) / 100; }
        return json(200, { groups: g });
      }
      if (p === '/api/odoo/numbers' && m === 'GET') { // every document number of one kind, so files can be matched to records by the number in their file name
        const kind = String(url.searchParams.get('kind') || ''); if (!/^[A-Za-z]+$/.test(kind)) return fail(400, 'Bad kind');
        const out = []; for (const [pp, it] of items) { if (it.t !== 'row' || !pp.startsWith('ODOO' + SEP + kind + SEP)) continue; if (it.d && it.d.number) out.push(String(it.d.number)); }
        return json(200, { kind, numbers: out });
      }
      if (p.startsWith('/api/odoo/file/') && m === 'GET') {
        const key = 'odoo-att-' + String(p.slice(15)).replace(/\D/g, ''), meta = [...items.entries()].find(([pp, it]) => it.t === 'row' && pp.startsWith('ODOO' + SEP + 'attachments' + SEP) && it.d.fileKey === key);
        const buf = meta && await DB.getPhoto(key); if (!buf) return fail(404, 'File not found');
        res.writeHead(200, { 'Content-Type': meta[1].d.mime || 'application/octet-stream', 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(meta[1].d.name || 'file'), 'Cache-Control': 'no-store' }); return res.end(buf);
      }
      return fail(404, 'Unknown action');
    } catch (e) {
      if (e.report) return json(e.code || 422, { error: e.message, report: trim(e.report) });
      return fail(e.code && e.code >= 400 && e.code < 600 ? e.code : 400, e.message);
    }
  }
  return { route, recover };
};
