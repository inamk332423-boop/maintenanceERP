# Handover checklist (one page)

Live server: `https://api.alqamarsa.com`. Tick each box in order. Details: `docs/GO-LIVE.md`, `docs/SAFE-UPDATES.md`, `docs/HANDOVER.md`.

## A. Update the live server (about 20 minutes, a quiet moment)
- [ ] Make sure MongoDB Database Tools (`mongodump`) are installed: https://www.mongodb.com/docs/database-tools/installation/
- [ ] On the server: `git pull`, then `sudo bash deploy/update.sh`
- [ ] Read the two lines "Records before / after the update". After must be the same or more. The script rolls back by itself if not.
- [ ] `bash deploy/check.sh https://api.alqamarsa.com` shows no FAIL
- [ ] Sign in as admin. Open a customer, an invoice and Payroll > Employees. They look right.

## B. Server settings (`/etc/servicepro.env`, then `sudo systemctl restart servicepro`)
- [ ] `ANTHROPIC_API_KEY` set (reads Iqama, ID, CR and VAT documents)
- [ ] `BACKUP_COPY_TO` set to a folder **off this server** (network drive or synced cloud folder)
- [ ] MongoDB host keeps its own backups (for example Atlas), switched on

## C. Backups proven (do not skip)
- [ ] Settings > Backup and restore > **Back up now**. Status turns green, both files listed.
- [ ] The files also appear in the `BACKUP_COPY_TO` folder
- [ ] Download the database file. Restore it once on a spare machine with `mongorestore --gzip --archive=<file> --drop` and open the app there
- [ ] Copy `/var/lib/servicepro` (keys, ZATCA key, portal settings) to a safe place

## D. Rehearsal with real data
- [ ] Import the real customers, employees, vehicles and suppliers (Reports > Excel export and import). Preview first, then import.
- [ ] Create one job sheet, close it, issue an invoice, record a payment
- [ ] Add one employee with the New employee button (custom number, mobile, document read, technician login)
- [ ] Delete a test supplier, find it in Settings > Recycle bin, restore it
- [ ] A technician signs in on a real phone: starts duty (camera, location), finishes a job

## E. Company papers and e-invoicing
- [ ] Company profile complete. National Address proof **expired 13/11/2026**: renew it.
- [ ] Confirm the postal code: VAT certificate says 23447, National Address says 23441. Use the correct one.
- [ ] ZATCA: onboard in the sandbox first. You enter the one-time code yourself. Then production.
- [ ] Client portals (PACC, Zycus): sign in once from Integrations, test a request

## F. Phones
- [ ] Android app opens `https://api.alqamarsa.com`. For the customer, make the release signing key (`mobile/RELEASE.md`) and rebuild.
- [ ] iPhone: add to Home Screen from Safari, allow alerts

## G. Before the old system goes
- [ ] **Export all Odoo data before the plan ends (about 23 January 2027)**
- [ ] Check imported counts against the Odoo export (customers, vehicles, employees, suppliers)

## H. Hand over
- [ ] Admin passwords changed to the customer's own, written down safely, test users removed
- [ ] Customer admin knows: Back up now, Recycle bin, how to update (`deploy/update.sh`), who to call
- [ ] Never: delete `/var/lib/servicepro`, run `docker compose down -v`, change `MONGODB_URL` or database name, or update without the backup step

Signed off by: ______________  Date: ____________
