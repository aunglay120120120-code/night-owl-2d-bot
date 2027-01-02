import {handleLedgerMessage} from './nightowl-ledger.js';
import {greetingMenu,greetingCallback,captureGreetingPhoto,cancelGreetingDraft} from './nightowl-greetings.js';
import {stickerMenu,stickerCallback,captureSticker,confirmSticker,handleReceiptSticker,captureReceiptTest} from './nightowl-stickers.js';
import {
  tg, setting, put, del, menu, isAdmin, ensureNightSchema, registerTarget, removeTarget,
  liveTargets, report, reportDate, nightOwlLiveSlot, runNightOwlLiveScheduled,
  acquireBrowserLock, releaseBrowserLock, nightOwlMessage, nightOwlCallback, nightOwlCaptionPayload,
} from './nightowl.js';

const WEBSITE = 'https://night-owl-2d.aunglay120120120.workers.dev';
const send = (env, chat, text, keyboard) => tg(env, 'sendMessage', {
  chat_id: chat, text, ...(keyboard ? {reply_markup: {inline_keyboard: keyboard}} : {}),
});
const btn = (text, callback_data) => ({text, callback_data});
export function safeError(env, e) {
  let message = String(e?.message || e || 'Unknown error');
  for (const k of ['BOT_TOKEN','SETUP_KEY','WEBHOOK_SECRET']) {
    if (env[k]) message = message.split(String(env[k])).join('[REDACTED]');
  }
  return message.slice(0, 500);
}

// Group payment replies are separate from the live/daily report system.
// Only an explicitly registered group can trigger them; the actual payment
// template can be replaced by a configured admin after a private preview.
const PAYMENT_TEXT = [
  '💳 ငွေလွှဲရန် အကောင့်များ 💳',
  '━━━━━━━━━━━━━━',
  '👤 Name ➤ Ma Zin Zin Myint',
  '',
  '💸 Phone ➤ 09974458410',
  '━━━━━━━━━━━━━━',
  '👤 Name ➤ Ma Zin Zin Myint',
  '',
  '💸 Phone ➤ 09974458410',
  '━━━━━━━━━━━━━━',
  '📌 ငွေလွှဲပြီးပါက Transaction ID ပါဝင်သော ငွေလွှဲ Screenshot (SS) ကို ပေးပို့ပေးပါရန် မေတ္တာရပ်ခံအပ်ပါသည်။',
  '',
  '⚠️ ငွေမလွှဲမီ အကောင့်အမည်နှင့် ဖုန်းနံပါတ်ကို သေချာစစ်ဆေးပေးပါရှင့်။',
  '',
  '🙏 အားပေးမှုအတွက် အထူးကျေးဇူးတင်ရှိပါတယ်ရှင့်။ ⭐️'
].join('\n');
// Telegram entity offsets and lengths are UTF-16 code units (JavaScript
// string offsets). IDs must be strings, never Number, to retain all digits.
const DEFAULT_EMOJI_IDS = {
  '💳':['5445353829304387411'],
  '👤':['6111598227230824020'],
  '💸':['6289505913048937934','6291647903433761329'],
  '📌':['6201824348974618868'],
  '⚠️':['5447644880824181073'],
  '🙏':['6300609361286798242'],
  '⭐️':['5289944036881230584'],
};
function defaultPaymentEntities(text){
  const entities=[{type:'bold',offset:0,length:text.indexOf('\n')}];
  for(const [emoji,ids] of Object.entries(DEFAULT_EMOJI_IDS)){
    let start=0,occurrence=0;
    while(true){
      const offset=text.indexOf(emoji,start);
      if(offset<0)break;
      const custom_emoji_id=ids[Math.min(occurrence,ids.length-1)];
      entities.push({type:'custom_emoji',offset,length:emoji.length,custom_emoji_id});
      occurrence++;start=offset+emoji.length;
    }
  }
  // Telegram expects entities ordered by UTF-16 offset. For nested entities
  // sharing an offset, place the longer (outer) entity first.
  return entities.sort((a,b)=>a.offset-b.offset||b.length-a.length);
}
const DEFAULT_PAYMENT = {
  text:PAYMENT_TEXT,
  entities:defaultPaymentEntities(PAYMENT_TEXT),
};
const PAYMENT_TPL='payment:template:v1';
const PAYMENT_OFF='payment:disabled:v1';
const draftKey=chat=>'payment:draft:v1:'+chat;
const parseObject=s=>{try{return JSON.parse(s||'null');}catch{return null;}};
const customCount=entities=>(Array.isArray(entities)?entities:[]).filter(e=>e.type==='custom_emoji').length;
const FORMATS=new Set(['bold','italic','underline','strikethrough','spoiler','code','pre','blockquote','expandable_blockquote','phone_number','custom_emoji']);

