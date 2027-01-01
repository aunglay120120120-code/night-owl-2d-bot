# Night Owl 2D Payment Reply — Premium Emoji ID update

This update supersedes the previous Payment Auto Reply ZIP. It includes the eight customer-supplied Premium Emoji IDs, with the first/second payment emojis assigned separately. The repeated header and name emojis reuse their respective IDs. All IDs are strings and offsets are correct UTF-16 code units.

1. Extract this ZIP. Upload src/admin.js and src/nightowl.js into the existing night-owl-2d-bot GitHub repo's src/ folder, replacing the existing files. If the first Payment Reply update is already fully deployed, only admin.js changed in this version.
2. Wait for the existing GitHub deployment workflow to finish successfully. Do not change the D1, wrangler config, Worker secrets, bot token, or webhook.
3. Open the bot /start → Payment Auto Reply → Use Default Reply (only necessary if a previous custom template was saved). Preview Reply shows the default text and accepted Premium Emoji count.
4. In a registered group, type ph or ဖုန်း. The bot sends the supplied text with custom emojis immediately, if Telegram permits the custom emoji. PH and /ph also work. The 5-second group cooldown remains.
5. If Telegram rejects custom emoji with a definite 400 error, the bot falls back to regular emojis. Telegram's actual custom-emoji eligibility is determined by Telegram, including the bot owner's Premium status. No custom template has been silently overridden.
6. Existing Calendar/report/SS, Telegram destinations and schedule are unchanged.

Local tests passed: original syntax, V31/regression, standalone tests, and payment-specific exact-string IDs and UTF-16 positions. Live Telegram rendering is not tested.
