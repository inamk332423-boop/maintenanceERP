# maintenanceERP

Prototype of a field-service and equipment maintenance platform for a Saudi service company ("ServicePro").

Flow: lead, site visit, site report, quotation, job assignment to a technician, completion report with before/after photos and customer signature, ZATCA tax invoice (A4), payment, purchases, inventory and reports. English and Arabic (RTL).

## Run
Open `index.html` in a browser. It is a single self-contained file with sample data. No build step.

## Sign in and roles
The app opens on a sign-in screen. Demo accounts (also listed on the screen):

| Username | Password | Role |
|---|---|---|
| admin | Admin@123 | Admin: everything, including Settings > Users |
| office | Office@123 | Admin (limited): only the sections an admin ticks for them |
| ahmed, faisal, omar | Tech@123 | Technician: technician app only, own jobs |

Admins manage accounts under Settings > Users. Accounts live in the browser only and the password check runs in the page, so this is a prototype of the flow, not real security. A real deployment needs server-side authentication and authorization.

## Accounts
Accounting > Accounts holds a chart of accounts under the five main heads (Assets, Liabilities, Equity, Revenue, Expenses), double-entry journal entries (must balance; posted entries are reversed, not edited), a per-account ledger with running balance, and a trial balance with the accounting-equation check. Clicking the Accounting heading opens an overview with total sales, total purchases, net profit, receivable, payable, VAT position, cash and bank, and a profit and loss statement (filter: all time, this month, this year). The same page lists the banks you can work with online (Al Rajhi, SNB, Riyad, Alinma). Receiving money, paying a supplier and recording a purchase bill post journal entries automatically, and paying an invoice from the Invoices page posts to the accounts too. The bank connection is simulated; a real one needs each bank's open-banking API and server-side credentials. Other entries can still be posted by hand. Limited admins need the Accounts permission to see it.

## Purchases
Purchases is its own menu heading with Pending Approval (purchase requests) and Purchase orders (receive stock). The single "Purchases" permission covers both pages.

## Notes
- Company profile and invoice data are stored in the browser only (prototype).
- Excel export and import use JSZip, loaded from cdnjs.
- ZATCA signing and sending are simulated.
