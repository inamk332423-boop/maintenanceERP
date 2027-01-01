# Locked-phone job alerts: staging checklist

Use the staging copy, a test technician and a test job (for example JS001). Do not use real customers' jobs.
Two phones are needed: one iPhone and one Android, each with its own test technician login. An admin uses a computer.
Write **Pass** or **Fail** for every line. For every Fail, send a screenshot of **Job alerts** (admin) and the phone.

## A. Server setup (admin, once)
- [ ] A1. Backup taken first (Settings > Backups > Back up now) and the data folder copied away.
- [ ] A2. `PUSH_CONTACT=mailto:name@yourdomain.com` is set on the server (a real domain, not `localhost`) and the server was restarted with `pm2 restart maintenanceerp --update-env`.
- [ ] A3. `vapid.json` in the data folder was **not** deleted or replaced.
- [ ] A4. Open **Job alerts > Check the alert setup > Check now**. Expected: a key ID, the contact you set, "Phones on an older key: 0" and "The signed header is valid for every subscribed phone". Write down the key ID: ____________

## B. Turn alerts on (each phone)
**iPhone (iOS 16.4 or newer):** open the site in Safari, tap Share > **Add to Home Screen**, open the app from the new icon (not Safari), sign in as the test technician, go to **Alerts**, tap **Turn on** and choose **Allow**.
**Android:** open the site in Chrome, sign in, go to **Alerts**, tap **Turn on** and choose **Allow**. (Installing the app from the Chrome menu is best.)
- [ ] B1. iPhone: Alerts shows "Phone alerts are on" (green box).
- [ ] B2. Android: Alerts shows "Phone alerts are on" (green box).
- [ ] B3. Each phone: tap **Send me a test notification** with the app open. The alarm appears.
- [ ] B4. Admin: **Check now** again. Phones subscribed = 2, older key = 0.
- [ ] B5. Phone settings: Notifications for the app are on, **Sounds** on, and the phone is **not** in Silent / Do Not Disturb / Focus. The ringer switch (iPhone) is on, volume up.

## C. Locked phone (repeat for the iPhone, then the Android)
Before each test: close the app completely (swipe it away), lock the screen, put the phone face up.

| # | Admin action | Expected on the locked phone | iPhone | Android |
|---|---|---|---|---|
| C1 | Send test notification (Job alerts page) | Notification appears on the lock screen with **sound** within 10 seconds | | |
| C2 | Assign the test job to the technician | "You have another job" with job number, customer, place, date, time, priority, **sound** | | |
| C3 | Reschedule the job (new date or time) | "Rescheduled: ..." with **sound** | | |
| C4 | Reassign the job to another technician | "Given to another technician: ..." with **sound** | | |
| C5 | Cancel the job | "Cancelled: ..." with **sound** | | |
| C6 | Make the job Urgent | "URGENT: ..." with **sound** | | |

After each line, open **Job alerts** (admin). Expected row: status **Sent**, then **Delivered**, **Seen** and **Accepted** times as the technician acts, and **no red error text**.
- [ ] C7. Tap the notification on the lock screen: the app opens on that job (not the home page).
- [ ] C8. Tap **Accept** (or **Accept** in the app): the row shows **Accepted** with the time.
- [ ] C9. Unlock the phone and look at Alerts: the same alert is listed and unread is cleared after opening.

## D. Not accepted, rejected, repeated
- [ ] D1. Assign a job and do **not** touch the phone for 10 minutes. The admin gets an alert "not accepted", and Job alerts shows the escalation time.
- [ ] D2. Assign a job, open the alert, tap **Reject**, choose a reason, **Send rejection**. The alarm stops. Job alerts shows **Rejected** with the reason, and the admin is told. **Resend** is disabled for that row.
- [ ] D3. Assign a job and leave the app open: the loud alarm repeats until **Accept**, **Reject** or **View** is tapped.

## E. Things that break alerts (write what happens)
- [ ] E1. Phone in Silent / Focus: the alert still appears but makes **no** sound. This is the phone's rule. Web alerts cannot override it. (The native app with Critical Alerts, Phase 2, can.)
- [ ] E2. Phone off or in aeroplane mode, then back on: the alert arrives when the phone is online again.
- [ ] E3. Technician signs out: no more alerts on that phone. Sign in again and tap **Turn on**.
- [ ] E4. Two phones for the same technician: both receive it.

## F. If something fails
1. Admin: **Job alerts > Check the alert setup > Check now**. Send me the whole card, especially **Last refusal**, for example `403: {...}`.
2. Phones listed "on an older key": on that phone open the app once, or tap **Turn on** again.
3. "Not sent: the server has no valid contact address": set `PUSH_CONTACT` (step A2).
4. "Apple refused it" / "Google refused it" is for the future native app only. Web phones say "The phone service refused it".
5. No **Turn on** button on iPhone: the app was not added to the Home Screen, or iOS is older than 16.4.

## What this sheet cannot prove
Web alerts use the phone's own notification sound and follow its silent and Focus settings. A loud alarm that rings through silent mode needs the native iPhone/Android app (Stage 2), which waits for the Apple and Google accounts.
