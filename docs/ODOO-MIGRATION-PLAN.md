# Odoo data migration: plan for approval

Status: **built and tested (not committed).** Settings > Data migration (admin only). Engine `server/migrate-odoo.js`, server part `server/odoo-server.js`, tests `server/tests/odoo-import.test.js`. Differences from this plan: customer invoices, quotations, purchase orders, vendor bills, payments, transfers and expenses are stored as read-only history (doc ODOO) and shown in the "Imported history" list on the migration page, not in the normal invoice / order screens; the raw Odoo table dumps are not used (links to products are by reference and name, payments to invoices by memo); attachment files are stored when the attachments ZIP is supplied. Source: `AlQamar_Odoo_CSV_2026-12-29.zip` (20 files, 2.5 MB), plus the raw Odoo table dumps and the attachment ZIP that are already in Downloads.

## 1. What the files contain (checked, not assumed)

| File | Records | Notes |
|---|---|---|
| 01 contacts | 340 (+6 tag rows) | 53 phones start with `'`. 258 companies. Only 57 phones and 51 emails filled. 23 VAT numbers are shared by more than one contact, 7 names repeat. |
| 02 products | 1661 | 1528 goods, 133 services. Internal reference on only 382. 7 references repeat. |
| 03 sales orders | 237 (1086 rows) | 106 quotations, 128 sales orders, 3 cancelled. |
| 04 purchase orders | 470 (1087 rows) | 459 orders, 7 RFQ, 4 cancelled. `04_purchase_order_line_units` (1083 rows) is a second list of the same lines with the unit. |
| 05 customer invoices | 139 (691 rows) | 138 invoices + 1 credit note. 129 posted, 9 cancelled, 1 draft (no number). 63 posted invoices still have an amount due, total 659,540.16. |
| 06 vendor bills | 484 (1085 rows) | 483 bills + 1 refund. 469 posted, 11 draft, 4 cancelled. |
| 07 payments | 633 | 551 sent, 82 received. 476 paid, 96 reconciled, 55 draft, 6 cancelled. 6 journals (cash, bank, petty cash, card). |
| 08 journal entries | 737 | 703 posted, 21 draft, 13 cancelled. 5 entries have no items. |
| 09 journal items | 3236 | **Debit = credit = 2,105,538.07.** Every entry balances. Every item points to an existing entry. |
| 10 chart of accounts | 233 | Codes are 6 digits (228), 5 (2), 7 (2), 1 blank. |
| 11 journals / 12 taxes | 20 / 40 | Taxes include 15% sales, 15% purchase and many 0% and withholding codes. |
| 13 stock transfers | 720 (1626 rows) | 546 receipts, 174 deliveries. 569 done. |
| 14 stock on hand | 246 | Locations: WH/Stock **1175**, Vendors −1220, Customers 53, Inventory adjustment 99. |
| 15 employees / 16 expenses / 17 leads | 14 / 42 / 9 | |
| 18 documents / 19 attachment index | 319 / 1156 | Attachment ZIP holds 852 files (about 140 MB). 4 characters in file 19 are not valid UTF-8. |

**Verified rules**
* Every file has a BOM and is UTF-8 with no broken Arabic, except the 4 characters above.
* In the line-item files (03, 04, 05, 06, 13) a continuation row has the Database ID blank **and every other header field blank**: 0 exceptions in all five files. The first line of an order often sits on the header row itself, so header rows must also be read as line 1.
* In 01, the 6 rows with a blank ID only carry extra tags (`Sales`, `Purchase`, `US Company`). They belong to the contact above.
* Apostrophe prefix (`'+966...`): 53 contacts, 14 employees, 6 leads.
* Everything is SAR.

## 2. Where the data goes

**Today:** all business data already lives on the server in MongoDB (the sync layer stores every record as `document | key | id`). Nothing important is only in the browser. So no new database is needed.

**Proposal:** a server module `server/migrate-odoo.js`, admin only, not the browser:
1. Upload the ZIP (or the 20 files) to the server.
2. **Dry run:** the server parses everything in memory, checks it and returns counts, errors and warnings per file. Writes nothing.
3. **Apply:** requires a fresh backup (Back up now, done within the last hour) and a typed confirmation. Steps:
   * a safety copy of all records;
   * a run record `ODOO_RUN` marked `applying`, holding an undo log (the previous value of every path it touches);
   * all changes applied in one pass in memory, then written through the normal store;
   * run record marked `done`. If anything fails, or the server stops half way, the undo log restores the previous state (also on the next start).
