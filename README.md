# 🦉 Night Owl 2D 95Z — Standalone Bot V1

New Zealand bot ထဲက Night Owl V31 အစိတ်အပိုင်းကိုသာ ယူထားပြီး Telegram Bot၊ Cloudflare Worker၊ D1 Database နှင့် Admin panel သီးသန့်ဖြင့် ပြန်လည်တည်ဆောက်ထားပါသည်။ မူရင်း bot နှင့် website ကို ပြောင်းလဲခြင်းမပြုပါ။

## ပါဝင်သော လုပ်ဆောင်ချက်များ

- 8 TIMES — 05:00 PM, 06:00 PM, 07:00 PM, 08:00 PM, 09:00 PM, 10:00 PM, 11:00 PM, 12:00 AM (Myanmar Time).
- မူရင်း Night Owl public history API နှင့် optional same-account Service Binding.
- အတည်ပြု published result ရမှသာ official website ၏ အမှန်တကယ် main panel ကို mobile screenshot ရိုက်မည်။ Waiting/live animation နံပါတ် မပို့ပါ။
- Live result Group နှင့် Channel သို့ သီးခြား SS caption၊ Premium Emoji နာရီနှင့် ထွက်ဂဏန်း၊ Channel တွင် ဆက်သွယ်ရန်နှင့် ချန်နယ် link ပါဝင်သည်။ Premium Emoji လက်မခံပါက ပုံမှန် Emoji caption သုံးမည်။ SET/VALUE မပါပါ။
- အချိန်အလိုက် current round တစ်ခုသာ အကျုံးဝင်သည်။ 00:00–00:59 MMT ကို ရှေ့ညရက်စွဲဖြင့် သိမ်းသည်။
- Report ၇ ပုံ: Calendar, 8 TIMES, 5PM/6PM, 7PM/8PM, 9PM/10PM, 11PM/12AM, ပျောက်ကဒ်။ မူရင်း WebP artwork၊ မြန်မာ font နှင့် layout rules ကို ထိန်းသိမ်းထားသည်။
- 02:00 AM MMT Auto Daily Report — ယခင်ညအတွက် 8/8 ရမှ ပုံ ၇ ပုံ တစ်စုတည်းပို့သည်။ မပြည့်သေးလျှင် 02:59 အထိ စစ်ဆေးပြီးမှ ပို့သည်။
- /start, /test, /nightowl ခလုတ်များ၊ individual report previews၊ Test All၊ Test Group၊ Test Channel၊ Check API၊ status။
- Website SS ကို private admin chat သို့ စမ်းသပ်ပို့ခြင်းနှင့် current published Live SS ကို Group/Channel အလိုက် manual စစ်ဆေးပို့ခြင်း။ Private website preview တွင် result confirmation မဟုတ်ကြောင်း caption ထည့်ထားသည်။
- Daily Report ကို manual confirm ဖြင့်ပို့ခြင်း၊ destination settings၊ group တစ်ခု/အားလုံးနှင့် channel ဖယ်ရှားခြင်း၊ auto pause/resume။
- Telegram bot admin promotion ဖြင့် configured admin က ပေးသော group/channel ကို အလိုအလျောက်မှတ်သားခြင်း။ Permission ဖြုတ်/ထွက်လျှင် destination ကိုဖယ်မည်။
- Browser lock၊ per-chat per-round live claim နှင့် per-chat per-date daily report claim။ အတည်ပြု Telegram rejection ကိုသာ retry လုပ်မည်။ မရှင်းလင်းသော timeout/5xx တစ်ခုဖြစ်လျှင် ထပ်ပို့ခြင်းအန္တရာယ်ကြောင့် အလိုအလျောက်မပို့ပါ။
- Admin long render jobs are queued to the next cron check, rather than relying on a long Telegram webhook request.

## 1. Bot အသစ်အတွက် လိုအပ်သည့်အရာများ

| Item | Value |
|---|---|
| Telegram Bot | BotFather မှ အသစ်ဖွင့်ပါ |
| Worker name | night-owl-2d-bot |
| D1 Database name | night-owl-2d-bot-db |
| D1 binding | DB |
| Browser Rendering binding | BROWSER |
| API Service Binding | NIGHT_OWL_SERVICE → night-owl-2d |
| Cron | * * * * * |
| Timezone | Asia/Yangon |

မူရင်း New Zealand bot Token၊ Worker နှင့် D1 ID မသုံးပါနှင့်။ Website Worker night-owl-2d သည် data source သာဖြစ်ပြီး bot Worker နှင့် သီးခြားဖြစ်ပါသည်။

Telegram @BotFather မှ /newbot ဖြင့် Bot အသစ်ဖွင့်ပါ။ Token ကို secret အဖြစ်သာထားပါ။

## 2. GitHub + Cloudflare ဖြင့် Deploy

### Cloudflare D1 အသစ်
Dashboard → Workers & Pages → D1 SQL Database → Create database (သို့မဟုတ် CLI):

    npx wrangler d1 create night-owl-2d-bot-db

