# Safe updates: no data loss

Updating the software replaces the **program** (`index.html` and `server/`). The customer's **records** live in MongoDB and in the server's data folder, and an update never has to touch them. This page lists the safeguards built in and the rules for whoever changes the code.

## What protects the data (built in)

| Guard | Where | What it does |
|---|---|---|
| Copy before every update | `deploy/update.sh` | Counts the records, copies the data folder, makes a full MongoDB copy with `mongodump` (photos included) and keeps the old program files in `/opt/servicepro-previous`. Stops if the copy fails. |
| Automatic roll back | `deploy/update.sh` | After the restart it checks that the server answers and still has **at least as many records**. If not, it puts the old program back by itself. |
| Safety copy on every new version | `server/server.js` | The first start after the code changed saves all records to `<data>/backups/safety/<time>-before-update` (the last 20 are kept), before anything else happens. |
| Wrong database refused | `server/server.js` | If the last run had records and the database is now empty (wrong `MONGODB_URL` or `MONGODB_DB`), the server **stops** and changes nothing. Start once with `ALLOW_EMPTY_DATABASE=1` only if an empty database is really intended. |
| Copy before a mass change | `server/server.js` | A push that deletes 20 or more records, or removes fields from 50 or more, saves a copy first (at most one every 10 minutes). |
| Nightly server backup | `server/backup.js`, Settings > Backup and restore | Every night (02:00 server time, `BACKUP_HOUR`) and whenever an admin presses **Back up now**: a records file and, when MongoDB Database Tools (`mongodump`) are installed, a full database copy with photos. The newest 14 of each are kept (`BACKUP_KEEP`). Admins can download them from the same page. |
| Copy to another place | `BACKUP_COPY_TO` | Every new backup file is also copied to that folder (a mounted network drive or a synced cloud folder) and checked by size. |
| Warning when backups stop | Dashboard (admins) | A red card appears when there has been no successful backup for 36 hours or the last one failed. |
| Recycle bin | `server/server.js`, Settings > Recycle bin | A customer, supplier, employee, invoice, job sheet, vehicle, project and other business records deleted on any screen are kept on the server for 30 days. Admins and limited admins can restore them; only a full admin can delete them forever. Restoring is refused if a record with the same number already exists. It does not cover edits to a record (the activity log shows those) or busy lists such as alerts. |
| Daily copy | `server/server.js` | `<data>/backups/<date>`, 14 days kept. |
| Phones keep their saved copy | `index.html` | Changing the data version no longer clears a browser's saved data, so changes a phone has not sent yet are not lost. |

`/api/health` shows `records` (number of records) and `code` (which program version runs). `deploy/update.sh` uses them.

## Server backups

* **Where:** Settings > Backup and restore > **Server backups**. It shows the last result, a **Back up now** button and the saved files with **Download**. Files are also in `<data folder>/backups/files` on the server.
* **Two kinds of file:** `records-<time>.json.gz` (all records, readable, no passwords or private keys) and `mongo-<time>.archive.gz` (the whole database with photos, restore with `mongorestore --gzip --archive=<file> --drop`). The database copy needs **MongoDB Database Tools** on the server: https://www.mongodb.com/docs/database-tools/installation/. Without it the page says so and only the records file is made.
* **Docker:** the standard image does not include `mongodump`. Use your MongoDB host's own backups there (for example Atlas), and `BACKUP_COPY_TO` for the records file.
* **Off-site:** set `BACKUP_COPY_TO=/path/to/folder` in `/etc/servicepro.env` (Docker: `.env`) and restart. Point it at a mounted network drive or a cloud-synced folder (for example an `rclone mount`). The copy is checked by size, and the page shows if it failed. Old files in that folder are not deleted by the server.
* **Settings:** `BACKUP_HOUR` (0 to 23, default 2), `BACKUP_KEEP` (default 14), `BACKUP_COPY_TO`, `MONGODUMP_BIN` (full path to `mongodump` if it is not on the PATH).
* **Downloaded files hold all company data.** The download link works once, for one minute, and only for admins. Private keys and the ZATCA key are never downloadable from the app: copy `/var/lib/servicepro` yourself.
* **Test it before handover:** press Back up now, download the database file, and restore it once onto a spare machine.

## Updating

```
git pull
sudo bash deploy/update.sh
```

* If `mongodump` is not installed the script stops. Install it (`apt install mongodb-database-tools`) or, if your MongoDB host keeps backups you trust, run `sudo SKIP_MONGODUMP=1 bash deploy/update.sh`.
* Docker installs: run `mongodump --uri="<MONGODB_URL>" --gzip --archive=backup.gz` first, then `docker compose up -d --build`. Never use `docker compose down -v`.

## Going back

* **Program only:** the old program is in `/opt/servicepro-previous`. `update.sh` restores it by itself when the check fails.
* **Records:** `mongorestore --uri="<MONGODB_URL>" --gzip --archive=/backups/mongo-<time>.gz --drop`. The `state.json` files in `backups/safety` are readable copies for looking at what was there; use the MongoDB copy to restore.

## Rules for changing the code

1. **Only add.** A new field gets a default when it is missing. Old records must keep working without it.
2. **Never rename or remove a stored field** (anything in `emps`, `FLEET`, `suppliers`, customers, jobs and so on) in the same release that stops writing it. First read both names for one or more releases, then remove.
3. **A change in how data is stored needs a migration** that runs on the server, is safe to run twice, and starts with `safetyCopy('before-migration')`.
4. **Never delete saved data automatically** in the browser or on the server because a version changed. Show a message and let a person decide.
5. **Never add a "clear all" that runs by itself.** Clearing is an admin action with a confirmation, on the first start only.
6. Run `node server/tests/update-safety.test.js` before every release. It restarts the real server as an update, deletes in bulk and starts it on an empty database, and fails if records disappear or a guard does not fire.
7. Update on a quiet moment, and after the update open the app and check a customer, an invoice and the employee list.
