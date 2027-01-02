'use strict';
/* Add a station from the New job screen: Station name, Station number, City, Location (Google Maps link), Contact person, Contact person's phone.
   node server/tests/job-branch-add-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-jb-'); const { TMP, ROOT, start, ready, ok, finish } = H;
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  const cid = await T("customers[0].id"), n0 = await T("(customers[0].branches||[]).length");
  await T("state.view='office';state.page='newjob';state.wiz=wizNew(2,'" + cid + "','pick');render();0"); await pg.waitForTimeout(300);
  await pg.click('[data-act=wbNew]'); await pg.waitForTimeout(250);
  const txt = await pg.innerText('main');
  ok(/Station name/.test(txt) && /Station number/.test(txt) && /City/.test(txt) && /Location \(Google Maps link\)/.test(txt) && /Contact person/.test(txt) && /Contact person's phone/.test(txt), 'the quick form has the six fields');
  ok(!/Address/.test(await pg.innerText('.card.flat')), 'the Address box is gone');
  await pg.fill('#wb-name', 'Jeddah, Job Station'); await pg.fill('#wb-num', 'S-55'); await pg.fill('#wb-city', 'Jeddah'); await pg.fill('#wb-map', 'https://www.google.com/maps/@21.5433,39.1728,17z');
  await pg.fill('#wb-contact', 'Sami'); await pg.fill('#wb-phone', '+966 50 000 5555'); await pg.click('[data-act=wbSave]'); await pg.waitForTimeout(300);
  const b = JSON.parse(await T("JSON.stringify(customers[0].branches.slice(-1)[0])"));
  ok(b.name === 'Jeddah, Job Station' && b.num === 'S-55' && b.city === 'Jeddah' && b.contact === 'Sami' && b.phone === '+966 50 000 5555', 'the station saves with number, contact and phone');
  ok(Math.abs(parseFloat(b.lat) - 21.5433) < 1e-6 && Math.abs(parseFloat(b.lng) - 39.1728) < 1e-6, 'the position is read from the Google Maps link');
  ok(await T("customers[0].branches.length") === n0 + 1 && await T("state.wiz.branchId") === b.id, 'exactly one station was added and it is selected for the job');
  await T("A.wbNew();0"); ok(await T("!!state.wiz.nb") === true, 'Add branch opens the box');
  await T("C.wizbr({value:'" + b.id + "'});0"); ok(await T("state.wiz.nb") === null, 'picking an existing branch closes the Add branch box');
  ok(await T("brShow({id:'BR-001',num:'1004',name:'x'})") === 'BE-1004' && await T("brShow({id:'BR-002',num:'PF-1',name:'x'})") === 'PF-1' && await T("brShow({id:'BR-003',num:'',name:'x'})") === 'BR-003', 'codes show as BE-number, PF-number, or the old code when there is no number');
  ok(await T("brLabel({id:'BR-001',num:'1004',name:'Macrona'})") === 'BE-1004 \u00b7 Macrona', 'the branch picker label uses the BE code');
  await T("state.wiz.branchId='';C.wizbr({value:'be-1004'});0");
  await T("customers[0].branches.push({id:'BR-900',name:'Macrona Test',num:'1004',city:'Jeddah',region:'',address:'',contact:'',phone:'',lat:'',lng:'',mapUrl:''},{id:'BR-901',name:'Other',num:'21004',city:'Riyadh',region:'',address:'',contact:'',phone:'',lat:'',lng:'',mapUrl:''});state.wiz.branchId='';state.wiz.brq='';state.wiz.brErr='';render();0");
  for (const v of ['be 1004', 'BE-1004', '1004', 'be1004', 'macrona']) { await T("state.wiz.branchId='';C.wizbr({value:'" + v + "'});0"); ok(await T("state.wiz.branchId") === 'BR-900', 'typing "' + v + '" selects the station'); }
  ok(await T("!document.querySelector('#wz-brsel')&&document.querySelectorAll('#wz-branch').length===1"), 'there is one Branch field, not two');
  await T("state.wiz.branchId='';state.wiz.brq='';render();0"); await pg.click('#wz-branch'); await pg.waitForTimeout(200);
  ok(await T("document.querySelectorAll('#wz-brpanel button').length") >= 3, 'clicking the field shows the customer branches as a list');
  await pg.fill('#wz-branch', '1004'); await pg.waitForTimeout(150);
  ok(await T("document.querySelectorAll('#wz-brpanel button').length") === 2 && /BE-1004/.test(await pg.innerText('#wz-brpanel')), 'typing part of a code narrows the list (1004 also matches 21004)');
  await pg.fill('#wz-branch', 'be 1004'); await pg.waitForTimeout(1100); ok(await T("state.wiz.branchId") === 'BR-900', 'typing a full code selects the station on its own');
  await T("state.wiz.branchId='';state.wiz.brq='';render();0"); await pg.click('#wz-branch'); await pg.waitForTimeout(150); await pg.click('#wz-brpanel button[data-id=BR-901]'); await pg.waitForTimeout(200);
  ok(await T("state.wiz.branchId") === 'BR-901', 'clicking a branch in the list selects it');
  await T("state.wiz.branchId='';state.wiz.brq='';render();0"); ok(!/Select the branch/.test(await pg.innerText('main')) && /optional/.test(await pg.innerText('main')), 'choosing a branch is optional');
  await T("customers.push({id:'C-TWIN',name:customers[0].name+' 2',contact:'-',phone:'-',branches:[{id:'BR-T1',name:'Twin',num:'7',city:'X',region:'',address:'',contact:'',phone:'',lat:'',lng:'',mapUrl:''}]});state.wiz.branchId='';render();0");
  await pg.fill('#wz-branch', 'zzzz'); await pg.waitForTimeout(200);
  ok(/has \d+ stations/.test(await pg.innerText('#wz-brpanel')) && /C-TWIN/.test(await pg.innerText('#wz-brpanel')), 'when nothing matches, the list says how many stations this customer has and where similar-name stations are');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
