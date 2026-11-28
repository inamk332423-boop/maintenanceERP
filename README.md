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

Every user can change their own password with the lock button in the top bar (current password, new password, confirmation). On Settings > Users, admins see a Password column that is hidden by default and can be revealed one person at a time; the change dialog warns staff that admins can see passwords. Showing passwords is for this prototype only: a real system should never let admins read passwords and should use reset links instead. Admins manage accounts under Settings > Users. Accounts live in the browser only and the password check runs in the page, so this is a prototype of the flow, not real security. A real deployment needs server-side authentication and authorization.

### Inventory by location and stock requests
Stock > Inventory is one full-width list with a line per part: SKU, Description, a column for the Main warehouse, a column for each technician's van, a shaded Total column, then Status (Reorder or OK, with the reorder level), Order and Van requests. **Order** opens a purchase request.

Vans are restocked only on technician request. In the technician app, the Parts tab has two options: **Request from WH** (stock from the warehouse for the van) and **Request a part to buy** (supplier purchase with quotation). A warehouse request goes to Stock > Stock requests (with a badge and a dashboard item). The office opens it, **prints** it or downloads the **PDF** (A4 stock request with space for the issued quantity and signatures), prepares the parts (**Mark as prepared**), then **Issue to van**, which checks the warehouse has enough, moves the quantities from the main warehouse to the technician's van and records who issued it and when. A request can also be rejected with a reason. Issuing takes the stock out of the main warehouse and marks the request **Issued, awaiting receipt**. The stock only shows in the van after the technician taps **Receive stock** on that request in the technician app (status Received). Every step is written to the Activity log.

**Purchases made by a technician:** when the office approves a technician's purchase request, it shows in the Parts tab as approved with a **Receive into my van** button. After buying, the technician attaches a photo (or PDF) of the supplier invoice, which is required, confirms the quantity and the stock is added to his van, not the main warehouse. The purchase order then shows Received with the invoice (button **Invoice**) and the technician's name; the office cannot receive it into the warehouse.

### Activity log
Settings > Activity log records who did what and when: sign-ins, sign-outs and failed sign-ins; jobs created, assigned, reassigned, started and completed; customers and equipment created; invoices approved, issued, rejected, paid and their PDFs downloaded; purchase requests created, approved or rejected, purchase orders received, printed or downloaded; journal entries, receipts, payments, bank connections and account changes; users created, edited, disabled, deleted and password changes (never the password itself); company profile edits; parts used; punch in and out; Excel and PDF downloads and imports. It is available to admins, who can give the "Activity log" permission to any office user in Settings > Users. It has search, person, action and date filters, Excel and PDF download, and a Verify log button that detects changed or removed entries. Entries cannot be edited or deleted from the app and the app never deletes them, so they are kept for at least five years. They are saved in the browser's own database (IndexedDB), which holds far more than normal browser storage. This is a prototype: the log lives in this browser only, so a real tamper-proof audit trail needs a server that writes the log.

### Dashboard
"Needs attention" is a quick-action board of three cards with a count each: Jobs and dispatch, Invoices and payments (rejected invoices and proformas awaiting approval) and Purchases and stock (low stock and purchase requests awaiting approval). Commercial registration (CR) and contract expiries are on their own page, Customers > Expiries and renewals, and the Customers menu shows a badge with how many there are. A summary shows how many items are urgent and how many are to review. Each item is one line with a short chip and one action button (Assign, Fix, Approve, Reorder, Review); urgent items use the solid button. Cards show the top three items with a "+ N more" link, urgent cards come first, and cards only list items for pages the signed-in user can open.

### Technicians today (dashboard)
A table with the columns SN, Name, Status, Assigned jobs and Pending jobs. Status is **Working** (travelling or on site, with the live Moving or On site label), **Idle** (on duty with no active job; shows the time they became idle) or **Off duty** / **Not punched in**. Assigned jobs shows the number of jobs today with the hours booked; Pending jobs shows the number not yet completed with the next job and its time.

