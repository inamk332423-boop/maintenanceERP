# ServicePro – handover guide

For the company's administrator. It covers going live, the first day, daily care and what to do when something is wrong.

## 1. What you have

| Part | What it is |
|---|---|
| **Server** (`server/`) | One program that keeps all records, signs people in and updates every screen live. |
| **Office web app** | Opened in a browser at your server address. |
| **iPhone / any phone browser** | The same address, installed with *Share → Add to Home Screen*. |
| **Android app** (`mobile/ServicePro.apk`) | Opens the same live system; enter the server address once. |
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
4. **Phones**: give each technician their user name and password. Android: install `ServicePro.apk`, type the server address once. iPhone: open the address in Safari → *Add to Home Screen*.
5. **Client portals** (Settings → Integrations → *Client portals*): see section 4.

Ask each person to change their password the first time (*Profile → Change password*). Changing a password signs that person out of their other devices. If someone forgets, an admin sets a new one in *Users*.

## 4. Client portals (PACC, Zycus…)

Each new request becomes a **job sheet** (status *New*, no technician) shown to the dispatcher, with the client's reference and text inside. A request is never created twice.

* Settings → Integrations shows each client with its **address and key**. The client's system (or an email forwarder such as Power Automate or Zapier: *when the portal email arrives → send a web request*) posts each request to that address with the key. Any field names work.
* Alternatively the server can sign in to the portal by itself every few minutes. That needs the settings in `connectors.json` (see `server/README.md`) and does not work if the portal asks for a one-time code or captcha. **Ask the client for emails or an API first** – it is more reliable.
* If a link stops working the card shows **Problem** with the reason.

## 5. Looking after it

* **Back-up:** the server saves a copy of records, accounts and settings **every day** in its `backups` folder (last 14 days). Photos are in `blobs`. Also copy the whole data folder to another machine or cloud storage every night (`deploy/backup.sh`). **If the server is lost without an outside back-up, the records are lost.**
* **Restore:** stop the server, put the saved data folder back, start it.
* **Update the app:** replace `index.html` and `server/` with the new version and restart. Records are not touched.
* **See what happened:** the server prints sign-ins, password changes and portal activity (Docker: `docker compose logs servicepro`; Ubuntu: `journalctl -u servicepro`).
* **Disk space:** photos and videos grow over time; keep at least 20 GB free.

## 6. Good to know (limits)

* The phone needs a connection. If it drops, work already entered stays on the screen and is sent when the signal returns; do not close the app meanwhile. Opening the app with no signal is not supported yet.
* Alerts reach a technician while the app is open; there are no lock-screen notifications yet.
* The live map is a demonstration; real vehicle tracking needs a GPS source that is not connected.
* Two people creating a record with the same number at the same moment: the second is asked to repeat the step.
* The server controls **who may open or change which part** (technicians cannot see accounts, payroll or quotations). Calculations and checks run inside the app, so give admin access only to people you trust.
* Demo accounts and sample data exist only when you choose them. Never run the server with `DEMO_USERS=1` for real use.
* The Android file is signed with a development key: fine for installing on your own phones, not for the Play Store (that needs your own release key).
