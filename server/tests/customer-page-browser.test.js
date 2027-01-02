'use strict';
/* New customer and Profile open on their own page (title, Back, Save), and return to the list.
   node server/tests/customer-page-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-cp-'); const { TMP, ROOT, start, ready, ok, finish } = H;
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { DEMO_USERS: '1' }); await ready(s);
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  const n0 = await T("customers.length");
  await T("state.view='office';state.page='customers';state.cuf=null;state.cbr=null;render();0"); await pg.waitForTimeout(300);
  await pg.click('[data-act=custNewPlain]'); await pg.waitForTimeout(250);
  const txt = await pg.innerText('main');
  ok(/New customer/.test(txt) && (await pg.$('#custcard')) !== null && (await pg.$('[data-act=custClose]')) !== null, 'New opens the customer page with a Back button');
  ok((await pg.$('[data-act=custNewPlain]')) === null && (await pg.$$('table.tbl')).length === 0, 'the customer list is not shown under the form');
  await pg.fill('#cu-name', 'Page Test Customer'); await pg.fill('#cu-phone', '0500000001'); await pg.click('#custcard button[type=submit]'); await pg.waitForTimeout(300);
  ok(await T("customers.length") === n0 + 1 && (await pg.$('#custcard')) === null && (await pg.$('[data-act=custNewPlain]')) !== null, 'saving adds exactly one customer and returns to the list');
  const id = await T("customers.find(function(c){return c.name==='Page Test Customer'}).id");
  await T("A.custOpen({dataset:{id:'" + id + "'}});0"); await pg.waitForTimeout(250);
  ok((await pg.$('#custcard')) !== null && (await pg.$('[data-act=custNewPlain]')) === null && await pg.inputValue('#cu-name') === 'Page Test Customer', 'Profile opens the same page with the saved data');
  await pg.click('[data-act=custClose]'); await pg.waitForTimeout(250);
  ok((await pg.$('#custcard')) === null && (await pg.$('[data-act=custNewPlain]')) !== null && await T("customers.length") === n0 + 1, 'Back returns to the list without changing anything');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
