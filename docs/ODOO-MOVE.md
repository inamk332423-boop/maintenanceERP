# Moving from Odoo to ServicePro

Their Odoo database is on a plan that is pending: it will be **deactivated** unless the subscription is paid. **Export everything first, then check it, then move over.** Do not wait.

## 1. Export from Odoo (Odoo menu: open the list, tick all rows, Actions > Export)

Tick *I want to update data* **off**. Choose Excel (.xlsx) and keep the Odoo column names. One file per list:

| Odoo list | What to export | Goes into ServicePro |
|---|---|---|
| Contacts | Name, Phone/Mobile, Email, Tax ID, Street, City | Reports > Excel export and import > **Customers** (needs a Saudi mobile number and VAT starting and ending with 3) |
| Inventory > Products | Internal Reference, Name, Sales Price, Cost, On Hand | **Inventory** (SKU, Part, Main warehouse, Reorder level, Price). Products with no stock are added on the Products page |
| Project > Projects | Name, Customer, Project Manager, Start Date, End Date, Status | **Projects** |
| Project > Tasks | Title, Project, Stage, Assignees, Deadline, Priority, Allocated Time, Description | **Project tasks** |
| Employees | Name, Job Position, Department, Mobile | Reports > Excel export and import > **Employees** (needs Name (English) and Nationality; salary columns are optional and default to 0) |
| Fleet | Licence Plate, Model, Driver | Reports > Excel export and import > **Vehicles (registration)** (columns Plate, Model or Make + Model, Assigned technician; a Model like `Toyota/Hilux` is split into make and model) |
| Contacts that are vendors | Name, Phone, Tax ID, Street, City | Reports > Excel export and import > **Suppliers** (VAT must start and end with 3 and have 15 digits) |
| Accounting > Customers > Invoices (open ones) | Number, Customer, Date, Total, Amount Due | Keep the Excel file as a record, then enter opening balances with the accountant |
| Accounting > Vendors > Bills (open ones) | Number, Vendor, Date, Total, Amount Due | same |
| Documents | download the folders (Odoo: select all > Download) | Documents > **Upload a folder** |

Also ask Odoo support for a **full database backup** (Odoo customer portal > Databases > Backup, or *Manage databases* on the company's Odoo site). Keep it somewhere safe. ServicePro does not read it, but it is the only complete copy.

## 2. Import into ServicePro

1. Reports > **Excel export and import**. For the list you want, press **Template** to see the exact column names. Rename the columns of the Odoo export to match, or copy the data into the template.
2. Press **Import Excel**, choose the file. ServicePro checks every row and shows *ready*, *skipped (already exists)* and *errors* **before anything is saved**. Fix the errors in the file and import again. Nothing is saved until you press **Import**.
3. Import in this order: **Customers, then Projects, then Project tasks**. Employees, vehicles and suppliers can be imported at any time (vehicles match a technician by name, so create the technician first) (a task needs its project, a project needs its customer).

### Project columns

`Name` (required), `Customer` (must already exist), `Manager` (a ServicePro user's name or username), `Start date`, `End date`, `Status` (In progress, On hold, Done, Cancelled), `Budget (SAR)`, `Notes`.

### Project task columns

`Title` and `Project` (required; the project is matched by name or by its ID), `Stage` (anything with *done/closed* becomes Done, *review/test* becomes Review, *progress/doing* becomes In progress, the rest New), `Assigned to`, `Due date` (or `Deadline`), `Priority` (urgent, high, normal), `Planned hours`, `Description`.

Dates can be written `2027-01-15`, `15/01/2027` or as Excel dates. A task with the same title in the same project is skipped, so a file can be imported twice safely.

## 3. Documents

Documents > **Upload a folder**, pick the folder you downloaded from Odoo. Every file is stored on the server and the folder name is kept, so you can filter by it. Choose a *Category* first (Purchase, Sales, Contract...) and optionally a *Project*. Files over 40 MB are refused: split or compress them.

## 4. Costs of each project

Odoo's analytic accounts become **projects**. For old records, add the history as lines under the project's *Costs and income* tab (or one summary line per supplier). From now on, tag each expense, purchase order and invoice with its project when you create it.

## 5. Checking

Open Projects: counts of projects and tasks should match Odoo. Open Documents: count of files should match. Keep the Odoo exports for at least 12 months.
