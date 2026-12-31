# Phase 0: back up, restore on a test copy, prove it, then run the read-only reports

Nothing here changes live data. The only things you write are copies on another machine.
Replace the folder names with yours (the data folder is the server's `DATA_DIR`; with the usual install it holds `files`, `backups`, `audit`).

## 1. Take the backup (on the server)
1. In ServicePro: Settings > Backups > **Back up now**. Wait until it says done. This makes `records-<time>.json.gz` (all records) and, if `mongodump` is installed, `mongo-<time>.archive.gz` (database with photos).
2. Copy the **whole data folder** to another machine, including `files` (the uploaded Documents) and `backups`:
   `tar -czf servicepro-data-$(date +%F).tar.gz -C <DATA_DIR> .`  then copy the .tar.gz away (scp, a USB drive or cloud storage).
3. Also dump the database if `mongodump` is installed: `mongodump --uri "<MONGODB_URL>" --archive=servicepro-db-$(date +%F).archive.gz --gzip`
4. Write down the counts on the live system for later: Settings > Data migration (counts), Documents (number of files), and the output of `ls <DATA_DIR>/files | wc -l`.
5. Do **not** clear any browser that was used to upload documents; its local data may help recovery.

## 2. Restore on a test machine and prove it opens
1. Install the same code on a test machine (`git clone`, `npm install` in `server`).
2. Unpack the data folder: `mkdir test-data && tar -xzf servicepro-data-<date>.tar.gz -C test-data`
3. Restore the database (if you have the dump): `mongorestore --uri "<TEST MONGODB URL>" --archive=servicepro-db-<date>.archive.gz --gzip`
4. Start it with a **different port and a different database name**, never the live ones:
   `DATA_DIR=<test-data> PORT=8099 MONGODB_URL=<TEST URL> MONGODB_DB=servicepro_test node server.js`
5. Sign in on `http://localhost:8099`, open Sales, Purchasing, Documents and Accounting, and check the counts you wrote down in step 1.4.
6. Compare the two backups: `node server/tools/snapshot-compare.js <live records-*.json.gz> <test records-*.json.gz>` (after pressing Back up now on the test copy). "Nothing removed or changed" proves the restore is complete.

## 3. Run the read-only reports on the copy (send me the output)
```
node server/tools/accounting-report.js <records-*.json.gz> --year 2026 --out accounting-report.md
node server/tools/doc-audit.js <records-*.json.gz> <test-data>/files --csv orphans.csv
```
Both only read. Send me `accounting-report.md` and the first 12 lines of the document audit. They contain business figures, so share them only as you see fit.

## 4. What I compare them with (from Odoo, as of 31 Dec)
Aged Receivable, Aged Payable, Trial Balance, Tax Report (VAT) and Stock Valuation. Export them from Odoo as Excel or PDF.

## After every later change
Take a records backup before and after, then run `snapshot-compare.js before after`. Stop and restore if anything is removed or changed that you did not expect.