4. **Rerun** updates by external id, never duplicates.
5. Import log and the check report are stored with the run and downloadable.

Honest limit: this store is not a MongoDB multi-document transaction. The undo log gives the same all-or-nothing result, including after a crash.

**External ids:** every imported record keeps `ext = "odoo:<model>:<Database ID>"` and links use these ids.

## 3. Column mapping and gaps

### Accounting (the biggest difference)
| Odoo | ServicePro today | Plan |
|---|---|---|
| 10 chart of accounts (233, 6-digit codes, Odoo types) | `AC.accs` `{code,name,ar,active}`. **Only 4-digit codes** are accepted and the class (asset, liability, income...) comes from the first digit. | Add a `class` field taken from Odoo `Type` (Income, Expenses, Receivable, Payable...). Allow codes of 5 to 7 digits for imported accounts. Odoo's first digit does **not** match ServicePro's (Odoo 5xxxxx is income, 4xxxxx is cost of revenue). Class must come from the Odoo type. |
| 11 journals (20) | none | New list `journals` (name, prefix, type). |
| 12 taxes (40) | one 15% VAT | New read-only list `taxes`. Used only to show history. Nothing is recomputed. |
| 08 + 09 entries and items | `AC.jes` `{id,date,memo,ref,lines:[{acc,dr,cr}],rev,revOf}` | Imported entries keep the Odoo number as id (`INV/2026/00143`), plus `journal`, `state`, `partner`, line `label`, `matching`, `ext`, `imp:'odoo'`. Draft and cancelled entries are stored but **excluded from all balances**. The 5 entries without items are stored as empty headers. Amounts kept to the cent as in the file. |
| 99 items with an empty account or the account `Traffic Voilations` (not in the chart) | n/a | Reported as an error. Needs your decision (section 5). |

