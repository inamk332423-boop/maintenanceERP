# Entering the company's real data

Start the server **empty** (answer *OK* to "start empty" the first time the admin signs in). Then enter things in this order, because each step is used by the next. Print this page and tick the boxes.

Where the app can read an **Excel file**, use *Reports → Excel* → the set's **template** button, fill the template, then import it. The template has an *Instructions* sheet that says which columns are required. The app shows a preview and lists any rows it will skip before importing.

| Done | Step | Where | How | Required |
|---|---|---|---|---|
| ☐ | 1. Company profile: name, Arabic name, CR, VAT number, national address, logo, bank details | Settings / Company | type | name, VAT number |
| ☐ | 2. VAT rate and invoice numbering | Settings | type | – |
| ☐ | 3. Users: office staff, managers, accountant | Users | type (set a password for each; they can change it) | name, role |
| ☐ | 4. Technicians (each gets a phone login) | Users → "+ New technician" | type | name, phone |
| ☐ | 5. Vehicles and which technician drives which | Fleet / Vehicles | type | plate, technician |
| ☐ | 6. Employees for payroll: salary parts, IBAN, Iqama | Payroll → Employees | type or Excel | name, basic salary |
| ☐ | 7. Suppliers | Purchasing → Suppliers | type | name |
| ☐ | 8. Products and services (parts, labour, call-out fees) with price and VAT | Inventory / Products | type or Excel | SKU, name, price |
| ☐ | 9. Opening stock: main warehouse and each van | Inventory | **Excel** (Inventory) | SKU, Part |
| ☐ | 10. Machine parts lists (part numbers by model) | Spare parts | **Excel** (Machine parts) | Machine model, Part number, Description |
| ☐ | 11. Customers | Customers | **Excel** (Customers) | Name (English), Mobile |
| ☐ | 12. Customer branches **with map location** (latitude and longitude, or a Google Maps link) | Customers → Branches | **Excel** (Customer branches) | Customer, Branch name, City |
| ☐ | 13. Customer equipment (machines) with serial, installed date, warranty end | Equipment | **Excel** (Customer equipment) | Name, Customer |
| ☐ | 14. Contracts and their service schedule | Contracts | type | customer, scope, end date |
| ☐ | 15. Client portals (PACC, Zycus…) | Integrations | see HANDOVER section 4 | – |
| ☐ | 16. Opening balances: petty cash limits, loans, open invoices | Petty cash / Invoices | type | – |

## Rules that avoid mistakes
* **Names must match exactly.** Equipment refers to the customer by name, branches likewise. Import customers first, then branches and equipment.
* **Map locations matter.** The live map shows a job's place from the branch location (or equipment location). Without latitude and longitude the technician's position shows but the destination does not. Right-click a place in Google Maps to copy its coordinates.
* **Mobile numbers** with country code (+966…). Technicians get their alerts by their login, not by SMS.
* **Do the import once.** Importing the same file again creates duplicates. If a row is wrong, fix it in the app.
* **Test with one record each first** (one customer, one machine, one job) before importing hundreds of rows.
* **Take a backup after loading** (Settings → Backup, or copy the server's data folder) so you can go back to this point.

## Before going live: a 30-minute rehearsal
1. Create one job for a real customer's machine and assign it to a technician.
2. On the technician's phone: sign in, punch in (vehicle photos and odometer), open the job, travel, arrive, finish, take the customer's signature.
3. In the office: check the job closed, the invoice looks right (VAT, customer VAT number), and the technician appeared on the live map.
4. Delete the rehearsal job's invoice if it should not be kept, then start real work.
