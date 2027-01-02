# Night Owl 2D — Prayer Schedule update
Upload the six source/test files in this patch to the same repository paths (replace existing files where applicable).
Do not delete existing files or reset D1. No new Cloudflare secrets or bindings are required.
The existing one-minute cron is used. The new schedule is OFF by default.

## Setup on Telegram
1. Wait for GitHub Actions deploy success. Open the bot's private admin chat and send /start (or /prayers).
2. Open Prayer Settings > Morning Photos. Choose a weekday, then send the corresponding original Buddha picture as a Telegram Photo. A green check means that slot's file ID is saved.
3. Repeat for all seven weekdays. Use the seven morning pictures in the order provided (Monday through Sunday), or choose your preferred ordering.
4. Repeat with Night Photos and the seven night pictures.
5. Tap Test for each weekday to preview privately; tests do not broadcast.
6. Return to Prayer Settings, then Enable Prayer Schedule. Existing registered groups/channel are reused; global Pause Auto also pauses prayers.

Morning: 05:00 AM Myanmar time (current day).
Night: 12:30 AM Myanmar time (previous day's evening, e.g., Tuesday 00:30 sends Monday night).
Each photo has its own prepared prayer text and footer. Longer prayers are sent as a photo followed by the complete text, not truncated.

Images are registered as Telegram file IDs in the bot rather than embedded in the Worker bundle.
The existing supplied images remain on the user's device/ChatGPT Library; the ZIP does not contain their bytes. This keeps deployment small and lets the admin replace an image anytime.

Premium custom emoji are attempted using the provided IDs as strings. The corresponding plain emoji are always in the underlying text. If Telegram rejects that custom-emoji request (definite 400), the same text is sent with plain emoji and bold formatting. Unmatched symbols remain normal. Sun and moon IDs are mapped to the respective morning/night symbols; other exact matches are used. Do not assume Telegram has granted permission until private tests succeed.
No Browser Run or AI binding is used by this feature.

Tests: npm run check && npm test passed locally. No live Telegram deployment or send was performed.
