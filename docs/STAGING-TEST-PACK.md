# Staging test pack

Run this on a **restored copy** of the live data (see `PHASE0-BACKUP-RESTORE.md`), never on the live server.
Part 1 is automatic. Part 2 is a short manual walk-through for the things a script cannot judge.

## Part 1. Automatic (about 3 minutes)

```
node server/tests/e2e-smoke.test.js          # every page, English and Arabic, desktop and phone, plus create/edit/delete/restore
node server/tests/numbers.test.js            # server-assigned numbers: no repeat, no gap
node server/tests/numbers-browser.test.js    # two browsers create invoices and payments at the same time
node server/tests/data-safety.test.js        # no overwrite, keep-both, Recycle bin, audit log
node server/tests/documents.test.js          # files, checksums, recovery
node server/tests/odoo-import.test.js        # imported history is read only, filters, search, stock check
node server/tests/backup.test.js             # backup and restore
node server/tests/update-safety.test.js      # an update never resets data
node server/tests/documents-browser.test.js  # two browsers upload 500 files each at once
```

All must print `ALL PASSED`. The first one covers 85 menu pages x English/Arabic x desktop/phone (340 checks): no script error,
no `NaN`/`undefined`/`[object`, no sideways scrolling on a phone, no empty page. It also checks that a technician login is refused
on admin routes (imported accounting history, file audit, Recycle bin, backups).

These tests use made-up data on a throw-away test server. They prove the app's logic, not your data.

## Part 2. Manual, on the restored copy

Tick each line. Write what you saw next to any line that is not right.

### Before you start (record these numbers)
- [ ] Run `node server/tools/snapshot-compare.js` on the backup *before* (and again *after* the walk-through). Nothing may be missing or changed unexpectedly.
- [ ] Settings -> Backup and restore: take a backup now.

### Money flow (one job from start to finish)
- [ ] Create a customer without a job (Customers -> New customer).
- [ ] Create a quotation, send it, accept it, convert to a sales order.
- [ ] Create a job / visit, assign a technician, complete it.
- [ ] Create the invoice. The number is the next one, with no gap and no repeat. Do it from two browsers at once: the numbers differ.
- [ ] With the network off, creating an invoice says it needs a connection and creates nothing.
- [ ] Record a payment. The invoice shows paid; Receivables drops by the same amount.
- [ ] Create a purchase order, receive it, enter the supplier bill, pay it. Payables drops by the same amount.
- [ ] Add an expense.
- [ ] Stock: issue a part to a job; the van and main warehouse quantities change as expected.

### Accounting (compare with Odoo as of 31 Dec)
- [ ] Accounting overview: Receivable, Payable, VAT, Cash, Bank are not 0.00 and match Odoo's Trial Balance.
- [ ] Receivables and Supplier balances: the "Reconcile with the imported Odoo..." panels. Note the differences and send them to the accountant.
- [ ] VAT return boxes match Odoo's Tax Report.
- [ ] Inventory -> Check stock against Odoo. Compare with Odoo's Stock Valuation.
- [ ] Nothing was posted to ZATCA from the staging copy (ZATCA disabled or in sandbox).

### Imported Odoo history
- [ ] Each of these shows its imported rows, with search, paging and the Files button where there is a file: Sales orders, Invoices, Customer payments, Purchase orders, All purchases, Expenses, Receivables, Payables, Inventory (stock transfers).
- [ ] Global search for a known number (for example P00448) finds it and opens the right list.
- [ ] Supplier profile and Customer profile open and show the imported totals.

### People and documents
- [ ] Employees: Iqama and driving licence show a real date and a status (Valid / Expiring soon / Expired / Not set). No `NaN`.
- [ ] Open payroll and Open documents from an employee go to the right place.
- [ ] Documents -> Check and recover files: Check now, Add missing checksums, Verify checksums, Check the Odoo document list. Nothing is deleted.
- [ ] Settings -> Data review: download the review; see the duplicates, test data and login links.

### Roles
- [ ] Sign in as a technician: the menu opens from any sub-page, "My tools" works, no office or accounting pages appear, only own jobs.
- [ ] Sign in as office staff: no admin pages (Users, Backup, Data migration).

### Language and phone
- [ ] Switch to Arabic: right-to-left, no English left on the main pages.
- [ ] On a phone (or a 390 px wide browser window): the pages above do not scroll sideways and buttons are reachable.
- [ ] Switch off the network, make a change, switch it on: the change reaches the server once, with no duplicate.

### Safety
- [ ] Open the app in two browsers, edit the same record in both: both edits are kept or a conflict is shown, nothing is lost.
- [ ] Delete a record: it is in the Recycle bin. Restore it: it is back with its data.
- [ ] Restart the server (`pm2 restart`): the counts from step 1 are unchanged. No seed data came back.

## Result
Send the accountant the Reconcile panels and the stock check, and send me anything that is ticked "not right".
