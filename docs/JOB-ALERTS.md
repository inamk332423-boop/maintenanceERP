# Job alerts on technician phones

## What was built (Stage 1, the web app)

| Need | How it works |
|---|---|
| Push to a closed or locked phone | Web Push with VAPID keys made on first start (`vapid.json` in the data folder). The service worker (`server/pwa/sw.js`) shows the notification. |
| When it is sent | The **server** watches every job change. It does not depend on the office browser. Sent to the assigned technician when a job is assigned, reassigned, rescheduled (date, start or length), cancelled, taken off them, or made urgent. Sent at once; the test measured about 0.1 s from the server. Delivery after that is up to Apple or Google. |
| Title and body | Title "You have another job". Body: job number, customer, location, date, time and priority. Removed and cancelled jobs have their own title ("Job taken off your list", "Job cancelled"). |
| Tap opens the job | The notification opens `/?job=JS123`. If the app is closed or signed out it signs in first, then opens that job. |
| Two phones | Every phone a technician turned alerts on for is sent the same alert. |
| Only the assigned technician | A phone belongs to one person at a time. Signing in on a phone moves it to that person. Signing out, or a disabled user, stops alerts to that phone. The old technician on a reassigned job gets a "taken off your list" alert, nobody else gets anything. |
| Enable notifications button | Technician home and Alerts tab. Permission is asked only when the technician taps it. On an iPhone that is not yet on the Home Screen the screen shows the steps instead (Share, Add to Home Screen, open the icon, Enable notifications). Needs iOS 16.4 or newer. |
| Alarm while the app is open | Full-screen alert with a repeating alarm sound and vibration until the technician taps **Accept** or **View**. The sound is on for everybody by default, with no question. A phone only allows a web page to make sound after the first touch of the screen, so the first tap anywhere in the app (the sign-in tap counts) switches the audio on quietly. If the app is opened fresh and a job rings before anyone touched the screen, the phone's own notification sound still plays, and the alarm sounds from the first touch. |
| Badge | Number on the app icon (set by the service worker when a push arrives, and by the app), and the count on the Alerts tab and bell. |
| Office: Job alerts page | Every alert with Sent, Delivered, Seen, Accepted and their times, how many phones got it, failures with the reason, **Resend notification**, **Send test notification**. |
| Not accepted in 10 minutes | The admins and limited admins are sent "Job not accepted" once, and it shows red on the Job alerts page. Change with `NOTIF_ESCALATE_MIN`. |
| Log | Every record is kept (hidden, never deleted) and every send, failure and escalation is also written to `notifications.jsonl` in the data folder. |

**Delivered** is confirmed by the service worker on the phone when the push arrives. **Seen** is when the technician taps the notification or the alert screen shows. **Accepted** is the Accept button (or Accept in the Alerts list).

## What the web app cannot do (read before promising anything)

* **The sound is the phone's own notification sound.** A web app cannot pick a custom or louder sound for a push. The alarm sound only plays while the app is open.
* **Silent switch and Do Not Disturb.** A web push obeys them. On a silent iPhone or in Do Not Disturb or a Focus the notification still appears (or is held), but without sound. Only the native app can go further (Stage 2).
* **Android:** if the phone is in battery saver or the app is "restricted", delivery can be late. Tell technicians to allow notifications and set battery to "unrestricted" for the app.
* **Delivered** cannot be confirmed when the phone is off or has no internet. It then shows Sent until the phone comes back, and the push is kept for 24 hours.
* **Not tested here:** the sandbox has no iPhone or Android and cannot reach Apple or Google. The server, encryption, the fake phone service, the service worker code path and the app screens are tested. The acceptance tests below must be done on real phones.

## Acceptance tests on real phones (tick each)

