'use strict';
/* Drafts: what is typed in a new quotation / customer / station is kept, can be reopened, and is closed when the record is saved.
   node server/tests/drafts-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-dr-'); const { TMP, ROOT, start, ready, ok, finish } = H;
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
  const open = () => T("JSON.stringify(DRAFTS.filter(function(d){return d.state==='open'}).map(function(d){return [d.kind,d.label]}))").then(JSON.parse);
  // quotation
  await T("state.view='office';state.page='quotes';A.qNew();0"); await pg.waitForTimeout(300);
  await T("drTick();0"); ok((await open()).length === 0, 'an untouched new form creates no draft');
  await T("state.qf.cust='DRAFT CUSTOMER LTD';state.qf.subject='Half written';0"); await T("drTick();0");
  let o = await open(); ok(o.length === 1 && o[0][0] === 'quote' && /DRAFT CUSTOMER/.test(o[0][1]), 'typing in a new quotation saves a draft');
  ok(/Draft saved/.test(await pg.innerText('#drchip')) && /Drafts \(1\)/.test(await pg.innerText('#drchip')), 'the Draft saved note and the Drafts (1) button are shown');
  await T("state.qf.subject='Half written, more';0"); await T("drTick();0"); ok((await open()).length === 1, 'further typing updates the same draft');
  // leave the form, come back from the list
  await T("state.qf=null;render();0"); await T("drTick();0"); ok((await open()).length === 1, 'leaving the form keeps the draft');
  await pg.click('[data-act=drList]'); await pg.waitForTimeout(200);
  ok(/DRAFT CUSTOMER LTD/.test(await pg.innerText('.mbcard')), 'the Drafts list shows it');
  await pg.click('[data-act=drGo]'); await pg.waitForTimeout(300);
  ok(await T("state.qf&&state.qf.cust") === 'DRAFT CUSTOMER LTD' && await T("state.qf.subject") === 'Half written, more', 'Continue reopens the form with everything typed');
  // a customer draft is closed once the customer is really saved
  await T("A.custNewPlain();drTick();0"); await T("state.cuf.name='Drafted Customer Co';0"); await T("drTick();0");
  ok((await open()).some(d => d[0] === 'customer'), 'a new customer is saved as a draft');
  await T("customers.push({id:'C-DR1',name:'Drafted Customer Co',contact:'-',phone:'-',branches:[]});state.cuf=null;render();0"); await T("drTick();0");
  ok(!(await open()).some(d => d[0] === 'customer'), 'the customer draft is closed when the customer is saved');
  // station draft
  const cid = await T("customers[0].id"); await T("state.page='customers';state.cuf=null;state.cbr='" + cid + "';A.bfNew();drTick();0"); await T("state.bf.name='Half station';0"); await T("drTick();0");
  ok((await open()).some(d => d[0] === 'branch' && /Half station/.test(d[1])), 'a new station is saved as a draft');
  // discard keeps the record but hides it
  const id = await T("DRAFTS.filter(function(d){return d.kind==='branch'})[0].id"); await T("A.drDrop({dataset:{id:'" + id + "'}});0");
  ok(!(await open()).some(d => d[0] === 'branch') && await T("DRAFTS.some(function(d){return d.id==='" + id + "'&&d.state==='discarded'})"), 'Discard hides the draft but does not delete it');
  const c2 = await T("customers[0].id"); await T("state.page='newjob';state.wiz=wizNew(2,'" + c2 + "','pick');drTick();0"); await T("state.wiz.brq='typed station';0"); await T("drTick();0");
  ok((await open()).some(d => d[0] === 'job'), 'a new job is saved as a draft');
  const jid = await T("DRAFTS.filter(function(d){return d.kind==='job'})[0].id"); await T("state.wiz=null;drTick();A.drGo({dataset:{id:'" + jid + "'}});0");
  ok(await T("state.wiz&&state.wiz.step") === 2 && await T("state.wiz.brq") === 'typed station' && await T("state.wiz.custId") === c2, 'Continue reopens the job at the same step with the same customer');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
