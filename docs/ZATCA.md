# ZATCA Phase 2 (Fatoora) connection

**Status: checked with ZATCA's offline SDK validator; not yet run against ZATCA's real sandbox.**
The server signs and sends invoices and the onboarding screen works end to end against a *stand-in* gateway. Generated invoices were also checked with ZATCA's own SDK validator (`zatca-envoice-sdk-203`, Java tool 3.0.8, downloaded from ZATCA's SDK page):

| Document | File structure | EN 16931 rules | Saudi (KSA) rules | Hash chain |
|---|---|---|---|---|
| Standard invoice (B2B) | pass | pass | pass | pass |
| Standard credit note | pass | pass | pass | pass |
| Simplified invoice / debit note | pass | pass | pass | pass |

Fixes found by that validator and already made: the **additional number** (4 digits) in seller and buyer addresses, the buyer **region**, no buyer address on simplified invoices with an unknown buyer, no item VAT rate on "not subject to VAT" lines, and QR timestamp format (`...Z`) and hash encoding.

**Open points the validator could not settle:**
* **QR tags 7 to 9.** The published standard says: 7 = signature, 8 = public key, 9 = ZATCA's stamp. This older SDK checks a different layout (7 = public key, 8 and 9 = the two halves of the signature). The server uses the published standard by default. If ZATCA's sandbox rejects the QR, set `"qrLayout": "sdk"` in `zatca.json` and retry. The sandbox's answer decides.
* **"Not subject to VAT" documents** fail rule BR-O-02 (seller VAT number must be absent for that category, which ZATCA also requires). Such credit notes need the correct ZATCA category (zero-rated or exempt, with the right reason code) chosen with the accountant before they can be sent. Normal 15% documents are unaffected.

## What the client sees
* **Off by default.** Until an administrator turns ZATCA mode on, invoices behave as before (basic QR code, nothing sent). The client can start using the system immediately and connect later.
* **Integrations → ZATCA connection** (administrator only) walks through five steps:
  1. **Certificate request** – company VAT number, name, branch, address, business category. The server creates the private key (never leaves the server) and the request.
  2. **One-time code** – in the Fatoora portal add a device and copy the 6-digit code; type it here. The code is used once and not stored.
  3. **Six sample documents** – the app builds sample standard and simplified invoices, credit and debit notes; ZATCA checks them. All six must pass.
  4. **Production certificate.**
  5. **Turn ZATCA mode on.** From now on every issued invoice is signed, numbered (counter and hash chain kept by the server so users cannot create gaps or duplicates), sent for **clearance** (business customers) or **reporting** (individuals) and the QR code on the printout comes from ZATCA-ready data. If ZATCA cannot be reached, simplified invoices are retried automatically; business invoices show a message and can be sent again without losing their number.
* Environment selector: **Sandbox**, **Simulation**, **Production**. Do the whole procedure in Sandbox first. Moving to another environment needs a new request and new certificates.

## Before real use (required)
1. Create a Fatoora **sandbox** (developer portal) account and complete steps 1 to 4 with the real gateway. Passwords and codes are typed only into the portal and this screen, never sent to anyone else.
2. Run ZATCA's **SDK validator** on invoices from the system. Fix whatever it reports. The XML, signature layout and QR tags were written from the published standard (v1.2) and were checked for internal consistency (hash, signature, QR content, chain) but **not** against ZATCA's validator; some details (signed-properties layout, certificate digest, QR tag encoding) are exactly what the validator confirms.
3. Test with the client's real invoice samples: standard, simplified, credit note, debit note, zero-rated.
4. Only then do the **Simulation** and **Production** onboarding and turn the mode on.

## Where things are kept (back these up)
`zatca.json` (settings and certificates), `zatca-key.pem` (private key), `zatca-chain.json` (counter and last hash), `zatca-docs.jsonl` (every signed invoice and ZATCA's answer). All are inside the data folder and included in the daily backup. **Losing the key means re-onboarding; losing the chain file means a gap in the counter.** Keep the data folder private.

## Not covered yet
* Credit and debit notes created in the app still use the older simulated send; only **invoices** go through the new flow. (The checks cover notes, so ZATCA onboarding is complete for them.)
* Batch retry for business (clearance) invoices rejected for network reasons is manual (press send again).
* Certificate renewal and revocation screens.
