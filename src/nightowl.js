import {renderNightOwlFallback} from './nightowl-fallback.js';
import { KINDS, LABELS, ROUNDS, SIZES, reportHtml, shift, validDate, valid2d } from './nightowl-layout.js';

const TZ='Asia/Yangon';
const DEFAULT_ORIGIN='https://night-owl-2d.aunglay120120120.workers.dev';
const SCHEDULE_HOUR=2;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SCHEMA=[
 "CREATE TABLE IF NOT EXISTS nightowl_sticker_claims(claim_key TEXT PRIMARY KEY,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 'CREATE TABLE IF NOT EXISTS nightowl_results(result_date TEXT NOT NULL,round_time TEXT NOT NULL,result TEXT NOT NULL,source_updated_at TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(result_date,round_time))',
 'CREATE TABLE IF NOT EXISTS nightowl_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)',
 'CREATE TABLE IF NOT EXISTS nightowl_deliveries(report_date TEXT NOT NULL,chat_id TEXT NOT NULL,sent_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(report_date,chat_id))',
 'CREATE TABLE IF NOT EXISTS nightowl_report_claims(report_date TEXT NOT NULL,chat_id TEXT NOT NULL,claimed_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(report_date,chat_id))',
 'CREATE TABLE IF NOT EXISTS nightowl_live_deliveries(result_date TEXT NOT NULL,round_time TEXT NOT NULL,chat_id TEXT NOT NULL,result TEXT NOT NULL,sent_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(result_date,round_time,chat_id,result))',
 'CREATE TABLE IF NOT EXISTS nightowl_live_claims(result_date TEXT NOT NULL,round_time TEXT NOT NULL,chat_id TEXT NOT NULL,result TEXT NOT NULL,claimed_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(result_date,round_time,chat_id))',
 'CREATE TABLE IF NOT EXISTS nightowl_groups(chat_id TEXT PRIMARY KEY,added_at TEXT DEFAULT CURRENT_TIMESTAMP)',
 "CREATE TABLE IF NOT EXISTS nightowl_jobs(id TEXT PRIMARY KEY,action TEXT NOT NULL,chat_id TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP,finished_at TEXT)"
];
export function myanmarParts(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
 const o={};for(const p of parts)o[p.type]=p.value;
 return {date:`${o.year}-${o.month}-${o.day}`,hour:Number(o.hour),minute:Number(o.minute)};
}
export function reportDate(now=new Date()){return shift(myanmarParts(now).date,-1);}
function err(env,e){return String(e?.message||e||'Unknown error').split(String(env.BOT_TOKEN||'__no_token__')).join('[REDACTED]').slice(0,500);}
export async function tg(env,method,payload,fetcher=fetch){
 if(!env.BOT_TOKEN)throw new Error('BOT_TOKEN not configured');
 let r;try{r=await fetcher(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});}catch(e){throw new Error('Telegram connection failed: '+err(env,e));}
 const j=await r.json();if(!r.ok||!j.ok){const e=new Error(j.description||'Telegram API error '+r.status);e.telegramCode=Number(j.error_code||r.status);e.definitelyRejected=j.ok===false&&r.status>=400&&r.status<500;throw e;}return j;
}
const schemaReady=new WeakMap();
export async function ensureNightSchema(env){
 if(!env.DB)throw new Error('D1 DB binding missing');
 if(!schemaReady.has(env.DB)){
  const ready=env.DB.batch(SCHEMA.map(sql=>env.DB.prepare(sql))).catch(e=>{schemaReady.delete(env.DB);throw e;});
  schemaReady.set(env.DB,ready);
 }
 await schemaReady.get(env.DB);
}
export async function setting(env,k){return (await env.DB.prepare('SELECT value FROM nightowl_settings WHERE key=?').bind(k).first())?.value??null;}
export async function put(env,k,v){await env.DB.prepare('INSERT INTO nightowl_settings(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP').bind(k,String(v)).run();}
export async function del(env,k){await env.DB.prepare('DELETE FROM nightowl_settings WHERE key=?').bind(k).run();}
export async function registerTarget(env,type,id){
 if(!/^-\d+$/.test(String(id)))throw new Error('Invalid destination');
 if(type==='group')await env.DB.prepare('INSERT OR IGNORE INTO nightowl_groups(chat_id) VALUES(?)').bind(String(id)).run();
 else if(type==='channel')await put(env,'channel_id',id);
 else throw new Error('Invalid destination type');
}
export async function removeTarget(env,type,id){
 if(type==='group')await env.DB.prepare('DELETE FROM nightowl_groups WHERE chat_id=?').bind(String(id)).run();
 else if(type==='channel'&&String(await setting(env,'channel_id'))===String(id))await del(env,'channel_id');
}