### Job portfolio and job access
Under Settings > Users, an admin can control which jobs each user handles and what they may do with them. Technician users have a job portfolio: ticking a job assigns it to them in their next free slot, unticking returns it to the assignment queue. Office users (limited admins) can be given all jobs or only selected jobs (they then see only those jobs, their invoices and their dashboard figures; jobs they create are added automatically). Switches control whether a user can create jobs, assign and reassign jobs, and (for technicians) request parts to buy.

### Proforma invoice and issuing
When a technician completes a job and the customer signs, a proforma invoice is created and held (status "Proforma, awaiting approval"; the A4 document says "Proforma invoice, not a tax invoice"). On the completed job sheet, the Job sheets list and the job drawer show an **Approve and issue invoice** button after the status, for admins and users who have the Invoices permission. Clicking it signs and sends the invoice (simulated ZATCA flow), moves the job to Invoiced and downloads the invoice PDF automatically; afterwards the button becomes **Invoice PDF**. B2B invoices with an invalid buyer VAT number open the invoice page to fix it first. The Invoices page has the same approve button and a proforma/invoice PDF download.

### Technician part requests with quotation
In the technician app, the Parts tab (and a button on each job) lets a technician request a part to buy. The job sheet number is required (chosen from the technician's open jobs), and a supplier quotation (photo or PDF) is required. The request appears in Purchases > Pending Approval marked "From technician" with the quotation attached; the admin reviews it against earlier prices with a quick Approve and Reject strip at the top of the Review page. The technician sees the outcome in the app.

## Accounts
Accounting > Accounts holds a chart of accounts under the five main heads (Assets, Liabilities, Equity, Revenue, Expenses), double-entry journal entries (must balance; posted entries are reversed, not edited), a per-account ledger with running balance, and a trial balance with the accounting-equation check. The overview has large KPI cards with trend lines and month-on-month change, a sales-versus-expenses chart by month (last 6 or 12 months), a monthly expense comparison (stacked by category, with each month's change against the one before and the biggest category changes), and charts for where the cash is, receivable versus payable and where the expenses go. A few months of sample history are added to the sample data so the monthly charts have something to show. Clicking the Accounting heading opens an overview with total sales, total purchases, net profit, receivable, payable, VAT position, cash on hand and bank balance (shown separately), (filter: all time, this month, this year); the full Profit and loss, Balance sheet and VAT return are under Accounting > Statements. Banks are on their own page, Accounting > Banks and cash, which lists cash on hand and the banks you can work with online (Al Rajhi, SNB, Riyad, Alinma). Accounting > Statements has Profit and loss, Balance sheet (as of any date) and a VAT return laid out like the ZATCA return (sales, purchases, net VAT due or refundable, with the entries behind each figure); each can be filtered by period and downloaded as Excel or PDF. Issuing an invoice posts the sale to the accounts, so it appears in these statements. The VAT return is worked out from the journal for review; it is not filed with ZATCA from here. Receiving money, paying a supplier and recording a purchase bill post journal entries automatically, and paying an invoice from the Invoices page posts to the accounts too. The bank connection is simulated; a real one needs each bank's open-banking API and server-side credentials. Other entries can still be posted by hand. Limited admins need the Accounts permission to see it.

## Purchases
Purchases is its own menu heading with Pending Approval (purchase requests) and Purchase orders (receive stock). The single "Purchases" permission covers both pages. Each purchase order has a View button (opens it as an A4 document on screen, where you can add the supplier, unit price and notes) and a PDF button (downloads the document; Print is also available). PDF creation loads html2canvas and jsPDF from cdnjs.

Pending purchase requests are approved from a Review page: it shows the request and current stock, lets the admin enter or adjust the supplier quote, and compares it with earlier purchase prices for the same item (last paid, average, lowest, highest, a bar chart and a table of previous purchases, with the percentage difference and the cost difference for the requested quantity). Approving creates the purchase order with the supplier and price filled in, and that price joins the history. The earlier prices are sample data in the prototype.

## Notes
- Company profile and invoice data are stored in the browser only (prototype).
- Reports can be downloaded as Excel (.xlsx) or PDF, for every list and for the chart reports. Files are built in the browser and saved with a normal browser download; inside the Claude app the app's own save dialog is used instead. Excel uses JSZip, PDF uses html2canvas and jsPDF, all loaded from cdnjs (an internet connection is needed the first time).
- ZATCA signing and sending are simulated.
