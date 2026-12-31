# Server-assigned numbers (Phase 1)

## What changed
Invoices, payments, receipts, quotations and sales orders now take their number **from the server** at the moment they are created.
Two screens can no longer use the same number, and the number you see is the number the record keeps.

| Document | Number | Counter |
|---|---|---|
| Invoice | `INV2026-0042` | one per year, restarts each year |
| Receipt | `RC2026-0010` | one per year |
| Payment | `PAY-0018` | one running counter |
| Quotation | `QT00013` | one running counter |
| Sales order | `SO2026-0004` | one per year |

How it works (`POST /api/next`, hidden SEQ counters on the server):
- The number is always **above every number already in the data** (the server scans the data on each request), so it can never repeat an existing one, including one made by an old browser.
- A retry of the same request returns the same number. A screen that did not use its number hands it back, but only if nobody took a later one, so there is no gap.
- Counters only go up (apart from handing back an unused number). Browsers cannot read or set them. Every number given is in the activity log (`number`).
- The old counters are kept in step, so an old browser or a phone that has not refreshed cannot reuse a number.
- Nothing existing is renumbered, changed or deleted. Imported Odoo numbers are never read or changed.

## What you will notice
- Creating these documents needs a connection. With no connection the app says "This needs a connection to get the next number" and creates nothing. Drafts you already have are not affected.
- When the server is not used at all (demo / not connected), the old local counters still work.

## Not covered yet
- Jobs, purchase orders, parts, assets, employees, expenses, payment requests, stock requests and other numbers still use the browser counters, with the existing "keep both" protection if two collide.
- The ZATCA invoice counter (ICV) and previous-invoice hash chain are still built in the browser. They must move to the server **before** ZATCA is switched on, because the hash of each invoice depends on the one before it. Nothing is sent to ZATCA today.

## Deploy
1. Take a backup (Backup page, **Back up now**) and keep a copy off the server.
2. `cd /var/www/maintenanceerp && git pull origin main && pm2 restart maintenanceerp && pm2 save`, then hard-refresh every browser.
3. Create one invoice, one payment, one quotation. Check the numbers continue from the last ones you had.
4. Compare record counts before and after with `server/tools/snapshot-compare.js`: nothing is missing or changed.

## Rollback
Set `SERVER_NUMBERS=0` and restart (`pm2 restart maintenanceerp --update-env`). The server stops handing out numbers and the browsers number as before. Numbers already given stay; nothing is removed.

## Tests
`node server/tests/numbers.test.js` (40 requests at once, retry, hand-back, restart, rights, off switch) and
`node server/tests/numbers-browser.test.js` (two browsers create 12 invoices and a payment at once; offline creates nothing).
