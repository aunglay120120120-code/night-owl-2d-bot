import {apiRows, fallbackPublication, isAdmin, myanmarParts, tg} from './nightowl.js';
import {ROUNDS, shift, validDate} from './nightowl-layout.js';
import {parseBetMessage} from './ledger-parser.js';

// Match existing close stickers (last three closes are :45). All times MMT.
const closes=[56,56,56,56,56,45,45,45];
export function bettingSlot(now){
 const {date,hour,minute}=myanmarParts(now);
 const i=hour-16;
 if(i<0||i>7||(i===0&&minute<15)||minute>=closes[i])return null;
 return {date,time:ROUNDS[i]};
}
export function reportSlot(now){
 const {date,hour,minute}=myanmarParts(now);
 if(hour>=17)return {date,time:ROUNDS[hour-17]};
 if(hour===16&&minute>=15)return {date,time:ROUNDS[0],waiting:true};
 return {date:shift(date,-1),time:ROUNDS[7]};
}
// A customer's TT always refers to the incoming round, including its closed
// waiting minutes; the admin TT and all P commands refer to the result round.
export function personalTTSlot(now){
 const {date,hour,minute}=myanmarParts(now);
 if(hour>=16&&(hour!==16||minute>=15))return {date,time:ROUNDS[hour-16]};
 return reportSlot(now);
}
const startMs=(date,i)=>Date.parse(date+'T'+String(i+16).padStart(2,'0')+':'+(i===0?'15':'00')+':00+06:30');
const endMs=(date,i)=>Date.parse(date+'T'+String(i+16).padStart(2,'0')+':'+closes[i]+':00+06:30');
const resultMs=(date,i)=>i===7?Date.parse(shift(date,1)+'T00:00:00+06:30'):Date.parse(date+'T'+String(17+i)+':00:00+06:30');
const same=(a,b)=>a&&b&&a.date===b.date&&a.time===b.time;
const money=n=>Number(n).toLocaleString('en-US');
const label=t=>t.replace(/^0/,'');
const header=(date,time)=>'🌜 Night Owl 2D 95Z\n\n📅 '+date.split('-').reverse().join('.')+(time?'\n\n⏰ '+label(time):'');
const SCHEMA=[
 "CREATE TABLE IF NOT EXISTS no_ledger_enabled(chat_id TEXT PRIMARY KEY, enabled_at INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1)",
 "CREATE TABLE IF NOT EXISTS no_ledger_entries(chat_id TEXT NOT NULL,message_id INTEGER NOT NULL,user_id TEXT NOT NULL,display_name TEXT NOT NULL,round_date TEXT NOT NULL,round_time TEXT NOT NULL,raw_text TEXT NOT NULL,items_json TEXT NOT NULL,total INTEGER NOT NULL,revision INTEGER NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(chat_id,message_id))",
 "CREATE TABLE IF NOT EXISTS no_ledger_cancellations(chat_id TEXT NOT NULL,message_id INTEGER NOT NULL,user_id TEXT NOT NULL,round_date TEXT NOT NULL,round_time TEXT NOT NULL,cancelled_by TEXT NOT NULL,cancelled_at INTEGER NOT NULL,PRIMARY KEY(chat_id,message_id))",
 "CREATE INDEX IF NOT EXISTS no_ledger_round_idx ON no_ledger_entries(chat_id,round_date,round_time,user_id)",
 "CREATE TABLE IF NOT EXISTS no_ledger_dispatch(chat_id TEXT NOT NULL,round_date TEXT NOT NULL,round_time TEXT NOT NULL,tt_done INTEGER NOT NULL DEFAULT 0,p_done INTEGER NOT NULL DEFAULT 0,due_at INTEGER,status TEXT NOT NULL DEFAULT 'pending',PRIMARY KEY(chat_id,round_date,round_time))",
 "CREATE TABLE IF NOT EXISTS no_ledger_reports(chat_id TEXT NOT NULL,round_date TEXT NOT NULL,round_time TEXT NOT NULL,tt INTEGER,p INTEGER,result TEXT,PRIMARY KEY(chat_id,round_date,round_time))",
];
const schemas=new WeakMap();
export async function ensureLedger(env){
 if(!schemas.has(env.DB))schemas.set(env.DB,env.DB.batch(SCHEMA.map(q=>env.DB.prepare(q))).catch(e=>{schemas.delete(env.DB);throw e;}));
 await schemas.get(env.DB);
}
const normalized=t=>String(t||'').replace(/[၀-၉]/g,d=>String(d.charCodeAt(0)-0x1040)).replace(/နတ်ခတ်/gu,'နက္ခတ်').trim();
const ruleWords=/(?:အခွေ|ခွေ|ကပ်|န[က္ခ]+တ်|နခတ်|ပါဝါ|ဆယ်ပြည့်|ညီကို|အပူး|စုံပူး|မပူး|မမ|စုံစုံ|စုံမ|မစုံ|ဘရိတ်|ပါတ်|ပတ်|ထိပ်|ပိတ်|နောက်|ဒဲ့)/u;
function looksLike(text){
 const s=normalized(text);
 if(!s||s.startsWith('/')||/(?:https?:\/\/|@|ငွေလွှဲ|ဖုန်း|phone|transaction|KBZPay|WavePay)/iu.test(s))return false;
 if(/^09\d{7,10}(?:\s|$)/.test(s))return false;
 return /[®Ⓡ]/u.test(s)||(ruleWords.test(s)&&/\d/u.test(s))||/^(?:apu|khwe|khwepu|kp|kw|br|bk|break|sp|mp|mm|ss|sm|ms|pw|nt|cp|ht|pt|pat|[pntsb])\s*\d/i.test(s)||/(?:^|\n)\s*\d{2}(?:\s|[.,/၊_\-:=®Rr()]|\d)/u.test(s);
}
export function checkedBet(text){
 const s=normalized(text);
 if(!s||s.length>4000)throw new Error('စာရင်းအရှည် မမှန်ပါ။');
 // The source combines asymmetric direct + reverse into one direct stake:
 // reject instead of recording the wrong per-number amount.
 if(/(?:(?:ဒဲ့|=)\s*[\d,]+|\s[\d,]{3,})\s*[Rr®Ⓡ]\s*\d/u.test(s))throw new Error('ဒဲ့ငွေ/R ငွေ သီးခြားစာကြောင်းဖြင့် ပို့ပါ။');
 if(s.split('\n').some(l=>ruleWords.test(l)&&!/[0-9]/.test(l)))throw new Error('ငွေပမာဏ မပါတဲ့ စာကြောင်း ရှိနေပါတယ်။');
 const r=parseBetMessage(s);
 const amounts={};let total=0;
 for(const item of r.items){
  if(item.numbers.length!==item.count||!Number.isSafeInteger(item.amountPerNumber)||item.amountPerNumber<=0)throw new Error('ကွက်ရေ သို့မဟုတ် ငွေပမာဏ မမှန်ပါ။');
  for(const number of item.numbers){
   if(!/^\d{2}$/.test(number))throw new Error('ဂဏန်း မမှန်ပါ။');
   amounts[number]=(amounts[number]||0)+item.amountPerNumber;total+=item.amountPerNumber;
  }
 }
 if(!Number.isSafeInteger(total)||total<=0||total!==r.grandTotal)throw new Error('စုစုပေါင်းငွေ မကိုက်ညီပါ။');
 return {total,amounts,count:r.count};
}
function tag(msg){return [msg.from?.first_name,msg.from?.last_name].filter(Boolean).join(' ').replace(/[\r\n]/g,' ').slice(0,100)||msg.from?.username||String(msg.from?.id);}
const LEDGER_EMOJI={
 '🌜':'6111845810620601168','📅':'5265062921968329099','🕐':'6111890323661656680',
 '⏰':'6111676464355087561','👤':'6111598227230824020','👥':'6111635279913685573',
 '💰':'5256087441047069400','🎯':'5310278924616356636','✅':'5248982087670736722',
 '❌':'5253855406672878521','⚠️':'5442985983769354918','⏳':'6199645073978692518'
};
export function ledgerEmojiEntities(text){
 return Array.from(text.matchAll(/🌜|📅|🕐|⏰|👤|👥|💰|🎯|✅|❌|⚠️|⏳/gu),m=>({type:'custom_emoji',offset:m.index,length:m[0].length,custom_emoji_id:LEDGER_EMOJI[m[0]]}));
}
async function ledgerSend(env,payload){
 const entities=ledgerEmojiEntities(payload.text);
 if(!entities.length)return tg(env,'sendMessage',payload);
 try{return await tg(env,'sendMessage',{...payload,entities});}
 catch(e){if(e.definitelyRejected&&e.telegramCode===400)return tg(env,'sendMessage',payload);throw e;}
}
async function send(env,msg,text){
 // Plain text, preserve each per-user line; do not interpret user names as markup.
 let chunk='';
 for(const line of text.split('\n')){
  for(const part of (line.match(/[\s\S]{1,1800}/gu)||[''])){
   if(chunk.length+part.length+1>3800&&chunk){await ledgerSend(env,{chat_id:msg.chat.id,text:chunk});chunk='';}
   chunk+=(chunk?'\n':'')+part;
  }
 }
 if(chunk)await ledgerSend(env,{chat_id:msg.chat.id,text:chunk});
}
async function reply(env,msg,text){await ledgerSend(env,{chat_id:msg.chat.id,text,reply_parameters:{message_id:msg.message_id,allow_sending_without_reply:true}});}
function commandOf(text){return normalized(text).toLowerCase().replace(/^\/(\w+)@[a-z0-9_]+/,'/$1').replace(/\s+/g,' ');}
const safeAdd=(a,b)=>{
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0||!Number.isSafeInteger(a+b))throw new Error('Ledger amount invalid');
 return a+b;
};
export function totalsByUser(entries,result){
 const users=new Map(),byNumber=new Map(),seen=new Set();
 let itemTT=0,itemP=0;
 for(const e of entries){
  if(seen.has(e.message_id))throw new Error('Duplicate message');
  seen.add(e.message_id);
  if(!Number.isSafeInteger(e.total)||e.total<=0)throw new Error('Invalid saved total');
  const numbers=JSON.parse(e.items_json);
  if(!numbers||Array.isArray(numbers)||typeof numbers!=='object')throw new Error('Invalid saved items');
  let entryTT=0;
  for(const [number,amount] of Object.entries(numbers)){
   if(!/^\d{2}$/.test(number)||!Number.isSafeInteger(amount)||amount<=0)throw new Error('Invalid saved number');
   entryTT=safeAdd(entryTT,amount);
   byNumber.set(number,safeAdd(byNumber.get(number)||0,amount));
  }
  if(entryTT!==e.total)throw new Error('Entry totals differ');
  itemTT=safeAdd(itemTT,e.total);
  const stake=result?(numbers[result]||0):0;
  itemP=safeAdd(itemP,stake);
  const u=users.get(e.user_id)||{id:e.user_id,name:e.display_name,tt:0,p:0};
  u.name=e.display_name;u.tt=safeAdd(u.tt,e.total);u.p=safeAdd(u.p,stake);
  users.set(e.user_id,u);
 }
 const list=[...users.values()];
 const tt=list.reduce((s,u)=>safeAdd(s,u.tt),0),p=list.reduce((s,u)=>safeAdd(s,u.p),0);
 const numberTT=[...byNumber.values()].reduce(safeAdd,0),numberP=result?(byNumber.get(result)||0):0;
 if(tt!==numberTT||tt!==itemTT||p!==numberP||p!==itemP||p>tt)throw new Error('Ledger totals differ');
 return {list,tt,p};
}
// Unicode has single circled numbers through 50. Use circled decimal digits
// after 50, without truncating or resetting the numbering of long reports.
export function circledNumber(n){
 if(n>=1&&n<=20)return String.fromCodePoint(0x2460+n-1);
 if(n>=21&&n<=35)return String.fromCodePoint(0x3251+n-21);
 if(n>=36&&n<=50)return String.fromCodePoint(0x32b1+n-36);
 if(n>=51&&n<=99)return String(n).split('').map(d=>'⓪①②③④⑤⑥⑦⑧⑨'[Number(d)]).join('');
 return '('+n+')';
}
// Display-only split. Every candidate is re-parsed using the original
// amount, and must reproduce the entire original number multiset exactly,
// including duplicates. Never alter the saved ledger, TT, P or CC.
function splitTTItem(item){
 const original=item.label.trim();
 const candidates=[];
 if(item.rule==='compound_fixed'||item.rule==='compound_fixed_reverse'){
  const reverse=item.rule==='compound_fixed_reverse';
  const compact=original.replace(/[\s/,:-]+/gu,'').replace(/[Rr®Ⓡ]$/u,'');
  const tokens=/^(အပူးစုံ|ပူးစုံ|စုံစုံ|မစုံ|စုံမ|မစ|စမ|မမ|စုံပူး|မပူး|ပါဝါ|ပါ|ညီကို|နက္ခတ်|နခတ်|နတ်|အပူး|ပူး)/u;
  let rest=compact;
  while(rest){
   const m=rest.match(tokens);if(!m)return [item];
   const name=({'နခတ်':'နက္ခတ်','နတ်':'နက္ခတ်','ပါ':'ပါဝါ','ပူး':'အပူး','မစ':'မစုံ'})[m[1]]||m[1];
   candidates.push(name+(reverse?'R':''));
   rest=rest.slice(m[1].length);
  }
 }else if(item.rule==='ထိပ်'||item.rule==='ပိတ်'){
  const m=original.match(/^([0-9]{4,})\s*(ထိပ်|ပိတ်|ht|pt)$/iu);
  if(m)for(const group of m[1].match(/.{1,3}/g))candidates.push(group+item.rule);
 }
 if(candidates.length<2)return [item];
 try{
  const parts=candidates.flatMap(x=>parseBetMessage(x+' '+item.amountPerNumber).items);
  const originalNumbers=[...item.numbers].sort().join(',');
  const displayNumbers=parts.flatMap(x=>x.numbers).sort().join(',');
  const sameAmount=parts.every(x=>x.amountPerNumber===item.amountPerNumber);
  const sameTotal=parts.reduce((a,x)=>safeAdd(a,x.totalAmount),0)===item.totalAmount;
  const sameCount=parts.reduce((a,x)=>safeAdd(a,x.count),0)===item.count;
  if(sameAmount&&sameTotal&&sameCount&&originalNumbers===displayNumbers)return parts;
 }catch{}
 return [item];
}
export function personalTTText(slot,name,entries,total){
 const items=[];let checked=0;
 for(const e of entries){
  const calc=checkedBet(e.raw_text),parsed=parseBetMessage(normalized(e.raw_text));
  if(e.total!==undefined&&calc.total!==e.total)throw new Error('Saved total differs');
  if(e.items_json!==undefined){
   const saved=JSON.parse(e.items_json);
   if(Object.keys(saved).length!==Object.keys(calc.amounts).length||Object.entries(calc.amounts).some(([n,v])=>saved[n]!==v))throw new Error('Saved numbers differ');
  }
  checked=safeAdd(checked,calc.total);
  items.push(...parsed.items.flatMap(splitTTItem));
 }
 if(checked!==total)throw new Error('Displayed total differs');
 return [
  '🌜 Night Owl 2D 95Z','',
  '📅 '+slot.date.split('-').reverse().join('.')+' 🕐 '+label(slot.time),'',
  '👤ထိုးသူ : '+name,'━━━━━━━━━━━━',
  ...(items.length?items.map((item,i)=>circledNumber(i+1)+' '+item.label+' ('+item.count+') ကွက် → '+money(item.totalAmount)+' ကျပ်'):['စာရင်းမရှိသေးပါရှင့်။']),
  '━━━━━━━━━━━━','💰 စုစုပေါင်း : '+money(total)+' ကျပ်','━━━━━━━━━━━━',
  '⚠️ ဂဏန်း၊ ကွက်အရေအတွက်နှင့်','ငွေပမာဏကို ပြန်လည်စစ်ဆေးပေးပါ။','',
  ...(items.length?['✅ စာရင်းလက်ခံပြီးပါပြီ']:[])
 ].join('\n');
}
const activeEntriesSQL=`SELECT e.message_id,e.user_id,e.display_name,e.raw_text,e.total,e.items_json FROM no_ledger_entries e
 WHERE e.chat_id=? AND e.round_date=? AND e.round_time=?
 AND NOT EXISTS (SELECT 1 FROM no_ledger_cancellations c WHERE c.chat_id=e.chat_id AND c.message_id=e.message_id)`;
