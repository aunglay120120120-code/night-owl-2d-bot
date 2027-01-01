# Night Owl Sticker Setup

## Deploy
Upload the complete project, or replace these files in ONE GitHub commit:
- src/nightowl-stickers.js (new)
- src/index.js
- src/admin.js
- src/nightowl.js
- schema.sql
- wrangler.jsonc
- package.json
- tests/standalone-test.mjs

If the prior spacing and checkmark update was not deployed, upload the whole project, including src/nightowl-fallback.js, src/nightowl-fallback-assets.js, tests/nightowl-test.mjs. Existing DB, Bot Token, webhook and website binding remain unchanged. GitHub Actions runs the schema migration and tests. New Workers AI binding is AI. Do not upgrade to paid just for this feature unless you intentionally accept charges.

## One-time sticker binding
1. Open bot private chat as configured ADMIN_USER_ID. Send /nightowl or /stickers.
2. Press Sticker Settings. Obtain the original stickers from https://t.me/addstickers/NIGHTOWL2D.
3. For each of the seven buttons, press the corresponding label then send that exact original sticker (not a screenshot/custom emoji) to the bot private chat. Check its returned preview and tap Confirm Sticker. Test sends only to admin private chat. IDs are captured from Telegram and stored in the bot DB, not guessed from the video or sticker-set order.
4. Bind open, close, win, payout, reminder for the calendar; thanks and ALL CLEAR for receipts.
5. Enable Schedule and Enable Receipt Reply. These are initially OFF. Pause/Resume each independently. The existing global auto pause also suppresses scheduled stickers.
6. AI Scan is initially OFF. Read the privacy notice and use Confirm AI Enable only after informing group members and obtaining appropriate permission to process their images. No separate external AI token is needed with a valid Workers AI binding. On Workers Free, daily allocation is shared with other Workers AI usage. Bot limit: 50 attempted scans per UTC day, not a guaranteed monetary cap on a Paid plan.

## Schedule (MMT, every day)
16:15 open; 16:56 close; 17:15 win; 17:56 close; 18:15 payout; 18:56 close; 19:15 open; 19:56 close; 20:15 reminder; 20:56 close; 21:15 payout; 21:45 close; 22:15 win; 22:45 close; 23:15 reminder; 23:45 close.
No 00:15 sticker. Scheduled messages go to all registered groups and the registered channel within the same cron invocation. Missed events are not posted late or duplicated. Telegram delivery is best effort; ambiguous errors are never retried to avoid duplicates.

## Receipt handling
Registered GROUPS ONLY. Customer -> thanks. Private configured bot admin or same-group anonymous admin -> ALL CLEAR. Do not accept automatically forwarded channel posts or other sender_chat identities. Telegram bot needs group admin privileges to receive all photos. Replies use the original message/topic; no receipt is re-posted to channel. 
- AI mode: candidate JPG/PNG photos (up to 1.5 MB; suitable Telegram photo size selected) submitted to Cloudflare Moondream vision classification. AI may miss receipts or classify incorrectly; do not treat a sticker as proof of payment, confirm separately. No model response, receipt images or personal receipt details persisted by this feature. Claim IDs are persisted for duplicate prevention. Image text is untrusted.
- Manual fallback: send a photo captioned ပြေစာ or ငွေလွှဲပြေစာ or receipt; or reply to your own original photo with the keyword. This explicitly marks the photo as a receipt without AI verification. It still works if AI is disabled, unavailable or over quota. Ordinary untagged photos receive no sticker if not classified as a receipt.
- The implementation does not independently authenticate money movement or QR verification. The configured admin is responsible for payment confirmation.

Local tests mock Telegram and AI. The actual Telegram pack mapping, Cloudflare AI availability, OCR quality on real Burmese receipts, live delivery, free-tier CPU and resource limits still require a live smoke test. Supplied receipts were not packaged or submitted to AI.