function validPaymentTemplate(t) {
  return t && typeof t.text==='string' && t.text.length>0 && t.text.length<=4096 &&
    t.text.includes('Ma Zin Zin Myint') && t.text.replace(/\s+/g,'').includes('09974458410') &&
    Array.isArray(t.entities);
}
function collectPayment(msg) {
  if(typeof msg.text!=='string')return null;
  const entities=(Array.isArray(msg.entities)?msg.entities:[]).filter(e =>
    FORMATS.has(e.type) && Number.isInteger(e.offset) && Number.isInteger(e.length) &&
    e.offset>=0 && e.length>0 && e.offset+e.length<=msg.text.length &&
    (e.type!=='custom_emoji'||/^\d+$/.test(String(e.custom_emoji_id||'')))
  ).map(e=>({
    type:e.type,offset:e.offset,length:e.length,
    ...(e.type==='custom_emoji'?{custom_emoji_id:String(e.custom_emoji_id)}:{}),
    ...(e.type==='pre'&&e.language?{language:String(e.language)}:{})
  }));
  const t={text:msg.text,entities};
  return validPaymentTemplate(t)?t:null;
}
async function paymentTemplate(env) {
  const saved=parseObject(await setting(env,PAYMENT_TPL));
  return validPaymentTemplate(saved)?saved:DEFAULT_PAYMENT;
}
async function sendPayment(env, chat, template, thread) {
  const payload={chat_id:chat,text:template.text,entities:template.entities,
    link_preview_options:{is_disabled:true},
    ...(Number.isInteger(thread)&&thread>0?{message_thread_id:thread}:{})};
  const requested=customCount(template.entities);
  try {
    const response=await tg(env,'sendMessage',payload);
    return {requested,delivered:customCount(response?.result?.entities),fallback:false};
  } catch(e) {
    // Retry only a definite Telegram 400 rejection, and only when custom
    // emojis were actually requested. Never duplicate on ambiguous failure.
    if(!requested||!e.definitelyRejected||e.telegramCode!==400)throw e;
    const response=await tg(env,'sendMessage',{...payload,entities:template.entities.filter(e=>e.type!=='custom_emoji')});
    return {requested,delivered:customCount(response?.result?.entities),fallback:true};
  }
}
async function paymentMenu(env,chat) {
  const t=await paymentTemplate(env),disabled=await setting(env,PAYMENT_OFF)==='1';
  return send(env,chat,[
    '💳 Payment Auto Reply',
    'Group keywords: ph / ဖုန်း (case-insensitive PH)',
    'Status: '+(disabled?'Disabled':'Enabled'),
    'Saved custom emoji IDs: '+customCount(t.entities),
    'မှတ်သားထားသော Night Owl Groups တွင်သာ ပြန်စာပို့မည်။',
  ].join('\n'),[
    [btn('👁 Preview Reply','payment:preview')],
    [btn('✨ Set Premium Reply','payment:set')],
    [btn('Use Default Reply','payment:default')],
    [btn(disabled?'▶️ Enable Reply':'⏸ Disable Reply',disabled?'payment:enable':'payment:disable')],
    [btn('🔙 Main Menu','admin:menu')]
  ]);
}
async function paymentFeedback(env,chat,result) {
  if(result.requested===0)return;
  if(result.delivered<result.requested)await send(env,chat,'⚠️ Telegram က Premium Emoji '+result.requested+' ခုအနက် '+result.delivered+' ခုပဲ ပြန်လည်ဖော်ပြပါတယ်။ ပုံမှန် Emoji အစားထိုးပြီး ပို့နိုင်ပါတယ်။ Bot owner Premium / Telegram permission ကို စစ်ဆေးပါ။');
  else await send(env,chat,'✅ Telegram က Premium Emoji '+result.delivered+' ခုကို လက်ခံထားပါတယ်။');
}
async function handlePaymentCallback(env,chat,value) {
  if(value==='payment:menu')return paymentMenu(env,chat);
  if(value==='payment:enable'||value==='payment:disable'){
    await put(env,PAYMENT_OFF,value==='payment:disable'?'1':'0');
    return paymentMenu(env,chat);
  }
  if(value==='payment:preview'){
    const r=await sendPayment(env,chat,await paymentTemplate(env));
    await paymentFeedback(env,chat,r);return;
  }
  if(value==='payment:set'){
    await put(env,draftKey(chat),JSON.stringify({mode:'awaiting',expires:Date.now()+600000}));
    return send(env,chat,'Premium Emoji ပါသော မူရင်း ငွေလွှဲစာကို Bot Private Chat ထဲ Forward လုပ်ပါ (Screenshot မဟုတ်ပါ)။ Preview ပေါ်လာပါက Confirm နှိပ်မှ သိမ်းမည်။ ၁၀ မိနစ်အတွင်း ပြုလုပ်ပါ။',[[btn('Cancel','payment:cancel')]]);
  }
  if(value==='payment:cancel'){
    await del(env,draftKey(chat));return paymentMenu(env,chat);
  }
  if(value==='payment:default'){
    await del(env,PAYMENT_TPL);await del(env,draftKey(chat));return paymentMenu(env,chat);
  }
  const match=value.match(/^payment:confirm:([a-f0-9-]{36})$/);
  if(match){
    const d=parseObject(await setting(env,draftKey(chat)));
    if(d?.mode!=='confirm'||d.id!==match[1]||!(d.expires>Date.now())||!validPaymentTemplate(d.template))return send(env,chat,'Preview သက်တမ်းကုန်သွားပါပြီ။ Set Premium Reply ပြန်နှိပ်ပါ။');
    await put(env,PAYMENT_TPL,JSON.stringify(d.template));await del(env,draftKey(chat));
    await send(env,chat,'✅ ငွေလွှဲ Auto Reply ကို သိမ်းပြီးပါပြီ။');
    return paymentMenu(env,chat);
  }
}
async function capturePaymentDraft(env,msg){
  const chat=msg.chat.id,d=parseObject(await setting(env,draftKey(chat)));
  if(!d||d.mode!=='awaiting')return false;
  if(!(d.expires>Date.now())){await del(env,draftKey(chat));return false;}
  // Slash commands are not swallowed by template capture.
  if(String(msg.text||'').trim().startsWith('/'))return false;
  const t=collectPayment(msg);
  if(!t){
    await send(env,chat,'မူရင်းငွေလွှဲစာကို စာသားအတိုင်း Forward လုပ်ပါ။ သတ်မှတ်ထားသော အမည်နှင့် ဖုန်းနံပါတ် ပါဝင်ရပါမည်။',[[btn('Cancel','payment:cancel')]]);
    return true;
  }
  // Preview is sent before persisting the active template. The confirmation
  // token prevents an old button from committing a different new draft.
  const id=crypto.randomUUID(), r=await sendPayment(env,chat,t);
  await put(env,draftKey(chat),JSON.stringify({mode:'confirm',id,expires:Date.now()+600000,template:t}));
  await paymentFeedback(env,chat,r);
  await send(env,chat,'အပေါ်က Preview ကို အတည်ပြုမလား။',[[btn('✅ Confirm Save','payment:confirm:'+id)],[btn('Cancel','payment:cancel')]]);
  return true;
}
export function isPaymentKeyword(text){
  return ['ph','/ph','ဖုန်း'].includes(String(text??'').trim().normalize('NFC').toLowerCase());
}
async function handlePaymentGroup(env,msg){
  if(!['group','supergroup'].includes(msg.chat?.type)||msg.from?.is_bot||!isPaymentKeyword(msg.text))return false;
  const chat=String(msg.chat.id);
  const registered=await env.DB.prepare('SELECT 1 FROM nightowl_groups WHERE chat_id=?').bind(chat).first();
  if(!registered||await setting(env,PAYMENT_OFF)==='1')return true;
  const messageId=msg.message_id;
  if(!Number.isSafeInteger(messageId)||messageId<1)return true;
  // An atomic per-group claim limits repeated webhook delivery and chat spam.
  // Each group has only one settings row regardless of its member count.
  const claim=await env.DB.prepare(`INSERT INTO nightowl_settings(key,value,updated_at)
    VALUES(?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP
    WHERE CAST(nightowl_settings.value AS INTEGER)<CAST(excluded.value AS INTEGER)
      AND nightowl_settings.updated_at<=datetime('now','-5 seconds')`)
    .bind('payment:last:'+chat,String(messageId)).run();
  if(!claim.meta?.changes)return true;
  await sendPayment(env,msg.chat.id,await paymentTemplate(env),msg.is_topic_message?msg.message_thread_id:undefined);
  return true;
}

