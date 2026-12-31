'use strict';
/*
 * Shared helper for the server tests: runs the real server.js against an in-memory stand-in for MongoDB
 * (kept in a file, so the server can be stopped and started again like a real update).
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

module.exports = function harness(prefix) {
  const ROOT = path.resolve(__dirname, '..', '..');
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), prefix || 'sp-test-'));
  const STUB_DB = path.join(TMP, 'stub-db.json'), HOOK = path.join(TMP, 'hook.js'), DATA = path.join(TMP, 'data');
  fs.writeFileSync(HOOK, `
const Module = require('module'), fs = require('fs');
const orig = Module._load, F = process.env.STUB_DB;
Module._load = function (req, parent, isMain) {
  if (req === './store-mongo') return async function open() {
    let db = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : null;
    const save = () => fs.writeFileSync(F, JSON.stringify(db));
    const ensure = () => { if (!db) db = { rev: 0, items: {}, auth: {}, settings: {}, photos: {} }; };
    return {
      name: 'stub', down: false, flush: async () => {},
      async load() { return db ? { rev: db.rev, items: Object.entries(db.items), replay: [], auth: db.auth, settings: db.settings } : null; },
      refuse: () => '',
      change(c, p, it) { this.item(p, it, c.rev); },
      item(p, it, rev) { ensure(); if (it) db.items[p] = it; else delete db.items[p]; db.rev = Math.max(db.rev, rev || 0); save(); },
      auth(id, a) { ensure(); db.auth[id] = a; save(); }, setting(id, v) { ensure(); db.settings[id] = v; save(); },
      audit(l) { try { fs.appendFileSync(F.replace('stub-db.json', 'audit.jsonl'), JSON.stringify(l) + '\\n'); } catch (e) { /* test only */ } }, track() {}, trimChanges: async () => {}, trackDay: async () => [], auditMonth: async () => [],
      hasPhoto: async () => false, getPhoto: async () => null, putPhoto: async () => {}, close: async () => {}
    };
  };
  return orig.apply(this, arguments);
};`);

  let fails = 0, port = 8300 + Math.floor(Math.random() * 500);
  const ok = (c, m) => { console.log((c ? 'ok     ' : 'FAILED ') + m); if (!c) fails++; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const WEBS = ['a', 'b'].map(n => { const d = path.join(TMP, 'web-' + n); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'index.html'), '<html>ServicePro version ' + n + '</html>'); return d; });

  function start(web, extra) {
    port++;
    const p = spawn(process.execPath, ['--require', HOOK, path.join(ROOT, 'server', 'server.js')], {
      cwd: path.join(ROOT, 'server'),
      env: Object.assign({}, process.env, { PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, WEB_DIR: web, STUB_DB, MONGODB_URL: 'stub://x', ADMIN_PASSWORD: 'Test#Admin2026' }, extra || {})
    });
    let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    const my = port, exited = new Promise(r => p.on('exit', code => r(code)));
    return { p, my, exited, get out() { return out; } };
  }
  async function api(s, pth, body, token) {
    const r = await fetch('http://127.0.0.1:' + s.my + pth, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined });
    return r.json();
  }
  async function ready(s) { for (let i = 0; i < 60; i++) { try { return await api(s, '/api/health'); } catch (e) { await sleep(150); } } throw new Error('server did not start\n' + s.out); }
  async function stop(s) { s.p.kill('SIGTERM'); await Promise.race([s.exited, sleep(4000)]); }
  function finish() {
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
    process.exit(fails ? 1 : 0);
  }
  return { ROOT, TMP, DATA, STUB_DB, WEBS, start, api, ready, stop, ok, sleep, finish };
};
