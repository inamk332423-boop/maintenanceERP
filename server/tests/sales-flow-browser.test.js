'use strict';
/* Sales documents: status bar, section and note lines, price rules, invoice from a confirmed order, smart buttons.
   node server/tests/sales-flow-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-sf-'); const { TMP, ROOT, start, ready, ok, finish } = H;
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
  // price rules by quantity
  await T("var p=parts[0];p.rules=[{name:'Wholesale',minQty:10,price:50},{name:'Bulk',minQty:50,price:40}];p.price=60;p.invPol='ordered';0");
  ok(await T("pdUnitPrice(parts[0],1)") === 60 && await T("pdUnitPrice(parts[0],10)") === 50 && await T("pdUnitPrice(parts[0],60)") === 40, 'price rules pick the right price by quantity');
  // open the new quotation form, add a section and a note
  await T("state.view='office';state.page='quotes';state.qf=qtNew();state.qf.cust=customers[0].name;state.qf.noVisit=true;state.qf.subject='Phase B test';render();0"); await pg.waitForTimeout(300);
  await pg.click('[data-act=qAddSec][data-k=sec]'); await pg.click('[data-act=qAddSec][data-k=note]'); await pg.waitForTimeout(150);
  ok((await pg.$$('input[data-inp=qfl][data-f=d]')).length === 3, 'section and note rows are added to the quotation form');
  await T("var f=state.qf;f.lines[0].d=parts[0].name;f.lines[0].q='12';f.lines[0].p='';f.lines[0].auto=parts[0].sku;plRePrice(f.lines[0],'qfl',0);f.lines[1].d='Materials';f.lines[2].d='Prices exclude civil work';render();0");
  ok(await T("state.qf.lines[0].p") === '50', 'changing the quantity re-prices the line from the price rules');
  await T("qtLines(state.qf).length") ;
  await T("A.qSave();0"); await pg.waitForTimeout(300);
  const q = JSON.parse(await T("JSON.stringify(QT.list[QT.list.length-1])"));
  ok(q.lines.length === 3 && q.lines[1].kind === 'sec' && q.lines[2].kind === 'note', 'section and note lines are saved with the quotation');
  ok(await T("qtTot(QT.list[QT.list.length-1]).sub") === 600, 'sections and notes do not change the total (12 x 50 = 600)');
  ok(/Quotation/.test(await pg.textContent('.wfbar')) && (await pg.$$('.wfs.on')).length === 1, 'the quotation shows a status bar with one current step');
  // move it to a sales order
  await T("var q=QT.list[QT.list.length-1];q.status='accepted';0");
  await T("A.qOrder({dataset:{id:QT.list[QT.list.length-1].id}});0"); await pg.waitForTimeout(250);
  const so = JSON.parse(await T("JSON.stringify(SO.list[SO.list.length-1])"));
  ok(so.lines.length === 3 && so.lines[1].kind === 'sec', 'the sales order keeps the section and note lines');
  await T("A.soConfirm({dataset:{id:SO.list[SO.list.length-1].id}});state.page='salesorders';state.soView=SO.list[SO.list.length-1].id;render();0"); await pg.waitForTimeout(250);
  ok(await pg.$('[data-act=soInvoice]') !== null, 'Create invoice is offered on a confirmed order when items are invoiced on ordered quantities');
  // delivered-quantity policy blocks invoicing before completion
  await T("parts[0].invPol='delivered';0");
  ok(await T("soPolicyOk(SO.list[SO.list.length-1])") === false, 'delivered-quantity items block invoicing until the order is completed');
  await T("parts[0].invPol='ordered';0");
  const nInv = await T("invoices.length");
  await T("A.soInvoice({dataset:{id:SO.list[SO.list.length-1].id}});0"); await pg.waitForTimeout(300);
  const iv = JSON.parse(await T("JSON.stringify(invoices[0])"));
  ok(await T("invoices.length") === nInv + 1 && iv.status === 'draft' && iv.lines.length === 1 && iv.lines[0].q === 12, 'the invoice is a draft with only the real line (no section or note)');
  ok(await T("SO.list[SO.list.length-1].inv") === iv.id && await T("SO.list[SO.list.length-1].status") === 'invoiced', 'the order records its invoice');
  await T("state.page='salesorders';state.soView=SO.list[SO.list.length-1].id;render();0"); await pg.waitForTimeout(250);
  ok((await pg.$$('.smbtn')).length >= 2, 'the order shows Quotation and Invoice buttons');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
