'use strict';
/* Receive payments against ServicePro and imported Odoo invoices: part payment, full payment, bounced cheque, reversal, several invoices,
   customer credit, duplicate warning, bank-matched transfer, server rules (no delete, no edit, accounts users only). Test data only.
   node server/tests/payments-receive.test.js */
const fs = require('fs'), path = require('path');
const H = require('./harness')('sp-rp-'); const { TMP, ROOT, start, api, ready, ok, sleep, finish } = H;
const { chromium } = require('playwright');
(async () => {
  const web = path.join(TMP, 'web'); fs.mkdirSync(web);
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ii = src.lastIndexOf('})();');
  fs.writeFileSync(path.join(web, 'index.html'), src.slice(0, ii) + 'window.__t=function(c){return eval(c)};\n' + src.slice(ii));
  const s = start(web, { BACKUP_HOUR: '23', MONGODUMP_BIN: 'none-installed' }); await ready(s);
  const tk = (await api(s, '/api/login', { username: 'admin', password: 'Test#Admin2026' })).token;
  const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1400, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  const odoo = [{ id: 'CI1', number: 'INV/2026/0101', partner: 'Acme', status: 'Posted', payStatus: 'Not Paid', type: 'Customer Invoice', date: '2026-01-05', dueDate: '2026-02-04', total: 1150, amountDue: 1000 },
    { id: 'CI2', number: 'INV/2026/0102', partner: 'Acme', status: 'Posted', payStatus: 'Paid', type: 'Customer Invoice', date: '2026-01-06', dueDate: '2026-02-05', total: 500, amountDue: 0 }];
  await pg.route('**/api/odoo/list*', r => { const u = new URL(r.request().url()), open = u.searchParams.get('open') === '1', rows = odoo.filter(x => !open || (x.amountDue > 0 && x.payStatus !== 'Paid')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: rows.length, rows, sums: {} }) }); });
  await pg.goto('http://127.0.0.1:' + s.my + '/'); await pg.waitForSelector('input[type=text]');
  await pg.fill('input[type=text]', 'admin'); await pg.fill('input[type=password]', 'Test#Admin2026'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const T = c => pg.evaluate('__t(' + JSON.stringify(c) + ')');
  pg.on('dialog', d => d.accept('Test reason'));
  await T("(function(){[['INV2027-9001',1000],['INV2027-9002',500],['INV2027-9003',200]].forEach(function(x){invoices.push({id:x[0],cust:'Acme',type:'B2B',lines:[{d:'Service',q:1,p:x[1]}],status:'cleared',paid:false,buyerVat:'300000000000003',hash:'h',at:Date.now()-3*864e5,issuedAt:Date.now()-3*864e5})});return 1})()");
  const bal = id => T("invBal(invoices.find(function(i){return i.id==='" + id + "'}))");
  const st = id => T("invPayState(invoices.find(function(i){return i.id==='" + id + "'}))");
  const fill = (k, set) => T("(function(){A.rpNew({dataset:{k:'" + k + "'}});var f=state.rp;" + set + ";rpAuto(f);return 1})()");
  const save = async () => { await pg.evaluate('__t("A.rpSave()")'); await pg.waitForTimeout(300) };
  const cnt = () => T('PAYMENTS.length');
  const before = await T("invoices.map(function(i){return i.id+':'+calc(i).total}).join()");
  /* 1. part payment in cash */
  ok(await bal('INV2027-9001') === 1150, 'invoice starts with 1150 due');
  await fill('sp:INV2027-9001', "f.amount='400'"); await save();
  ok(await bal('INV2027-9001') === 750 && await st('INV2027-9001') === 'part', 'part payment: amount due 750 and status Partly paid');
  ok(await T("PAYMENTS[0].status==='posted'&&PAYMENTS[0].rc.indexOf('RC')===0&&PAYMENTS[0].id.indexOf('PAY-')===0"), 'the payment has a server receipt serial and is posted');
  ok(await T("(function(){var j=AC.jes.find(function(x){return x.id===PAYMENTS[0].je});return !!j&&j.lines.some(function(l){return l.acc==='1110'&&l.dr===400})&&j.lines.some(function(l){return l.acc==='1200'&&l.cr===400})})()"), 'money into cash, receivable reduced by the same amount');
  ok(await T("AC.jes.filter(function(j){return j.ref==='INV2027-9001'&&/^Sales invoice/.test(j.memo)}).length")===1, 'the sales entry was made once');
  /* 2. full payment by card (rest) */
  await fill('sp:INV2027-9001', "f.method='card';f.bank='rajhi';f.ref='POS-1'"); await save();
  ok(await bal('INV2027-9001') === 0 && await st('INV2027-9001') === 'paid', 'full payment: nothing due, status Paid');
  ok(await T("AC.jes.filter(function(j){return j.ref==='INV2027-9001'&&/^Sales invoice/.test(j.memo)}).length")===1, 'the sales entry was not made again');
  ok(await T("invoices.find(function(i){return i.id==='INV2027-9001'}).lines[0].p")===1000, 'the original invoice amount is unchanged');
  /* 3. cheque: open until it clears, bounce reopens */
  await fill('sp:INV2027-9002', "f.method='cheque';f.chq={no:'CH-77',bank:'Riyad',date:f.date,status:'received'};f.bank='rajhi'"); await save();
  ok(await bal('INV2027-9002') === 575 && await T("PAYMENTS[PAYMENTS.length-1].status")==='pending', 'a cheque received does not lower the amount due');
  const chq = await T("PAYMENTS[PAYMENTS.length-1].id");
  await T("A.rpChq({dataset:{p:'" + chq + "',s:'deposited'}})");
  ok(await T("PAYMENTS[PAYMENTS.length-1].chq.status")==='deposited' && await bal('INV2027-9002') === 575, 'deposited is still open');
  await T("A.rpChq({dataset:{p:'" + chq + "',s:'cleared'}})");
  ok(await bal('INV2027-9002') === 0 && await st('INV2027-9002') === 'paid', 'a cleared cheque marks the invoice paid');
  await T("A.rpChq({dataset:{p:'" + chq + "',s:'bounced'}})");
  ok(await bal('INV2027-9002') === 575 && await T("PAYMENTS[PAYMENTS.length-1].status")==='bounced', 'a bounced cheque reopens the invoice');
  ok(await T("AC.jes.some(function(j){return j.revOf&&PAYMENTS[PAYMENTS.length-1].je===j.revOf})"), 'the bounced cheque posting was reversed, not deleted');
  /* 4. reversal with a reason */
  const cash1 = await T("PAYMENTS[0].id");
  await T("A.rpRev({dataset:{p:'" + cash1 + "'}})");
  ok(await bal('INV2027-9001') === 400 && await T("PAYMENTS[0].status==='reversed'&&PAYMENTS[0].rev.reason==='Test reason'"), 'reversal reopens the amount and keeps the reason');
  ok(await T("PAYMENTS.length") === 3 && await T("AC.jes.some(function(j){return j.revOf===PAYMENTS[0].je})"), 'the reversed payment is still on file; its entry was reversed');
  /* 5. imported Odoo invoice: part payment, no sales entry, overdue filter */
  await T("state.page='invoices';state.invId=null;state.invList=true;render();0"); await pg.waitForTimeout(1200);
  await T("state.ivc.res=null;state.ivc.err='';ivcLoad();0"); await pg.waitForTimeout(800);
  ok((await pg.innerText('main')).indexOf('INV/2026/0101') >= 0, 'the Odoo invoice is listed');
  await pg.click('[data-act=rpOpen][data-k="odoo:INV/2026/0101"]'); await pg.waitForTimeout(400);
  ok(/Receive payment/.test(await pg.innerText('main')) && /Payment history/.test(await pg.innerText('main')), 'the Odoo invoice opens with Receive payment and its history');
  await pg.click('[data-act=rpNew]'); await pg.waitForTimeout(900);
  ok(await pg.$('[data-inp=rpa][data-k="odoo:INV/2026/0101"]') !== null, 'the form lists the customer open invoices including the Odoo one');
  await T("(function(){var f=state.rp;f.amount='300';f.touched=false;rpAuto(f);return 1})()"); await save();
  const ob = () => T("rpOdooDue(ivcRows().filter(function(r){return r.k==='odoo:INV/2026/0101'})[0]?state.ivc.res.filter(function(x){return x.number==='INV/2026/0101'})[0]:{})");
  ok(await ob() === 700, 'Odoo invoice due 1000 minus 300 received = 700');
  ok(await T("AC.jes.filter(function(j){return /INV\\/2026\\/0101/.test(j.memo)&&/^Sales invoice/.test(j.memo)}).length") === 0, 'no sales entry for the Odoo invoice');
  ok(await T("(function(){var r=ivcRows().filter(function(x){return x.k==='odoo:INV/2026/0101'})[0];return r.st==='part'&&r.due===700&&r.over===true})()"), 'the list shows Part paid, 700 due, and overdue');
  /* 6. one payment covers several invoices; duplicate reference is stopped */
  await T("A.rpNew({dataset:{k:'odoo:INV/2026/0101'}})"); await pg.waitForTimeout(500);
  await T("(function(){var f=state.rp;f.amount='1000';f.ref='R-1';f.touched=false;rpAuto(f);return 1})()");
  ok(await T("(function(){var c=rpCalc(state.rp);return c.lines.length+':'+c.al+':'+c.credit})()") === '2:100000:0', 'one payment is split over two invoices (700 + 300)');
  await save();
  ok(await ob() === 0 && await bal('INV2027-9001') === 100, 'both invoices were reduced by the one payment');
  await T("A.rpNew({dataset:{k:'sp:INV2027-9002'}})"); await T("(function(){var f=state.rp;f.amount='10';f.ref='R-1';f.touched=false;rpAuto(f);return 1})()");
  const c0 = await cnt(); await save();
  ok(await T("state.rp&&/already used/.test(state.rp.err)") && await cnt() === c0, 'a duplicate reference is stopped with a warning');
  await T("A.rpCancel()");
  /* 7. bank transfer waits for the bank statement line */
  await T("A.rpNew({dataset:{k:'sp:INV2027-9002'}})"); await T("(function(){var f=state.rp;f.method='transfer';f.bank='rajhi';f.ref='TRF-77';f.amount='575';f.touched=false;rpAuto(f);f.proof={name:'slip.png',type:'image',data:'data:image/png;base64,iVBORw0KGgo='};return 1})()"); await save();
  const tp = await T("PAYMENTS[PAYMENTS.length-1].id");
  ok(await T("PAYMENTS[PAYMENTS.length-1].status")==='pending' && await bal('INV2027-9002') === 575, 'a transfer with no bank line waits and the invoice stays open');
  await T("btAdd('rajhi',isoDay(0),'Incoming TRF-77','TRF-77',575)");
  await T("A.rpBank({dataset:{p:'" + tp + "'}})");
  ok(await bal('INV2027-9002') === 0 && await T("PAYMENTS[PAYMENTS.length-1].status")==='posted', 'when matched to a bank statement line it is cleared and posted');
  /* 6c. more than the invoices need: the extra stays as customer credit, only after a warning */
  await T("A.rpNew({dataset:{k:'sp:INV2027-9003'}})"); await T("(function(){var f=state.rp;f.amount='400';f.ref='R-2';f.touched=false;rpAuto(f);return 1})()");
  const c1 = await cnt(); await save();
  ok(await T("state.rp&&/Tick the warning box/.test(state.rp.err)") && await cnt() === c1, 'extra money is not accepted without the customer-credit warning');
  await T("state.rp.okCredit=true"); await save();
  ok(await cnt() === c1 + 1 && await T("rpCredit('Acme')") === 70 && await bal('INV2027-9003') === 0 && await bal('INV2027-9001') === 0, 'the extra 70 stays as customer credit and both invoices are paid');
  ok(await T("(function(){var j=AC.jes.find(function(x){return x.id===PAYMENTS[PAYMENTS.length-1].je});return j.lines.some(function(l){return l.acc==='2500'&&l.cr===70})})()"), 'the credit is posted to customer advances');
  /* withholding and discount as their own lines */
  await T("(function(){invoices.push({id:'INV2027-9004',cust:'Acme',type:'B2B',lines:[{d:'S',q:1,p:1000}],status:'cleared',paid:false,buyerVat:'300000000000003',hash:'h',at:Date.now(),issuedAt:Date.now()});return 1})()");
  await T("A.rpNew({dataset:{k:'sp:INV2027-9004'}})"); await T("(function(){var f=state.rp;f.amount='1000';f.adj=[{kind:'withholding',k:'sp:INV2027-9004',amount:'100',reason:''}];f.touched=false;rpAuto(f);return 1})()");
  await save(); ok(await T("state.rp&&/reason/i.test(state.rp.err)"), 'a withholding line needs a reason');
  await T("state.rp.adj[0].reason='5% WHT certificate';state.rp.amount='1050';state.rp.touched=false;rpAuto(state.rp)"); await save();
  ok(await bal('INV2027-9004') === 0 && await T("PAYMENTS[PAYMENTS.length-1].adj[0].amount")===100, 'withholding lowers the amount due as a separate line with its reason');
  ok(await T("(function(){var j=AC.jes.find(function(x){return x.id===PAYMENTS[PAYMENTS.length-1].je});return j.lines.some(function(l){return l.acc==='1450'&&l.dr===100})&&j.lines.reduce(function(s,l){return s+l.dr-l.cr},0)===0})()"), 'the entry with the withholding line balances');
  /* 8. screens, receipt, statements */
  await T("state.page='receipts';render();0"); await pg.waitForTimeout(400);
  ok(/RC20\d\d-\d{4}/.test(await pg.innerText('main')), 'Customer payments lists the new receipts');
  ok(await T("rpReceiptHtml(PAYMENTS[PAYMENTS.length-1]).indexOf(PAYMENTS[PAYMENTS.length-1].rc)>0"), 'the receipt voucher carries the serial number');
  ok(await T("stmtEvents('Acme').some(function(e){return /against imported Odoo/.test(e.t)})"), 'the customer statement shows payments against Odoo invoices');
  ok((await T("invoices.map(function(i){return i.id+':'+calc(i).total}).join()")).indexOf(before) === 0, 'original invoice totals are unchanged');
  /* 9. saved on the server; server rules */
  await sleep(2500);
  const sv = await api(s, '/api/state', null, tk), pr = ((sv.docs.PAYMENTS || { rows: {} }).rows[''] || []).map(r => Object.assign({ id: r.id }, r.d));
  const srv = pr.map(x => ({ id: x.id, set: x }));
  ok(srv.length >= 7, 'payments are saved on the server (' + srv.length + ')');
  const pid = srv[0].id;
  const cl = await T("PAYMENTS.map(function(p){return p.id+':'+p.status+':'+(p.je||'')}).sort().join()");
  ok(srv.map(x => x.id + ':' + x.set.status + ':' + (x.set.je || '')).sort().join() === cl, 'every status change (cleared, bounced, reversed, matched) reached the server');
  const del = await api(s, '/api/push', { client: 'T', changes: [{ op: 'del', doc: 'PAYMENTS', key: '', id: pid }] }, tk);
  ok((del.conflicts || []).length === 1, 'the server refuses to delete a payment');
  const edit = await api(s, '/api/push', { client: 'T', changes: [{ op: 'row', doc: 'PAYMENTS', key: '', id: pid, set: { total: 1 }, unset: [] }] }, tk);
  ok((edit.conflicts || []).length === 1, 'the server refuses to change the amount of a recorded payment');
  const rv = await api(s, '/api/push', { client: 'T', changes: [{ op: 'row', doc: 'PAYMENTS', key: '', id: srv[1].id, set: { status: 'reversed' }, unset: [] }] }, tk);
  ok((rv.conflicts || []).length === 1, 'the server refuses a reversal without a reason');
  await api(s, '/api/push', { client: 't', changes: [{ op: 'row', doc: 'USERS', key: '', id: 'u8', set: { id: 'u8', name: 'Plain', username: 'plain1', role: 'limited', active: true, perms: ['customers'], pwPlain: 'Plain#12345' }, isNew: true }, { op: 'row', doc: 'USERS', key: '', id: 'u9', set: { id: 'u9', name: 'Acct', username: 'acct1', role: 'limited', active: true, perms: ['accounts'], pwPlain: 'Acct#123456' }, isNew: true }] }, tk);
  await sleep(500);
  const lt = (await api(s, '/api/login', { username: 'plain1', password: 'Plain#12345' })).token, at = (await api(s, '/api/login', { username: 'acct1', password: 'Acct#123456' })).token;
  const mk = t => api(s, '/api/push', { client: 'T', changes: [{ op: 'row', doc: 'PAYMENTS', key: '', id: 'PAY-9999', set: { id: 'PAY-9999', cust: 'X', status: 'posted', total: 1, lines: [] }, isNew: true }] }, t);
  ok((await mk(lt)).denied && (await mk(lt)).denied.includes('PAYMENTS'), 'an office user without the accounts permission cannot record payments');
  ok(!((await mk(at)).denied || []).includes('PAYMENTS'), 'an accounts user can record payments');
  /* 10. numbers never repeat */
  const n1 = await api(s, '/api/next', { kinds: ['RC', 'PAY'], req: 'a1' }, tk), n2 = await api(s, '/api/next', { kinds: ['RC', 'PAY'], req: 'a2' }, tk);
  const rcs = srv.map(c => c.set && c.set.rc).filter(Boolean);
  ok(!rcs.includes(n1.nos.RC.id) && n2.nos.RC.n > n1.nos.RC.n, 'new receipt serials are above every serial already used');
  ok(!errs.length, 'no script errors ' + errs.join(';'));
  await br.close(); finish();
})().catch(e => { console.error(e); process.exit(1); });
