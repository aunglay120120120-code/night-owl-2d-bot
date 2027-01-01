# Local verification

- npm run check: PASS (syntax checks of standalone Worker, admin, Night Owl module, report layout, stats, deploy script).
- npm test: PASS (ported V31 Night Owl tests plus standalone Worker tests).
- SQLite tests: standalone eight-table schema, 8 rounds, midnight date assignment, calendar rollover, all seven layouts, API/service binding, incomplete daily report gating, report claims and retry, live window and live claims, exact Group and Channel fallback captions, all 00–99 fallback digits, six date-seeded digit sets across 40 days, AM/PM IDs, UTF-16 bounds, both Telegram payloads, definitive 400 retry, silent-stripping caption edit, and no retry on network timeout, Admin authorization, webhook secret, job queue, auto registration/removal, pause/resume.
- Existing Night Owl report layout source is retained, with only the import redirected to the extracted font/statistics module. All seven supplied WebP templates and embedded artwork remain byte-for-byte unchanged.
- Integration limitations: no actual token, D1, service binding, browser binding, live API or Telegram group/channel was accessed; Chromium was not installed as a working executable locally. Cloudflare deployment is required for end-to-end verification. No changes were made to the original ZIP or bot.

- Live SS fix: local syntax and complete regression tests passed, including pre-entered timestamps, future timestamp rejection, website publication guard, acquisition/concurrency preflight, persistent 429 cooldown and recovery, explicit daily limit, Telegram file_id reuse, and no early claims.

- UI fallback: explicit per-slot publication timing, no future rounds, quota-only fallback, single render per round, no duplicate sends, and valid decompressible indexed PNG tested. Live API publication field and Workers Free CPU usage are not verified.

- Original artwork and official API VALUE: actual schema value_value tested; new preview rendered and visually checked; PNG validity and regression tests passed.

## Channel spacing/checkmark update
- npm run check: passed
- npm test: passed, including exact plain channel caption and premium paragraph count.
- Generated fallback PNG inspection: checkmark and update text visible. Production deployment not tested.

## Sticker schedule and receipt update
- Local syntax and all test suites passed. Mock tests verify 16 slots, no 00:15, group/channel sends, duplicate suppression, correct admin/customer reply, pack restriction, opt-in, AI quota/failure and keyword reply fallback. No production Telegram or AI inference test.