async function cancelEntry(env,msg,chat,config,admin,now){
 const target=msg.reply_to_message;
 if(!target||!Number.isSafeInteger(target.message_id)||!target.from?.id||target.from.is_bot||target.sender_chat||(target.chat&&String(target.chat.id)!==chat)){
  await reply(env,msg,'⚠️ ပယ်ဖျက်လိုသောစာရင်းကို Reply ပြန်၍ CC ရိုက်ပေးပါရှင့်။');return;
 }
 if(!admin&&String(target.from.id)!==String(msg.from.id)){
  await reply(env,msg,'❌ မိမိစာရင်းကိုသာ CC လုပ်နိုင်ပါသည်ရှင့်။');return;
 }
 const owner=String(target.from.id);
 const previous=await env.DB.prepare('SELECT user_id FROM no_ledger_cancellations WHERE chat_id=? AND message_id=?').bind(chat,target.message_id).first();
 if(previous){
  if(previous.user_id===owner)await reply(env,msg,'✅ CC လုပ်ပြီးသားပါရှင့်။');
  return;
 }
 const old=await env.DB.prepare('SELECT user_id,round_date,round_time FROM no_ledger_entries WHERE chat_id=? AND message_id=?').bind(chat,target.message_id).first();
 if(old&&old.user_id!==owner){await reply(env,msg,'❌ မိမိစာရင်းကိုသာ CC လုပ်နိုင်ပါသည်ရှင့်။');return;}
 // A rejected entry leaves no ledger row. Record a cancellation tombstone
 // using the authenticated Telegram reply metadata, so a delayed retry/edit
 // cannot make that same message active later.
 if(!old&&!looksLike(target.text)){
  await reply(env,msg,'⚠️ ပယ်ဖျက်လိုသောစာရင်းကို Reply ပြန်၍ CC ရိုက်ပေးပါရှင့်။');return;
 }
 const slot=old?{date:old.round_date,time:old.round_time}:bettingSlot(new Date(Number(target.date)*1000));
 if(!config?.active||!same(slot,bettingSlot(now))){
  await reply(env,msg,'❌ စာရင်းပိတ်ပြီးဖြစ်၍ CC မရတော့ပါရှင့်။');return;
 }
 const r=await env.DB.prepare('INSERT OR IGNORE INTO no_ledger_cancellations(chat_id,message_id,user_id,round_date,round_time,cancelled_by,cancelled_at) VALUES(?,?,?,?,?,?,?)').bind(chat,target.message_id,owner,slot.date,slot.time,String(msg.from.id),now.getTime()).run();
 await reply(env,msg,r.meta?.changes?'✅ CC OK ပါရှင့်။':'✅ CC လုပ်ပြီးသားပါရှင့်။');
}
function betError(e){
 const text=String(e?.message||'');
 const duplicate=text.match(/ထပ်နေသောဂဏန်း:\s*([0-9]+)/u);
 if(duplicate)return 'အခွေစာရင်းတွင် ('+duplicate[1]+') ဂဏန်း ထပ်နေပါသည်ရှင့်။ ပြန်လည်စစ်ဆေးပေးပါရှင့်။';
 if(/ထိုးငွေ \(Amount\) မတွေ့ပါ/u.test(text))return 'ထိုးငွေပမာဏ မပါသေးပါရှင့်။\n\n'+(text.match(/ဥပမာ[^\n]*/u)?.[0]||'')+'\n\nပြန်လည်ပေးပို့ပေးပါရှင့်။';
 return text;
}
export async function dailyLedger(env,chat,date){
 const {results=[]}=await env.DB.prepare('SELECT round_time,tt,p,result FROM no_ledger_reports WHERE chat_id=? AND round_date=?').bind(chat,date).all();
 const map=new Map(results.map(r=>[r.round_time,r]));
 const cfg=await env.DB.prepare('SELECT enabled_at FROM no_ledger_enabled WHERE chat_id=?').bind(chat).first();
 return header(date)+'\n━━━━━━━━━━━━━━\n\n'+ROUNDS.map(t=>{
  const r=map.get(t),short=label(t);if(!r)return '⏳ '+short+' — T / P';
  return (r.tt!==null&&r.p!==null?'✅':'🟡')+' '+short+'\nT = '+(r.tt===null?'—':money(r.tt))+' / '+(r.result||'')+'P = '+(r.p===null?'—':money(r.p))+(cfg?.enabled_at>startMs(date,ROUNDS.indexOf(t))?' ⚠️':'');
 }).join('\n\n')+'\n\n━━━━━━━━━━━━━━\nစာရင်းတွက်ပြီး — '+results.filter(r=>r.tt!==null&&r.p!==null).length+'/8 ကြိမ်\n\n⚠️ အကြိမ်စပြီးမှ စာရင်းဖွင့်ခဲ့ပါက လက်ခံရရှိသည့်စာရင်းသာ။\n\n✅ တွက်ချက်ပြီးသာ ဖြစ်သည်။ ငွေရှင်းပြီးကြောင်း မဟုတ်ပါ။';
}
async function queueLedgerReport(env,chat,slot,isP,now){
 const tt=isP?0:1,p=isP?1:0;
 await env.DB.prepare(`INSERT INTO no_ledger_dispatch(chat_id,round_date,round_time,tt_done,p_done) VALUES(?,?,?,?,?)
 ON CONFLICT(chat_id,round_date,round_time) DO UPDATE SET
 tt_done=MAX(tt_done,excluded.tt_done),p_done=MAX(p_done,excluded.p_done),
 due_at=COALESCE(due_at,CASE WHEN MAX(tt_done,excluded.tt_done)=1 AND MAX(p_done,excluded.p_done)=1 THEN ? END)`).bind(chat,slot.date,slot.time,tt,p,now.getTime()+180000).run();
}
// Manual and scheduled delivery share one atomic per-round claim.
async function dispatchLedgerReport(env,chat,date,time){
 const keys=[chat,date,time];
 const claim=await env.DB.prepare("UPDATE no_ledger_dispatch SET status='sending' WHERE chat_id=? AND round_date=? AND round_time=? AND status='pending' AND tt_done=1 AND p_done=1 AND due_at IS NOT NULL").bind(...keys).run();
 if(!claim.meta?.changes){
  const row=await env.DB.prepare('SELECT status,tt_done,p_done,due_at FROM no_ledger_dispatch WHERE chat_id=? AND round_date=? AND round_time=?').bind(...keys).first();
  if(!row||!row.tt_done||!row.p_done||row.due_at===null)return 'not-ready';
  return row.status==='pending'?'busy':row.status==='sent'?'already-sent':row.status;
 }
 let text;
 try{
  const saved=await env.DB.prepare('SELECT tt,p,result FROM no_ledger_reports WHERE chat_id=? AND round_date=? AND round_time=?').bind(...keys).first();
  const entries=(await env.DB.prepare(activeEntriesSQL+' ORDER BY e.message_id').bind(...keys).all()).results||[];
  if(!saved||!/^\d{2}$/.test(saved.result))throw new Error('Report missing');
  const sum=totalsByUser(entries,saved.result);
  if(saved.tt!==sum.tt||saved.p!==sum.p)throw new Error('Report totals changed');
  text=await dailyLedger(env,chat,date);
 }catch(e){
  await env.DB.prepare("UPDATE no_ledger_dispatch SET status='failed' WHERE chat_id=? AND round_date=? AND round_time=?").bind(...keys).run();
  console.error('Ledger report verification failed');return 'failed';
 }
 try{
  await ledgerSend(env,{chat_id:chat,text});
  await env.DB.prepare("UPDATE no_ledger_dispatch SET status='sent' WHERE chat_id=? AND round_date=? AND round_time=?").bind(...keys).run();
  return 'sent';
 }catch(e){
  // A definite Telegram rejection is safe to retry. An uncertain response
  // is not retried automatically (nor via Report now), avoiding duplicates.
  const status=e.definitelyRejected?'pending':'unknown';
  await env.DB.prepare("UPDATE no_ledger_dispatch SET status=? WHERE chat_id=? AND round_date=? AND round_time=?").bind(status,...keys).run();
  console.error('Ledger report send failed');
  return status==='pending'?'retry':'unknown';
 }
}
export async function runLedgerScheduled(env,now=new Date()){
 if(!env.DB||!env.BOT_TOKEN)return {status:'inactive'};
 const existing=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='no_ledger_enabled'").first();
 if(!existing)return {status:'inactive'};
 await ensureLedger(env);
 const due=(await env.DB.prepare(`SELECT d.chat_id,d.round_date,d.round_time FROM no_ledger_dispatch d INNER JOIN nightowl_groups g ON g.chat_id=d.chat_id WHERE d.status='pending' AND d.due_at<=? AND d.tt_done=1 AND d.p_done=1 ORDER BY d.due_at LIMIT 20`).bind(now.getTime()).all()).results||[];
 let sent=0;
 for(const row of due){
  if(await dispatchLedgerReport(env,row.chat_id,row.round_date,row.round_time)==='sent')sent++;
 }
 return {status:sent?'sent':'idle',sent};
}
async function officialResult(env,slot,now,fetchRows){
 const rows=await fetchRows(env,slot.date);
 const row=rows.find(r=>r.date===slot.date&&r.time===slot.time&&/^\d{2}$/.test(r.result));
 if(!row)return null;
 if(fallbackPublication(row,now))return row.result;
 // Older API schemas may have no published_at; confirmed live delivery is proof.
 const delivered=await env.DB.prepare('SELECT 1 FROM nightowl_live_deliveries WHERE result_date=? AND round_time=? AND result=? LIMIT 1').bind(slot.date,slot.time,row.result).first();
 return delivered?row.result:null;
}
export async function handleLedgerMessage(env,msg,{edited=false,updateId=0,now=new Date(),fetchRows=apiRows}={}){
 const group=['group','supergroup'].includes(msg.chat?.type);
 const raw=String(msg.text||'').trim(),cmd=commandOf(raw);
 const test=cmd.startsWith('/ledgertest ');
 if(test&&isAdmin(env,msg.from?.id)&&!edited){
  try{const b=checkedBet(raw.replace(/^\/ledgertest(?:@\w+)?\s+/i,''));await send(env,msg,'🧪 Test only — စာရင်းမသိမ်းပါ\nTT = '+money(b.total)+'\n'+b.count+' ကွက်\n'+Object.entries(b.amounts).sort().map(([n,v])=>n+' = '+money(v)).join('\n'));}
  catch(e){await send(env,msg,'⚠️ '+e.message);}return true;
 }
 if(!group||msg.from?.is_bot||!msg.from?.id||msg.sender_chat)return false;
 const admin=isAdmin(env,msg.from.id);
 const chat=String(msg.chat.id);
 const control=['/ledgeron','/ledgeroff','/ledgerstatus'].includes(cmd);
 const cc=/^\/?cc$/.test(cmd);
 const reportNow=/^\/?(?:report\s*now|ledgerreportnow)$/.test(cmd);
 const report=cmd.match(/^\/?(tt|p)(?:\s*all)?$/);
 const reportDate=cmd.match(/^\/ledgerreport(?: (\d{4}-\d{2}-\d{2}))?$/);
 if(!edited&&!control&&!cc&&!report&&!reportDate&&!reportNow&&!looksLike(raw))return false;
 if(!await env.DB.prepare('SELECT 1 FROM nightowl_groups WHERE chat_id=?').bind(chat).first())return false;
 await ensureLedger(env);
 const config=await env.DB.prepare('SELECT enabled_at,active FROM no_ledger_enabled WHERE chat_id=?').bind(chat).first();
 if(control&&!edited){
  if(!admin)return true;
  if(cmd==='/ledgeron'){
   await env.DB.prepare('INSERT INTO no_ledger_enabled(chat_id,enabled_at,active) VALUES(?,?,1) ON CONFLICT(chat_id) DO UPDATE SET enabled_at=CASE WHEN active=1 THEN enabled_at ELSE excluded.enabled_at END,active=1').bind(chat,now.getTime()).run();
   await send(env,msg,'✅ TT/P စာရင်းစနစ် ON\nGroup အသစ်များကို မထိခိုက်ပါ။ ဖွင့်ပြီးမှ လက်ခံသည့်စာရင်းသာ တွက်ပါမယ်။');
  }else if(cmd==='/ledgeroff'){
   await env.DB.prepare('UPDATE no_ledger_enabled SET active=0 WHERE chat_id=?').bind(chat).run();
   await send(env,msg,'⏸ TT/P စာရင်းလက်ခံမှု OFF — မှတ်တမ်းမဖျက်ပါ။');
  }else await send(env,msg,'TT/P Ledger: '+(config?.active?'ON':'OFF')+'\n'+(bettingSlot(now)?'လက်ခံချိန် — '+label(bettingSlot(now).time):'စာရင်းလက်ခံချိန် မဟုတ်ပါ။'));
  return true;
 }
 if(cc){
  if(!edited&&config)try{await cancelEntry(env,msg,chat,config,admin,now);}catch(e){await reply(env,msg,'⚠️ CC မအောင်မြင်ပါရှင့်။ ပြန်စမ်းပေးပါ။');}
  return true;
 }
 if(reportNow){
  if(edited||!admin)return true;
  if(!config){await send(env,msg,'စာရင်းစနစ်ဖွင့်ရန် /ledgeron');return true;}
  const slot=reportSlot(now);
  if(slot.waiting){await reply(env,msg,'⚠️ TT All နှင့် P All နှစ်ခုလုံး တွက်ပြီးမှ Report now ရိုက်ပေးပါရှင့်။');return true;}
  const status=await dispatchLedgerReport(env,chat,slot.date,slot.time);
  if(status==='sent')return true;
  const notices={
   'not-ready':'⚠️ TT All နှင့် P All နှစ်ခုလုံး တွက်ပြီးမှ Report now ရိုက်ပေးပါရှင့်။',
   'already-sent':'✅ '+label(slot.time)+' Report ပို့ပြီးသားပါရှင့်။',
   'sending':'⏳ Report ပို့နေပါသည်ရှင့်။',
   'busy':'⏳ Report ပို့နေပါသည်ရှင့်။',
   'retry':'⚠️ Report ပို့၍မရသေးပါ။ ပြန်စမ်းပေးပါရှင့်။',
   'failed':'⚠️ စာရင်းတွက်ချက်မှု မကိုက်ညီပါ။ Admin မှ ပြန်လည်စစ်ဆေးပေးပါရန်။',
   'unknown':'⚠️ Report ပို့ပြီး/မပြီး အတည်မပြုနိုင်သေးပါ။ Group ထဲ စစ်ဆေးပေးပါရှင့်။'
  };
  await reply(env,msg,notices[status]||notices.failed);return true;
 }
 if(report||reportDate){
  if(edited||(!admin&&(reportDate||cmd.includes('all'))))return true;
  if(!config){await send(env,msg,'စာရင်းစနစ်ဖွင့်ရန် /ledgeron');return true;}
  const personal=!admin;
  const isP=report?.[1]==='p',all=cmd.includes('all');
  const slot=personal&&!isP?personalTTSlot(now):reportSlot(now);
  if(reportDate){
   const date=reportDate[1]||slot.date;
   if(!validDate(date)||date>myanmarParts(now).date){await send(env,msg,'အသုံးပြုပုံ: /ledgerreport YYYY-MM-DD');return true;}
   await send(env,msg,await dailyLedger(env,chat,date));return true;
  }
  const i=ROUNDS.indexOf(slot.time);
  if((!personal||isP)&&(slot.waiting||now.getTime()<resultMs(slot.date,i))){await send(env,msg,'⏳ အကြိမ်ပြီးဆုံးချိန်မှ TT/P တွက်ပေးပါမယ်။');return true;}
  if(config.enabled_at>=endMs(slot.date,i)){await send(env,msg,'ဒီအကြိမ်မှာ စာရင်းစနစ် မဖွင့်ရသေးပါ။');return true;}
  const entries=(await env.DB.prepare(activeEntriesSQL+(personal?' AND e.user_id=?':'')+' ORDER BY e.message_id').bind(chat,slot.date,slot.time,...(personal?[String(msg.from.id)]:[])).all()).results||[];
  let result=null;
  if(isP){
   try{result=await officialResult(env,slot,now,fetchRows);}catch{}
   if(!result){await send(env,msg,'⏳ '+label(slot.time)+' အတည်ပြုထွက်ဂဏန်း မရသေးပါ။ P ကို ထပ်စမ်းပါ။');return true;}
  }
  let sum;
  try{sum=totalsByUser(entries,result);}catch(e){
   await reply(env,msg,'⚠️ စာရင်းတွက်ချက်မှု မကိုက်ညီပါ။ Admin မှ ပြန်လည်စစ်ဆေးပေးပါရန်။');return true;
  }
  if(personal){
   let detail;try{detail=isP?header(slot.date,slot.time)+'\n\n👤 '+tag(msg)+'\n━━━━━━━━━━━━━━\n'+result+'P = '+money(sum.p)+' Ks':personalTTText(slot,tag(msg),entries,sum.tt);}catch(e){await reply(env,msg,'⚠️ စာရင်းတွက်ချက်မှု မကိုက်ညီပါ။ Admin မှ ပြန်လည်စစ်ဆေးပေးပါရန်။');return true;}
   if(detail.length<=3800)await reply(env,msg,detail);
   else await send(env,msg,detail);
   return true;
  }
  if(all){
  if(isP)await env.DB.prepare('INSERT INTO no_ledger_reports(chat_id,round_date,round_time,p,result) VALUES(?,?,?,?,?) ON CONFLICT(chat_id,round_date,round_time) DO UPDATE SET p=excluded.p,result=excluded.result').bind(chat,slot.date,slot.time,sum.p,result).run();
  else await env.DB.prepare('INSERT INTO no_ledger_reports(chat_id,round_date,round_time,tt) VALUES(?,?,?,?) ON CONFLICT(chat_id,round_date,round_time) DO UPDATE SET tt=excluded.tt').bind(chat,slot.date,slot.time,sum.tt).run();
  }
  const list=isP?sum.list.filter(u=>u.p>0):sum.list;
  const warning=config.enabled_at>startMs(slot.date,i)?'\n⚠️ အကြိမ်အလယ်မှ စာရင်းဖွင့်ထားသည်။ ရရှိသည့်စာရင်းသာ။':'';
  await send(env,msg,header(slot.date,slot.time)+'\n\n'+(isP?'🎯 ထွက်ဂဏန်း — '+result:'TT စာရင်း')+'\n━━━━━━━━━━━━━━\n'+(!all?list.map(u=>'👤 '+u.name+(list.filter(v=>v.name===u.name).length>1?' ['+u.id+']':'')+' — '+money(isP?u.p:u.tt)+' Ks').join('\n')+(list.length?'\n':'')+'━━━━━━━━━━━━━\n👥 '+(isP?'ပေါက်သူ ':'')+list.length+' ယောက်\n━━━━━━━━━━━━━━\n':'')+(isP?result+'P = '+money(sum.p):'Tt = '+money(sum.tt))+' Ks'+warning);
  if(all)await queueLedgerReport(env,chat,slot,isP,now);
  return true;
 }
 if(!config?.active)return false;
 if(!Number.isSafeInteger(msg.message_id)||!Number.isSafeInteger(msg.date))return false;
 const old=await env.DB.prepare('SELECT * FROM no_ledger_entries WHERE chat_id=? AND message_id=?').bind(chat,msg.message_id).first();
 const cancelled=await env.DB.prepare('SELECT 1 FROM no_ledger_cancellations WHERE chat_id=? AND message_id=?').bind(chat,msg.message_id).first();
 if(cancelled)return true;
 if(edited&&!old&&!looksLike(raw))return false;
 if(!edited&&old)return true;
 const slot=bettingSlot(new Date(msg.date*1000)),current=bettingSlot(now);
 if(!same(slot,current)||msg.date*1000<config.enabled_at){
  if(looksLike(raw)||old)await reply(env,msg,'⚠️ စာရင်းလက်ခံချိန် ပိတ်ထားပါသည်။ အရင်စာရင်း မပြောင်းပါ။');
  return true;
 }
 if(old&&(!same(slot,{date:old.round_date,time:old.round_time})||old.user_id!==String(msg.from.id)))return true;
 const revision=Number(updateId)||Number(msg.edit_date||msg.date);
 if(old&&revision<=old.revision)return true;
 let b;try{b=checkedBet(raw);}catch(e){
  await reply(env,msg,'⚠️ '+betError(e)+(old?'\n\nမူလစာရင်း မပြောင်းပါ။':'\n\nစာရင်းမသိမ်းပါ။ ပြန်စစ်ပြီး ပို့ပေးပါ။'));return true;
 }
 try{await env.DB.prepare('INSERT INTO no_ledger_entries(chat_id,message_id,user_id,display_name,round_date,round_time,raw_text,items_json,total,revision,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(chat_id,message_id) DO UPDATE SET display_name=excluded.display_name,raw_text=excluded.raw_text,items_json=excluded.items_json,total=excluded.total,revision=excluded.revision WHERE excluded.revision>no_ledger_entries.revision AND no_ledger_entries.user_id=excluded.user_id AND no_ledger_entries.round_date=excluded.round_date AND no_ledger_entries.round_time=excluded.round_time').bind(chat,msg.message_id,String(msg.from.id),tag(msg),slot.date,slot.time,raw,JSON.stringify(b.amounts),b.total,revision,msg.date).run();}catch(e){
  console.error('TT/P ledger save failed');
  await reply(env,msg,'⚠️ စာရင်းသိမ်းခြင်း မအောင်မြင်ပါ။ Admin ကို ပြောပေးပါ။');return true;
 }
 // Quiet capture: only TT/P commands produce totals; invalid entries get a warning.
 return true;
}
