# ServicePro Technician (React Native app)

The mobile app for technicians only. It is an Expo (React Native, TypeScript) app for Android and iPhone, with the same features as the technician side of the web prototype.

## What the technician can do

- **Sign in** with a username and password.
- **Jobs:** today's jobs with the job sheet number, time, priority and status. Open a job to: start travel, check in at the site (GPS), tick the checklist, mark machine parts OK or Replace, add parts from the van, take before and after photos with the camera, print the report for the customer to sign on paper, add notes, and complete the job (it shows what is still missing). Buttons to navigate to the site and update the customer's location.
- **Strong alert for a new job:** when the office assigns or changes a job, a full-screen alert shows the job sheet number in large type, the priority (red for urgent or high), the customer and site and the time. It repeats a loud sound, a vibration and a haptic every few seconds until the technician taps **I got it** or **Open the job**. A system notification is also shown, and the **Alerts** tab keeps the list with a red counter.
- **Attendance:** punch in and out. Each needs a photo of the vehicle odometer, taken with the camera only (there is no gallery option), and the reading. The reading cannot be lower than the last one. It shows the distance driven since the last punch out and warns when it is more than the allowed distance.
- **Parts:** the van stock, a request to the warehouse, and receiving the parts the office issued into the van.
- **Expense claims:** category, amount, VAT, note and a receipt photo from the camera, with the status of past claims.
- **New supplier:** scan the QR code on a supplier's e-invoice (the name and VAT number fill in) or type the details. It goes to the office for review.
- **English and Arabic.**

## Run it

You need Node.js 20 or later.

```powershell
cd technician-app
npm install --legacy-peer-deps
npx expo start
```

Scan the QR code with the **Expo Go** app on a phone, or press `a` for an Android emulator. `npm run web` opens a browser preview (camera, GPS and sound are limited there). `npm run typecheck` checks the code.

Demo sign-ins: `ahmed`, `faisal`, `omar`, `khalid`, password `Tech@123`.

## Demo data and the real server

Without a server the app uses demo data kept on the phone (`src/api/mock.ts`), the same people and jobs as the web prototype. **More > Demo tools** lets you try "the office assigns me a new job" (the strong alert) and "the office issues my parts request". In demo mode only, the camera screens also show a sample-photo button.

To use the real server, set the address when starting:

```powershell
$env:EXPO_PUBLIC_API_URL = "https://erp.example.com/api"
npx expo start
```

The endpoints the server must provide are in [docs/API.md](docs/API.md). The web prototype in this repository keeps its data inside the browser, so it has no server for the app to talk to yet. That server is the next piece of work.

## Install on phones

Build with Expo's cloud service (EAS):

```powershell
npm install -g eas-cli
eas login
eas init
eas build -p android --profile preview   # an .apk to install on technician phones
eas build -p ios                          # needs an Apple developer account
```

## Push notifications

Alerts reach the phone while the app is open, and as a system notification once the server sends pushes. To reach a locked or closed phone you need `eas init` (a project id), push credentials (Firebase for Android, APNs for iPhone), and the server sending a push when it creates an alert (see docs/API.md). The Android channel `jobs` is already set to the highest importance with a vibration pattern. iPhones ring with the default notification sound.

## Not done yet

- Working offline and syncing later (the web prototype has this; the app needs a queue of changes for it).
- A background GPS trail while travelling (the office live map). The check-in and location updates use GPS today.
- Reading the CR and VAT certificate from a photo (the QR scan and typing work).
- Photos upload (the demo keeps them on the phone).

## Files

- `src/app/` the screens (Expo Router)
- `src/api/` the data layer: `types.ts` (the contract), `mock.ts` (demo), `http.ts` (real server)
- `src/components/` camera (camera only), signature pad, strong alert, buttons
- `src/app-context.tsx` session, data, alert polling and notifications
- `scripts/make-alarm.js` writes the alert sound `assets/alarm.wav`

## Field features

- **Spare part list** with its own button (Home, menu, Profile): search every part, see the price, what is in your van and in the main warehouse, and request what you need.
- **Initial visit report** for Visit jobs: machine check (good, worn, faulty), fault type and description, recommended action, parts needed and estimated hours. Confirmed jobs keep the normal job sheet.
- **Customer sign-off before you leave the site:** the customer reviews the report, picks a rating (happy, satisfied, unsatisfied) and adds remarks in the app. The customer signs the printed PDF (there is no on-screen signature); the technician ticks that it was signed before completing the job. The rating is only given in the app.
- **PDF** of the job sheet or visit report with the technician name, badge ID and mobile, and the customer name and remarks: Download, Print, Share (WhatsApp) and WhatsApp the customer. On the web preview the print dialog has Save as PDF.
- **Reports** screen to review completed job sheets and visit reports and send the PDF again.
- **Languages:** English, Arabic and Urdu. Notes and remarks have To English / To Arabic / To Urdu buttons. The demo translator knows common words only; the server endpoint `POST /technician/translate` does the real work (docs/API.md).
- **Expenses per job sheet:** fuel, food or other, with photos of the original invoices. After the office approves a claim it is posted to the expenses book.
- **Bigger text** across the app.
- **Petty cash:** your balance, requests for cash, advances and loans (with status), and the weekly invoices you send to the office. Expenses can be paid from petty cash or your own money. Demo tools in Profile let you try the office paying a request or approving the week's invoices.
- **My documents:** iqama (residence ID) and driving licence with number, expiry date and a warning when one is about to expire or has expired. Open it from the menu or Profile.
- **Site visit parts and decision:** the parts picker lists the parts of the machine's model, parts can be removed, quantities use + and -, each part is marked Repair or Replace, and the machine gets a Needs repair or Needs replacement decision. Initial visits have a single Site photo.

## Installation jobs: "Before you leave" list

A job of type **Installation** carries `prep`: the required parts and tools. On the job screen, before travel starts, the technician ticks every part and tool (parts with a stock number also show how many are in the van, with a shortcut to request missing parts). **Start travel** stays blocked until the whole list is ticked, so nothing is forgotten on the way to the site. The ticks are saved on the job (`work.prepChk`). Demo job: JS013 for Ahmed. The web admin does not yet let the office write the parts and tools list when it creates the job (the list comes from the job's `prep` field).

## Add expense: photo first, PDF, invoice reading, supplier creation

**Add expense** now starts with the camera: the technician photographs the original invoice (camera only). The photo is turned into a **PDF** (one page per photo, `src/invoice-pdf.ts`) and sent to `readInvoice` to read the supplier name, VAT number, invoice number, date, net, VAT, total and a category. The amount, VAT and category are filled in and the technician checks them. If the supplier's VAT number is not known, a **new supplier is created** from the invoice when the claim is sent; a known supplier is matched by VAT number. In the demo, `readInvoice` returns sample invoices; the real reading is done on the server (`POST /technician/expenses/read`, see `docs/API.md`). The web phone view's expense form is unchanged.