// Queue long rendering/sending operations for the scheduled Worker. Telegram
// webhook requests need not stay open while all seven images are rendered.
export async function enqueue(env, action, chat, payload) {
  const id = crypto.randomUUID(), encoded = JSON.stringify(payload);
  const r = await env.DB.prepare(`INSERT INTO nightowl_jobs(id,action,chat_id,payload)
    SELECT ?,?,?,? WHERE NOT EXISTS(
      SELECT 1 FROM nightowl_jobs WHERE action=? AND chat_id=? AND payload=?
       AND status IN ('pending','running'))`)
    .bind(id,action,String(chat),encoded,action,String(chat),encoded).run();
  if (!r.meta?.changes) await send(env,chat,'ဒီလုပ်ဆောင်ချက်ကို စောင့်ဆိုင်းနေဆဲပါ။ ထပ်နှိပ်ရန်မလိုပါ။');
  else await send(env,chat,'✅ လုပ်ဆောင်ချက် လက်ခံပြီးပါပြီ။ နောက် Cron စစ်ဆေးချိန်တွင် ဆောင်ရွက်ပေးပါမယ်။');
}

async function previewWebsite(env, chat) {
  const lease = await acquireBrowserLock(env);
  if (!lease) throw new Error('Browser အလုပ်လုပ်နေပါသည်။ ခဏစောင့်ပြီး ပြန်စမ်းပါ။');
  let browser;
  try {
    if (!env.BROWSER) throw new Error('BROWSER binding missing');
    const u = new URL(env.NIGHT_OWL_SCREENSHOT_URL || env.NIGHT_OWL_API_URL || WEBSITE);
    if (u.protocol !== 'https:' || u.username || u.password) throw new Error('Invalid screenshot URL');
    const {default: puppeteer} = await import('@cloudflare/puppeteer');
    browser = await puppeteer.launch(env.BROWSER);
    const page = await browser.newPage();
    await page.setViewport({width:500,height:1000,deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const response = await page.goto(u.href,{waitUntil:'load',timeout:30000});
    if (!response?.ok()) throw new Error('Website unavailable');
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
    });
    const panel = await page.$('main');
    if (!panel) throw new Error('Website main panel not found');
    const blob = new Blob([await panel.screenshot({type:'png'})],{type:'image/png'});
    const form = new FormData();
    form.set('chat_id',String(chat));
    form.set('photo',blob,'nightowl-website-preview.png');
    form.set('caption','🦉 Night Owl Website · Private Preview\nစမ်းသပ်ပုံသာဖြစ်ပါသည်။ ထွက်ဂဏန်း အတည်ပြုချက် မဟုတ်ပါ။');
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`,{
      method:'POST',body:form,signal:AbortSignal.timeout(60000)
    });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.description || 'Preview send failed');
  } finally {
    if (browser) await browser.close().catch(()=>{});
    await releaseBrowserLock(env,lease).catch(()=>{});
  }
}

export async function processJob(env, now=new Date(), deps={}) {
  // Uncertain jobs are never auto-replayed: a Telegram request may have succeeded
  // before the Worker stopped. The admin can explicitly request another test.
  await env.DB.prepare(`UPDATE nightowl_jobs SET status='uncertain',finished_at=CURRENT_TIMESTAMP
    WHERE status='running' AND created_at < datetime('now','-20 minutes')`).run();
  await env.DB.prepare(`DELETE FROM nightowl_jobs WHERE status NOT IN ('pending','running')
    AND finished_at < datetime('now','-7 days')`).run();
  const job = await env.DB.prepare("SELECT * FROM nightowl_jobs WHERE status='pending' ORDER BY created_at,id LIMIT 1").first();
  if (!job) return {status:'idle'};
  const claimed = await env.DB.prepare("UPDATE nightowl_jobs SET status='running',created_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(job.id).run();
  if (!claimed.meta?.changes) return {status:'busy'};
  let outcome = 'done';
  try {
    const p = JSON.parse(job.payload);
    let result;
    if(job.action === 'report') result = await (deps.report || report)(env,p);
    else if(job.action === 'preview') {
      await (deps.preview || previewWebsite)(env,job.chat_id);
      result = {status:'sent',sent:1};
    } else if(job.action === 'live') {
      const slot = nightOwlLiveSlot(now);
      if(!slot || slot.date!==p.slot.date || slot.time!==p.slot.time) {
        result = {status:'expired',sent:0};
      } else {
        result = await (deps.live || runNightOwlLiveScheduled)(env,now,{manual:true,targetType:p.targetType});
      }
    } else throw new Error('Unknown job');
    const descriptions = {
      sent:'✅ ပို့ပြီးပါပြီ',checked:'✅ စစ်ဆေးပို့ပြီးပါပြီ',
      'already-sent':'✅ စစ်ဆေးမှတ်သား/ပို့ပြီးသား ဖြစ်ပါသည်။ ထပ်မပို့ပါ။',
      'delivery-uncertain':'⚠️ အချို့ပို့ဆောင်မှု အတည်မပြုနိုင်ပါ။ ထပ်ပို့ခြင်းကို ကာကွယ်ထားပါသည်။ Telegram ထဲ စစ်ဆေးပါ။',
      waiting:'⏳ အတည်ပြုထွက်ဂဏန်း မပြည့်သေးပါ။',
      busy:'⏳ Browser အသုံးပြုနေပါသည်။ ခဏနေရင် ပြန်နှိပ်ပါ။',
      initialized:'ℹ️ ယခင်ထွက်ဂဏန်းများကို မှတ်သားပြီးပါပြီ။ အဟောင်းများ ထပ်မပို့ပါ။',
      expired:'⏰ သတ်မှတ်ထားသော Live round ပြီးသွားပါပြီ။',
      'no-targets':'Group / Channel မသတ်မှတ်ရသေးပါ။',
    };
    await send(env,job.chat_id,`${descriptions[result.status] || result.status}${Number.isInteger(result.count)?'\nPublished: '+result.count+'/8':''}${Number.isInteger(result.sent)?'\nSent: '+result.sent:''}`).catch(()=>{});
  } catch(e) {
    outcome = 'failed';
    await send(env,job.chat_id,'⚠️ '+safeError(env,e)).catch(()=>{});
  } finally {
    await env.DB.prepare('UPDATE nightowl_jobs SET status=?,finished_at=CURRENT_TIMESTAMP WHERE id=?').bind(outcome,job.id).run();
  }
  return {status:outcome};
}

async function targetSettings(env,chat) {
  const targets = await liveTargets(env);
  const groups = targets.filter(x=>x.type==='group');
  const channel = targets.find(x=>x.type==='channel');
  const rows = groups.map((g,i)=>[btn('❌ Remove Group '+(i+1),'admin:remove:group:'+g.id)]);
  if(channel) rows.push([btn('❌ Remove Channel','admin:remove:channel:'+channel.id)]);
  if(groups.length>1) rows.push([btn('❌ Remove All Groups','admin:clear:groups')]);
  rows.push([btn('🔙 Menu','admin:menu')]);
  await send(env,chat,[
    '⚙️ Night Owl Destinations',
    'Bot ကို Night Owl Group/Channel ထဲထည့်ပြီး Admin ပေးပါ။ သတ်မှတ်ထားသော Bot Admin က Admin ပေးလျှင် အလိုအလျောက် မှတ်သားပါမယ်။',
    'Group ထဲ /nightowl ကိုလည်း သုံးနိုင်ပါသည်။',
    'Groups: '+(groups.length?groups.map((g,i)=>`${i+1}. ${g.id}`).join('\n'):'Not set'),
    'Channel: '+(channel?.id || 'Not set'),
    'Channel အသစ်မှတ်သားလျှင် ယခင် Channel ကို အစားထိုးပါမယ်။',
  ].join('\n\n'),rows);
}

export async function membership(env, update) {
  const chat=update.chat;
  if(!['group','supergroup','channel'].includes(chat?.type))return;
  const type=chat.type==='channel'?'channel':'group';
  const m=update.new_chat_member||{};
  const active=['administrator','creator'].includes(m.status)
    && (type!=='channel'||m.status==='creator'||m.can_post_messages===true);
  if(!active) {
    await removeTarget(env,type,String(chat.id));
    return;
  }
  // Only a configured bot admin can register a new destination by granting admin.
  // If a different Telegram admin promoted the bot, use /nightowl or the explicit fallback.
  if(!isAdmin(env,update.from?.id))return;
  await registerTarget(env,type,String(chat.id));
  await send(env,update.from.id,`✅ Night Owl ${type} added: ${chat.title || chat.id}\n${chat.id}`).catch(()=>{});
}

async function callback(env,q) {
  const value=String(q.data||'');
  if(!value.startsWith('greeting:')&&isAdmin(env,q.from?.id)&&q.message?.chat?.type==='private')await cancelGreetingDraft(env,q.message.chat.id);
  if (value.startsWith('no:')) return nightOwlCallback(env,q,enqueue);
  await tg(env,'answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
  if (!isAdmin(env,q.from?.id) || q.message?.chat?.type!=='private') return;
  const chat=q.message.chat.id;
  if(value.startsWith('greeting:'))return greetingCallback(env,chat,value);
  if(value.startsWith('payment:'))return handlePaymentCallback(env,chat,value);
  if(value.startsWith('sticker:')){if(await confirmSticker(env,chat,value))return;return stickerCallback(env,chat,value);}
  if(value==='admin:menu')return menu(env,chat);
  if(value==='admin:targets')return targetSettings(env,chat);
  if(value==='admin:pause'||value==='admin:resume'){
    await put(env,'auto_paused',value==='admin:pause'?'1':'0');
    return menu(env,chat);
  }
  if(value==='admin:captiontest'){
    // Preview only, using the supplied sample; no result broadcasts or DB claims.
    const row={date:'2027-01-01',time:'12:00 AM',result:'40'};
    const premium=nightOwlCaptionPayload(row,true,true),plain=nightOwlCaptionPayload(row,true,false);
    await send(env,chat,'🧪 Test only — Sample Channel Caption (Private). Actual channel permission may differ.');
    let sent;
    try{sent=await tg(env,'sendMessage',{chat_id:chat,text:premium.caption,entities:premium.entities});}
    catch(e){
      if(!e.definitelyRejected||e.telegramCode!==400)throw e;
      await tg(env,'sendMessage',{chat_id:chat,text:plain.caption,entities:plain.entities});
      return send(env,chat,'⚠️ Custom emoji rejected. Plain fallback displayed.');
    }
    const message=sent.result;
    if(message?.message_id && (message.entities||[]).filter(e=>e.type==='custom_emoji').length<33){
      await tg(env,'editMessageText',{chat_id:chat,message_id:message.message_id,text:plain.caption,entities:plain.entities});
      return send(env,chat,'⚠️ Telegram returned fewer than 33 custom emoji. Plain fallback displayed.');
    }
    return send(env,chat,message?.message_id?'✅ 33 custom emoji accepted in Private Chat. Channel permission must be checked separately.':'ℹ️ Preview sent; custom emoji acceptance not confirmed.');
  }
  if(value==='admin:ss')return enqueue(env,'preview',chat,{});
  if(/^admin:live:(group|channel)$/.test(value)){
    const slot=nightOwlLiveSlot();
    if(!slot)return send(env,chat,'ယခုအချိန် Live round မရှိသေးပါ။');
    return enqueue(env,'live',chat,{slot,targetType:value.split(':')[2]});
  }
  if(value==='admin:daily')return send(env,chat,'မနေ့ည၏ Report ၇ ပုံကို အတည်ပြုထားသော 8/8 ရလဒ်ပြည့်မှ ပို့မည်။ ပို့ပြီးသားနေရာများ ထပ်မပို့ပါ။',[[btn('✅ Confirm Send','admin:daily:yes')],[btn('Cancel','admin:menu')]]);
  if(value==='admin:daily:yes')return enqueue(env,'report',chat,{date:reportDate(),test:false});
  if(value==='admin:clear:groups')return send(env,chat,'Group အားလုံးကို ဖယ်ရှားမှာ သေချာပါသလား။',[[btn('Confirm','admin:clear:groups:yes')],[btn('Cancel','admin:targets')]]);
  if(value==='admin:clear:groups:yes'){
    await env.DB.prepare('DELETE FROM nightowl_groups').run();
    return targetSettings(env,chat);
  }
  const m=value.match(/^admin:remove:(group|channel):(-\d+)$/);
  if(m){await removeTarget(env,m[1],m[2]);return targetSettings(env,chat);}
}

export async function handleUpdate(env, update) {
  await ensureNightSchema(env);
  if(update.my_chat_member)return membership(env,update.my_chat_member);
  if(update.callback_query)return callback(env,update.callback_query);
  if(update.edited_message){await handleLedgerMessage(env,update.edited_message,{edited:true,updateId:update.update_id});return;}
  const msg=update.message;
  if(!msg?.chat)return;
  const command=String(msg.text||'').trim().split(/\s+/)[0].split('@')[0].toLowerCase();
  if(await nightOwlMessage(env,msg,enqueue))return;
  if(await handlePaymentGroup(env,msg))return;
  if(await handleReceiptSticker(env,msg))return;
  if(await handleLedgerMessage(env,msg,{updateId:update.update_id}))return;
  if(msg.chat.type!=='private')return;
  if(!isAdmin(env,msg.from?.id)){
    if(command==='/start')await send(env,msg.chat.id,'🦉 Night Owl 2D 95Z\nNight Owl result website: '+(env.NIGHT_OWL_SCREENSHOT_URL||WEBSITE));
    return;
  }
  if(command&&['/payment','/stickers','/prayers','/start','/test','/admin','/menu'].includes(command))await cancelGreetingDraft(env,msg.chat.id);
  if(command==='/payment')return paymentMenu(env,msg.chat.id);
  if(command==='/stickers')return stickerMenu(env,msg.chat.id);
  if(command==='/prayers')return greetingMenu(env,msg.chat.id);
  if(await captureGreetingPhoto(env,msg))return;
  if(await captureSticker(env,msg))return;
  if(await captureReceiptTest(env,msg))return;
  if(['/start','/test','/admin','/menu'].includes(command))return menu(env,msg.chat.id);
  if(await capturePaymentDraft(env,msg))return;
  if(command==='/id')return send(env,msg.chat.id,'Telegram User ID: '+msg.from.id);
}
