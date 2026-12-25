#!/usr/bin/env bash
# Checks a running ServicePro server from outside:  bash deploy/check.sh https://servicepro.yourcompany.com
# Optional: ADMIN_PASSWORD='...' bash deploy/check.sh https://...   also tests sign-in.
set -u
URL="${1:?Give the address, e.g. https://servicepro.yourcompany.com}"; URL="${URL%/}"
ok=0; bad=0
pass(){ echo "  OK    $1"; ok=$((ok+1)); }
fail(){ echo "  FAIL  $1"; bad=$((bad+1)); }
H=$(curl -fsS --max-time 15 "$URL/api/health" 2>/dev/null) && echo "$H" | grep -q '"name":"ServicePro"' && pass "server answers ($H)" || fail "server does not answer at $URL/api/health"
case "$URL" in https://*) pass "address uses HTTPS";; *) fail "address is not HTTPS (iPhone camera, location and alerts will not work)";; esac
curl -fsS --max-time 15 "$URL/" 2>/dev/null | grep -q "ServicePro" && pass "app page loads" || fail "app page does not load"
curl -fsS --max-time 15 "$URL/sw.js" 2>/dev/null | grep -q "addEventListener" && pass "phone service worker present" || fail "sw.js missing"
curl -fsS --max-time 15 "$URL/manifest.webmanifest" >/dev/null 2>&1 && pass "install manifest present" || fail "manifest missing"
HD=$(curl -fsSI --max-time 15 "$URL/" 2>/dev/null)
echo "$HD" | grep -qi "strict-transport-security" && pass "HSTS header set" || fail "HSTS header missing (is HTTPS=1 set?)"
CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$URL/api/state"); [ "$CODE" = "401" ] && pass "data is closed without sign-in" || fail "/api/state answered $CODE without sign-in (expected 401)"
CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$URL/api/export"); [ "$CODE" = "401" ] && pass "export is closed without sign-in" || fail "/api/export answered $CODE (expected 401)"
if [ -n "${ADMIN_PASSWORD:-}" ]; then
  R=$(curl -s --max-time 15 -X POST "$URL/api/login" -H 'Content-Type: application/json' -d "{\"username\":\"admin\",\"password\":\"$ADMIN_PASSWORD\"}")
  echo "$R" | grep -q '"token"' && pass "admin sign-in works" || fail "admin sign-in failed"
  T=$(echo "$R" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
  [ -n "$T" ] && curl -fsS --max-time 15 "$URL/api/push/key" -H "Authorization: Bearer $T" | grep -q '"key"' && pass "phone-alert key available" || fail "phone-alert key missing"
fi
echo; echo "$ok passed, $bad failed."; [ "$bad" = 0 ]
