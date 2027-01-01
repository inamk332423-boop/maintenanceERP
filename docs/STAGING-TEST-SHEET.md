# Staging test sheet: job alerts, technician app, users, parts

Run on the **staging copy** (restored from a real backup), never on live. Tick each box. Write what you saw in the last column if it fails, and send me a screen recording of any failure.
Everything here only adds or reads. Nothing deletes data, except test 8 (Recycle bin) and test 9 (Remove test records), which are marked.

## 0. Before you start (10 min)

| # | Step | Done |
|---|---|---|
| 0.1 | Staging is on an **https** address (push does not work on plain http). | [ ] |
| 0.2 | Staging has the code from branch `main-mmum84` (commit `d7f0f42`) or `main` once merged. | [ ] |
| 0.3 | Server env: `PUSH_CONTACT=mailto:your-address`. Restart. Check `vapid.json` now exists in the data folder. | [ ] |
| 0.4 | Counts before (Settings, Data review / backup check page): write down number of customers, equipment, jobs, invoices, parts, users. Compare after the whole sheet. | [ ] |
| 0.5 | Two real phones: one iPhone (iOS 16.4 or newer), one Android (Chrome). One admin computer. Two technician accounts (A and B). | [ ] |
| 0.6 | iPhone: Safari, open staging, Share, **Add to Home Screen**, open from the icon. Android: Chrome, **Install app**. | [ ] |

## 1. Enable notifications (each phone, each technician)

| # | Test | Expected | Result |
|---|---|---|---|
| 1.1 | Sign in as technician A on the phone. | The screen fills the phone, header on top, tab bar at the bottom, no page bounce. | |
| 1.2 | On the iPhone, open it in plain Safari first (not from the icon). | Steps to Add to Home Screen are shown, no dead button. | |
| 1.3 | Tap **Enable notifications**, allow. | Card disappears, "Phone alerts are on". | |
| 1.4 | Alerts tab, **Send me a test notification**. Lock the phone. | Notification arrives within seconds, with the phone's sound. | |
| 1.5 | Admin: **Job alerts**, pick A, **Send test notification**. App fully closed, phone locked. | Arrives with sound. Job alerts page shows it Sent, then Delivered, then Seen after you tap it. | |
| 1.6 | Dropdown next to technician A on Job alerts. | Says "1 phone" (not "1 phones"). | |

## 2. The four job alerts (phone closed and locked each time)

Use one real-looking job. Admin does each action on **Job assignment**. Write the time admin clicked and the time the phone rang.

| # | Admin action | Expected on phone A | Job alerts page shows | Clicked at / rang at |
|---|---|---|---|---|
| 2.1 | Assign job to A | "You have another job" with number, customer, site, date, time, priority. Sound. Within 10 s. | New job, Sent, Delivered | |
| 2.2 | Tap the notification | App opens that job (signs in first if needed). | Seen | |
| 2.3 | Change the date or time | "You have another job" again, new time. | Rescheduled | |
| 2.4 | Make it urgent | Alert, priority Urgent. | Made urgent | |
| 2.5 | Reassign to B | B gets the new-job alert. A gets "Job taken off your list". Nobody else gets anything. | Two rows: New job for B, Taken off for A | |
| 2.6 | Cancel or unassign the job | B gets "Job cancelled" or "taken off". | Cancelled / Taken off | |
| 2.7 | Edit something unrelated (notes) | Nothing sent. | No new row | |

## 3. Alarm while the app is open

| # | Test | Expected | Result |
|---|---|---|---|
| 3.1 | Phone A app open on Home. Admin assigns a job. | Full-screen alert and repeating alarm sound with vibration. Works with no "enable sound" question (after you have touched the screen once). | |
| 3.2 | Tap **View**. | Alarm stops, job opens. Job alerts: Seen. | |
| 3.3 | Assign another, tap **Accept**. | Alarm stops. Job alerts: Accepted with time. | |
| 3.4 | Unread number on the app icon and the Alerts tab. | Shows unread count, clears when handled. (Icon badge: iPhone from the Home Screen app, Android depends on the launcher.) | |

## 4. Not accepted, two devices, offline, sign out

