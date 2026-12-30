# ServicePro – handover guide

For the company's administrator. It covers going live, the first day, daily care and what to do when something is wrong.

> **Going live? Start with `docs/GO-LIVE.md`**, a tick-list for the server, ZATCA, set-up and the acceptance rehearsal.

## 1. What you have

| Part | What it is |
|---|---|
| **Server** (`server/`) | One program that keeps all records, signs people in and updates every screen live. |
| **Office web app** | Opened in a browser at your server address. |
| **iPhone / any phone browser** | The same address, installed with *Share → Add to Home Screen*. |
| **Android app** (`mobile/ServicePro.apk`) | Opens the live system at `https://api.alqamarsa.com` (built in; no address to type). To point it at another server, change `server.url` in `mobile/capacitor.config.json` and rebuild (`mobile/RELEASE.md`). |
| **Client portal links** | New requests from PACC, Zycus and others become job sheets automatically. |

## 2. Going live (once)

1. Get a small server (Linux or Windows) and a web address such as `servicepro.yourcompany.com` pointing to it. **HTTPS is required** – iPhones block camera, location and microphone without it.
2. Install the server with one of the kits in `deploy/` (see `deploy/README.md`): Docker (`docker-compose.yml`) or Ubuntu (`install-ubuntu.sh`). Choose a long admin password.
3. Open `https://your-address`, sign in as **admin**.
4. A box asks how to start. Choose **OK = EMPTY records** for the real company. (Cancel loads the demo data and is for trials only.)
5. Set up **Settings → Company** (name, VAT number, CR, address, bank, logo) – it is blank on purpose and is printed on invoices.
6. **Back-up** (section 5) – set it up on day one.

## 3. First day set-up (in this order)

1. **Users** (Settings → Users): create each office user (*Admin* or *Admin (limited)* with the pages they may open) and each technician. For a technician choose **+ New technician**; the technician profile is created from the name.
2. **Customers**: *New customer* (documents are read for you) – then each customer's **equipment** and **contracts**.
3. **Vehicles, parts and suppliers**: add what you use.
4. **Phones**: give each technician their user name and password. Android: install `ServicePro.apk` (it opens `https://api.alqamarsa.com` by itself). iPhone: open the address in Safari → *Add to Home Screen*.
5. **Client portals** (Settings → Integrations → *Client portals*): see section 4.

Ask each person to change their password the first time (*Profile → Change password*). Changing a password signs that person out of their other devices. If someone forgets, an admin sets a new one in *Users*.

## 4. Client portals (PACC, Zycus…)

Each new request becomes a **job sheet** (status *New*, no technician) shown to the dispatcher, with the client's reference and text inside. A request is never created twice.

* Settings → Integrations shows each client with its **address and key**. The client's system (or an email forwarder such as Power Automate or Zapier: *when the portal email arrives → send a web request*) posts each request to that address with the key. Any field names work.
* Alternatively the server can sign in to the portal by itself every few minutes. That needs the settings in `connectors.json` (see `server/README.md`) and does not work if the portal asks for a one-time code or captcha. **Ask the client for emails or an API first** – it is more reliable.
* **Saved sign-in (you sign in yourself):** on the same card, press **Open portal**, sign in there by hand (any code or captcha is entered by you), open the page that lists requests, and copy that request's address and its *Cookie* (or token) from the browser's developer tools (F12 > Network). Paste both and press **Save sign-in**. The server then reads the list every few minutes with that sign-in. The portal ends the session after some hours or days; the card then shows **Sign in again** and someone must repeat these steps. The saved sign-in is stored only on the server (`connectors-session.json`) and is never shown again.
* If a link stops working the card shows **Problem** with the reason.

## 4b. ZATCA e-invoicing

Integrations → **ZATCA connection** (see `docs/ZATCA.md`). It is **off** until the administrator completes the five steps and turns it on. It must be tested in ZATCA's sandbox with their validator before real use.

## 5. Looking after it

* **Back-up:** the server saves a copy of records, accounts and settings **every day** in its `backups` folder (last 14 days). Records and photos live in MongoDB; photos are not in the daily copy, so back up MongoDB too. Uploaded documents are plain files in the data folder's `files` subfolder, so keep that folder (it is covered by `deploy/backup.sh`). Also copy the whole data folder to another machine or cloud storage every night (`deploy/backup.sh`). **If the server is lost without an outside back-up, the records are lost.**
* **Restore:** restore the MongoDB backup (`mongorestore` or your MongoDB host), then restart the server.
* **Backups:** the server backs up every night, and an admin can press **Back up now** (Settings > Backup and restore). A red card shows on the dashboard if backups stop. See `docs/SAFE-UPDATES.md` to set the copy to another place.
* **Deleted something by mistake:** Settings > Recycle bin. Deleted records stay there for 30 days and **Restore** puts them back with all their data (live server only).
* **Update the app:** `git pull` and `sudo bash deploy/update.sh` (copies the data first, checks the records afterwards, rolls back on a problem). Records are not touched. See `docs/SAFE-UPDATES.md`.
* **See what happened:** the server prints sign-ins, password changes and portal activity (Docker: `docker compose logs servicepro`; Ubuntu: `journalctl -u servicepro`).
* **Disk space:** photos and videos grow over time; keep at least 20 GB free.

