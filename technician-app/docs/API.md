# Server API used by the technician app

The app talks to the server with plain JSON over HTTPS. Set `EXPO_PUBLIC_API_URL` (for example `https://erp.example.com/api`) and the app uses these endpoints instead of the demo data on the phone. The TypeScript types are in `src/api/types.ts`, and the client is `src/api/http.ts`.

All calls except login send `Authorization: Bearer <token>`. Errors answer with a status of 400 or more and `{ "error": "message the technician can read" }`.

| Method and path | What it does | Body | Answer |
|---|---|---|---|
| `POST /auth/login` | Sign in | `{ username, password }` | `Session`: `{ token, techId, name, nameAr, vehicle: { plate, name } }` |
| `POST /auth/logout` | Sign out | | 204 |
| `GET /technician/jobs` | Today's jobs of this technician, with their work progress | | `Job[]` |
| `POST /technician/jobs/:id/travel` | Start travel. Refused when the technician is not on duty | | `Job` |
| `POST /technician/jobs/:id/checkin` | Check in at the site with GPS | `{ lat, lng, acc? }` | `Job` |
| `PATCH /technician/jobs/:id/work` | Save progress (checklist, machine parts, parts used, photos, signature, notes) | `Partial<JobWork>` | `Job` |
| `POST /technician/jobs/:id/complete` | Finish the job. The server deducts the parts from the van and creates the draft invoice | | `Job` |
| `POST /technician/jobs/:id/location` | Update the customer or branch location | `{ lat, lng }` | 204 |
| `GET /technician/van` | Stock in the van | | `VanItem[]` |
| `GET /technician/stock-requests` | Warehouse requests | | `StockRequest[]` |
| `POST /technician/stock-requests` | Ask the warehouse for parts | `{ lines: [{ sku, qty }], note }` | `StockRequest` |
| `POST /technician/stock-requests/:id/receive` | Confirm the parts issued were received into the van | | 204 |
| `GET /technician/alerts` | Alerts, newest first | | `AlertItem[]` |
| `POST /technician/alerts/:id/ack` | The technician confirmed the alert. The office sees "Technician confirmed the alert" on the job | | 204 |
| `POST /technician/alerts/read` | Mark all as read | | 204 |
| `GET /technician/attendance` | Duty sessions, the last odometer reading and the allowed off-duty km | | `Attendance` |
| `POST /technician/attendance/punch` | Start or end duty with the odometer photo | `{ kind: "in" \| "out", km, photo }` | `PunchResult`: `{ attendance, offDutyKm, misuseKm }` |
| `GET /technician/expenses` | My expense claims | | `Expense[]` |
| `POST /technician/expenses` | Send an expense claim with the receipt photo | `{ cat, amount, novat, note, photo }` | `Expense` |
| `POST /technician/suppliers` | Add a supplier found on site (the office confirms it) | `SupplierDraft` | `{ id }` |
| `POST /technician/devices` | Register the phone for push notifications | `{ token }` | 204 |

Photos are sent as the `photo` and `before` / `after` values. For the real server, upload them first (for example a pre-signed URL) and send the resulting URL, or send a data URL if the server accepts it.

## Strong alerts to the phone

The app shows the full-screen alert, with a loud sound and vibration, when an alert is unconfirmed. It finds new alerts in two ways:

1. **Push.** When the office assigns or changes a job, the server creates an `AlertItem` for the technician and sends a push notification to the token saved by `POST /technician/devices`. Use Expo Push (`https://exp.host/--/api/v2/push/send`) or Firebase Cloud Messaging and APNs directly. For Android, send to the `jobs` channel with the highest priority so it rings on a locked phone. This needs an EAS project id (`eas init`) and push credentials.
2. **Polling.** The app also asks `GET /technician/alerts` every 8 seconds while it is open.

Alert kinds: `assigned`, `changed`, `removed`, `parts`. `pri` is `urgent` or `high` for the red alert.

## Added endpoints

