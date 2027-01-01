import {
  tg, setting, put, del, menu, isAdmin, ensureNightSchema, registerTarget, removeTarget,
  liveTargets, report, reportDate, nightOwlLiveSlot, runNightOwlLiveScheduled,
  acquireBrowserLock, releaseBrowserLock, nightOwlMessage, nightOwlCallback,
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
  if (value.startsWith('no:')) return nightOwlCallback(env,q,enqueue);
  await tg(env,'answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
  if (!isAdmin(env,q.from?.id) || q.message?.chat?.type!=='private') return;
  const chat=q.message.chat.id;
  if(value==='admin:menu')return menu(env,chat);
  if(value==='admin:targets')return targetSettings(env,chat);
  if(value==='admin:pause'||value==='admin:resume'){
    await put(env,'auto_paused',value==='admin:pause'?'1':'0');
    return menu(env,chat);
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
  const msg=update.message;
  if(!msg?.chat)return;
  const command=String(msg.text||'').trim().split(/\s+/)[0].split('@')[0].toLowerCase();
  if(await nightOwlMessage(env,msg,enqueue))return;
  if(msg.chat.type!=='private')return;
  if(!isAdmin(env,msg.from?.id)){
    if(command==='/start')await send(env,msg.chat.id,'🦉 Night Owl 2D 95Z\nNight Owl result website: '+(env.NIGHT_OWL_SCREENSHOT_URL||WEBSITE));
    return;
  }
  if(['/start','/test','/admin','/menu'].includes(command))return menu(env,msg.chat.id);
  if(command==='/id')return send(env,msg.chat.id,'Telegram User ID: '+msg.from.id);
}
