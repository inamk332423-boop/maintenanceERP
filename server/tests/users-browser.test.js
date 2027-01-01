'use strict';
/*
 * Users in the real app: bulk creation from a CSV file, the first sign-in that forces an own password, the user list search and pages,
 * and choosing any employee for a technician login.
 *   node server/tests/users-browser.test.js
 * Test server with made-up data (never live). Uses a TEST COPY of index.html with a one-line hook.
 */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-ubr-');
const { TMP, ROOT, start, api, ready, stop, ok, sleep, finish } = H;
const { chromium } = require('playwright');

(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const url = 'http://127.0.0.1:' + s.my + '/';
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 1300, height: 850 } }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const T = c => p.evaluate(c => window.__t(c), c);
  await p.goto(url); await p.waitForSelector('input[type=password]'); let ins = await p.$$('input'); await ins[0].fill('admin'); await ins[1].fill('Test#Admin2026'); await p.keyboard.press('Enter');
  await p.waitForSelector('[data-p="home"]', { timeout: 20000 }); await sleep(1200);

  /* employees: one is a driver with no technician profile yet */
  await T("['t2','t3','t4'].forEach(function(id,i){techs.push({id:id,badge:'TB-'+(1042+i),name:'Spare '+id,ar:'Spare',area:'',ini:'S',x:100,y:100,kind:'tech'});att[id]={sessions:[],hist:[]}});0");
  await T("emps.push({id:'E-700',name:'Hamad Driver',title:'Driver',dept:'ops',active:true},{id:'E-701',name:'Laila New',title:'Coordinator',dept:'office',active:true},{id:'E-702',name:'Fahad Tech',title:'Technician',dept:'tech',active:true});0");
  await sleep(1500);

  /* 1. the file: one good technician row, one good office row, a duplicate name, an unknown employee, an existing username */
  const csv = 'Name,Username,Role,Employee code\nHamad Driver,hamad.d,technician,E-700\nLaila New,laila.n,limited,E-701\nDup,HAMAD.D,limited,E-701\nGhost,ghost,limited,E-999\nAdmin Again,admin,limited,E-702\n';
  await T("state.page='users';render();0"); await p.click('[data-act=ubOpen]'); await sleep(300);
  await p.setInputFiles('#ub-in', { name: 'users.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await sleep(800);
  const chk = await T("JSON.stringify({ok:state.ub.chk.ok.length,err:state.ub.chk.err.map(function(x){return x.row+':'+x.msg})})"); const c = JSON.parse(chk);
  ok(c.ok === 2 && c.err.length === 3, 'the check finds 2 good rows and 3 problems (' + chk + ')');
  ok(/twice/.test(c.err[0]) && /not found/.test(c.err[1]) && /already taken/.test(c.err[2]), 'the error report says why each row is refused');
  await p.click('[data-act=ubGo]'); for (let k = 0; k < 40 && !(await T("!!(state.ub&&state.ub.done)")); k++) await sleep(300); await sleep(800);
  ok(await T("state.ub.created") === 2, 'two accounts were created');
  ok(await T("USERS.some(function(u){return u.username==='hamad.d'&&u.mustChange})"), 'the new accounts are on the screen waiting for their first sign-in');
  ok((await T("(emps.find(function(e){return e.id==='E-700'})||{}).tech||''")) !== '', 'the driver got a technician profile');
  await p.click('[data-act=ubClose]');

  /* 2. first sign-in in a fresh browser: the employee code, then a forced own password */
  const ctx2 = await br.newContext({ viewport: { width: 420, height: 800 } }), q = await ctx2.newPage(); q.on('pageerror', e => errs.push('Q: ' + e.message));
  await q.goto(url); await q.waitForSelector('input[type=password]'); ins = await q.$$('input'); await ins[0].fill('laila.n'); await ins[1].fill('E-701'); await q.keyboard.press('Enter');
  await q.waitForSelector('#lg-n1', { timeout: 10000 });
  ok(true, 'the first sign-in with the employee code asks for a new password');
  await q.fill('#lg-n1', 'short'); await q.fill('#lg-n2', 'short'); await q.keyboard.press('Enter'); await sleep(400);
  ok((await q.innerText('body')).includes('At least 8 characters'), 'a weak password is refused on the screen');
  await q.fill('#lg-n1', 'Laila#Own2026'); await q.fill('#lg-n2', 'Laila#Own2026'); await q.keyboard.press('Enter');
  await q.waitForSelector('[data-p="home"]', { timeout: 20000 }); ok(true, 'after choosing the password the person is signed in');
  const bad = await api(s, '/api/login', { username: 'laila.n', password: 'E-701' }); ok(!bad.token, 'the employee code no longer signs in');

  /* 3. the driver can be picked for a technician login before any profile exists; search and pages */
  await T("state.page='users';state.ufl='';state.uq='';render();0"); await p.click('[data-act=ufNew]'); await sleep(300);
  const opts = await p.evaluate(() => [...document.querySelectorAll('#uf-tech option')].map(o => o.textContent));
  ok(opts.some(o => /Fahad Tech/.test(o)) && opts.some(o => /Laila New/.test(o)), 'every employee is in the technician choice, not only ones with a profile');
  await T("state.uf=null;for(var i=0;i<230;i++)USERS.push({id:'ux'+i,name:'Person '+i,username:'person'+i,role:'limited',perms:[],active:true,emp:'Z-'+i});state.upg=0;render();0"); await sleep(300);
  ok(await p.evaluate(() => document.querySelectorAll('main tbody tr').length) === 50, 'the users list shows 50 per page');
  await p.fill('#u-q', 'Z-229'); await sleep(300); ok(await p.evaluate(() => document.querySelectorAll('main tbody tr').length) === 1, 'search by employee code finds one user');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await br.close(); await stop(s); finish();
})().catch(e => { console.error(e); process.exit(1); });