export function isAdmin(env,id){return Boolean(env.ADMIN_USER_ID)&&Boolean(id)&&String(env.ADMIN_USER_ID).split(",").map(v=>v.trim()).includes(String(id));}
export function normalTime(t){
 const s=String(t||'').trim().toUpperCase().replace(/\s+/g,' ');
 const m=s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
 return m?`${String(Number(m[1])).padStart(2,'0')}:${m[2]||'00'} ${m[3]}`:s;
}
function utcMillis(v){
 if(!v)return NaN;
 let t=String(v).trim();
 if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(t))t=t.replace(' ','T')+'Z';
 else if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(t))t+='Z';
 return Date.parse(t);
}
export function normalizeApiRows(raw,cutoff){
 if(!validDate(cutoff))throw new Error('Invalid cutoff');
 const by=new Map();
 for(const item of raw){
  const time=normalTime(item.round_time),result=valid2d(item.result_2d??item.result),storedDate=item.result_date;
  if(!validDate(storedDate)||!ROUNDS.includes(time)||!result)continue;
  let date=storedDate;
  const published=utcMillis(item.published_at),updated=utcMillis(item.updated_at);
  const p=Number.isFinite(published)?myanmarParts(new Date(published)):Number.isFinite(updated)?myanmarParts(new Date(updated)):null;
  if(time==='12:00 AM'){
   // Site permits either previous operational date or new calendar date for midnight.
   // Use publication timestamp to disambiguate both representations for all dates.
   if(p&&p.date===storedDate&&p.hour<2)date=shift(storedDate,-1);
   // The final cutoff+1 midnight belongs to the cutoff when the API has no usable timestamp.
   // A timestamp proving the round was actually published on cutoff+2 takes precedence.
   else if(storedDate===shift(cutoff,1)&&(!p||(p.date===storedDate&&p.hour<3)))date=cutoff;
  }
  if(date>cutoff)continue;
  const ts=Math.max(Number.isFinite(published)?published:0,Number.isFinite(updated)?updated:0);
  const k=date+' '+time,prior=by.get(k);
  const row={date,time,result,set:item.set??item.set_value??item.setValue??item.SET??null,value:item.value??item.value_value??item.value_amount??item.valueAmount??item.VALUE??null,source_updated_at:item.updated_at||item.published_at||null,published_at:item.published_at||null,ts,storedDate};
  if(!prior||ts>prior.ts||(ts===prior.ts&&storedDate>prior.storedDate))by.set(k,row);
 }
 return [...by.values()].sort((a,b)=>a.date.localeCompare(b.date)||ROUNDS.indexOf(a.time)-ROUNDS.indexOf(b.time)).map(({ts,storedDate,...row})=>row);
}
export async function apiRows(env,date,fetcher=fetch){
 const base=String(env.NIGHT_OWL_API_URL||DEFAULT_ORIGIN).trim();
 const u=new URL(base);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Night Owl API must use HTTPS');
 u.pathname='/api/results/history';u.search='';u.hash='';
 u.searchParams.set('date',shift(date,1));u.searchParams.set('days','60');u.searchParams.set('limit','500');
 // Same-account Workers can communicate directly with an HTTP Service Binding.
 // In production, this bypasses workers.dev DNS/public routing entirely.
 const via=env.NIGHT_OWL_SERVICE?.fetch?'service binding':'public URL';
 const opts={headers:{accept:'application/json','cache-control':'no-cache'},signal:AbortSignal.timeout(15000)};
 let r;
 try {
  r=env.NIGHT_OWL_SERVICE?.fetch
    ?await env.NIGHT_OWL_SERVICE.fetch(new Request(u.toString(),opts))
    :await fetcher(u,opts);
 } catch(e){throw new Error('Night Owl API connection failed ('+via+'): '+err(env,e));}
 if(!r.ok)throw new Error('Night Owl API HTTP '+r.status+' ('+via+')');
 let j;try{j=await r.json();}catch{throw new Error('Night Owl API JSON response မမှန်ပါ ('+via+')');}
 if(j.success!==true||!Array.isArray(j.results))throw new Error('Night Owl API response format မမှန်ပါ ('+via+')');
 return normalizeApiRows(j.results,date);
}
export async function syncRows(env,date,fetcher=fetch){
 const start=shift(date,-58);
 const fresh=(await apiRows(env,date,fetcher)).filter(x=>x.date>=start);
 // Use one bound JSON array rather than hundreds of D1 subrequests.
 // The 60-day public API response is at most 500 rows.
 if(fresh.length)await env.DB.prepare(`INSERT INTO nightowl_results(result_date,round_time,result,source_updated_at,updated_at)
   SELECT json_extract(value,'$.date'),json_extract(value,'$.time'),json_extract(value,'$.result'),
          json_extract(value,'$.source_updated_at'),CURRENT_TIMESTAMP FROM json_each(?) WHERE 1
   ON CONFLICT(result_date,round_time) DO UPDATE SET result=excluded.result,
   source_updated_at=excluded.source_updated_at,updated_at=CURRENT_TIMESTAMP`)
   .bind(JSON.stringify(fresh)).run();
 // Only use local rows older than the successfully fetched history window. A previously
 // undone/unpublished recent result cannot reappear from the local cache.
 const old=(await env.DB.prepare('SELECT result_date AS date,round_time AS time,result,source_updated_at FROM nightowl_results WHERE result_date<? ORDER BY result_date').bind(start).all()).results||[];
 return [...old.filter(r=>validDate(r.date)&&ROUNDS.includes(r.time)&&valid2d(r.result)),...fresh].sort((a,b)=>a.date.localeCompare(b.date)||ROUNDS.indexOf(a.time)-ROUNDS.indexOf(b.time));
}
const completed=(rows,date)=>ROUNDS.filter(t=>rows.some(r=>r.date===date&&r.time===t&&valid2d(r.result))).length;
export async function targetIds(env){
 const q=await env.DB.prepare("SELECT chat_id FROM nightowl_groups UNION SELECT value AS chat_id FROM nightowl_settings WHERE key='channel_id'").all();
 return [...new Set((q.results||[]).map(x=>String(x.chat_id||'')).filter(x=>/^-[0-9]+$/.test(x)))];
}
export async function liveTargets(env){
 const groups=await env.DB.prepare('SELECT chat_id FROM nightowl_groups ORDER BY added_at,chat_id').all();
 const channel=await setting(env,'channel_id');
 return [...(groups.results||[]).map(x=>({id:String(x.chat_id),type:'group'})),...(channel?[{id:String(channel),type:'channel'}]:[])];
}
async function pendingIds(env,date,ids){
 const out=[];for(const id of ids){
  const done=await env.DB.prepare('SELECT 1 FROM nightowl_deliveries WHERE report_date=? AND chat_id=? UNION ALL SELECT 1 FROM nightowl_report_claims WHERE report_date=? AND chat_id=? LIMIT 1').bind(date,id,date,id).first();
  if(!done)out.push(id);
 }
 return out;
}
async function handledReportStatus(env,date,ids){
 for(const id of ids){
  if(!await env.DB.prepare('SELECT 1 FROM nightowl_deliveries WHERE report_date=? AND chat_id=?').bind(date,id).first())return {status:'delivery-uncertain',sent:0};
 }
 return {status:'already-sent',sent:0};
}
async function checkTarget(env,id,type){
 const chat=(await tg(env,'getChat',{chat_id:id})).result;
 if(!chat||!(type==='group'?['group','supergroup'].includes(chat.type):chat.type==='channel'))throw new Error('Chat ID နှင့် Group/Channel အမျိုးအစား မကိုက်ညီပါ။');
 const bot=(await tg(env,'getMe',{})).result;
 if(!bot?.id)throw new Error('Bot ID မရရှိပါ။');
 const member=(await tg(env,'getChatMember',{chat_id:id,user_id:bot.id})).result;
 if(!['administrator','creator'].includes(member?.status)||(chat.type==='channel'&&member.status!=='creator'&&member.can_post_messages!==true))throw new Error('Bot ကို Admin နှင့် Channel Post Permission ပေးပါ။');
 return String(chat.id);
}
export async function acquireBrowserLock(env,now=Date.now()){
 const lease=`${now+600000}:${crypto.randomUUID()}`;
 // Shared by standalone live screenshots, previews and daily reports.
 const l=await env.DB.prepare(`INSERT INTO nightowl_settings(key,value,updated_at) VALUES('browser_lock',?,CURRENT_TIMESTAMP)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP
  WHERE CAST(nightowl_settings.value AS INTEGER) < ?`).bind(lease,now).run();
 return Number(l?.meta?.changes||0)?lease:null;
}
export async function releaseBrowserLock(env,lease){
 await env.DB.prepare("DELETE FROM nightowl_settings WHERE key='browser_lock' AND value=?").bind(lease).run();
}
export async function renderReport(env,rows,date,kinds=KINDS){
 if(!env.BROWSER)throw new Error('Cloudflare Browser Rendering BROWSER binding missing');
 const {default:puppeteer}=await import('@cloudflare/puppeteer');
 let browser;for(let attempt=0;;attempt++){
  try{browser=await puppeteer.launch(env.BROWSER);break;}
  catch(e){if(!/429|rate limit/i.test(String(e?.message||e))||attempt>=3)throw e;await sleep([5000,10000,20000][attempt]);}
 }
 try{
  const page=await browser.newPage(), out=[];
  for(const kind of kinds){
   const [width,height]=SIZES[kind];
   await page.setViewport({width,height,deviceScaleFactor:1});
   await page.setContent(reportHtml(kind,rows,date));
   await page.evaluate(async()=>{await Promise.all([...document.images].map(i=>i.decode()));await document.fonts.load('28px Myanmar','မြန်မာစာ');await document.fonts.ready;});
   out.push(new Blob([await page.screenshot({type:'png',fullPage:false})],{type:'image/png'}));
  }
  return out;
 }finally{await browser.close();}
}
export function albumCaption(date,kinds,preview,count,now=new Date()){
 const names=kinds.map(k=>LABELS[KINDS.indexOf(k)]).join(' · ');
 return `🦉 Night Owl 2D 95Z\n📅 ${myanmarParts(now).date.split('-').reverse().join('.')}\nReport date: ${date.split('-').reverse().join('.')}\n${names}\n${preview?`Published results: ${count}/8 · Test only`:'🌙 Daily Report · Myanmar Time 2:00 AM'}`;
}
export async function sendPhotos(env,chatId,blobs,date,kinds,preview,count,fetcher=fetch){
 if(!blobs.length||blobs.length!==kinds.length)throw new Error('Invalid report image count');
 const form=new FormData();form.set('chat_id',String(chatId));const caption=albumCaption(date,kinds,preview,count);
 const method=blobs.length===1?'sendPhoto':'sendMediaGroup';
 if(blobs.length===1){form.set('photo',blobs[0],`nightowl-${kinds[0]}.png`);form.set('caption',caption);}
 else{
  const media=blobs.map((b,i)=>{form.set('f'+i,b,`nightowl-${kinds[i]}.png`);return {type:'photo',media:`attach://f${i}`,...(i===0?{caption}:{})};});
  form.set('media',JSON.stringify(media));
 }
 let r;try{r=await fetcher(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`,{method:'POST',body:form,signal:AbortSignal.timeout(60000)});}catch(e){throw new Error('Telegram report send connection failed: '+err(env,e));}
 const j=await r.json();if(!r.ok||!j.ok){const e=new Error(j.description||'Night Owl report send failed');e.definitelyRejected=j.ok===false&&r.status>=400&&r.status<500;throw e;}return j;
}
const LIVE_EMOJI={
 alarm:'5395695537687123235',twoD:'6057375815602016576',live:'6055355926842446861',
 fireworks:'5195100606250889609',calendar:'5287606810168028257',down:'6111819491061011063',
 right:'6109491481347625544',moon:'6111845810620601168',dot:'6269194596094317437',
 minute:'6298604350293940703',pm:'6057647644082179942',am:'6055363988496060767',
 check:'5447400553019644581',mail:'5190859184312167965',person:'6111635279913685573',
 police:'6271387924223234127',policeman:'6199525570808649181',announce:'6300742299114541958',link:'5251244779521480914'
};
const LIVE_HOURS=['6298791104061905344','6298594523408766969','6298431632479099274','6298782325148752248','6298501507302038863','6298760618384037938','6298493733411232536','6298771244133130266'];
// Six complete 0–9 sets, in the exact order confirmed by the user.
const LIVE_DIGIT_SETS=[
 ['5375558098188514880','5375100757185935775','5375083714755703871','5375446051081698028','5375157777171756568','5375387231504580621','5375146807825281467','5375459936710963279','5375444732526738749','5375457110622485584'],
 ['6203804204344023503','6201631397568845350','6204036952916761646','6201536203913698337','6204017608384059319','6201880488492144453','6203890211064124190','6203824996280703056','6203864780562765579','6203863964518979442'],
 ['5332620756079626301','5332329217994541454','5332403422144510840','5332563834878050141','5332365845475637945','5332449060467000785','5332376475519699907','5332604516808279749','5332605783823631822','5332737579190075296'],
 ['5469773299657483632','5472350572092859394','5472387019185333459','5472241870765565709','5472009074948187510','5472105003042744102','5472106154093979401','5471918597167131109','5470023984013649286','5472076531704538622'],
 ['5256221413961934942','5256233293841474754','5256066829499017200','5256050006112117570','5256013821012651749','5256192513127001389','5255852188508396694','5256068663450051990','5255972129765104144','5255863565876765244'],
 ['6089236600263283396','6089120717750669559','6088893556930383263','6089168043995303257','6089024909915197778','6088948545396675069','6089242961109848082','6089375198857924758','6089429113582391333','6089368408514630466']
];
const keycap=d=>String(d)+'\uFE0F\u20E3';
function liveHash(str){
 let h=2166136261;
 for(const c of str)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
 return h;
}
// Stateless, date-seeded selection: adjacent scheduled rounds (also across midnight
// and the next evening) always use different sets. Retries use the same set.
export function nightOwlEmojiSet(row){
 const round=ROUNDS.indexOf(normalTime(row.time));
 if(round<0)throw new Error('Invalid live round');
 return (round%2)+2*(liveHash(row.date+'|'+round+'|nightowl-emoji-v1')%3);
}
// Channel title artwork: the user's 33 custom emoji, in confirmed order.
const CHANNEL_BANNERS=[
 ['6181606245695235146','6181613933686696301','6179417796649165895','6179192559974228008','6179409352743479693','6181676318086668376','6181607207767910884','6181475055919179336','6181648877540614503','6181275683537299161'],
 ['6181710085119550775','6181582782288897738','6181719585587208675','6178973246059193388','6181571263186609113','6181528931988939741','6179159604690167119'],
 ['6178947020988883109','6181585707161624924','6181500271672173201','6178956792039481812','6179457486441948750','6181473333637292901','6181406108809175540'],
 ['6181249845014045480','6181300663067091578','6179422856120639994','6179176312112948824','6181322339767035549','6179283578921167012','6181655981416524157','6181491247945885514','6181201591056474139']
];
function channelCaptionPayload(date,time,result,premium){
 let caption='';const entities=[];
 const text=s=>{caption+=s;};
 const bold=s=>{const offset=caption.length;text(s);entities.push({type:'bold',offset,length:s.length});};
 const linked=(s,type)=>{const offset=caption.length;bold(s);entities.push({type,offset,length:s.length});};
 const banner=(i,plain)=>{
  if(!premium){bold(plain);return;}
  for(const id of CHANNEL_BANNERS[i]){
   // All 33 supplied custom emoji have the ❗️ alternate character.
   const offset=caption.length;const alt='❗️';text(alt);
   entities.push({type:'custom_emoji',offset,length:alt.length,custom_emoji_id:id});
  }
 };
 const nl='\n\n';
 banner(0,'🚨 Night Owl 2D Live RESULT 🎆');text(nl);
 text('🗓 ');bold(date);text(' ✅'+nl);
 text('　　');banner(1,'🌜 Night Owl 2D 95z 🌛');text(nl);
 bold(time+' ထွက်ဂဏန်း');text(' 👇👇'+nl);
 text('👉 ');bold(result+' ထွက်ပါတယ်ရှင့်..');text(nl);
 text('💌 ');bold('ဆက်သွယ်မေးမြန်းရန်');text(' 👇👇'+nl);
 text('　　👤 ');linked('@NightOwl2D2027','mention');text(nl);
 text('　　👤 ');linked('@Night2D2027','mention');text(nl);
 banner(2,'📢 ချန်နယ် ဂျိုင်းရန် 👇');text(nl);
 text('📎 ');linked('https://t.me/Nightowl2d24','url');text(nl);
 text('　　');banner(3,'🌜 ညဇီးကွက် 2D Official Live');
 return {caption,entities};
}
export function nightOwlCaptionPayload(row,isChannel=true,premium=true){
 const [year,month,day]=String(row.date).split('-');
 const date=Number(day)+'-'+Number(month)+'-'+year;
 const normalized=normalTime(row.time);
 const round=ROUNDS.indexOf(normalized);
 const result=valid2d(row.result);
 if(round<0||!result||!validDate(row.date))throw new Error('Invalid live caption result');
 const time=normalized.replace(/^0/,'');
 if(isChannel)return channelCaptionPayload(date,time,result,premium);
 const setIndex=nightOwlEmojiSet(row);
 const ids=LIVE_DIGIT_SETS[setIndex];
 let caption='';const entities=[];
 const text=s=>{caption+=s;};
 const emoji=(fallback,id,plain=fallback)=>{
  if(!premium){text(plain);return;}
  const offset=caption.length;text(fallback);
  entities.push({type:'custom_emoji',offset,length:fallback.length,custom_emoji_id:id});
 };
 emoji('🚨',LIVE_EMOJI.alarm);text(' ညဇီးကွက် ');
 if(premium){emoji('👍',LIVE_EMOJI.twoD);emoji('🆗',LIVE_EMOJI.live);text(' RESULT ');}
 else text('2D Live RESULT ');
 emoji('🎆',LIVE_EMOJI.fireworks);text('\n\n');
 emoji('🗓',LIVE_EMOJI.calendar);text(' '+date+' ');
 emoji('☑️',LIVE_EMOJI.check,'✅');emoji('☑️',LIVE_EMOJI.check,'✅');
 text('\n\n');
 if(premium){emoji('🔢',LIVE_HOURS[round]);emoji('🔢',LIVE_EMOJI.minute);emoji('🆗',round===7?LIVE_EMOJI.am:LIVE_EMOJI.pm);}
 else text(time+' ');
 text('ထွက်ဂဏန်း');if(!premium)text(' ');
 emoji('⤵️',LIVE_EMOJI.down);emoji('⤵️',LIVE_EMOJI.down);
 text('\n\n');
 emoji('➡️',LIVE_EMOJI.right);text(' ');
 for(const digit of result){
  const alt=[keycap(digit),'🔤',digit==='9'?'💖':'💗','😆',keycap(digit),'🤩'][setIndex];
  emoji(alt,ids[Number(digit)],keycap(digit));
 }
 text(' ထွက်ပါတယ်ရှင့်..');
 text('\n\n');emoji('🌜',LIVE_EMOJI.moon);text(' ညဇီးကွက် 2D 🟢 Official Live 🟢');
 return {caption,entities};
}
export function nightOwlResultCaption(row,isChannel=true){
 return nightOwlCaptionPayload(row,isChannel,false).caption;
}
// Live windows use the Myanmar operational date, not the daily-report date.
// The midnight slot belongs to the previous evening; 01:00–16:59 is idle.
export function nightOwlLiveSlot(now=new Date()){
 const {date,hour}=myanmarParts(now);
 if(hour===0)return {date:shift(date,-1),time:'12:00 AM'};
 if(hour>=17&&hour<=23)return {date,time:ROUNDS[hour-17]};
 return null;
}
// Browser Run quota is account-wide. Do not acquire a browser when Cloudflare
// already reports that acquisition or concurrency is unavailable.
export async function launchNightOwlBrowser(binding,puppeteer){
 if(typeof puppeteer.limits==='function'){
  const limits=await puppeteer.limits(binding);
  const noAcquisitions=Number(limits?.allowedBrowserAcquisitions)===0;
  const concurrent=Number(limits?.maxConcurrentSessions);
  const full=Number.isFinite(concurrent)&&concurrent>0&&Array.isArray(limits?.activeSessions)&&limits.activeSessions.length>=concurrent;
  if(noAcquisitions||full){
   const e=new Error('Browser acquisition unavailable (429): Cloudflare quota/capacity');
   e.browserRetryMs=Math.max(120000,Number(limits.timeUntilNextAllowedBrowserAcquisition)||0);
   throw e;
  }
 }
 return puppeteer.launch(binding);
}
const LIVE_BROWSER_RETRY_KEY='live_browser_retry_v1';
const LIVE_PHOTO_CACHE_KEY='live_photo_cache_v1';
function readJsonSetting(value){try{return JSON.parse(value)||{};}catch{return {};}}
function browserRateLimited(e){
 return /(?:\b429\b|rate limit|browser time limit|quota\/capacity)/i.test(String(e?.message||e));
}
async function delayLiveBrowser(env,now,e,previous){
 const rate=browserRateLimited(e);
 const daily=/browser time limit exceeded for today|daily browser time limit/i.test(String(e?.message||e));
 const failures=Math.min(10,Number(previous?.failures||0)+1);
 // No sleep/retry loops inside cron: persist the cooldown across Worker invocations.
 const wait=Math.max(Number(e?.browserRetryMs)||0,Math.min(15*60000,120000*2**(failures-1)));
 const retryAt=daily?Math.floor(now.getTime()/86400000+1)*86400000:now.getTime()+wait;
 await put(env,LIVE_BROWSER_RETRY_KEY,JSON.stringify({retryAt,failures,reason:rate?'browser-rate-limit':'screenshot-not-ready'}));
 console.warn('Night Owl live capture deferred',JSON.stringify({reason:rate?'browser-rate-limit':'screenshot-not-ready',retryAt:new Date(retryAt).toISOString(),error:err(env,e)}));
 return {status:rate?'browser-rate-limit':'screenshot-retry',sent:0,retryAt:new Date(retryAt).toISOString()};
}
export async function captureNightOwlScreenshot(env,row,launcher){
 if(!env.BROWSER)throw new Error('Cloudflare Browser Rendering BROWSER binding missing');
 const puppeteer=launcher||(await import('@cloudflare/puppeteer')).default;
 const u=new URL(String(env.NIGHT_OWL_SCREENSHOT_URL||env.NIGHT_OWL_API_URL||DEFAULT_ORIGIN).trim());
 if(u.protocol!=='https:'||u.username||u.password)throw new Error('Night Owl screenshot URL must use HTTPS');
 const index=ROUNDS.indexOf(row?.time);
 if(index<0||!valid2d(row?.result))throw new Error('Published round required for screenshot');
 const browser=await launchNightOwlBrowser(env.BROWSER,puppeteer);
 try{
  const page=await browser.newPage();
  await page.setViewport({width:500,height:1000,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const response=await page.goto(u.toString(),{waitUntil:'load',timeout:30000});
  if(!response?.ok())throw new Error('Night Owl page unavailable');
  // These selectors were checked against the actual website on 2026-12-31.
  // A changing LIVE number is not proof of publication: the named round card must match.
  await page.waitForFunction((i,result)=>{
   const card=document.querySelectorAll('#rounds .room')[i];
   const value=card?.querySelector('.result');
   const live=document.querySelector('#twoD');
   return value?.textContent.trim()===result&&live?.textContent.trim()===result;
  },{timeout:15000},index,row.result);
  await page.evaluate(async()=>{
   await document.fonts.ready;
   await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
  });
  await page.addStyleTag({content:'#twoD,#rounds .result,#rounds .market b{animation:none!important;transition:none!important;opacity:1!important}'});
  const panel=await page.$('main');
  if(!panel)throw new Error('Night Owl main panel not found');
  // Capture the actual page element (including its full background), not desktop margins.
  const bytes=await panel.screenshot({type:'png'});
  const matches=await page.evaluate((i,result)=>document.querySelectorAll('#rounds .room')[i]?.querySelector('.result')?.textContent.trim()===result&&document.querySelector('#twoD')?.textContent.trim()===result,index,row.result);
  if(!matches)throw new Error('Published result changed during capture; screenshot discarded');
  return new Blob([bytes],{type:'image/png'});
 }finally{await browser.close();}
}
export async function sendNightOwlLivePhoto(env,chatId,blob,row,isChannel,fetcher=fetch){
 async function send(premium){
  const form=new FormData();form.set('chat_id',String(chatId));
  if(typeof blob==='string')form.set('photo',blob);
  else form.set('photo',blob,`nightowl-${row.date}-${row.time.replace(/[^0-9A-Z]/g,'-')}.png`);
  const {caption,entities}=nightOwlCaptionPayload(row,isChannel,premium);
  form.set('caption',caption);
  if(entities.length)form.set('caption_entities',JSON.stringify(entities));
  let r;try{r=await fetcher(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`,{method:'POST',body:form,signal:AbortSignal.timeout(60000)});}catch(e){throw new Error('Night Owl live photo send connection failed: '+err(env,e));}
  const j=await r.json();
  if(!r.ok||!j.ok){
   const e=new Error(j.description||'Night Owl live photo send failed');
   e.definitelyRejected=j.ok===false&&r.status>=400&&r.status<500;
   e.telegramCode=Number(j.error_code||r.status);
   throw e;
  }
  return j;
 }
 try{
  const sent=await send(true);
  // Some Telegram destinations silently strip custom emoji rather than reject.
  // Edit the existing caption, never create a duplicate photo.
  const message=sent.result;
  const expected=nightOwlCaptionPayload(row,isChannel,true).entities.filter(e=>e.type==='custom_emoji').length;
  if(message?.message_id&&Array.isArray(message.caption_entities??[])&&(message.caption_entities??[]).filter(e=>e.type==='custom_emoji').length<expected){
   const plain=nightOwlCaptionPayload(row,isChannel,false);
   try{await tg(env,'editMessageCaption',{chat_id:String(chatId),message_id:message.message_id,caption:plain.caption,caption_entities:plain.entities},fetcher);}
   catch(e){console.error('Night Owl fallback caption edit failed',err(env,e));}
  }
  return sent;
 }catch(e){
  // Only retry a definite 400 rejection. Never repeat ambiguous sends/timeouts.
  if(!e.definitelyRejected||e.telegramCode!==400)throw e;
  return await send(false);
 }
}
// Without real DOM verification, only an explicit post-slot publication time
// proves API publication. Admin updated_at alone is never sufficient.
export function fallbackPublication(row,now){
 const i=ROUNDS.indexOf(row.time);
 if(i<0||!validDate(row.date)||!valid2d(row.result))return null;
 const start=Date.parse(row.date+'T'+(i===7?'00':String(17+i))+':00:00+06:30')+(i===7?86400000:0);
 const at=utcMillis(row.published_at);
 return Number.isFinite(at)&&at>=start&&at<=now.getTime()?new Date(at):null;
}
export async function runNightOwlLiveScheduled(env,now=new Date(),deps={}){
 if(!env.BOT_TOKEN||!env.DB)return {status:'inactive',sent:0};
 const slot=nightOwlLiveSlot(now);
 await ensureNightSchema(env);
 if(!deps.manual&&await setting(env,'auto_paused')==='1')return {status:'paused',sent:0};
 if(!slot){
  if(!await setting(env,'live_initialized_v31'))await put(env,'live_initialized_v31','1');
  return {status:'outside-live-window',sent:0};
 }
 const allTargets=await liveTargets(env);
 const targets=deps.targetType?allTargets.filter(x=>x.type===deps.targetType):allTargets;
 if(!targets.length)return {status:'no-targets',sent:0};
 const lease=await acquireBrowserLock(env);
 if(!lease)return {status:'busy',sent:0};
 try{
  const rows=(await (deps.fetchRows?deps.fetchRows(slot.date):apiRows(env,slot.date))).filter(r=>r.date===slot.date&&valid2d(r.result));
  // On upgrade or initial startup, baseline all existing published rows without spamming history.
  if(!await setting(env,'live_initialized_v31')){
   for(const row of rows.filter(r=>ROUNDS.indexOf(r.time)<=ROUNDS.indexOf(slot.time))){
    for(const target of allTargets)await env.DB.prepare('INSERT OR IGNORE INTO nightowl_live_claims(result_date,round_time,chat_id,result) VALUES(?,?,?,?)').bind(row.date,row.time,target.id,row.result).run();
   }
   await put(env,'live_initialized_v31','1');
   return {status:'initialized',seen:rows.length,sent:0};
  }
  // Never queue earlier rounds, waiting placeholders or the next round.
  const row=rows.find(r=>r.time===slot.time);
  if(!row)return {status:'waiting',sent:0};
  const published=utcMillis(row.published_at||row.source_updated_at);
  // updated_at can be an admin pre-entry, not the publication time. The current
  // Myanmar slot and BOTH official website DOM values gate actual delivery.
  // Preserve the future timestamp sanity check; never post a future round.
  if(Number.isFinite(published)&&published>now.getTime()+60000)return {status:'waiting',sent:0};
  const pending=[];
  for(const target of targets){
   // Treat any earlier successful delivery or claim for this round as done,
   // even if the API later changes the displayed number.
   const args=[row.date,row.time,target.id];
   const done=await env.DB.prepare('SELECT 1 FROM nightowl_live_deliveries WHERE result_date=? AND round_time=? AND chat_id=? UNION ALL SELECT 1 FROM nightowl_live_claims WHERE result_date=? AND round_time=? AND chat_id=? LIMIT 1').bind(...args,...args).first();
   if(!done)pending.push(target);
  }
  if(!pending.length)return {status:'already-sent',sent:0};
  const cache=readJsonSetting(await setting(env,LIVE_PHOTO_CACHE_KEY));
  const cached=cache.date===row.date&&cache.time===row.time&&cache.result===row.result&&typeof cache.fileId==='string'&&cache.fileId;
  let blob=cached||null,usedFallback=Boolean(cached&&cache.fallback);
  if(!blob){
   const retry=readJsonSetting(await setting(env,LIVE_BROWSER_RETRY_KEY));
   let deferred=null;
   if(Number(retry.retryAt)>now.getTime())deferred={status:'browser-cooldown',sent:0,retryAt:new Date(retry.retryAt).toISOString()};
   else{
    try{blob=await (deps.capture?deps.capture(row):captureNightOwlScreenshot(env,row));}
    catch(e){deferred=await delayLiveBrowser(env,now,e,retry);}
    if(blob)await del(env,LIVE_BROWSER_RETRY_KEY);
   }
   if(!blob){
    // A DOM mismatch, unconfirmed result, or other non-quota capture error
    // is not permission to publish an API-only picture.
    const quota=deferred?.status==='browser-rate-limit'||(deferred?.status==='browser-cooldown'&&retry.reason==='browser-rate-limit');
    if(!quota)return deferred;
    const publication=fallbackPublication(row,now);
    if(!publication)return {...deferred,fallback:'awaiting-publication'};
    const confirmed=rows.filter(r=>ROUNDS.indexOf(r.time)<=ROUNDS.indexOf(row.time)&&fallbackPublication(r,now));
    try{blob=await (deps.fallbackRenderer||renderNightOwlFallback)(confirmed,row,publication);}
    catch(e){console.warn('Night Owl fallback render failed',err(env,e));return {...deferred,status:'fallback-render-failed'};}
    usedFallback=true;
   }
  }
  let sent=0;const failures=[];
  for(const target of pending){
   const args=[row.date,row.time,target.id,row.result];
   const claim=await env.DB.prepare('INSERT OR IGNORE INTO nightowl_live_claims(result_date,round_time,chat_id,result) VALUES(?,?,?,?)').bind(...args).run();
   if(!Number(claim?.meta?.changes||0))continue;
   try{
    const receipt=await (deps.sender||sendNightOwlLivePhoto)(env,target.id,blob,row,target.type==='channel',deps.fetcher||fetch);
    await env.DB.prepare('INSERT OR IGNORE INTO nightowl_live_deliveries(result_date,round_time,chat_id,result) VALUES(?,?,?,?)').bind(...args).run();
    sent++;
    // Telegram's own file_id reuses exactly the same screenshot for later
    // destinations and safe retries. No additional browser is needed.
    const fileId=receipt?.result?.photo?.at(-1)?.file_id;
    if(typeof fileId==='string'&&fileId){
     blob=fileId;
     await put(env,LIVE_PHOTO_CACHE_KEY,JSON.stringify({date:row.date,time:row.time,result:row.result,fileId,fallback:usedFallback})).catch(e=>console.warn('Night Owl screenshot cache write failed',err(env,e)));
    }
   }catch(e){
    if(e.definitelyRejected)await env.DB.prepare('DELETE FROM nightowl_live_claims WHERE result_date=? AND round_time=? AND chat_id=? AND result=?').bind(...args).run();
    failures.push(target.type+' '+target.id+': '+err(env,e));
   }
  }
  if(failures.length)throw new Error('Night Owl live auto-post failed: '+failures.join('; '));
  return {status:usedFallback?'checked-fallback':'checked',sent};
 }finally{await releaseBrowserLock(env,lease).catch(e=>console.error('Night Owl lock release failed',err(env,e)));}
}

