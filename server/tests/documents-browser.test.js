'use strict';
/*
 * Real-browser version of the Documents test: two separate browsers sign in to a test server (made-up data, never live) and each
 * uploads a batch of files through the real Documents page at the same time. Needs Playwright.
 *   node server/tests/documents-browser.test.js        (DOC_TEST_FILES = files per browser, default 500)
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const H = require('./harness')('sp-docsb-');
const { TMP, DATA, ROOT, start, api, ready, stop, ok, sleep } = H;
const { chromium } = require('playwright');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const N = +process.env.DOC_TEST_FILES || 500;

(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web); fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(web, 'index.html'));
  const s = start(web, {}); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token, url = 'http://127.0.0.1:' + s.my + '/';
  const br = await chromium.launch(), errs = [];
  const open = async (who) => {
    const ctx = await br.newContext({ viewport: { width: 1300, height: 800 } }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(who + ': ' + e.message));
    await p.goto(url); await p.waitForSelector('input[type=password]'); const ins = await p.$$('input'); await ins[0].fill('admin'); await ins[1].fill('Test#Admin2026'); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-p="home"]', { timeout: 20000 }); await p.locator('[data-p="home"]').first().click(); await p.locator('.apptile', { hasText: 'Documents' }).first().click(); await p.waitForSelector('#dc-f', { state: 'attached' });
    return p;
  };
  const pa = await open('A'), pb = await open('B');
  const mk = (who) => Array.from({ length: N }, (_, i) => ({ name: who + '-' + i + '.pdf', mimeType: 'application/pdf', buffer: Buffer.from(who + ' file ' + i + ' ' + crypto.randomBytes(8).toString('hex') + ' ' + 'y'.repeat(300 + (i % 70))) }));
  const fa = mk('A'), fb = mk('B'), want = new Map([...fa, ...fb].map(f => [f.name, sha(f.buffer)]));
  await Promise.all([pa.setInputFiles('#dc-f', fa), pb.setInputFiles('#dc-f', fb)]);
  const rowsOf = async () => { const st = await api(s, '/api/state', null, tk); return (((st.docs.MX || { rows: {} }).rows.docs) || []).map(r => Object.assign({ id: r.id }, r.d)); };
  let rows = [];
  for (let i = 0; i < 240; i++) { await sleep(1000); rows = await rowsOf(); if (rows.length >= 2 * N && i > 5) break; }
  await sleep(3000); rows = await rowsOf();
  const disk = fs.readdirSync(path.join(DATA, 'files')).filter(f => /^[a-f0-9]{24}$/.test(f));
  ok(disk.length === 2 * N, (2 * N) + ' files are on the server disk (' + disk.length + ')');
  ok(rows.length === 2 * N, 'all ' + (2 * N) + ' document records are on the server (' + rows.length + ')');
  ok(new Set(rows.map(r => r.id)).size === rows.length && new Set(rows.map(r => r.fid)).size === rows.length, 'record ids and file ids are all unique');
  let bad = 0, miss = 0; const seen = new Set();
  for (const r of rows) { const f = path.join(DATA, 'files', r.fid || 'x'); if (!r.fid || !fs.existsSync(f)) { miss++; continue; } seen.add(r.name); if (sha(fs.readFileSync(f)) !== want.get(r.name)) bad++; }
  ok(miss === 0 && bad === 0 && seen.size === 2 * N, 'every record opens its own file and every checksum matches (missing ' + miss + ', wrong ' + bad + ', distinct names ' + seen.size + ')');
  const au = await api(s, '/api/files/audit', null, tk); ok(au.orphans === 0 && au.missing === 0, 'audit: no orphan files and no missing files');
  ok(errs.length === 0, 'no page errors in either browser' + (errs.length ? ': ' + errs[0] : ''));
  await br.close(); await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
