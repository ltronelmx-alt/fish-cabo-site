# Booking database — encrypted backup and restore (Fort Knox, 2026-12-13)

**Backup (owner, 1 minute):** /booking-admin → **Encrypted backup** → choose a passphrase of 12+ characters → the file
`fish-cabo-bookings-YYYY-MM-DD.efcbackup` downloads. Keep the passphrase in your password manager and the file in a
private folder (e.g. OneDrive). Without the passphrase the file cannot be opened (AES-256-GCM, PBKDF2-SHA-256, 100 000 iterations).
Suggested rhythm: once a month and before any important change. Every export is recorded in the audit log.

**Cloudflare also keeps D1 "Time Travel"** (point-in-time restore: 7 days on the Workers Free plan, 30 days on Workers
Paid, according to Cloudflare's D1 documentation; check which plan the account uses). That is the first way back after
a bad change; the encrypted file is the copy that lives outside Cloudflare. Correction 2026-12-22: this line used to say
30 days on the Free plan, which was wrong.

**Restore test (isolated, never touches Cloudflare; it restores into a LOCAL copy only):**
`node scripts/restore-backup.mjs fish-cabo-bookings-YYYY-MM-DD.efcbackup --persist-to /tmp/restore-db`
→ prints `OK <table>: n/n rows` for every table and `RESTORE OK`. Proven by `tests/fortknox.mjs` (5b).

**Restoring production** is an owner decision (Cloudflare D1 Time Travel first; a full re-import from the file only
with the owner's explicit GO, into a NEW database bound after verification).
