# maintenanceERP

Prototype of a field-service and equipment maintenance platform for a Saudi service company ("ServicePro").

Flow: lead, site visit, site report, quotation, job assignment to a technician, completion report with before/after photos and customer signature, ZATCA tax invoice (A4), payment, purchases, inventory and reports. English and Arabic (RTL).

## Run
Open `index.html` in a browser. It is a single self-contained file with sample data. No build step.

## Notes
- Company profile and invoice data are stored in the browser only (prototype).
- Excel export and import use JSZip, loaded from cdnjs.
- ZATCA signing and sending are simulated.
