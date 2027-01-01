# Sticker schedule and receipt auto reply update

See STICKER-SETUP.md for deployment, private sticker binding, privacy consent, 16-round schedule and AI/manual fallback. Existing SS, calendar, captions and payment keyword system retained.

---

# Channel spacing and fallback checkmark update

- Use blank lines between every channel caption section and between both contact handles, in custom-emoji and standard-emoji modes. Indent contact handles and channel link. Group captions unchanged.
- Restore original green check icon on published API result cards; align Updated text beside it. Original screenshot path and timestamp source unchanged.
- Replace src/nightowl.js, src/nightowl-fallback.js, src/nightowl-fallback-assets.js and tests/nightowl-test.mjs together. Local checks passed; deployment not performed.

---

# Original artwork fallback & official VALUE field fix

- Verified the owner's official result API for 2027-01-01. Its exact field names are set_value and value_value; normalizeApiRows now accepts both, preserving the returned VALUE rather than replacing it with --.
- Replaced the screenshot-based patched background with the original blank art-v15.webp from the owner's website. The original site uses Arial bold numeric and Arial bold italic market/update labels; the bitmap renderer uses an Arial-compatible Liberation Sans atlas, proportional spacing, and a full-size antialiased gold hero glyph with glow/shadow. No opaque rectangle behind the large number. Small footer still identifies the generated card.
- The fallback only shows officially published rounds, never the changing live animation or pre-entry values for later rounds. Timestamp is the confirmed publication time.
- No change to normal actual website screenshot behavior, Telegram caption logic, cooldown or deduplication.
- Upload src/nightowl.js, src/nightowl-fallback.js, src/nightowl-fallback-assets.js and tests/nightowl-test.mjs to GitHub in one commit (workflow runs npm test before deploying). Local tests and PNG verification passed; deployed Cloudflare Free CPU timing is not verified.

---

# 429 browserless UI fallback

- Normal mode continues to capture the official site panel via Cloudflare Browser Run.
- If the browser acquisition is rate-limited, or a quota cooldown is active, use the provided UI photo as a base for a generated PNG instead. The phone status and system navigation bars are removed, dynamic fields are replaced with actual API values and the footer explicitly identifies the image as an API result card, not a live screenshot.
- The browserless renderer has a pre-encoded indexed PNG, numeric glyph atlas and color lookup; it only patches the necessary pixels and PNG checksums, with no browser or runtime compressor/package. Actual Workers Free CPU performance still needs deployment verification.
- Safety: the current row and each displayed historical round must have an explicit published_at at or after its own slot start and no later than the current time. Admin update timestamps are NOT treated as publication evidence. An absent/early published_at produces fallback: awaiting-publication in the log; do not substitute updated_at unless the website has verified its meaning. The public API could not be inspected from this workspace. If needed, update the website API separately to expose true publication timestamps.
- A non-quota screenshot failure or DOM mismatch does not send the generated card. Only the current round is eligible. Existing delivery deduplication and Premium Emoji captions remain intact, including photo file_id reuse.
- GitHub upgrade: replace src/nightowl.js, and add src/nightowl-fallback.js and src/nightowl-fallback-assets.js in src. No new npm dependencies, secrets, database schema, webhook or configuration changes.
- Local code/tests and PNG decoding passed. Actual Cloudflare and Telegram delivery have not been verified.

---

## Earlier update notes

# Live SS 429 & pre-entry fix

