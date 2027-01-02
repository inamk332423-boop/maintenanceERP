'use strict';
/* CRM Leads sheet: priority, tags and lost reason are ADDED to inquiries imported on 30 Dec, never overwritten.   node server/tests/xlsx-crm-enrich.test.js */
const H = require('./harness')('sp-ce-'); const { ok, finish } = H;
const MX = require('../migrate-xlsx');
const head = ['ID', 'Opportunity', 'Salesperson', 'Priority', 'Tags', 'Expected Closing', 'Lost Reason'];
const wb = { sheets: [{ name: 'CRM Leads', head, rows: [['12', 'A', 'Qamar', 'Very High', 'VAT, Big', '2027-02-01', ''], ['13', 'B', 'Qamar', 'Medium', '', '', ''], ['14', 'C', 'Qamar', 'Low', '', '', '']] }] };
const by = new Map([['ERP|leads|odoo:crm.lead:12', { id: 'ENQ-OD12', d: { ext: 'odoo:crm.lead:12', imp: 'odoo', salesperson: 'Qamar' } }], ['ERP|leads|odoo:crm.lead:13', { id: 'ENQ-OD13', d: { ext: 'odoo:crm.lead:13', imp: 'odoo', prio: 3, tags: ['kept'], salesperson: 'Someone else' } }]]);
const b = MX.build(wb, { byExt: by, allExt: new Set(by.keys()) });
const rows = b.ops.filter(o => o.doc === 'ERP');
ok(rows.length === 1 && rows[0].id === 'ENQ-OD12' && rows[0].set.prio === 3 && rows[0].set.tags.join() === 'VAT,Big' && rows[0].set.expClose === '2027-02-01', 'an inquiry without the fields gets priority, tags and closing date');
ok(!rows.some(o => o.id === 'ENQ-OD13'), 'an inquiry that already has them is left exactly as it is');
ok(!rows.some(o => o.id === 'ENQ-OD14'), 'an inquiry not in ServicePro is not created here');
const done = new Map([['ERP|leads|odoo:crm.lead:12', { id: 'ENQ-OD12', d: { ext: 'odoo:crm.lead:12', imp: 'odoo', salesperson: 'Qamar', prio: 3, tags: ['VAT', 'Big'], expClose: '2027-02-01' } }]]);
ok(MX.build(wb, { byExt: done, allExt: new Set(done.keys()) }).ops.filter(o => o.doc === 'ERP').length === 0, 'a second run changes nothing');
finish();
