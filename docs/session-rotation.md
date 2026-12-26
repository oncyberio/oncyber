# Rotate Oncyber’s account session key

Use this for planned rotation while the old key is still trusted. If it
may have leaked, stop accepting it immediately and require a fresh login.
A grace period lets anyone holding the old secret issue backdated sessions.

## Rollout

1. Identify the site, multiplayer servers and upload Cloud Functions that
   share the current account login. Deploy the new verifiers to all of them
   with both new settings absent. Keep `SECRET_JWT_KEY` unchanged. Check for
   any additional token consumers before scheduling the switch.
2. Generate one new random 32-byte or stronger key in the deployment secret
   manager. Use the same encoded value on every service in this group.
   Isolate preview and production credentials and services. Keep both
   account keys separate from the room proof key and the
   [Privy signing key](games/commerce.md#oncyber-single-sign-on).
3. Choose one future UTC time in `YYYY-MM-DDTHH:mm:ssZ` format. Set
   `SESSION_JWT_KEY` and `SESSION_JWT_ROTATE_AT` together in each environment.
   Both are server-only. Partial or invalid configuration rejects sessions.
   Deploy to multiplayer and Cloud Functions first, then the site. Make
   sure all instances have the same settings **before** the scheduled time.
   Leave enough time to correct or postpone the rollout everywhere.
4. Test a returning browser, a new login and a CLI session against a
   protected API, a game room and an upload. Check account IDs and
   expiration times without logging tokens. After cutover, keep both
   settings in place, including on rollback builds. A single-key release
   cannot read the new tokens.

## What changes at cutover

Before the switch the site signs with `SECRET_JWT_KEY` and the updated
services can verify either key. At cutover all new logins use
`SESSION_JWT_KEY`. On the next authenticated page load, a valid old
browser session gets a replacement cookie with the same user, issue time
and original expiry. The page receives that same replacement for its game
connection. Other accounts on the device migrate when selected.

Browser and CLI sessions normally expire after 30 days. Old API and CLI
credentials remain usable until expiry. They never set a browser cookie.
The absolute deadline for accepting the old key is 90 days after cutover.
The verifiers allow at most 60 seconds of clock skew on issuance. Expired
sessions and signed-out users must authenticate again. This migration
does not provision wallets or approve transactions.

After retirement, keep the new key and the original cutover timestamp.
`SECRET_JWT_KEY` also protects login nonces and live drafts and may be
used to derive the password-protected world access key. Rotate these
separately across their consumers before retiring the old secret itself.
