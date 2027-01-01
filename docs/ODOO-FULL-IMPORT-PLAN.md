# Full Odoo import: plan for approval (nothing is built or changed yet)

Odoo: qamaraqkcomsa4.odoo.com. Deadline: before the database is deactivated, **22 days from 1 Jan 2027, so by about 23 Jan 2027**. Plan to finish the last import by **20 Jan**.

## 0. Do this first, whatever we decide
1. **Download a full backup from Odoo today** (Odoo's database manager page, "Backup" with the filestore, a .zip). Keep **three copies** in different places (your computer, cloud storage, a USB drive). After Odoo is switched off this zip is the only complete copy of your history.
2. Do not share the zip in chat. It holds every customer, employee and payslip. It goes onto the ServicePro server (or a staging copy of it) only.
3. Do not wait for the import to start this. Until the backup is on three copies, nothing else matters.

## 1. Rules (as you wrote them, kept as they are)
* Back up ServicePro first (records + uploaded files + the MongoDB database). **Note: the database itself has no backup yet on the production server** (`mongodump` is not installed and the database is not on that server). That must be fixed before any import (section 6).
* Read only from Odoo. The import reads the **backup file**, it never connects to Odoo, so nothing can change there.
* Never delete or overwrite. Every imported record keeps its Odoo id and number: `ext = "odoo:<model>:<id>"`. A second run updates what Odoo changed and **skips** what is unchanged. The records imported on 30 Dec 2026 use the same ids, so they match and are not duplicated (checked against a sample first).
* Preview before saving: new, changed, skipped, errors, per data type. Nothing is written until you press Apply on the preview.
* Test on a **staging copy** first, then on live. Do **not** use the existing "rollback" button in Data migration. Rollback for this work removes only the records that run added, and is tested first.
* Issued invoices are **never sent to ZATCA**. They are stored as "Imported from Odoo" (not "Cleared" or "Reported").

## 2. The source: the Odoo backup, not the CSV exports
The backup zip holds `dump.sql` (the whole database) and a `filestore` folder (every attachment, photo and file). The new reader reads `dump.sql` table by table directly (no PostgreSQL needed) and reads the files from `filestore`. This is the only way to get everything (chatter, activities, knowledge, planning, employee contracts, payslips, reconciliations, product images, exact ids).
* I cannot fetch the backup or reach Odoo from here. I build and test the reader on a synthetic dump, and the first real run is on staging with your file. I will say so in the report if something in a real file behaves differently.
* Size: the existing upload limit is 400 MB. If the zip is bigger, copy it to the server with `scp` instead.

## 3. What exists today and what is new

**Already imported (30 Dec, from CSV exports):** contacts, products, sales orders and quotations, purchase orders, customer invoices, vendor bills, payments, journal entries and items, chart of accounts, journals, taxes, stock transfers and stock on hand, employees, expenses, CRM leads, documents list and attachments (ZIP).

| Your list | Today | Plan |
|---|---|---|
| **New since last import:** invoices INV/2027/00001 to 00003, quotations S00276 to S00280, 3 deliveries, 2 projects, 2 tasks, 2 products, anything until Odoo stops | not there | Same importer, by id: "new" in the preview. A last **delta run** right before you stop using Odoo. |
| Vehicles 10, service records 33, contracts 2, drivers, files | Vehicles page exists, no service or contract history | Vehicles get `ext`. Blank sequence number and expiry date are allowed for imported vehicles only. Service records and contracts become history lists on the vehicle, files attached. Drivers matched to employees by name, otherwise kept as text. |
| Projects 31, tasks 144, project updates 4, planning shifts 10 | Projects and project tasks exist. No updates, no planning shifts | Projects and tasks by id. Updates and shifts: new read-only history lists. |
| Knowledge articles 71 (formatting, images, hierarchy) | A Knowledge base page exists (title, category, plain text body, no hierarchy, no images) | Extend it: parent/child tree, the Odoo HTML kept with formatting (cleaned of scripts), images from the filestore. Existing articles stay as they are. |
| Stations (custom list) 18 and links on quotations and invoices | no such list | New list "Stations" and a `station` field on imported quotations and invoices. |
| Repairs 3, maintenance request 1 | no | Read-only history lists. |

**Verify, import only if missing (the report shows it per type):**

| Group | Items | Notes |
|---|---|---|
| Accounting | journal entries 109, lines 3246, reconciliations 83, bank statement lines 29, partner bank accounts 22, analytic accounts 24, analytic lines 99, asset 1 | **Counts differ from the last import** (737 entries, 3236 items then). The preview explains it (for example 109 may be only the manual entries). Reconciliations, bank statement lines and analytic data are new history lists. Nothing is posted again. |
| Master data | taxes 22, payment terms 10, pricelists 2, product categories 141, vendor prices 1048, lots 37, product images 219, stock quantities (71 internal rows) | Stock on hand: WH/Stock only, as decided before. Lots and prices as history/detail of the product. |
| People | contacts and child contacts, addresses, VAT and CR numbers, employees 14 with photos, departments 4, job positions 6, employee contracts 14, payslips 6 | Child contacts link to the parent. Payslips and contracts are restricted to payroll roles. |
| Files and talk | documents 323 (with folders), **every** attachment, messages and emails 86, activities 81, discussions 3 | Attachments match by Odoo attachment id and checksum. Messages and activities become history on the record. |
| Templates | quotation template 1, email templates, custom print formats | **See section 5.** These are code, not data. |

## 4. The proof you asked for
A report (on screen and as a file) with **one table per data type**: Odoo count (from the backup), ServicePro count, difference, and a list of every record not imported with the reason. Plus total checks computed from **both sides**: sales, purchases, payments, customer and supplier balances, VAT, trial balance, stock quantities and value. Any difference is shown, not hidden. The same report is run again after the final delta import. The report is read-only.

## 5. Things that cannot be copied as data (decision needed)
* **Custom print formats** (Petromin, Abdul Latif Jameel, bilingual invoices with amount in words) and the **quotation and email templates** are Odoo report code (QWeb). They are stored in the backup but do not run in ServicePro. They must be **rebuilt** as ServicePro print layouts. To do that I need, for each one, **two or three sample PDFs** (a real issued document with the customer name hidden if you prefer). ServicePro already prints the amount in words in English and Arabic on its own invoices.
* **Accounting totals** can match only if the chart, entries and opening state are all imported. Today's known difference (ledger vs documents 249,143.78) is an accountant decision and stays reported, not "fixed" silently.

## 6. Before the first import (required)
1. **Database backup:** the production database is hosted elsewhere and is not backed up by us yet. Tell me where it is (Atlas or another provider). Then either install `mongodump` on the server or use the provider's snapshot, and do a **restore test** on staging (opens, counts match).
2. Confirm staging is a fresh copy of live data.
3. Approve this plan (section 7).

## 7. Decisions I need
1. Approve: read from the **backup zip**, not from CSV exports.
2. Approve the new history lists (vehicle service and contracts, project updates, planning shifts, repairs, maintenance requests, reconciliations, bank statement lines, analytic data) as **read-only history** (nothing posted, nothing recalculated).
3. Approve the **Knowledge** page extension (tree, formatting, images) and the new **Stations** list.
4. Confirm the print formats will be **rebuilt from sample PDFs** (send samples).
5. Send (by any safe way, not in chat): the backup zip onto the staging server, and the database host details.

## 8. Order of work and dates (if approved on 2 Jan)
| When | Work | You |
|---|---|---|
| by 3 Jan | Backup downloaded, 3 copies. Database backup method fixed | download, tell me the host |
| 3 to 7 Jan | Reader for the backup, count report (Odoo count per table), check the 30 Dec ids match | put the zip on staging |
| 7 to 12 Jan | Preview and import for the new and missing types, on staging. Tests on a synthetic dump | look at the preview |
| 12 to 16 Jan | Attachments, photos, knowledge, history. Proof report | check totals with the accountant |
| 16 to 18 Jan | Print formats and templates | sample PDFs |
| by 20 Jan | **Final backup and delta import**, proof report, live import after a fresh ServicePro backup and restore test | stop entering data in Odoo the day before |
| 20 to 23 Jan | Spare days. Keep the backup zip for good. | |

## 9. Progress
**Step 1 (built, tested on a made-up backup): the backup count report.** `server/tools/odoo-dump-report.js`. Reads the unzipped backup (`dump.sql` + `filestore`), changes nothing, and prints one line per data type: what Odoo said, what the backup holds, the table's total rows, and Match / DIFFERENT / NOT IN BACKUP. It also shows journal entry types, message types, attachments with no file in the filestore, the custom Stations table, and every other table that holds data, so nothing is missed. The output holds counts and table names only (safe to send).
```
mkdir -p /root/odoo-backup && cd /root/odoo-backup && unzip -q /path/to/odoo-backup.zip
cd /var/www/maintenanceerp && nice node server/tools/odoo-dump-report.js /root/odoo-backup --out /root/odoo-report.json
```
Keep `/root/odoo-backup` outside the app and data folders. Next: the preview and import for the types in section 3, starting with the ones that are new.

**Step 1b (built, tested): the same count inside the app, no typing on the server.** Settings > Data migration > **Check the Odoo backup** > **Count what is in the backup** reads the unzipped backup from `/root/odoo-backup` (or `DATA_DIR/odoo-backup`, or `ODOO_BACKUP_DIR`), admin only, read only, and shows the table on screen. Only those folders can be read. After the one deployment that installs it, the preview and the import are also done in the browser.

**Step 1c (built, tested): unzip from the page.** The same card lists the `.zip` files in `/root` (or the data folder, or beside `ODOO_BACKUP_DIR`) and has an **Unzip** button. It unzips into `/root/odoo-backup`, never overwrites (`unzip -n`), refuses if the backup is already there or if the disk is too small (needs 1.6 times the zip size free), drops any `../` path inside the zip, and only zips from that list can be chosen. Admin only.
