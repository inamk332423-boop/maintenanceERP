# Installing the ServicePro server

You need a server with a public address (domain name) – any cloud server with 1 CPU, 1 GB memory and 20 GB disk is enough for a small team.

## Option A – Docker (simplest)

```
cd deploy
copy .env.example .env      (Linux: cp .env.example .env)   then edit .env: DOMAIN, ADMIN_PASSWORD and MONGODB_URL
docker compose up -d
```
Open `https://<your domain>`. The HTTPS certificate is obtained automatically. Records live in MongoDB; keys, portal settings and daily copies are in the `servicepro-data` volume.

## Option B – Ubuntu / Debian without Docker

From the project folder:
```
sudo DOMAIN=servicepro.yourcompany.com ADMIN_PASSWORD='a-long-password' MONGODB_URL='mongodb+srv://...' bash deploy/install-ubuntu.sh
```
It installs Node.js and Caddy (HTTPS), creates the service and starts it. Records live in MongoDB (`MONGODB_URL`); keys, portal settings and daily copies are in `/var/lib/servicepro`.

## Option C – a Windows machine
Install Node.js 20.19+, put `MONGODB_URL` and `ADMIN_PASSWORD` in `server\.env`, run `server\start-server.bat`, and put an HTTPS front door in front of port 8080 (for example Caddy, or a company reverse proxy). Without HTTPS, iPhones cannot use camera or location.

## Before you start (checklist)
1. **Domain name** (e.g. `servicepro.yourcompany.com`) with an *A record* pointing to the server's public IP. Wait until it resolves (`nslookup <domain>`).
2. **Ports 80 and 443** open on the server and in the cloud provider's firewall. Port 80 is needed to obtain the certificate.
3. A long **admin password** you will keep safe, and a **MongoDB** connection string (your own server or MongoDB Atlas) that accepts connections from this server's IP address. There are no demo users unless you ask for them.
4. Copy this whole project folder to the server (e.g. `scp -r` or `git clone https://github.com/inamk332423-boop/maintenanceERP.git`).

## After installing
* Run the check from any computer: `bash deploy/check.sh https://<domain>` (add `ADMIN_PASSWORD='...'` in front to test sign-in too). Every line must say OK.
* Phones: open `https://<domain>` once in the browser, sign in, and add it to the Home Screen (iPhone: Share > Add to Home Screen). Android: install `mobile/ServicePro.apk`, enter the same address once.
* **Updating later:** Ubuntu: `git pull` then `sudo bash deploy/update.sh` (it copies the data first, checks the record count afterwards and rolls back by itself). Docker: take a `mongodump` first, then `git pull` and `docker compose up -d --build`. Details and the rules for changing the code: `docs/SAFE-UPDATES.md`.
* Optional `PUSH_CONTACT=mailto:it@yourcompany.com` (in `.env` or `/etc/servicepro.env`) is the contact shown to phone-alert services.
* Read `docs/HANDOVER.md`.
* Set up the nightly copy: `deploy/backup.sh`.
* `https://<domain>/api/health` must answer `{"ok":true,...}`.

These kits were written to the standard layouts but have not been run on a live Linux server or Docker host by the developer; do a trial install first.
