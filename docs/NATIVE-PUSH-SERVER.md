# Native app alerts: server side (Stage 2, Phase 1)

Built and tested on the server. The native app itself (Phase 2) is not built yet. Web push keeps working exactly as before and is the fallback.
Nothing here changes or deletes existing data: a new device list is added, and the existing alert records get a `repeats` count.

## What it does

* A native iPhone or Android app registers its phone address (device token) after sign-in.
* Every job alert (assigned, rescheduled, urgent, taken off, cancelled, test) goes to the technician's web-push phones **and** native phones, with the same record, status, times, Resend and 10-minute admin alert as before.
* **Repeats:** while a job is assigned and not accepted, native phones are sent the alert again every minute, up to 10 times (`NOTIF_REPEAT_MS`, `NOTIF_REPEAT_MAX`). Accepted, cancelled, reassigned, no longer assigned, or the 10-minute admin alert: the repeats stop. Web push is not repeated. Each repeat replaces the earlier one on the lock screen (same collapse id) and is written to `notifications.jsonl` (`ev: repeat`).
* Failures are recorded with the reason, for example `Apple refused it (Unregistered)`, `Google refused it (UNREGISTERED)`, `Apple push is not set up on the server`. An address Apple or Google says is dead is removed.

## Set up on the server (when you have the accounts)

Put the files in the server data folder (the same folder as `vapid.json`). Never commit them.

**Apple** (`apns.json`):
```json
{ "keyId": "ABC123DEFG", "teamId": "TEAM123456", "bundleId": "com.servicepro.technician", "key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----", "sandbox": false }
```
`key` is the contents of the `.p8` file from developer.apple.com (Keys, Apple Push Notifications service). Use `"sandbox": true` for TestFlight debug builds signed for development. Or set `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_SANDBOX=1`.

**Google** (`fcm.json`): the service account JSON from Firebase (Project settings, Service accounts, Generate new private key). Or set `FCM_SERVICE_ACCOUNT_FILE`.

**Critical Alerts:** only after Apple approves the entitlement for the app, set `APNS_CRITICAL=1`. Until then the iPhone alert is Time Sensitive.

Restart the server. The Job alerts page data (`GET /api/notifs`) now has `native: { apns, fcm, repeatEveryMs, repeatMax }` so you can see what is switched on.

## What the app calls (Phase 2 will use these)

| Call | Use |
|---|---|
| `POST /api/push/device` `{ platform: "ios" or "android", token, app }` | After sign-in, and whenever the phone gives a new token. A phone belongs to one person: signing in on it moves it. Up to 5 per person. |
| `POST /api/push/unsubscribe` `{ token }` | On sign-out. |
| `POST /api/push/ack` `{ t: <ack in the alert>, ev: "delivered" or "seen" }` | No sign-in needed. Call "delivered" when the alert arrives (Android data message handler, iOS notification service extension). |
| `POST /api/notif/ack` `{ job, ev: "seen" or "accepted" }` | Signed in. **Accept** button. Accepting stops the repeats. |

**Alert contents the app receives** (Apple: custom keys next to `aps`; Google: `data` fields, all strings): `title`, `body`, `url` (`/?job=JS123&n=...`), `nid`, `ack`, `kind` (assigned, rescheduled, urgent, removed, cancelled, test), `job`, `repeat` (0 first send, 1 to 10 repeats), `unread`. Google messages are data-only on purpose, so the Android app builds its own loud full-screen alarm; iPhone uses the sound file `job_alarm.caf` (bundled in the app, under 30 seconds).

## Tests

`node server/tests/native-push.test.js`: a fake Apple (HTTP/2) and a fake Google run locally and check the signed keys the way the real services do (ES256 and RS256), the headers and payloads, two platforms at once, repeats and their limit, Accept, cancel and reassign stopping repeats, delivery confirmation, dead addresses, sign-out, a phone moving between people, and the "not set up" failure.

**Not tested here:** the real Apple and Google servers (they need your accounts). The first real test is on TestFlight / Play internal testing in Phase 3; start with `"sandbox": true` for Apple.
