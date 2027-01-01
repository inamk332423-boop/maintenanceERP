# Stage 2: native iPhone and Android app with a loud job alarm (plan)

Status: plan only. Nothing here is built. Stage 1 (web push, `docs/JOB-ALERTS.md`) is live and keeps working as the fallback.

## 1. Why Stage 2

Web push cannot do three things you asked for: a custom loud alarm sound, repeating every minute, and ringing through the silent switch or Do Not Disturb. Only a real app can.

## 2. What already exists

| Piece | State |
|---|---|
| `technician-app/` (Expo, bundle id `com.servicepro.technician`) | Has job screens, `AlertOverlay`, iOS `remote-notification` background mode, Android `POST_NOTIFICATIONS`. No native push token is registered with the server yet. |
| `mobile/` (Capacitor Android APK wrapping the web app, `ServiceProNative` bridge) | Built and signed with your own key. Loads the web app. |
| Server | Job alert engine, alert records (Sent, Delivered, Seen, Accepted), Resend, Send test, 10-minute escalation, log. Only the sender is Web Push. |

**Recommendation:** build on `technician-app/` (Expo, one code base for both phones). Keep `mobile/` for now and retire it once the Expo app is in use.

## 3. What you must provide

1. **Apple Developer Program** account (99 USD a year, in the company name). Needed for the App Store / TestFlight and the APNs key.
2. **Google Play Console** account (25 USD once).
3. **Firebase project** (free) for FCM on Android.
4. Decide the app name, icon and whether the app goes on the public stores or private distribution (TestFlight and Play internal testing are enough for staff only).
5. Apple's **Critical Alerts** request, if you want to try it (section 6). Start early: review takes weeks.

I cannot create these accounts or upload to the stores for you.

## 4. Server work

1. `POST /api/push/device` (authed): stores `{platform: ios|android, token, techId, app version}`; removed on sign-out, disabled user, or a "token not registered" reply.
2. Two new senders beside Web Push, using the same alert records:
   * **APNs** (HTTP/2, `.p8` key): headers `apns-push-type: alert`, `apns-priority: 10`, `interruption-level: time-sensitive` (or `critical` once approved), custom sound file.
   * **FCM HTTP v1** (service-account key): Android `priority: high`, data message so the app builds its own full-screen alarm.
3. **Repeat until accepted:** the existing 20-second timer re-sends at 1, 2, ... 10 minutes while the job is still assigned and not accepted, then stops and escalates to the admin (already built). Each repeat is a logged attempt. Accept in any place (app, web, Alerts list) stops the repeats. Reassign or cancel stops them at once.
4. Delivery receipts: APNs gives an accepted/failed reply; FCM gives delivery data through the app's own ack call (`/api/notif/ack`, already built). The Job alerts page shows it as now.
5. Secrets (`.p8`, Firebase JSON) live in the data folder or environment, never in the repository.

## 5. App work

* Register for push after sign-in; send the token to the server; unregister on sign-out.
* **Android:** a notification channel `job_alarm` with importance HIGH, a long custom sound (30 s, alarm audio usage), vibration pattern, **full-screen intent** so the alarm screen opens over the lock screen, `USE_FULL_SCREEN_INTENT` permission, and a foreground service that rings for up to 10 minutes until Accept. Ask the technician once to allow "Do Not Disturb access" and ignore battery optimisation.
* **iPhone:** custom sound file (must be under 30 s) in the push; a **Time Sensitive** notification; the alarm screen when the app is open; a local-notification chain (one each minute for 10 minutes, cancelled on Accept) so the phone keeps ringing even if the repeats arrive late. iOS does not let an app ring by itself in the background.
* Accept and View buttons on the notification and the alarm screen call the existing ack API.
* Unread badge on the icon; tapping opens the job (deep link `servicepro://job/JS123`).
* Sound and alert are on by default, with a "Test alarm" button in the app.
* Offline: jobs and alerts are fetched when the phone reconnects (the server keeps the push for up to 24 h).

## 6. Silent mode, Do Not Disturb, and Critical Alerts

| Situation | iPhone | Android |
|---|---|---|
| Normal, ringer on | Sound plays | Sound plays |
| Ring/silent switch on silent | Normal and Time Sensitive push are **muted**. Only a Critical Alert plays. | Alarm-type channel usually still rings (phone dependent). |
| Focus / Do Not Disturb | Time Sensitive breaks through if the user allows it for the app; Critical Alerts always do. | Blocked unless the user allows the app as an exception (Alarms or Priority list). |
| Phone off, no internet | Delivered later | Delivered later |

**Critical Alerts (iPhone):** the only way to ring through the silent switch and Focus at full volume. Apple grants the entitlement only after a request and review, normally for health, safety and emergency apps. A maintenance dispatch app may be refused, and the approval cannot be promised. Plan: build and ship **without** it (Time Sensitive plus one-minute repeats plus local-notification chain), apply for it in parallel, switch it on if approved. Tell technicians to keep the ringer on and allow the app in their Focus modes.

## 7. Phases and time (after accounts exist)

| Phase | Work | About |
|---|---|---|
| 1 | Server: device tokens, APNs + FCM senders, repeats, tests with fake push services | 3 to 4 days |
| 2 | Expo app: push registration, Android alarm channel and full-screen screen, iOS notifications and local chain | 4 to 6 days |
| 3 | TestFlight and Play internal testing build, real-phone acceptance tests (same list as Stage 1 plus: silent switch, Do Not Disturb, lock screen alarm, repeats stop on Accept) | 3 to 5 days, plus Apple review wait |
| 4 | Staff roll-out, retire the web push as the main path (keep it as the fallback) | 1 to 2 days |

## 8. Risks

* Apple may refuse Critical Alerts. The app still works, but cannot ring on silent.
* Android makers (Xiaomi, Huawei, Samsung power saving) kill background apps; the technician must set the app to "unrestricted battery".
* Store review can reject an app for a missing privacy policy or unclear location use. Prepare a privacy page.
* Nothing can ring a powered-off or offline phone.

## 9. Safety rules kept

No change to existing data: the new device table is additive, the alert records and log are reused, a failed native send falls back to Web Push, and no data is deleted or reset.
