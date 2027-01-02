'use strict';
/* Purchases: status bar, vendor lines from the product, Use this vendor, Odoo labels.
   node server/tests/purchase-flow-browser.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-pc-'); const { TMP, ROOT, start, ready, ok, finish } = H;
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
  await T("parts[0].vendors=[{name:'Al Noor Trading',minQty:1,price:70,lead:3},{name:'Frostline Parts Co',minQty:20,price:60,lead:7}];0");
  ok(await T("pdVendorPick(parts[0].sku,5).name") === 'Al Noor Trading' && await T("pdVendorPick(parts[0].sku,25).name") === 'Frostline Parts Co', 'the vendor line is picked by quantity');
  ok(await T("pdVendorPick('NO-SUCH-SKU',5)") === null, 'a product without vendor lines gives nothing');
  // office purchase request is prefilled from the vendor line
  const nPr = await T("prs.length");
  await T("state.view='office';state.page='inventory';state.prFor=parts[0].sku;render();0"); await pg.waitForTimeout(250);
  await T("document.getElementById('prqty').value='5';0");
  const btn = await pg.$('[data-act=prSubmit]'); if (btn) await btn.click(); await pg.waitForTimeout(300);
  const pr = JSON.parse(await T("JSON.stringify(prs[prs.length-1])"));
  ok(await T("prs.length") === nPr + 1 && pr.supplier === 'Al Noor Trading' && pr.price === '70', 'a new request takes the vendor and price from the product (' + pr.supplier + ' ' + pr.price + ')');
  // review page: status bar, vendor card, Use this vendor
  await T("state.prRev=prs[prs.length-1].id;state.supplierClear=0;prs[prs.length-1].supplier='';prs[prs.length-1].price='';render();0"); await pg.waitForTimeout(300);
  ok((await pg.$$('.wfs.on')).length === 1 && /RFQ/.test(await pg.textContent('.wfbar')), 'the request review shows the RFQ status bar');
  ok((await pg.$$('[data-act=prUseVendor]')).length === 2, 'the vendors for the product are listed');
  await pg.click('[data-act=prUseVendor][data-i="1"]'); await pg.waitForTimeout(250);
  ok(await T("prs[prs.length-1].supplier") === 'Frostline Parts Co' && await T("prs[prs.length-1].price") === '60', 'Use this vendor fills the supplier and the price');
  // approve -> purchase order shows the bar with Purchase Order as the current step
  await pg.click('[data-act=prApprove]'); await pg.waitForTimeout(300);
  const po = JSON.parse(await T("JSON.stringify(pos[0])"));
  ok(po.supplier === 'Frostline Parts Co' && po.price === '60', 'the purchase order keeps the chosen vendor and price');
  await T("state.page='purchaseorders';state.poDoc=pos[0].id;render();0"); await pg.waitForTimeout(300);
  ok(/Purchase Order/.test(await pg.textContent('.wfs.on')), 'the purchase order shows Purchase Order as the current step');
  ok((await pg.$$('.smbtn')).length >= 1, 'the purchase order shows its request');
  await T("state.poDoc=null;render();0"); await pg.waitForTimeout(250);
  ok(/Receive products/.test(await pg.textContent('#app')), 'the receive button uses the Odoo wording');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