နာမည်ကို အတိအကျသုံးပါ။ မူရင်း D1 မပြောင်း၊ မဖျက်ပါနှင့်။

### GitHub
1. GitHub Repository အသစ် (ဥပမာ: night-owl-2d-bot) ဖွင့်ပါ။
2. ZIP ကို ဖြည်ပြီး src/, tests/, nightowl_templates/, .github/, schema.sql, wrangler.jsonc, package.json စသည့် ဖိုင်များအားလုံးကို **repository root** သို့တင်ပါ။ ZIP ဖိုင်တစ်ခုတည်း မတင်ပါနှင့်။
3. Settings → Secrets and variables → Actions တွင် repository secrets ကို သတ်မှတ်ပါ။

| Repository secret | Value |
|---|---|
| CLOUDFLARE_API_TOKEN | Workers/D1 deploy & schema permissions ပါသော Cloudflare API token |
| CLOUDFLARE_ACCOUNT_ID | မိမိ Cloudflare account ID |

4. Actions → Deploy Night Owl 2D standalone → Run workflow ကိုလုပ်ပါ။ Push to main ဖြစ်ပါက workflow အလိုအလျောက် run ပါမည်။ Node 24 ဖြင့် syntax check/test လုပ်ပြီးမှ D1 schema ထည့်ပြီး Worker deploy လုပ်မည်။
5. Deploy script က night-owl-2d-bot-db database အမည်ကိုစစ်ပြီး ID အမှန်ကို resolved config တွင်ဖြည့်ပါမည်။ မူရင်း database ID မပါဝင်ပါ။ Database မတွေ့လျှင် deploy ရပ်ပါမည်။

CLI ဖြင့် ကိုယ်တိုင်လုပ်မည်ဆိုပါက Node.js 24 သုံးပါ။

    npm install
    npm run check
    npm test
    npm run deploy

wrangler.jsonc ထဲက 00000000… database ID သည် placeholder သာဖြစ်သည်။ npm run deploy က D1 ID ကို အလိုအလျောက်ရှာမည်။ Cloudflare dashboard မှ manual deployment လုပ်ရာတွင် မိမိ၏ အသစ်ဖန်တီးထားသော D1 ID ကိုသာ ထည့်ပါ။

### API binding
မူရင်း website Worker night-owl-2d နှင့် account တူပါက မူရင်း Service Binding အတိုင်း သုံးပါ။
Account မတူ၍ service binding မရလျှင် GitHub repository variable NIGHTOWL_PUBLIC_API ကို 1 ထည့်ပြီး deploy လုပ်နိုင်ပါသည် (သို့မဟုတ် local deploy တွင် environment variable သတ်မှတ်ပါ)။ Public history endpoint မှ အမှန်တကယ် JSON ပြန်လာကြောင်း စမ်းသပ်ပါ။
Website/API URL ကို wrangler.jsonc ရှိ NIGHT_OWL_API_URL နှင့် NIGHT_OWL_SCREENSHOT_URL တို့တွင် သတ်မှတ်နိုင်ပါသည်။ Service binding ရှိပါက API ကို Service Binding မှတစ်ဆင့်သုံးမည်။ Service binding 404 ဖြစ်လျှင် error ကို Admin API check မှာ ဖော်ပြမည်။

## 3. Worker Secrets (Cloudflare)

Workers & Pages → **night-owl-2d-bot** → Settings → Variables and Secrets. Secrets ၄ ခုကို သတ်မှတ်ပါ။

| Secret | Value |
|---|---|
| BOT_TOKEN | BotFather မှ Bot အသစ် token |
| ADMIN_USER_ID | မိမိ Telegram user ID (admin အများအပြားဆို comma ခြားပါ) |
| WEBHOOK_SECRET | Telegram အတွက် random စာလုံး/ဂဏန်း/_/- secret |
| SETUP_KEY | Webhook တစ်ကြိမ်တပ်ရန် random private key |

GitHub code ထဲ၊ public chat ထဲ၊ README ထဲတွင် အမှန်တကယ် secret တန်ဖိုးများ မထည့်ပါနှင့်။
Worker deployment ပြီးလျှင် /health ကိုဖွင့်ပါ။ ok:true, browserBound:true, dbBound:true ဖြစ်ရပါမည်။

## 4. Webhook setup

Worker URL ၏ အဆုံးမှာ /setup ထည့်၍ဖွင့်ပါ။
ဥပမာ: https://YOUR-WORKER-HOST/setup
Setup form တွင် **SETUP_KEY** ကိုထည့်ပြီး "Set Telegram webhook" နှိပ်ပါ။ Key ကို URL query string ထဲမထည့်ပါနှင့်။
ok: true ဖြစ်လျှင် Telegram Bot ကိုဖွင့်၍ /start နှိပ်ပါ။ Admin ID မှန်လျှင် Admin Panel ရပါမည်။

