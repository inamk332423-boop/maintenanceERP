# ServicePro live server

One small Node.js program that keeps the company's records in one place, so the office computers, the iPhone web app and the Android app all show the same live data.

```
Office computer (browser) ─┐
iPhone (Add to Home Screen) ├──►  ServicePro server  ──►  MongoDB  (your records)
Android app (ServicePro.apk)┘
```

## 1. Run it

Needs Node.js 20.19 or newer and a MongoDB database (your own or MongoDB Atlas).

```
cd server
npm ci
set MONGODB_URL=mongodb://localhost:27017/servicepro
set ADMIN_PASSWORD=ChooseAStrongOne1
node server.js
```

Open `http://localhost:8080`. Sign in as **admin**. The first time, a box asks how to start: **OK = empty records** (for a real company) or **Cancel = the sample demo records** (for trials). After that every change is saved on the server and sent to every signed-in device within a second or two.

Settings (environment variables): `MONGODB_URL` (required), `MONGODB_DB`, `PORT` (8080), `ADMIN_PASSWORD` (if not set, a random one is printed on the first start), `DATA_DIR` (keys, portal settings and daily backups, default `server/data`), `TOKEN_SECRET` (kept automatically in the data folder), `DEMO_USERS=1` (adds the sample office and technician accounts with simple passwords – for trials only, never for real use).

Create the real office and technician accounts from **Settings → Users** after signing in as admin.

## 2. Put it on the internet (needed for phones outside the office)

iPhones only allow the camera, location and microphone on **https** addresses, so the server needs a domain name with HTTPS. The simplest ways:

* A small cloud server (any provider) with Caddy in front: put `servicepro.yourcompany.com { reverse_proxy localhost:8080 }` in a Caddyfile and Caddy gets the certificate by itself.
* Or Docker: `docker build -t servicepro -f server/Dockerfile .` then `docker run -d -p 8080:8080 -v servicepro-data:/data -e MONGODB_URL=... -e ADMIN_PASSWORD=... servicepro`.
* For a quick test from a phone on the same Wi-Fi you can use `http://<computer-ip>:8080` (Android app works; iPhone camera does not).

### MongoDB

The server does not start without it. Set `MONGODB_URL` to the connection string (for example in `server/.env`, started with `node --env-file=.env server.js`) and the records, accounts, photos, change history and positions are kept in MongoDB.

* The database is the one named in the connection string, else `servicepro`; `MONGODB_DB` overrides both. All collections start with `sp_` (records are in `sp_items`).
* The first start with an empty database copies in whatever an older, file-based server kept in the data folder. The files are left alone and are not updated after that.
* A change is answered as saved only after MongoDB has it. If MongoDB is unreachable the API answers 503 and the app sends the change again later.
* Run **one** server per database. It works from memory, so records edited directly in MongoDB are not seen until a restart and may be overwritten.
* The data folder is still needed for `secret.key`, `vapid.json` and the portal settings (`connectors*.json`), and for the daily backups.
* Back up with `mongodump`: the daily backup has the records and accounts, but not the photos.

An admin can also open `/api/export` for a copy of the records.

## 3. iPhone

Open the https address in **Safari** → Share → **Add to Home Screen**. It opens full screen like an app. Sign in with the technician account.

## 4. Android app

`mobile/ServicePro.apk` – copy it to the phone and open it (allow "install unknown apps" once). On first start type the server address once. The app then opens the live system; camera, microphone and location work. To rebuild it: install Android Studio's SDK, then `cd mobile && npm install && npx cap sync android` and `cd android && gradlew assembleDebug`.

The APK is signed with a debug key, which is fine for installing on your own staff phones. For the Play Store it needs a release key.

## What to know

* Opened from this server the app is live. Opened any other way (the old `start.bat`) it still works alone in that one browser, as before.
* The phone needs a connection to the server. If the signal drops, changes made meanwhile are kept on the screen and are sent when it returns; do not close the app while offline.
* Business rules run in the app; the server checks who is signed in and which parts each role may write (technicians cannot write accounts, payroll, quotations, integrations). It is not a full row-level security system.
* The live map positions are still the demo simulation (not synced); alerts reach a phone while the app is open (no lock-screen push yet).

## 5. Client portals (PACC, Zycus and others)

Each new request or purchase order from a client portal becomes a **job sheet** (status *New*, no technician yet) on its own; the dispatcher then assigns it. The job sheet keeps the portal name, the portal's reference number and the request text. A request is never created twice.

Settings are in `<data folder>/connectors.json` (created on first start, with one entry for PACC and one for Zycus). Three ways to feed it:

1. **Inbound** (best, runs unattended): the client's system, or an email forwarder (Power Automate / Zapier / Make: "when an email arrives from the portal → POST"), sends each request as JSON to  
   `POST https://<your server>/api/inbound/pacc` with header `X-Portal-Key: <the portal's key from connectors.json>`.  
   Any field names are understood (reference, subject/title, description, location, priority, date, requester, phone); an email can simply be sent as `{"subject": "...", "body": "...", "from": "..."}`.
2. **Reader** (signs in by itself): in `connectors.json` set `reader.enabled` to true, and fill the portal's sign-in address, the user name and password (or set the environment variables `PACC_USER` / `PACC_PASS`), and the address that returns the request list. Runs every few minutes. It cannot pass a captcha or a one-time sign-in code. Use `reader.map` to name a field the automatic matching misses, for example `"map": {"ref": "ticket.no"}`.
3. **Run now**: an admin can call `POST /api/connectors/pacc/run`; `GET /api/connectors` shows when each portal last worked and the last error.

Restart the server after editing `connectors.json`. Keep that file private: it holds the portal keys and any portal password.

## 6. More settings and safety

`TRUST_PROXY=1` (behind Caddy/nginx, so sign-in limits use the real address), `HTTPS=1` (adds the secure-connection header), `CORS_ORIGIN` (only if another web address must call the API; off by default).  
A copy of records, accounts and settings is saved every day in `<data>/backups` (last 14 days). Copy the data folder regularly (`deploy/backup.sh`) and back up MongoDB itself, which holds the photos.  
Installing on a hosting server: see `deploy/README.md`. Day-to-day guide for the administrator: `docs/HANDOVER.md`.
