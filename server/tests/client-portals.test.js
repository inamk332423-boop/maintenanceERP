'use strict';
/* Client portals: add many clients, each with its own address and key; nothing existing changes.
   node server/tests/client-portals.test.js */
const H = require('./harness')('sp-cp-'); const { TMP, start, ready, ok, finish, stop } = H;
(async () => {
  const web = H.WEBS ? H.WEBS[0] : require('path').join(TMP, 'web-a');
  const s = start(web); await ready(s);
  const base = 'http://127.0.0.1:' + s.my;
  const call = async (m, p, body, token, hdr) => { const r = await fetch(base + p, { method: m, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}, hdr || {}), body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (e) {} return { st: r.status, j }; };
  const lg = await call('POST', '/api/login', { username: 'admin', password: 'Test#Admin2026' }); const tok = lg.j.token;
  ok(!!tok, 'admin signs in');
  const before = (await call('GET', '/api/connectors', null, tok)).j.portals;
  const names0 = before.map(p => p.name).sort().join(',');
  ok(before.length >= 2, 'the two existing clients are listed (' + names0 + ')');
  const oldKeys = {}; before.forEach(p => oldKeys[p.id] = p.key);
  // add three clients
  const a = await call('POST', '/api/connectors', { name: 'Acme Hotels', customer: 'Acme Hotels Ltd', jobType: 'PM', portalUrl: 'https://portal.acme.example/app' }, tok);
  const b = await call('POST', '/api/connectors', { name: 'Beta Mall' }, tok);
  const c = await call('POST', '/api/connectors', { name: 'Gamma Tower' }, tok);
  ok(a.st === 200 && b.st === 200 && c.st === 200 && a.j.id === 'acme-hotels', 'three clients are added');
  const after = (await call('GET', '/api/connectors', null, tok)).j.portals;
  ok(after.length === before.length + 3, 'the list grew by three');
  ok(before.every(p => { const n = after.find(x => x.id === p.id); return n && n.key === oldKeys[p.id] && n.name === p.name; }), 'the existing clients keep their id, name and key');
  ok(new Set(after.map(p => p.key)).size === after.length, 'every client has its own key');
  const ac = after.find(p => p.id === 'acme-hotels');
  ok(ac.customer === 'Acme Hotels Ltd' && ac.jobType === 'PM' && ac.loginUrl === 'https://portal.acme.example', 'customer, job type and portal address are saved');
  const dup = await call('POST', '/api/connectors', { name: 'acme hotels' }, tok);
  ok(dup.st === 409, 'a client with the same name is refused');
  ok((await call('POST', '/api/connectors', { name: 'x' }, tok)).st === 400, 'a too short name is refused');
  ok((await call('POST', '/api/connectors', { name: 'Bad Url', portalUrl: 'ftp://x' }, tok)).st === 400, 'a portal address that is not https is refused');
  ok((await call('POST', '/api/connectors', { name: 'No Sign In' })).st === 401, 'adding a client needs a sign-in');
  // requests
  const req = { reference: 'AC-100', title: 'Chiller not cooling', description: 'Level 3', site: 'Tower A' };
  const r1 = await call('POST', '/api/inbound/acme-hotels', req, null, { 'X-Portal-Key': ac.key });
  ok(r1.st === 200 && r1.j.created.length === 1, 'a request sent with the key becomes a job sheet');
  const r2 = await call('POST', '/api/inbound/acme-hotels', req, null, { 'X-Portal-Key': ac.key });
  ok(r2.st === 200 && r2.j.created.length === 0 && r2.j.skipped === 1, 'the same request sent again is skipped, no duplicate');
  const r3 = await call('POST', '/api/inbound/beta-mall', req, null, { 'X-Portal-Key': ac.key });
  ok(r3.st === 401, "one client's key does not work for another client");
  const bm = after.find(p => p.id === 'beta-mall');
  const r4 = await call('POST', '/api/inbound/beta-mall', req, null, { 'X-Portal-Key': bm.key });
  ok(r4.st === 200 && r4.j.created.length === 1, 'the same reference from another client is its own request');
  // pause, resume, new key
  ok((await call('POST', '/api/connectors/acme-hotels/settings', { enabled: false }, tok)).st === 200, 'a client can be paused');
  ok((await call('POST', '/api/inbound/acme-hotels', { reference: 'AC-101', title: 'x' }, null, { 'X-Portal-Key': ac.key })).st === 404, 'a paused client receives nothing');
  await call('POST', '/api/connectors/acme-hotels/settings', { enabled: true }, tok);
  await call('POST', '/api/connectors/acme-hotels/settings', { rotateKey: true, name: 'Acme Hotels Group' }, tok);
  const ac2 = (await call('GET', '/api/connectors', null, tok)).j.portals.find(p => p.id === 'acme-hotels');
  ok(ac2.key !== ac.key && ac2.name === 'Acme Hotels Group' && ac2.id === 'acme-hotels', 'a new key and a new name keep the same address');
  ok((await call('POST', '/api/inbound/acme-hotels', { reference: 'AC-102', title: 'y' }, null, { 'X-Portal-Key': ac.key })).st === 401, 'the old key stops working');
  ok((await call('POST', '/api/inbound/acme-hotels', { reference: 'AC-102', title: 'y' }, null, { 'X-Portal-Key': ac2.key })).st === 200, 'the new key works');
  // still there after a restart
  await stop(s);
  const s2 = start(web); await ready(s2);
  const lg2 = await fetch('http://127.0.0.1:' + s2.my + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'Test#Admin2026' }) }).then(r => r.json());
  const list2 = (await fetch('http://127.0.0.1:' + s2.my + '/api/connectors', { headers: { Authorization: 'Bearer ' + lg2.token } }).then(r => r.json())).portals;
  ok(list2.length === after.length && list2.find(p => p.id === 'acme-hotels').key === ac2.key, 'all clients and keys are still there after a restart');
  await stop(s2);
  finish();
})().catch(e => { console.error(e); process.exit(1); });
