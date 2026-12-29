# Go-live checklist (Al Qamar Al Kubra Company)

Work down this list once, in order. Each line says who does it. Tick it off and keep the page.

## A. Server (IT person or hosting provider)

- [ ] A server and an address such as `servicepro.alqamar.com.sa` that points to it. HTTPS is required.
- [ ] A MongoDB database (Atlas or your own) and its connection string. The server will not start without `MONGODB_URL`.
- [ ] Install with `deploy/install-ubuntu.sh` or Docker (`deploy/README.md`). Use a long admin password. Do **not** set `DEMO_USERS=1`.
- [ ] Optional, for reading documents: create an API key at console.anthropic.com, set a monthly spend limit there, and put it in the server settings as `ANTHROPIC_API_KEY` (`/etc/servicepro.env` or `.env`). Restart. Never paste the key in chat or commit it. Without it, the document boxes ask you to type the details.
- [ ] Run `ADMIN_PASSWORD='...' bash deploy/check.sh https://your-address`. Every line must say OK.
- [ ] If the old server already holds records, run `deploy/update.sh` (it copies the old records into MongoDB once). Keep the old data folder until the rehearsal is finished.
- [ ] Back-ups: install MongoDB Database Tools so the nightly server backup includes the database and photos, set `BACKUP_COPY_TO` to a place off the server, press **Back up now** once and check it works; daily MongoDB back-up (`mongodump` or the host's back-ups) **and** a copy of `/var/lib/servicepro` (keys, files, portal settings). Do one test restore.

## B. Company set-up (administrator, first day)

- [ ] Sign in as `admin`, choose **EMPTY records**.
- [ ] Settings → Company profile → **Fill in company details**. Check every line against the certificates.
- [ ] Confirm which address goes on invoices. The VAT certificate shows 23447 (Muhammad bin Maslama); the National Address shows 23441 (Al Madinah Al Munawarah Branch Rd). ZATCA checks the VAT-registered address, so use the one registered with ZATCA.
- [ ] National Address proof ran out on 13/11/2026. Renew it at Saudi Post.
- [ ] Settings → Users: create office users and technicians. Give each person their own password and ask them to change it.
- [ ] Change the admin password if it was ever shared.
- [ ] Customers: choose each customer's **Document layout** (Standard, Regular, Petromin station, Abdul Latif Jameel).
- [ ] Add vehicles, parts, suppliers. Bring old data in with `docs/ODOO-MOVE.md`.

## C. ZATCA (administrator, cannot be done by anyone else)

- [ ] Open the Fatoora portal and create a **sandbox** (simulation) onboarding code. Never share the one-time code in chat or email.
- [ ] Integrations → ZATCA connection: run the five steps in the sandbox, send one standard invoice, one simplified invoice and one credit note, and see them accepted.
- [ ] Only then repeat with a production code and turn the connection on.
- [ ] Keep the private key backed up (it is in `/var/lib/servicepro`).

## D. Acceptance rehearsal (30 minutes, real server, with the customer present)

Follow `docs/DATA-ENTRY.md` "30-minute rehearsal", plus these:

- [ ] Create a customer, an asset, and a job from the wizard. Assign it to a technician.
- [ ] On the technician's phone: sign in, start duty (vehicle photos), open the job, add a part and an expense, finish it.
- [ ] Office: close the job sheet, review and issue the invoice (template layout for that customer), print the PDF, check the QR code.
- [ ] Record a customer payment. Check Receivables and the Accounts summary.
- [ ] Quotation → sales order → invoice for a station customer. Check the station fields appear.
- [ ] Create a project, tag an expense and a purchase order to it, check Costs and income.
- [ ] Upload a document (and a folder) in Documents. Open it as a technician: it must be refused.
- [ ] Open the app on a phone in the office view: tables should show as cards, no sideways scrolling.
- [ ] Switch the office language to Arabic and look at Quotations, Invoices, Customers, Projects.

## E. Phones

- [ ] Android: install the APK. It opens `https://api.alqamarsa.com` by itself. For the customer use your own signing key (`mobile/RELEASE.md`).
- [ ] iPhone: Safari → address → Share → Add to Home Screen. Allow camera, location and alerts.

## F. Hand-over

- [ ] Give the administrator `docs/HANDOVER.md`, `docs/DATA-ENTRY.md`, `docs/ZATCA.md` and this page.
- [ ] Agree who is called when something breaks, and how often back-ups are checked.
- [ ] Odoo: export all data **before** the Odoo plan ends (about 26 days after 28 Dec 2026). Keep the export files.

## What has been tested, and what has not

Tested here: all office pages, phone width, back-end rules and file storage, PDF output, job wizard, job close, customer payment, and the template layouts.
Not tested here (do these in section D): MongoDB hosting, the technician duty flow with the camera, Android background tracking, iPhone alerts, real PACC/Zycus portals, ZATCA sandbox, and the Android APK.