CLI အစားထိုးနည်း:

    curl -X POST "https://YOUR-WORKER-HOST/setup-webhook" -H "Authorization: Bearer YOUR_SETUP_KEY"

## 5. Group / Channel

1. Telegram Bot အသစ်ကို Group/Channel အတွင်းထည့်ပြီး Admin ပေးပါ။ Channel တွင် Post Messages permission ပေးပါ။
2. Configured ADMIN_USER_ID ပိုင်ရှင်က bot ကို admin ပေးလျှင် automatically register လုပ်မည်။ Group/Channel Settings ခလုတ်မှ မှတ်သားထားသည့် destinations ကြည့်နိုင်သည်။
3. Group အတွက် /nightowl ကို bot admin ဖြစ်သည့် Telegram user က group ထဲတွင်လည်း ပို့နိုင်သည်။
4. မိမိမဟုတ်သော group/channel admin က Bot ကို admin ပေးထားသောကြောင့် auto-register မဖြစ်လျှင် Bot admin ကို ပြန်ပေးပါ။ လိုအပ်လျှင် private admin chat မှ fallback command သုံးပါ:
   - /nightowlgroup -100... (group တစ်ခုစီ ထပ်ထည့်နိုင်)
   - /nightowlchannel -100... (channel တစ်ခု)
   - /nightowlclear group -100... သို့ /nightowlclear group all
   - /nightowlclear channel
5. မူရင်း New Zealand bot ၏ Night Owl targets များ ကျန်နေပါက bot နှစ်ခုမှ ထပ်ပို့နိုင်သည်။ Bot အသစ်အောင်မြင်စွာ စမ်းသပ်ပြီးမှ မူရင်း bot ထဲတွင် Night Owl group/channel destinations ကို ဖယ်ရှားပါ (သို့မဟုတ် Night Owl Group/Channel မှ မူရင်း bot ကို ဖယ်ပါ)။ မူရင်း NZ functions သုံးနေပါက Worker/Cron တစ်ခုလုံး မပိတ်ပါနှင့်။

## 6. Admin panel စမ်းသပ်နည်း

- Check API → official API မှ 8 rounds/rows များရရှိကြောင်း စစ်ပါ။
- Website SS (Private) → actual site preview သာဖြစ်သည်။ Live auto ပို့ခြင်းမဟုတ်ပါ။
- Test Calendar, Test 8 TIMES, pair reports, Test ပျောက်ကဒ် → မနေ့ည operational date ကို private chat သို့ စမ်းသပ်ပို့မည်။ /nightowltest YYYY-MM-DD ဖြင့် သတ်မှတ်ရက်ကို စမ်းသပ်နိုင်သည်။
- Test Group / Test Channel → Test report ၇ ပုံကို သတ်မှတ် destination များသို့ ပို့မည်။ Test များသည် auto delivery မှတ်တမ်းကို မပြောင်းပါ။
- Live SS manual buttons → လက်ရှိ round အတည်ပြု published ဖြစ်မှသာပို့သည်။ Auto ပို့ပြီး/claim လုပ်ပြီးလျှင် ထပ်မပို့ပါ။ Cron အရင် initialize ဖြစ်သောကြောင့် baseline ထွက်ဂဏန်းဟောင်းများ မပို့ပါ။
- Manual Send Daily Report → မနေ့ည 8/8 ပြည့်မှ၊ confirm နှိပ်မှ၊ auto ပို့ပြီးသော destination ကို ထပ်မပို့ဘဲ ပို့မည်။
- Render/send jobs ကို next minute cron တွင် စလုပ်မည်။ Cron delay၊ browser busy၊ network အခြေအနေကြောင့် ကြာနိုင်သည်။ Status/response ကို စောင့်ကြည့်ပါ။
- Auto pause သည် cron live/daily ကိုပိတ်မည်။ Test/manual actions ကို မပိတ်ပါ။

## Data notes and limitations

- New database is empty at first. The official API fetches up to roughly 60 days, caches history, and accumulates older observed results. Previous D1 history beyond that is not automatically copied. The missing card shows actual observed statistics rather than predictions; ≥ means minimum observed. Original natkhat/power/brother definitions are retained.
- Midnight is grouped under the previous operational evening; the daily caption distinguishes delivery date from report date. API publication timestamps disambiguate midnight where available.
- Original SET/VALUE fields preserve values returned by the API; missing SET/VALUE are rendered as --. No values are fabricated.
- If a request times out or the Worker crashes after claiming a delivery, no automatic retry occurs to prevent duplicate delivery. Check Telegram and Admin status/logs. Explicit manual Test Group/Channel can send a labeled report preview if needed. A definitive Telegram 4xx rejection releases the claim; the current time window can retry.
- Local automated tests use SQLite and mock API/Telegram/Browser calls. Cloudflare Browser Rendering, actual live website/API and real Telegram delivery have not been deployed or verified. Local Chromium executable was unavailable; source report layouts and original template assets are preserved, but verify the seven images and screenshot crop on deployment.
