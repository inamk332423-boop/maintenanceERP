# Data-safety audit (every record type)

Rules checked: no record lost or replaced, ids unique, old screens cannot overwrite newer data, deletes go to the Recycle bin, every change is logged. Test: `node server/tests/data-safety.test.js`.

## Findings and what changed

| Area | Before | Now |
|---|---|---|
| New record whose id already exists (two screens, stale counter) | The server **refused** it; the screen then refreshed from the server and the new record was **dropped** (the Documents loss, for every type) | The server keeps **both**: the new record is saved under the next free id (`T-1005` -> `T-1006`; ids with no number get a short tail), the id/number fields inside it follow, the screen is told to refresh. A repeated identical push adds nothing. `USERS` is still refused. |
| Recycle bin coverage | 26 kinds | Added `AC` (journal entries, accounts), `TEAM` (tools, kit), `PC`, `CO`, `VIO`, `INT`, `DSW`, `HELP`, `VCHK`, `DLOG`. Not added on purpose: `USERS` (password data), `notifs`, `priceHist`, `prHist` (history/notices), `att` (attendance map). |
| Activity log | Everything except `notifs`, `att`, `nums` | Attendance (`att`) is now logged too. `notifs` and `nums` stay out (noise and counters). |
| Old screen editing a record | Only the fields it changed are sent, merged field by field | Unchanged (verified): an old screen cannot erase fields it never touched. Two screens editing the *same field* is still last-write-wins; the log keeps the before and after value. |

## Needs your decision (not changed)
Numbers such as invoice, job and payment numbers come from counters in each browser (`invN`, `woN`, `payN` ...). Two screens can pick the same number; keep-both now protects the data, but the second record gets the next number, which may differ from the one printed or shown on that screen.
Option A (recommended): the server hands out the next number when a record is created (needs the device online, no gaps). Option B: each device reserves a block of numbers (works offline, but leaves gaps, which is a concern for invoice numbers and ZATCA). Say which you want before I touch numbering.

## Not covered by this change
- Same-field edit conflicts (see above).
- Deleting an Odoo-imported record is not possible (`ODOO` rows are read only).
- 30-day off-server backups still need `BACKUP_COPY_TO` set on the server.