export async function report(env,{date,target=null,test=false,kinds=KINDS},deps={}){
 if(!validDate(date))throw new Error('Invalid report date (YYYY-MM-DD)');
 if(!kinds.length||kinds.some(k=>!KINDS.includes(k)))throw new Error('Invalid report selection');
 await ensureNightSchema(env);
 const ids=target!=null?(Array.isArray(target)?target.map(String):[String(target)]):await targetIds(env);
 if(!ids.length)throw new Error('Night Owl Group/Channel မသတ်မှတ်ရသေးပါ။');
 let pending=test?ids:await pendingIds(env,date,ids);
 // Never fetch data or open a browser if today's scheduled album has already been delivered.
 if(!pending.length)return handledReportStatus(env,date,ids);
 const lease=await acquireBrowserLock(env);
 if(!lease){if(test)throw new Error('Report တစ်ခု လုပ်ဆောင်နေပါသည်။ ခဏစောင့်ပြီး ပြန်စမ်းပါ။');return {status:'busy',sent:0};}
 try{
  if(!test)pending=await pendingIds(env,date,pending);
  if(!pending.length)return handledReportStatus(env,date,ids);
  const fetcher=deps.fetcher||fetch, renderer=deps.renderer||renderReport, sender=deps.sender||sendPhotos;
  const snapshotKey='snapshot:v23:'+date;
  let rows=null;
  // Tests always use fresh official data and never create a delivery or freeze a snapshot.
  if(!test){
   const sentAlready=await env.DB.prepare('SELECT 1 FROM nightowl_deliveries WHERE report_date=? UNION ALL SELECT 1 FROM nightowl_report_claims WHERE report_date=? LIMIT 1').bind(date,date).first();
   if(sentAlready){
    const saved=await setting(env,snapshotKey);if(saved)try{const parsed=JSON.parse(saved);if(Array.isArray(parsed))rows=parsed;}catch{}
   }
  }
  if(!rows)rows=await syncRows(env,date,fetcher);
  const count=completed(rows,date);
  if(!test&&count<8)return {status:'waiting',sent:0,count};
  if(test&&!rows.length)throw new Error('Night Owl API မှ မှတ်တမ်း မရရှိသေးပါ။');
  if(!test)await put(env,snapshotKey,JSON.stringify(rows));
  const blobs=await renderer(env,rows,date,kinds);
  let sent=0; const failures=[];
  for(const id of pending){
   if(!test){
    const claim=await env.DB.prepare('INSERT OR IGNORE INTO nightowl_report_claims(report_date,chat_id) VALUES(?,?)').bind(date,id).run();
    if(!claim.meta?.changes)continue;
   }
   try{
    await sender(env,id,blobs,date,kinds,test,count);
    if(!test)await env.DB.prepare('INSERT OR IGNORE INTO nightowl_deliveries(report_date,chat_id) VALUES(?,?)').bind(date,id).run();
    sent++;
   }catch(e){
    if(!test&&e.definitelyRejected)await env.DB.prepare('DELETE FROM nightowl_report_claims WHERE report_date=? AND chat_id=?').bind(date,id).run();
    failures.push(`${id}: ${err(env,e)}`);
   }
  }
  if(failures.length)throw new Error('Report send failed ('+sent+' sent): '+failures.join('; '));
  return {status:'sent',sent,count};
 }finally{await releaseBrowserLock(env,lease).catch(e=>console.error('Night Owl lock release failed',err(env,e)));}
}
async function apiCheck(env,chatId,date){
 const rows=await apiRows(env,date);
 const rounds=ROUNDS.map(time=>time+' : '+(rows.find(r=>r.date===date&&r.time===time)?.result||'—'));
 const path=env.NIGHT_OWL_SERVICE?.fetch?'Service Binding':'Public URL';
 await tg(env,'sendMessage',{chat_id:chatId,text:'✅ Night Owl API Connected\nConnection: '+path+'\nDate: '+date+'\nResults: '+completed(rows,date)+'/8\nHistory rows: '+rows.length+'\n\n'+rounds.join('\n')});
}
export async function menu(env,chatId){
 const groups=await env.DB.prepare('SELECT COUNT(*) AS n FROM nightowl_groups').first(), channel=await setting(env,'channel_id');
 const groupCount=Number(groups?.n||0), paused=await setting(env,'auto_paused')==='1';
 const buttons=KINDS.map((k,i)=>[{text:'Test '+LABELS[i],callback_data:'no:one:'+k}]);
 return tg(env,'sendMessage',{chat_id:chatId,text:`🦉 Night Owl 2D 95Z · Admin Panel
Groups: ${groupCount} registered
Channel: ${channel||'Not set'}
Auto: ${paused?'Paused':groupCount||channel?'Enabled':'Waiting for setup'}
Daily Report: 02:00 AM (MMT)
Test Date: ${reportDate()}`,reply_markup:{inline_keyboard:[
 [{text:'📸 Website SS (Private)',callback_data:'admin:ss'},{text:'🔎 Check API',callback_data:'no:api'}],
 [{text:'📤 Live SS → Groups',callback_data:'admin:live:group'},{text:'📤 Live SS → Channel',callback_data:'admin:live:channel'}],
 [{text:'🎨 Test Channel Caption (Private)',callback_data:'admin:captiontest'}],
 ...buttons,[{text:'Test All Reports',callback_data:'no:testall'}],
 [{text:'Test Group',callback_data:'no:testgroup'},{text:'Test Channel',callback_data:'no:testchannel'}],
 [{text:'📅 Send Daily Report',callback_data:'admin:daily'}],
 [{text:'⚙️ Group / Channel Settings',callback_data:'admin:targets'},{text:'📊 Auto Report Status',callback_data:'no:status'}],
 [{text:paused?'▶️ Start Auto':'⏸ Pause Auto',callback_data:paused?'admin:resume':'admin:pause'}],
 [{text:'💳 Payment Auto Reply',callback_data:'payment:menu'}],
 [{text:'🦉 Sticker Settings',callback_data:'sticker:menu'}],
 [{text:'🙏 Prayer Settings',callback_data:'greeting:menu'}],
 [{text:'🔄 Refresh Menu',callback_data:'admin:menu'}]
 ]}});
}
export async function nightOwlMessage(env,msg,enqueue=null){
 const args=String(msg.text||'').trim().split(/\s+/),cmd=args[0].split('@')[0].toLowerCase();
 if(!['/nightowl','/nightowlgroup','/nightowlchannel','/nightowltest','/nightowlclear','/nightowlapi'].includes(cmd))return false;
 if(!isAdmin(env,msg.from?.id))return true;
 const chat=msg.chat;
 try{
  await ensureNightSchema(env);
  if(cmd==='/nightowl'&&['group','supergroup'].includes(chat.type)){
   const user=(await tg(env,'getChatMember',{chat_id:chat.id,user_id:msg.from.id})).result;
   if(!['administrator','creator'].includes(user?.status))throw new Error('Group Admin က command သုံးရပါမယ်။');
   await registerTarget(env,'group',await checkTarget(env,String(chat.id),'group'));
   await tg(env,'sendMessage',{chat_id:chat.id,text:'✅ Night Owl Group သတ်မှတ်ပြီးပါပြီ။'});return true;
  }
  if(chat.type!=='private')return true;
  if(cmd==='/nightowl'){await menu(env,chat.id);return true;}
  if(cmd==='/nightowlapi'){
   const date=args[1]||reportDate();
   if(!validDate(date)||date>myanmarParts().date)throw new Error('အသုံးပြုပုံ: /nightowlapi YYYY-MM-DD');
   await apiCheck(env,chat.id,date);return true;
  }
  if(cmd==='/nightowlgroup'||cmd==='/nightowlchannel'){
   const type=cmd==='/nightowlgroup'?'group':'channel';
   if(!/^-\d+$/.test(args[1]||''))throw new Error('အသုံးပြုပုံ: '+cmd+' -100...');
   await registerTarget(env,type,await checkTarget(env,args[1],type));
   await tg(env,'sendMessage',{chat_id:chat.id,text:'✅ Night Owl '+type+' သိမ်းပြီးပါပြီ။'});return true;
  }
  if(cmd==='/nightowlclear'){
   if(args[1]==='group'){
    if(args[2]&&/^-[0-9]+$/.test(args[2]))await env.DB.prepare('DELETE FROM nightowl_groups WHERE chat_id=?').bind(args[2]).run();
    else if(args[2]==='all')await env.DB.prepare('DELETE FROM nightowl_groups').run();
    else throw new Error('Group ဖယ်ရန် ID သို့မဟုတ် all ထည့်ပါ။');
   }else if(args[1]==='channel')await del(env,'channel_id');
   else throw new Error('အသုံးပြုပုံ: /nightowlclear group -100... (သို့) /nightowlclear group all /nightowlclear channel');
   await menu(env,chat.id);return true;
  }
  if(cmd==='/nightowltest'){
   const date=args[1]||reportDate();if(!validDate(date)||date>myanmarParts().date)throw new Error('အသုံးပြုပုံ: /nightowltest YYYY-MM-DD');
   await tg(env,'sendMessage',{chat_id:chat.id,text:'Night Owl report စမ်းသပ်ထုတ်နေပါသည်…'});
   if(enqueue)await enqueue(env,'report',chat.id,{date,target:chat.id,test:true,kinds:KINDS});else await report(env,{date,target:chat.id,test:true});return true;
  }
 }catch(e){await tg(env,'sendMessage',{chat_id:chat.id,text:'Night Owl Error: '+err(env,e)}).catch(()=>{});}
 return true;
}
export async function nightOwlCallback(env,q,enqueue=null){
 const data=String(q.data||'');if(!data.startsWith('no:'))return false;
 await tg(env,'answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
 if(!isAdmin(env,q.from?.id)||q.message?.chat?.type!=='private')return true;
 const chat=q.message.chat.id,date=reportDate();
 try{
  await ensureNightSchema(env);
  if(data==='no:api'){await apiCheck(env,chat,date);return true;}
  if(data==='no:settings'){
   await tg(env,'sendMessage',{chat_id:chat,text:'Bot ကို Night Owl Group/Channel တွင် Admin ပေးပါ။ Group ထဲ /nightowl သုံးနိုင်သည်။ Private chat တွင် Group အများအပြားအတွက် /nightowlgroup -100... ကို တစ်ခုစီ ထပ်သုံးပါ။ Channel တစ်ခုအတွက် /nightowlchannel -100... သုံးပါ။ Group တစ်ခုဖယ်ရန် /nightowlclear group -100...၊ Group အားလုံးဖယ်ရန် /nightowlclear group all၊ Channel ဖယ်ရန် /nightowlclear channel သုံးပါ။'});return true;
  }
  if(data==='no:status'){
   const ids=await targetIds(env);
   const count=(await env.DB.prepare('SELECT COUNT(*) AS n FROM nightowl_deliveries WHERE report_date=?').bind(date).first())?.n||0;
   const uncertain=(await env.DB.prepare('SELECT COUNT(*) AS n FROM nightowl_report_claims c WHERE c.report_date=? AND NOT EXISTS(SELECT 1 FROM nightowl_deliveries d WHERE d.report_date=c.report_date AND d.chat_id=c.chat_id)').bind(date).first())?.n||0;
   await tg(env,'sendMessage',{chat_id:chat,text:`Night Owl Auto Report: ${await setting(env,'auto_paused')==='1'?'Paused':ids.length?'Ready':'Not configured'}\nGroups: ${(await env.DB.prepare('SELECT COUNT(*) AS n FROM nightowl_groups').first())?.n||0}\nChannel: ${(await setting(env,'channel_id'))||'Not set'}\nTargets: ${ids.length}\nReport Date: ${date}\nDelivered: ${count}\nUnconfirmed attempts: ${uncertain}\nSchedule: 02:00 AM Asia/Yangon (retry until 02:59)`});return true;
  }
  let target=chat,kinds=KINDS;
  if(data==='no:testgroup'||data==='no:testchannel'){
   if(data==='no:testgroup'){const groups=await env.DB.prepare('SELECT chat_id FROM nightowl_groups ORDER BY added_at,chat_id').all();target=(groups.results||[]).map(x=>String(x.chat_id));}
   else target=await setting(env,'channel_id');
   if(!target||(Array.isArray(target)&&!target.length))throw new Error('Night Owl Group/Channel မသတ်မှတ်ရသေးပါ။');
  }else if(data.startsWith('no:one:')){const k=data.slice(7);if(!KINDS.includes(k))return true;kinds=[k];}
  else if(data!=='no:testall')return true;
  await tg(env,'sendMessage',{chat_id:chat,text:'Night Owl report စမ်းသပ်ထုတ်နေပါသည်…'});
  if(enqueue){await enqueue(env,'report',chat,{date,target,test:true,kinds});return true;}
  await report(env,{date,target,test:true,kinds});
  if(String(target)!==String(chat))await tg(env,'sendMessage',{chat_id:chat,text:'✅ Test report ပို့ပြီးပါပြီ။'});
 }catch(e){await tg(env,'sendMessage',{chat_id:chat,text:'Night Owl Test Error: '+err(env,e)}).catch(()=>{});}
 return true;
}
export async function runNightOwlScheduled(env,now=new Date(),deps={}){
 if(!env.BOT_TOKEN||!env.DB||myanmarParts(now).hour!==SCHEDULE_HOUR)return {status:'inactive'};
 await ensureNightSchema(env);
 if(await setting(env,'auto_paused')==='1')return {status:'paused'};
 const ids=await targetIds(env);if(!ids.length)return {status:'no-targets'};
 return report(env,{date:reportDate(now)},deps);
}
export const nightOwlReportLabels=LABELS;
