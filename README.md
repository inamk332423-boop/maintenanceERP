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

### Dashboard
Below the headline figures, "Needs attention" is grouped under headings with a count each: Jobs and dispatch, Invoices and payments (including rejected invoices and proformas awaiting approval), Purchases and stock (low stock and purchase requests awaiting approval) and Customers and contracts (CR and contract expiries). Sections only show items for pages the signed-in user can open.

### Technicians today (dashboard)
Each technician has a tag in front of the name: **Working** (travelling or on site), **Idle** (on duty with no active job; shows the time they became idle) or **Off duty** / **Not punched in**.

### Job portfolio and job access
Under Settings > Users, an admin can control which jobs each user handles and what they may do with them. Technician users have a job portfolio: ticking a job assigns it to them in their next free slot, unticking returns it to the assignment queue. Office users (limited admins) can be given all jobs or only selected jobs (they then see only those jobs, their invoices and their dashboard figures; jobs they create are added automatically). Switches control whether a user can create jobs, assign and reassign jobs, and (for technicians) request parts to buy.

### Proforma invoice and issuing
When a technician completes a job and the customer signs, a proforma invoice is created and held (status "Proforma, awaiting approval"; the A4 document says "Proforma invoice, not a tax invoice"). On the completed job sheet, the Job sheets list and the job drawer show an **Approve and issue invoice** button after the status, for admins and users who have the Invoices permission. Clicking it signs and sends the invoice (simulated ZATCA flow), moves the job to Invoiced and downloads the invoice PDF automatically; afterwards the button becomes **Invoice PDF**. B2B invoices with an invalid buyer VAT number open the invoice page to fix it first. The Invoices page has the same approve button and a proforma/invoice PDF download.

### Technician part requests with quotation
In the technician app, the Parts tab (and a button on each job) lets a technician request a part to buy. The job sheet number is required (chosen from the technician's open jobs), and a supplier quotation (photo or PDF) is required. The request appears in Purchases > Pending Approval marked "From technician" with the quotation attached; the admin reviews it against earlier prices with a quick Approve and Reject strip at the top of the Review page. The technician sees the outcome in the app.

## Accounts
Accounting > Accounts holds a chart of accounts under the five main heads (Assets, Liabilities, Equity, Revenue, Expenses), double-entry journal entries (must balance; posted entries are reversed, not edited), a per-account ledger with running balance, and a trial balance with the accounting-equation check. The overview has large KPI cards with trend lines and month-on-month change, a sales-versus-expenses chart by month (last 6 or 12 months), a monthly expense comparison (stacked by category, with each month's change against the one before and the biggest category changes), and charts for where the cash is, receivable versus payable and where the expenses go. A few months of sample history are added to the sample data so the monthly charts have something to show. Clicking the Accounting heading opens an overview with total sales, total purchases, net profit, receivable, payable, VAT position, cash on hand and bank balance (shown separately), and a profit and loss statement (filter: all time, this month, this year). Banks are on their own page, Accounting > Banks and cash, which lists cash on hand and the banks you can work with online (Al Rajhi, SNB, Riyad, Alinma). Accounting > Statements has Profit and loss, Balance sheet (as of any date) and a VAT return laid out like the ZATCA return (sales, purchases, net VAT due or refundable, with the entries behind each figure); each can be filtered by period and downloaded as Excel or PDF. Issuing an invoice posts the sale to the accounts, so it appears in these statements. The VAT return is worked out from the journal for review; it is not filed with ZATCA from here. Receiving money, paying a supplier and recording a purchase bill post journal entries automatically, and paying an invoice from the Invoices page posts to the accounts too. The bank connection is simulated; a real one needs each bank's open-banking API and server-side credentials. Other entries can still be posted by hand. Limited admins need the Accounts permission to see it.

## Purchases
Purchases is its own menu heading with Pending Approval (purchase requests) and Purchase orders (receive stock). The single "Purchases" permission covers both pages. Each purchase order has a View button (opens it as an A4 document on screen, where you can add the supplier, unit price and notes) and a PDF button (downloads the document; Print is also available). PDF creation loads html2canvas and jsPDF from cdnjs.

Pending purchase requests are approved from a Review page: it shows the request and current stock, lets the admin enter or adjust the supplier quote, and compares it with earlier purchase prices for the same item (last paid, average, lowest, highest, a bar chart and a table of previous purchases, with the percentage difference and the cost difference for the requested quantity). Approving creates the purchase order with the supplier and price filled in, and that price joins the history. The earlier prices are sample data in the prototype.

## Notes
- Company profile and invoice data are stored in the browser only (prototype).
- Reports can be downloaded as Excel (.xlsx) or PDF, for every list and for the chart reports. Files are built in the browser and saved with a normal browser download; inside the Claude app the app's own save dialog is used instead. Excel uses JSZip, PDF uses html2canvas and jsPDF, all loaded from cdnjs (an internet connection is needed the first time).
- ZATCA signing and sending are simulated.