- A scheduled result can be entered by admin before the round starts. The bot still only selects the current Myanmar-time slot; an old update timestamp no longer blocks it. The official site must show the same result in both its named round card and live header before and after capture. Future timestamps remain blocked.
- Before opening a browser, query Puppeteer's active acquisition/concurrency limits when supported.
- On rate-limit failure or an unsuccessful capture, persist a cooldown in existing D1 settings: 2, 4, 8, then 15 minutes maximum (or the longer announced retry delay). An explicit daily browser-time limit waits until next UTC day. Cron checks continue each minute, but do not acquire browsers during cooldown. Success clears the cooldown.
- No delivery claim is created before successful capture. Successful Telegram photo responses provide a reusable file_id for remaining destinations and retries, so the same image is reused without another browser. If no Telegram photo was accepted, a subsequent retry may need a new capture.
- Only the current round is eligible. If Cloudflare remains unavailable through the entire round, stale screenshots are not sent later; Free Plan quotas cannot be removed with code.
- The existing bot Premium Emoji, channel fallback, daily report, daily schedule, and payment reply code are retained. No database schema or secret changes.
- Upgrade by replacing only `src/nightowl.js`. Run GitHub Actions deployment and verify the next result in both destinations. Local tests passed; real Cloudflare and Telegram integration remain unverified.

---

## Earlier update notes

# Premium Live SS Caption Update

- Group and Channel use their separate confirmed templates. Channel includes both usernames and the join link.
- Six confirmed complete digit sets (ID entries 34–93) are used; incomplete entries 94–100 are not used.
- Both digits use the same date-seeded pseudo-random set. Consecutive scheduled slots use different sets, including 12 AM to the next evening; skipped slots could cause the same set in two nonconsecutive deliveries.
- Hour/minute/AM/PM custom emoji IDs are separate; midnight retains the previous operational date.
- Telegram custom emoji caption entities use UTF-16 offsets. A definite 400 rejection triggers a normal caption send; if Telegram silently strips custom emoji, the bot attempts to edit the existing caption instead of sending another photo. Ambiguous failures are never automatically resent.
- Premium eligibility, actual appearance of the supplied emoji IDs, and live Telegram delivery require on-device verification.
- Replace only `src/nightowl.js` in the existing GitHub repository and wait for its deployment workflow. No token, D1, webhook, or Worker configuration changes. Existing payment replies, daily reports and SS publication/deduplication logic are untouched.

---

## Earlier update notes (retained)

# Live SS Caption Update

- Channel: date (D-M-YYYY), time, plain two-digit result with Burmese confirmation.
- Groups: date (D-M-YYYY), two-digit result rendered as keycap emoji, no time.
- Both use the same header and automatic-delivery footer, exactly once per caption.
- Existing live screenshot, duplicate prevention, scheduling, payment replies, admin buttons and reports are unchanged.
- To upgrade an existing GitHub deployment, replace only `src/nightowl.js` in the existing repo, commit, and wait for the existing deployment workflow. No database, secret or config changes are needed. The included tests and documentation are also updated.
- Midnight continues to use the existing operational result date (the previous evening).

---

## Previous update (retained)

# Night Owl 2D Payment Reply — Premium Emoji ID update

This update supersedes the previous Payment Auto Reply ZIP. It includes the eight customer-supplied Premium Emoji IDs, with the first/second payment emojis assigned separately. The repeated header and name emojis reuse their respective IDs. All IDs are strings and offsets are correct UTF-16 code units.

1. Extract this ZIP. Upload src/admin.js and src/nightowl.js into the existing night-owl-2d-bot GitHub repo's src/ folder, replacing the existing files. If the first Payment Reply update is already fully deployed, only admin.js changed in this version.
2. Wait for the existing GitHub deployment workflow to finish successfully. Do not change the D1, wrangler config, Worker secrets, bot token, or webhook.
3. Open the bot /start → Payment Auto Reply → Use Default Reply (only necessary if a previous custom template was saved). Preview Reply shows the default text and accepted Premium Emoji count.
4. In a registered group, type ph or ဖုန်း. The bot sends the supplied text with custom emojis immediately, if Telegram permits the custom emoji. PH and /ph also work. The 5-second group cooldown remains.
5. If Telegram rejects custom emoji with a definite 400 error, the bot falls back to regular emojis. Telegram's actual custom-emoji eligibility is determined by Telegram, including the bot owner's Premium status. No custom template has been silently overridden.
6. Existing Calendar/report/SS, Telegram destinations and schedule are unchanged.

Local tests passed: original syntax, V31/regression, standalone tests, and payment-specific exact-string IDs and UTF-16 positions. Live Telegram rendering is not tested.