- `GET /technician/catalog` returns `[{ sku, name, brand, price, van, main }]`, the full spare part list with this van's stock and the main warehouse stock.
- `POST /technician/translate` with `{ text, to: 'en' | 'ar' | 'ur' }` returns `{ text }`, the translated text.
- Job `work` now also carries `custRemarks`, `rating` (`happy`, `satisfied`, `unsatisfied`) and, for Visit jobs, `visit` (`machine`, `faultType`, `fault`, `recommendation`, `partsNeeded`, `estHours`, `photos`).
- The session and jobs carry `badge`, `mobile`, `custContact` and `custMobile`. Expenses carry `jobId` and `attachments` (original invoice photos).
- `GET /technician/petty-cash` returns the balance, limits, loan balance and instalment, the week and its deadline, whether anything is overdue, the requests, and the invoices not yet submitted.
- `POST /technician/petty-cash/requests` with `{ kind: 'request' | 'advance' | 'loan', amount, reason, jobId?, months? }`.
- `POST /technician/petty-cash/weekly-invoices` sends this week's petty cash expenses to the office. Expenses now carry `source` (`petty` or `own`) and `settlementId`.
- Visit report `visit` also carries `verdict` (`repair` or `replace`), and each `partsNeeded` entry carries `name`, `no` (the part number on the machine) and `action` (`repair` or `replace`). Job `machineParts` are the parts of the machine's model.

## Driver switch (two drivers in one car)

- `GET /technician/drive` returns `{ plate, meId, currentId, currentName, since, crew[], pending, swaps[] }`, or `null` when the car has no second driver.
- `POST /technician/drive/request` the second driver asks to drive.
- `POST /technician/drive/{id}/respond` body `{ approve, odo?, lat?, lng? }`, only the driver at the wheel. The server sets the switch time (`at`); never trust the phone clock.
- `POST /technician/drive/{id}/cancel` the requester withdraws.

## Installation jobs

`Job.type` can be `Installation`. Such a job has `prep: { parts: [{ name, qty, sku? }], tools: [string] }`. The app saves the ticked items in `work.prepChk` (strings `p:<part name>` and `t:<tool name>`) through the normal work-save call; travel cannot start until all are ticked.

## Help and experts

- `GET /technician/library?q=` searches the knowledge base: `[{ id, title, cat, body }]`.
- `GET /technician/help` the technician's questions with expert replies.
- `POST /technician/help` body `{ topic, message, jobId?, urgent, photo?, audio?, video? }`. `audio` (voice note, up to 60 seconds), `photo` and `video` (up to 30 seconds) are files: in the real build send the request as `multipart/form-data` with these parts, and return stored file URLs in the same fields. The message text is optional when a voice note, photo or video is attached. When `urgent` is true the server must push to the expert with the highest priority (an alarm channel that rings until opened) and keep it ringing until the request is opened.

## Violations and fines

- `GET /technician/violations` returns the driver's fines: `{ id, at, plate, type, amount, ref?, note?, how: 'switch'|'log'|'owner'|'manual', status: 'open'|'deducted'|'disputed'|'waived', ack?, dispute? }`.
- `POST /technician/violations/{id}/respond` body `{ agree, reason? }`. `agree: false` needs a reason and marks the fine disputed for the office.
- The server chooses the driver from the driver switch records at the violation time (`at`).

## Reading an expense invoice

- `POST /technician/expenses/read` body `{ photos: [dataUri] }` returns `{ supplier: { name, nameAr, vat, cr, city, phone }, invoiceNo, date, net, vat, total, cat, known, supplierId? }`. The server reads the photo (OCR plus AI), checks the 15-digit VAT number, and sets `known` when a supplier with the same VAT number exists.
- `POST /technician/expenses` also accepts `pdf`, `invoiceNo`, `invoiceDate`, `supplierName`, `supplierVat`, `supplierId`.
- When `known` is false the app then calls `POST` supplier (`submitSupplier`) with the details read from the invoice. The office approves the new supplier.

## Tools and uniform

- `GET /technician/tools` the items issued to the technician: `{ id, kind, item, qty, size?, issued, cond, ack }`.
- `GET /technician/tool-requests`, `POST /technician/tool-requests` body `{ kind, item, qty, size?, reason?, urgent }`, `POST /technician/tool-requests/{id}/cancel`.
- Request status: `requested` → `ordering` (optional) → `issued` → `received`, or `rejected` / `cancelled`. Each request has a `log` of `{ at, by, what }`. When the office issues a request the server creates the item and sets `assetId`.
- `POST /technician/tools/{id}/confirm` (received) and `POST /technician/tools/{id}/damaged`.
