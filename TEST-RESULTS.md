# Local verification

- npm run check: PASS (syntax checks of standalone Worker, admin, Night Owl module, report layout, stats, deploy script).
- npm test: PASS (ported V31 Night Owl tests plus standalone Worker tests).
- SQLite tests: standalone eight-table schema, 8 rounds, midnight date assignment, calendar rollover, all seven layouts, API/service binding, incomplete daily report gating, report claims and retry, live window and live claims, Group photo-only vs Channel caption, Admin authorization, webhook secret, job queue, auto registration/removal, pause/resume.
- Existing Night Owl report layout source is retained, with only the import redirected to the extracted font/statistics module. All seven supplied WebP templates and embedded artwork remain byte-for-byte unchanged.
- Integration limitations: no actual token, D1, service binding, browser binding, live API or Telegram group/channel was accessed; Chromium was not installed as a working executable locally. Cloudflare deployment is required for end-to-end verification. No changes were made to the original ZIP or bot.
