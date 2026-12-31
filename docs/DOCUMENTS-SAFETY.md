# Documents: what went wrong on 31 Dec, what changed, and how to check

## What went wrong
Each browser made its own document ids (`DC-0011`, `DC-0012` ...) from a counter it keeps itself. Two browsers (or a stale browser) used the same numbers.
The server either overwrote the existing record with the new one (same id, different file), or refused the new one, and the browser then
reloaded the server's list and dropped it. The uploaded file stayed on the server disk with no record pointing to it.

This was reproduced in a test: two browsers uploading 1,000 files together left only 477 records on the server with the old code.

## What changed
* A document's id is now made from the server's own unique file id (`DC-<file id>`), so two browsers can never produce the same id.
* If a stale browser still sends an existing id for a different file, the server keeps **both** (the old record untouched, the new file saved as its own record) and logs it.
* Deleting a document in the app moves the record to the Recycle bin. The file is **kept**. The file is removed only when an administrator permanently deletes it from the Recycle bin.
* Every upload stores a SHA-256 checksum. `GET /api/files/verify` re-checks all files.
* `GET /api/files/audit` (admin) counts files on disk, records, orphan files (no record) and records with a missing file.
* `POST /api/files/recover` (admin) adds a record for every orphan file (name, size, uploader and date from the file; folder "Recovered files"). It only adds. Running it twice adds nothing the second time.
  In the app: Documents → **Check and recover files**.
* The backup now keeps 30 copies by default (`BACKUP_KEEP`), and copies every uploaded file into `backups/uploads` and, when `BACKUP_COPY_TO` is set, into `<BACKUP_COPY_TO>/uploads`. The copy only adds files; it never deletes or overwrites.

## Before you deploy (do this on the server, in this order)
1. Copy the whole data folder (including `files` and `backups`) and take a `mongodump`, to another machine.
2. Check the copy: `node server/tools/doc-audit.js <records-*.json.gz> <files folder> --csv orphans.csv` (read-only).
3. Deploy, then open Documents → Check and recover files → Check now. Compare with step 2. Only then press the "Add files back to the list" button.
4. Press Verify checksums. Files uploaded before this update have no checksum yet, so they are counted as "no checksum yet".

## Tests (run on any machine, never use live data)
* `node server/tests/documents.test.js` – two clients, 1,000 files, unique ids, checksums, stale-id clash, delete and restore, recovery, backup copy.
* `DOC_TEST_FILES=500 node server/tests/documents-browser.test.js` – the same through two real browsers (needs Playwright).
