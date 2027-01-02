'use strict';
/* New quotation form laid out like Odoo: customer search with address block, template, right-hand fields, tabs,
   product lines with Unit/Taxes/Amount, catalog, discount, template save and reuse.
   node server/tests/quote-form-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-qf-'); const { TMP, ROOT, start, ready, ok, finish } = H;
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
  await T("state.view='office';state.page='quotes';render();0"); await pg.click('[data-act=qNew]'); await pg.waitForTimeout(300);
  let txt = await pg.innerText('.qform');
  ok(/Quotation Template/.test(txt) && /Expiration/.test(txt) && /Pricelist/.test(txt) && /Payment Terms/.test(txt) && /Delivery Date/.test(txt) && /Contact/.test(txt), 'the form has the Odoo fields on the right, with Contact');
  ok(/Order Lines/.test(txt) && /Other Info/.test(txt) && /Notes/.test(txt) && /Add a product/.test(txt) && /Catalog/.test(txt) && /Unit Price/.test(txt) && /Taxes/.test(txt) && /Disc\.%/.test(txt) && /Amount/.test(txt), 'tabs, line columns and add links are there');
  ok(await pg.inputValue('#q-c') === '', 'the customer box starts empty');
  const cn = await T("customers.find(function(c){return c.addr&&c.addr.city}).name");
  await pg.fill('#q-c', cn); await pg.dispatchEvent('#q-c', 'change'); await pg.waitForTimeout(250);
  ok((await pg.$('.qfadr')) !== null && /./.test(await pg.innerText('.qfadr')), 'choosing a customer shows the address block');
  // save without a customer is refused
  await T("state.qf.cust='';render();0"); await pg.click('.qfbar button[type=submit]'); await pg.waitForTimeout(250);
  ok(await T("!!state.qf") && /Fix the fields/.test(await pg.innerText('.qform')), 'saving without a customer is refused');
  await pg.fill('#q-c', cn); await pg.dispatchEvent('#q-c', 'change');
  // catalog adds a product line; amount shows
  await pg.click('[data-act=qCat]'); await pg.waitForTimeout(150); await pg.click('[data-act=qCatAdd]'); await pg.waitForTimeout(200);
  ok(await T("state.qf.lines.length") === 1 && !!(await T("state.qf.lines[0].d")), 'Catalog adds the product to the first empty line');
  await T("state.qf.lines[0].q='2';state.qf.lines[0].p='100';state.qf.lines[0].disc='';render();0");
  ok((await pg.innerText('[data-amt="0"]')).replace(/[^\d.]/g, '') === '200.00', 'the line amount shows quantity x price');
  await pg.screenshot({ path: process.env.QFSHOT }); await pg.click('[data-act=qDisc]'); await pg.fill('#q-dsc', '10'); await pg.click('[data-act=qDiscApply]'); await pg.waitForTimeout(150);
  ok(await T("state.qf.lines[0].disc") === '10' && (await pg.innerText('[data-amt="0"]')).replace(/[^\d.]/g, '') === '180.00', 'the Discount button applies a percentage to every line');
  // template: save from lines, new form, pick it
  await pg.click('[data-act=qFTab][data-v=notes]'); await pg.fill('[data-f=tplNew]', 'Workshop equipment'); await pg.click('[data-act=qTplSave]'); await pg.waitForTimeout(200);
  ok(await T("QT.tpls.length") === 1 && await T("state.qf.lset") === 'Workshop equipment', 'a line set is saved from the lines');
  await T("state.qf.noVisit=true;0"); await pg.click('.qfbar button[type=submit]'); await pg.waitForTimeout(300);
  const q = JSON.parse(await T("JSON.stringify(QT.list[QT.list.length-1])"));
  ok(q.cust === cn && q.lset === 'Workshop equipment' && q.pay === 'Immediate' && q.lines.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(q.valid) && !!q.subject, 'the quotation saves with line set, payment terms, expiration and an automatic subject');
  await pg.click('[data-act=qNew]'); await pg.waitForTimeout(250); await pg.click('[data-act=qFTab][data-v=notes]');
  await pg.selectOption('select[data-f=lset]', 'Workshop equipment'); await pg.waitForTimeout(200);
  ok(await T("state.qf.lines.length") === 1 && !!(await T("state.qf.lines[0].d")), 'picking the saved line set fills the lines');
  // edit an existing quotation keeps its data
  await T("state.qf=null;render();0"); const id = q.id;
  await T("A.qEdit({dataset:{id:'" + id + "'}});0"); await pg.waitForTimeout(250);
  ok(await pg.inputValue('#q-c') === cn && await T("state.qf.lines[0].disc") === '10', 'editing opens the saved quotation with its customer and lines');
  /* Quotation Template = the printed layout; the form follows it */
  await T("state.qf=qtNew();state.qf.cust=customers[0].name;state.qf.layout='regular';render();0"); await pg.waitForTimeout(200);
  ok(!/Station location/.test(await pg.innerText('.qform')) && !/Complaint #/.test(await pg.innerText('.qform')), 'Regular layout: no station location and no Complaint/Station columns');
  await pg.selectOption('select[data-f=layout]', 'station'); await pg.waitForTimeout(200);
  ok(/Station location/.test(await pg.innerText('.qform')) && /Complaint #/.test(await pg.innerText('.qform')) && /Station Name|Station name/.test(await pg.innerText('.qform')), 'Petromin layout: station location and Complaint #, Station #, Station name appear');
  const pr = k => T("(function(){var f=state.qf;f.layout='" + k + "';var q=qtTmp(f);q.lines=[{d:'Pump',q:1,p:100,disc:0}];return quoteHtml(q).replace(/<[^>]+>/g,' ')})()");
  const tA = await pr('alj'), tP = await pr('station'), tR = await pr('regular');
  ok(/عرض سعر/.test(tA) && /تاريخ العرض/.test(tA) && /جهة الاتصال/.test(tA) && !/Amount in words/.test(tA), 'Abdul Latif Jameel quotation prints bilingual, without amount in words');
  ok(!/عرض سعر/.test(tP) && /Station location/.test(tP), 'Petromin quotation prints in English with Station location');
  ok(/Customer name:/.test(tR) && !/Station location/.test(tR) && !/عرض سعر/.test(tR), 'Regular quotation prints Customer name / Address / VAT and no station columns');
  await T("state.qf.layout='alj';state.qf.noVisit=true;state.qf.lines[0].d='Pump';state.qf.lines[0].q='1';state.qf.lines[0].p='100';0"); await pg.click('.qfbar button[type=submit]'); await pg.waitForTimeout(300);
  ok(await T("QT.list[QT.list.length-1].layout") === 'alj', 'the chosen layout is saved with the quotation');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await pg.screenshot({ path: process.env.QFSHOT || path.join(TMP, 'qf.png') });
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