### Parties
| File | Plan |
|---|---|
| 01 contacts | Split into `customers` and `suppliers`. Rank in Odoo is the **number of orders**, not a flag, so the rule is: customer if Customer Rank > 0 or used in a sales order or customer invoice; supplier likewise with purchase orders and vendor bills. Result: **58 customers, 231 suppliers, 7 both, 58 neither** (no rank and never used). Missing phone, contact person or VAT: imported and flagged `needs completion`, never blocked. Possible duplicates (23 VAT groups, 7 name groups) are listed, never merged. |
| 15 employees (14) | `emps`. Odoo has no salary, nationality, ID or joining date, so those are left empty and flagged `needs completion` (ServicePro's own form requires them, the import will not). |

### Products and stock
| File | ServicePro today | Plan |
|---|---|---|
| 02 products (1661) | `parts` `{sku,name,main,van{},reorder,price}` and `svcItems`. No cost, barcode, category, unit, type, tax. SKU must be unique. | Goods to `parts`, services to `svcItems`. SKU = internal reference, or `OD-<id>` where missing (1279 products) or repeated. New fields: `cost`, `barcode`, `category`, `unit`, `taxes`, `active`. |
| 14 stock on hand | `main` quantity plus quantity per van | `main` = **WH/Stock only**. Vendors, Customers and Inventory adjustment are Odoo virtual locations, not stock. Lot or serial numbers (62 rows) kept as a list per product. Quantities are set once from this file. |
| 13 stock transfers (720) | no stock-move history | Stored as a read-only history list. They **never change quantities**. |

**Conflict to decide:** file 02 says 1273 pieces on hand across 87 products. File 14 (WH/Stock) says 1175 across 59 products, and 8 of those are negative. 109 products disagree. You said file 14 wins. I will follow that and list every product where 02 differs.

### Sales and purchasing
| File | ServicePro today | Plan |
|---|---|---|
| 03 quotations and sales orders | `QT.list` and `SO.list` (ids `QT2026-0001`, `SO2026-0001`, totals always recalculated) | Keep the Odoo reference (`S00275`) as the id and the Odoo totals as stored values. Status mapped: Quotation to quotation, Sales Order to sales order, Cancelled. History flag, no recalculation. |
| 04 purchase orders + line units | `pos` (ids `PO-...`) | Same: Odoo reference `P00481`, status RFQ / Purchase Order / Cancelled, billing status kept. Units come from the `line_units` file, matched on the line id. |
| 05 customer invoices and credit notes | `invoices` `{id,cust,lines,status,paid,payments[]}`. Totals are calculated from lines, and status drives ZATCA. | Stored with `imp:'odoo'`, Odoo number, **Odoo totals, amount due and payment status as stored values**. New status `history`. They are never sent to ZATCA and never post an entry. They appear in invoice lists and customer statements, marked **Imported from Odoo**, and are read-only. |
| 06 vendor bills and refunds (484) | **No bill document exists.** Payables come from entries on account 2100, and a bill is an `expenses` record that posts its own entry. | New list `vendorBills` (read-only history, `imp:'odoo'`). Not stored as `expenses`, because those post entries. |
| 07 payments (633) | Customer payments live inside `invoice.payments`. There is no payment list. | New list `payments` (history). The file has no invoice link. 351 of 633 can be matched by the memo to an invoice or bill number. The rest need the raw dumps (section 4). |
| 16 expenses (42) | `expenses` | Imported with `je:''` and `imp:'odoo'`. **Never posted.** The file has no link to an entry. |
| 17 crm leads (9) | `ERP.leads` | Direct mapping. |

### Files
| File | Plan |
|---|---|
| 18 documents list, 19 attachment index, attachment ZIP | The ZIP names files `<n>_<attachment id>_<name>`. The middle number is the id in file 19, and file 19 gives the Odoo record it belongs to. Business files (purchase orders 130, invoices 69, product images 200+166, payments 21, partners 53, employees 14, vehicles 9, documents 68) are stored on the server and linked to the imported record. Odoo's own program files (views 53, modules 46, scripts) are skipped. Files listed in the index but missing from the ZIP are reported. 1156 listed, 852 supplied, so expect several hundred "missing". |

## 4. Linking by ID: one problem

The line files (03, 04, 05, 06, 13, 14) name products, accounts and payments by **display text**, for example `[315/80R22.5] AN 366 315/`, not by id. Product ids are absent. The raw table dumps you already exported **do** have ids: `sale_order_line`, `purchase_order_line`, `account_move_line`, `stock_move`, `stock_quant`, `account_payment`, `account_partial_reconcile`.

**Recommendation:** use the 20 numbered files for the data, and the raw dumps only to resolve ids (product, account, partner, payment to invoice reconciliation). The tool then needs the numbered ZIP plus `AlQamar_Odoo_data_2026-12-28.zip` and `..._part2...zip`. Without them it matches by the bracketed reference and name, and reports every ambiguous match.

## 5. Decisions I need from you

1. **Account codes.** Keep Odoo's 6-digit codes (my recommendation, so the old and new books match exactly), or map to ServicePro's 4-digit chart?
2. **Vendor bills, payments, credit notes, transfers.** Store as read-only history lists (my recommendation), or force them into ServicePro's own documents (expenses, invoices) with the risk of new entries?
3. **The 58 contacts that are neither customers nor suppliers.** Skip them (my recommendation, listed in a CSV), or import them as customers flagged `needs completion`?
4. **Stock.** Confirm: WH/Stock only, file 14 wins, differences listed.
5. **99 journal items with an empty or unknown account.** Import them to a new account `999999 Unmapped (Odoo)` so the debits and credits still balance (my recommendation), or block the whole import?
6. **Reruns.** If someone edited an imported record in ServicePro, should a rerun skip it and report it (my recommendation) or overwrite it?
7. **Raw dumps** as the id source (section 4), yes or no?
8. **Out of scope** unless you want them: projects and tasks, payslips, leaves, vehicles (`fleet_vehicle`), repair and maintenance requests, knowledge articles. They are in the raw dumps but not in the 20 files.

## 6. Checks after the import (a report, plus an error CSV)
* Records per file: file rows (after merging continuation rows) against stored records.
* Customer invoices and vendor bills: total, tax, amount due, per status.
* Payments: count and total per journal.
* Journal: total debit, total credit, every entry balanced, **balance of every account** against the file.
* Stock: quantity per product and location against file 14.
* Attachments: found, linked, missing.
* Zero differences is the pass mark. Any difference is listed with the file, row and reason.

## 7. Tests
* Small made-up files in `server/tests/fixtures/odoo/`: contacts with tag rows and apostrophes, an order with continuation rows, a balanced and an unbalanced entry, a duplicate VAT, a missing mobile.
* Tests: dry run writes nothing, apply, rerun creates no duplicates, forced failure rolls back, crash during apply is undone on start, imported invoices never reach ZATCA and never create an entry, stock unchanged by transfers, admin only, backup required.
* They run on the in-memory test database, never on live data. The real files are used only for a dry run on a **copy**.