## 6. Live location, alerts and offline use

* **Live location:** technicians' phones send their position while they are **on duty** (every few seconds while moving). The office sees them on **Live map** and **Crew**. The server keeps a daily trail in `data/tracks` for 120 days. A technician who has not shared a position is not shown; the map never guesses.
* **Android app (APK):** keeps sending the position and shows new-job alerts **even when the screen is locked or the app is closed**, as long as the technician is on duty. On first start the phone asks for **Location (Allow all the time)** and **Notifications**; both must be allowed. Some phone makers stop background apps: set the battery of ServicePro to *Unrestricted*.
* **iPhone (web app):** positions are sent **only while the app is open**; iPhone does not allow more. Lock-screen alerts work when the web app is **added to the Home Screen** and opened over **HTTPS**; tap *Turn on alerts* on the home screen once.
* **Offline:** the app keeps a saved copy of the company records on the phone. With no signal it still opens, shows that copy, and keeps your entries; they are sent when the signal returns. Signing out wipes that copy from the phone.
* **Change history:** *Activity log* shows, below the log of this device, who changed what on any device (kept on the server in `data/audit`, one file per month).
* **Server rules:** a technician cannot change another technician's job, delete jobs, customers or equipment, or edit an issued invoice, even with a modified phone.

## 6b. Projects and documents

* **Projects** (menu: Projects). A project has a customer, manager, dates, budget and status, and a task board with four stages (New, In progress, Review, Done). **My tasks** lists every task given to you, across all projects. Due dates show on the calendar.
* **Project costing.** On the project page, *Costs and income* adds up what you type there **and** every expense, purchase order and invoice that you tag with the project (a *Project* field on the expense form, a *Project* column on Purchase orders, a *Project* field when you review an invoice). Draft invoices are not counted as income until they are issued.
* **Documents** (menu: Documents). On a live server, files up to 200 MB each are stored as plain files in the server's `files` folder (not inside the records), so hundreds of scans do not slow the app. Use *Upload a folder* to bring a whole folder in; the folder name is kept. Technicians cannot see or open documents or projects.
* **Moving from Odoo.** See `docs/ODOO-MOVE.md`.

## 6c. Document layouts and list screens

* **Document layout per customer.** On a customer's card choose *Document layout*: **Standard**, **Regular**, **Station (Petromin)** or **Abdul Latif Jameel**. Quotations, pro forma invoices and tax invoices for that customer then use the matching sheet. Station layouts add Complaint no., Station no., Station name, Unit and Location fields on the quotation; for a draft invoice they can be typed on the invoice itself. Every sheet has English and Arabic headings, the amount in words, the ZATCA QR code (tax invoice) and a footer with phone, email, VAT number and bank.
* **List screens.** Quotations, Sales orders, Invoices, Customers and Projects open as a list with a **New** button, a search box with filter chips, a filter menu, a pager (1-80 / N) and a list or board switch. Click a row to open the record. *Customers* opens the customer card under the list; *Projects* opens the project board and **All projects** returns to the list.
* **Company details.** Settings → Company profile → *Fill in company details* loads Al Qamar's registered details (VAT, CR, address, bank, logo). Check them against the certificates.
* **Reading documents.** The *Attach documents* boxes on New customer, New supplier and New employee read ID cards, CR, VAT and National Address papers and fill the form. Reading runs on the server with `ANTHROPIC_API_KEY` (see `docs/GO-LIVE.md`). The photos are sent to Anthropic for the reading and are not kept by ServicePro. Office users only; at most 30 readings per user every 10 minutes. Always check the filled fields.
* **Phones.** On a narrow screen tables become stacked cards, so nothing scrolls sideways.

## 7. Good to know (limits)

* Alerts and positions need the phone to have data at that moment; nothing is lost while offline, it is sent later.
* Fleet vehicle tracking without a technician phone needs a GPS box that is not connected.
* Two people creating a record with the same number at the same moment: the second is asked to repeat the step.
* The server controls **who may open or change which part** (technicians cannot see accounts, payroll or quotations) and the rules above. Calculations run inside the app, so give admin access only to people you trust.
* Demo accounts and sample data exist only when you choose them. Never run the server with `DEMO_USERS=1` for real use.
* The `ServicePro.apk` in the repository is signed with a development key. For the client use your own key: see `mobile/RELEASE.md`. Entering real data: see `docs/DATA-ENTRY.md`.
* Not yet tested on real phones or a real host: Android background tracking, iPhone alerts over HTTPS, the Docker/Ubuntu kit and the client portal links against the real PACC and Zycus systems.
