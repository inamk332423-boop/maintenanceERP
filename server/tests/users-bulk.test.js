'use strict';
/*
 * Many user accounts: bulk creation, first sign-in password, and the test that nothing caps the number of accounts.
 *   node server/tests/users-bulk.test.js
 * Test server, made-up data. Checks: rows are validated (duplicates in the file and against existing users, roles, empty fields),
 * nothing existing is touched, each new account signs in with its employee code only once before a new password is forced,
 * a technician cannot use the bulk tool, and 12,000 accounts can be made with a fast sign-in afterwards.
 */
const H = require('./harness')('sp-ub-');
const { WEBS, start, api, ready, stop, ok } = H;

(async () => {
  const s = start(WEBS[0], { DEMO_USERS: '1' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const login = (u, p) => api(s, '/api/login', { username: u, password: p });
  const bulk = (rows, t, dry) => api(s, '/api/users/bulk', { rows, dry }, t || tk);

  const before = await api(s, '/api/state', null, tk);
  const usersBefore = ((before.docs.USERS && before.docs.USERS.rows[''])||[]).length;

  /* 1. validation */
  const r = await bulk([
    { row: 2, name: 'Sara A', username: 'sara.a', role: 'limited', emp: 'E-100', perms: ['customers'] },
    { row: 3, name: 'Omar B', username: 'omar.b', role: 'technician', emp: 'E-101', techId: 't9' },
    { row: 4, name: 'Dup', username: 'SARA.A', role: 'limited', emp: 'E-102' },
    { row: 5, name: 'Taken', username: 'admin', role: 'limited', emp: 'E-103' },
    { row: 6, name: '', username: 'noname', role: 'limited', emp: 'E-104' },
    { row: 7, name: 'Bad role', username: 'badrole', role: 'boss', emp: 'E-105' },
    { row: 8, name: 'No code', username: 'nocode', role: 'limited', emp: '' },
    { row: 9, name: 'No tech', username: 'notech', role: 'technician', emp: 'E-106' },
    { row: 10, name: 'Short', username: 'ab', role: 'limited', emp: 'E-107' },
    { row: 11, name: 'Same tech', username: 'omar.c', role: 'technician', emp: 'E-108', techId: 't9' }
  ]);
  ok(r.created === 2 && r.errors.length === 8, 'two good rows created, eight refused (' + r.created + ' / ' + r.errors.length + ')');
  const msgs = Object.fromEntries(r.errors.map(e => [e.row, e.msg]));
  ok(/twice/.test(msgs[4]) && /taken/.test(msgs[5]) && /Name/.test(msgs[6]) && /Role/.test(msgs[7]) && /Employee code/.test(msgs[8]) && /technician profile/.test(msgs[9]) && /3 to 30/.test(msgs[10]) && /already has/.test(msgs[11]), 'each refusal says why');

  /* 2. a dry run creates nothing */
  const dry = await bulk([{ row: 1, name: 'Dry', username: 'dry.run', role: 'limited', emp: 'E-1' }], tk, true);
  ok(dry.dry && dry.valid === 1, 'a dry run only checks');
  const none = await login('dry.run', 'E-1').catch(e => e); ok(none.error || none.status === 401 || !none.token, 'the dry run made no account');

  /* 3. first sign-in: the employee code works once, then a new password is forced */
  const f = await login('sara.a', 'E-100'); ok(f.token && f.user.mustChange === true, 'the employee code signs in the first time and the account is marked to change its password');
  const blocked = await api(s, '/api/state', null, f.token).catch(e => e); ok(blocked && blocked.error && /password first/i.test(blocked.error), 'until the password is changed nothing else can be opened');
  const weak = await api(s, '/api/password', { current: 'E-100', password: 'short' }, f.token).catch(e => e); ok(weak && weak.error, 'a weak new password is refused');
  const chg = await api(s, '/api/password', { current: 'E-100', password: 'Mine#Pass2026' }, f.token); ok(chg.ok && chg.token, 'the person sets their own password');
  const bad = await login('sara.a', 'E-100').catch(e => e); ok(!bad.token, 'the employee code no longer works');
  const good = await login('sara.a', 'Mine#Pass2026'); ok(good.token && !good.user.mustChange, 'the new password works and nothing is pending');
  const okState = await api(s, '/api/state', null, good.token).catch(e => e); ok(okState && !okState.error, 'the account opens normally after the change');

  /* 4. existing accounts untouched */
  const adm = await login('admin', 'Test#Admin2026'); ok(adm.token, 'the existing admin still signs in with its own password');
  const after = await api(s, '/api/state', null, tk);
  const usersAfter = ((after.docs.USERS && after.docs.USERS.rows[''])||[]).length;
  ok(usersAfter === usersBefore + 2, 'the user count grew by exactly the two created (' + usersBefore + ' to ' + usersAfter + ')');

  /* 5. running the same file again creates nothing new */
  const again = await bulk([{ row: 2, name: 'Sara A', username: 'sara.a', role: 'limited', emp: 'E-100' }]);
  ok(again.created === 0 && again.errors.length === 1, 'running the same row again creates no duplicate');

  /* 6. only an admin can use it */
  const tech = await login('ahmed', 'Tech@123'); const t2 = await bulk([{ row: 1, name: 'X', username: 'xx.yy', role: 'limited', emp: 'E-1' }], tech.token).catch(e => e); ok(t2 && t2.error, 'a technician cannot create accounts');

  /* 7. no limit: 12,000 accounts in batches, then sign-in is still quick and the list still loads */
  const t0 = Date.now(); let made = 0;
  for (let b = 0; b < 3; b++) { const rows = Array.from({ length: 4000 }, (_, i) => { const n = b * 4000 + i; return { row: n + 1, name: 'Bulk ' + n, username: 'bulk' + n, role: 'limited', emp: 'B-' + n }; }); const x = await bulk(rows.slice(0, 2000)); made += x.created; const y = await bulk(rows.slice(2000)); made += y.created; }
  ok(made === 12000, '12,000 accounts created with no limit (' + made + ', ' + Math.round((Date.now() - t0) / 1000) + ' s)');
  const t1 = Date.now(); const l = await login('bulk11999', 'B-11999'); const ms = Date.now() - t1; ok(l.token && ms < 1500, 'an account at the end of 12,000 signs in quickly (' + ms + ' ms)');
  const big = await api(s, '/api/state', null, tk); ok(big.docs.USERS.rows[''].length >= usersAfter + 12000, 'the admin list holds them all');

  await stop(s); H.finish();
})().catch(e => { console.error(e); process.exit(1); });
