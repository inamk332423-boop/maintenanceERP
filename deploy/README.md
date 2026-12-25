# Installing the ServicePro server

You need a server with a public address (domain name) – any cloud server with 1 CPU, 1 GB memory and 20 GB disk is enough for a small team.

## Option A – Docker (simplest)

```
cd deploy
copy .env.example .env      (Linux: cp .env.example .env)   then edit .env: DOMAIN and ADMIN_PASSWORD
docker compose up -d
```
Open `https://<your domain>`. The HTTPS certificate is obtained automatically. Records live in the `servicepro-data` volume.

## Option B – Ubuntu / Debian without Docker

From the project folder:
```
sudo DOMAIN=servicepro.yourcompany.com ADMIN_PASSWORD='a-long-password' bash deploy/install-ubuntu.sh
```
It installs Node.js and Caddy (HTTPS), creates the service and starts it. Records live in `/var/lib/servicepro`.

## Option C – a Windows machine
Install Node.js 18+, run `server\start-server.bat`, and put an HTTPS front door in front of port 8080 (for example Caddy, or a company reverse proxy). Without HTTPS, iPhones cannot use camera or location.

## After installing
* Read `docs/HANDOVER.md`.
* Set up the nightly copy: `deploy/backup.sh`.
* `https://<domain>/api/health` must answer `{"ok":true,...}`.

These kits were written to the standard layouts but have not been run on a live Linux server or Docker host by the developer; do a trial install first.