1. iPhone: open the site in Safari, add to Home Screen, open the icon, sign in as a technician, tap Enable notifications, allow. Android: open in Chrome, Install app, same.
2. Office: Job alerts, pick the technician, **Send test notification**. Phone locked, app closed: the notification and the phone sound arrive within a few seconds.
3. Office assigns a job to the technician. Locked phone: "You have another job" arrives. Tap it: the app opens that job (after sign-in if needed).
4. App open: assign another job. The full-screen alert and alarm start; Accept stops it. The Job alerts page shows Seen and Accepted.
5. Reassign the job: only the new technician gets the new-job alert; the first one gets "Job taken off your list".
6. Airplane mode, assign a job, switch off airplane mode: the alert arrives after reconnecting and the job appears.
7. Same technician signed in on two phones: both are notified.
8. Do not accept a job for 10 minutes: the admin phone gets "Job not accepted".
9. Sign out on the phone, assign a job: nothing arrives on that phone.

## Deploy notes

* The site must be HTTPS (it is). The first start makes the VAPID keys; **back up `vapid.json`**. If it is lost, every phone must tap Enable notifications again.
* `PUSH_CONTACT=mailto:you@company.com` should be set (push services ask for a contact).
* Phone addresses are only accepted from Apple, Google, Mozilla and Microsoft push hosts.
* No existing data is changed. New hidden records (`NOTIF`) and a log file are added.

## Stage 2: native iPhone and Android app (plan, not built)

The Expo project in `technician-app/` and the Capacitor Android app in `mobile/` already exist. Stage 2 needs your accounts:

1. **Apple Developer account** (99 USD a year): APNs key, app identifier, TestFlight.
2. **Google Play Console** and a **Firebase project** for FCM.
3. The server adds two senders next to Web Push (APNs over HTTP/2 with the key, FCM HTTP v1 with a service account). The alert record, Accept, Resend and the 10-minute rule stay the same.
4. **Repeat every minute until accepted, up to 10 minutes:** the server re-sends at 1, 2, … 10 minutes while the job is not accepted and is still assigned. Each repeat is a new push with the same job, so it is logged.
5. **Loud custom alarm:** Android: a notification channel with a long custom sound at alarm importance, full-screen intent, and the app can ring by itself. iPhone: a custom sound file (30 seconds maximum) in the push.

**Silent mode and Do Not Disturb**

* **iPhone:** a normal push is silent on the ring/silent switch and in Focus. **Time Sensitive** notifications can break through a Focus but not the silent switch. **Critical Alerts** break through both and play at full volume, but Apple grants that entitlement only after a request and review, usually for health, safety and emergency apps. A maintenance dispatch app may be refused. Apply at developer.apple.com (Critical Alerts entitlement); plan the app to work without it (Time Sensitive plus repeats).
* **Android:** an alarm-importance channel and full-screen intent ring even when the phone is on silent in most phones; Do Not Disturb still blocks them unless the technician allows the app as an exception ("Priority only" list, or "Alarms").
* Nothing can make a powered-off or offline phone ring; the alert is delivered when it returns.

## "The phone service refused it (403)": what was wrong and what the server does now
Apple's push service answers 403 when the signed header is not acceptable. Three causes, all handled:
1. **Invalid contact ("sub").** The old default was `mailto:admin@localhost`, which Apple refuses. The server now sends `PUSH_CONTACT` if it is a valid `mailto:name@domain.tld` or `https://host`; otherwise the public web address the signed-in phones loaded the app from (kept in `push-host.txt`). If neither exists it does not send and says so: "Not sent: the server has no valid contact address for the push services; set PUSH_CONTACT=mailto:you@yourdomain.com". **Set `PUSH_CONTACT` in the server environment.**
2. **Phone subscribed with another key.** The phone now compares its subscription with the server key each time the app opens and subscribes again if they differ. The server keeps which key each phone used; a phone on an older key is not sent to and is told "turn notifications on again". If `vapid.json` is ever replaced, every phone must open the app once.
3. **Header itself.** Audience is the push service origin, expiry is 12 hours, the signature is ES256 made with the same key pair that the phone subscribed with. The new check verifies all of this for every subscribed phone.

The push service's own reason text is now saved (`notifications.jsonl`, event `push-refused`, with host, status, body, contact and key ID) and shown in Job alerts: `The phone service refused it (403: {...})`.
**Job alerts > Check the alert setup** (admin) shows the key ID, the contact in use, phones on an older key, and the last refusal.
Delivery with sound on a locked iPhone and Android can only be proven on real phones (`docs/STAGING-TEST-SHEET.md`, job alerts section).