| # | Test | Expected | Result |
|---|---|---|---|
| 4.1 | Assign a job, do not accept for 10 minutes. | Admin gets "Job not accepted" (toast on the page and a push to admin phone if enabled). Job alerts row shows "Not accepted in 10 min". | |
| 4.2 | **Resend notification** on that row. | Phone rings again, "2 tries". | |
| 4.3 | Technician A signed in on both phones. Assign. | Both phones get it. Job alerts shows "2 / 2". | |
| 4.4 | Phone A in airplane mode. Assign a job. Switch airplane mode off. | Alert arrives after reconnect, job appears. | |
| 4.5 | Phone A: menu, sign out. Assign a job to A. | Nothing arrives on that phone. Job alerts says Failed "No phone has alerts turned on". | |
| 4.6 | Silent switch on (iPhone) / Do Not Disturb. Send a test. | Notification shows but **no sound**. This is expected for web push and is the reason for the native app (Stage 2). | |

## 5. App feel and every menu item (technician phone)

| # | Test | Expected | Result |
|---|---|---|---|
| 5.1 | Scroll a long page (Parts, stock list). | Only the middle scrolls. Header and bottom tab bar stay put. | |
| 5.2 | Turn the phone sideways, and use a small phone if you have one. | Fits the screen, nothing cut off, tab bar visible. | |
| 5.3 | Open menu, **My tools and uniform**, then menu, **Vehicle check**. | Vehicle check opens. | |
| 5.4 | From each screen (job, vehicle check, spare parts, expenses, tools) open every menu item. | Every item works from every screen. | |
| 5.5 | Back arrow at the left of the name row. | Goes back one screen. Three dots sit to its right. | |
| 5.6 | Parts, **In my van now**. | Only parts with stock in the van. Zero stock not listed. If none: "No parts in your van right now". | |
| 5.7 | Open a job, tap **Navigate** (job with no saved pin). | Google Maps opens driving directions to the address, not a random place. | |
| 5.8 | Arabic (menu, Language). | Layout flips, nothing cut off. | |

## 6. Users

| # | Test | Expected | Result |
|---|---|---|---|
| 6.1 | Users page search box and page buttons. | Search works, 50 per page. | |
| 6.2 | Bulk import: download the template, fill 5 rows (1 with a duplicate username), check. | Error report lists the bad row, others create. | |
| 6.3 | New user signs in with the employee code. | Forced to set own password. Weak password refused. | |
| 6.4 | Technician login: pick a driver or new employee. | Any employee can be chosen. | |

## 7. Removed demo wording

| # | Where | Expected | Result |
|---|---|---|---|
| 7.1 | Sales, Client POs | No "Try the demo portal" button. | |
| 7.2 | Accounting, Banks and cash | No "bank link is simulated", no "demo bank feed" button. | |
| 7.3 | Settings, Company profile | Says "Saved on the server". Change the phone number, reload on another computer: it is there. | |

## 8. Recycle bin and test records (on staging copy only)

| # | Test | Expected | Result |
|---|---|---|---|
| 8.1 | Settings, **Remove test records**, search JS001. Delete with confirmation. | Job moves to the Recycle bin. Customer and equipment untouched. | |
| 8.2 | Recycle bin, restore it. | Job is back, same number. | |
| 8.3 | Repeat for a test quotation, equipment, customer. | Each moves to the Recycle bin and restores. Linked records are listed, never removed. | |

Do the real removal of JS001, JS002, QT00001, AST-01 and C-101 on **live** only when you say testing is finished.

## 9. Finance checks (read only, write the numbers for me)

| # | Page | What to send me |
|---|---|---|
| 9.1 | Accounting, Data review | Possible duplicate payments: how many, a screenshot. |
| 9.2 | Purchases, vendor bills: payment check (In Payment) | Owed before and after, and the list. |
| 9.3 | Balance sheet, "Why some balances look wrong" | Screenshot. |
| 9.4 | Vendor bills without a file card | How many. |

## 10. After everything

| # | Step | Done |
|---|---|---|
| 10.1 | Counts again (same list as 0.4). Customers, equipment, jobs, invoices, parts, users must be the same, except what you created or deleted in this sheet. | [ ] |
| 10.2 | Backup check page: a new backup exists and restores. | [ ] |
| 10.3 | Send me: screen recordings of every failure, the Job alerts page screenshot (all rows), and section 9 numbers. | [ ] |

**Pass rule:** sections 1 to 5 all ticked on both an iPhone and an Android. If 2.1 to 2.6 do not ring on a locked phone, do not go live; send me the phone model, iOS/Android version and a recording.
