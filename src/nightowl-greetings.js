import {tg,setting,put,del,liveTargets,myanmarParts,isAdmin} from './nightowl.js';
import {MORNING,NIGHT} from './nightowl-greeting-text.js';

const PREFIX='greeting:v1:';
const DAYS=['တနင်္လာ','အင်္ဂါ','ဗုဒ္ဓဟူး','ကြာသပတေး','သောကြာ','စနေ','တနင်္ဂနွေ'];
const PERIODS={morning:{name:'🌅 Morning',time:'05:00 AM',text:MORNING},night:{name:'🌙 Night',time:'12:30 AM',text:NIGHT}};
const valid=(p,d)=>Object.hasOwn(PERIODS,p)&&Number.isInteger(d)&&d>=0&&d<7;
const fileKey=(p,d)=>PREFIX+'file:'+p+':'+d;
const draftKey=chat=>PREFIX+'draft:'+chat;
export const cancelGreetingDraft=(env,chat)=>del(env,draftKey(chat));
const button=(text,callback_data)=>({text,callback_data});
const say=(env,chat,text,rows)=>tg(env,'sendMessage',{chat_id:chat,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
const back=()=>[button('Back','greeting:menu')];

export const GREETING_EMOJI_IDS=Object.freeze({
 '🙏':'5285070644864628879','🌅':'5402477260982731644','🌞':'5402477260982731644','☀️':'5402477260982731644',
 '🌙':'6111845810620601168','🌕':'5449569374065152798','🌜':'6111845810620601168','🌛':'5449569374065152798',
 '🌷':'6298287420362201253','🌸':'6298354224283524373','🌻':'5364138617667078875','🌺':'6298379263942859235',
 '🌼':'6298744714120141556','🌿':'5363896969922105025','🍀':'6336931538931819853',
 '✨':'5231101979903675433','💛':'6289645078579258910','🕯':'6292061096467505076','❤️':'6300563924827773090'
});
const altMoon='5413606255686071808';
const customChars=Object.keys(GREETING_EMOJI_IDS).sort((a,b)=>b.length-a.length);
function escapeRegexp(s){return s.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');}
const customPattern=new RegExp(customChars.map(escapeRegexp).join('|'),'gu');
export function greetingPayload(source,premium=true,day=0){
 let text='',entities=[];
 const segments=source.split('**');
 for(let i=0;i<segments.length;i++){
  const s=segments[i],base=text.length;text+=s;
  if(i%2&&s.length)entities.push({type:'bold',offset:base,length:s.length});
 }
 if(premium)for(const m of text.matchAll(customPattern)){
  const id=(m[0]==='🌙'||m[0]==='🌜')&&day%2?altMoon:GREETING_EMOJI_IDS[m[0]];
  entities.push({type:'custom_emoji',offset:m.index,length:m[0].length,custom_emoji_id:id});
 }
 entities.sort((a,b)=>a.offset-b.offset||b.length-a.length);
 return {text,entities};
}
export function greetingSlot(now=new Date()){
 const {date,hour,minute}=myanmarParts(now);
 const period=hour===5&&minute===0?'morning':hour===0&&minute===30?'night':null;
 if(!period)return null;
 const civil=new Date(date+'T00:00:00Z');
 if(period==='night')civil.setUTCDate(civil.getUTCDate()-1);
 return {period,day:(civil.getUTCDay()+6)%7,date:civil.toISOString().slice(0,10)};
}
async function sendStyled(env,method,payload,source,day){
 const isPhoto=method==='sendPhoto',key=isPhoto?'caption':'text',entityKey=isPhoto?'caption_entities':'entities';
 const preferred=greetingPayload(source,true,day);
 try{return await tg(env,method,{...payload,[key]:preferred.text,[entityKey]:preferred.entities});}
 catch(e){
  if(e.telegramCode!==400||!e.definitelyRejected||!preferred.entities.some(x=>x.type==='custom_emoji'))throw e;
  const plain=greetingPayload(source,false,day);
  return tg(env,method,{...payload,[key]:plain.text,[entityKey]:plain.entities});
 }
}
export async function sendGreeting(env,chat,period,day,file){
 const source=PERIODS[period].text[day];
 const plain=greetingPayload(source,false).text;
 if(plain.length<=1024)return sendStyled(env,'sendPhoto',{chat_id:chat,photo:file},source,day);
 // Telegram photo captions have a length limit. Keep the full prayer text.
 const photo=await tg(env,'sendPhoto',{chat_id:chat,photo:file});
 try{
  const messageId=photo.result?.message_id;
  await sendStyled(env,'sendMessage',{chat_id:chat,...(messageId?{reply_parameters:{message_id:messageId,allow_sending_without_reply:true}}:{})},source,day);
 }catch(e){
  // The photo already exists in the chat; never retry the whole publication.
  e.photoAlreadySent=true;throw e;
 }
 return photo;
}
async function countReady(env,period){
 return (await Promise.all(DAYS.map((_,d)=>setting(env,fileKey(period,d))))).filter(Boolean).length;
}
export async function greetingMenu(env,chat){
 const counts=await Promise.all(Object.keys(PERIODS).map(p=>countReady(env,p)));
 const on=await setting(env,PREFIX+'enabled')==='1';
 return say(env,chat,'🙏 Night Owl Prayer Settings\n\n🌅 Morning 5:00 AM — '+counts[0]+'/7\n🌙 Night 12:30 AM — '+counts[1]+'/7\nSchedule: '+(on?'ON':'OFF')+'\n\nည 12:30 AM သည် ပြီးဆုံးသွားသောနေ့၏ ဆုတောင်းစာ ဖြစ်ပါမည်။\nပုံအားလုံး သတ်မှတ်ပြီး Test စမ်းပါ။ Enable နှိပ်ပြီးမှ အလိုအလျောက်ပို့ပါမည်။',[
  [button('🌅 Morning Photos','greeting:days:morning'),button('🌙 Night Photos','greeting:days:night')],
  [button(on?'⏸ Pause Prayer Schedule':'▶️ Enable Prayer Schedule','greeting:enable:'+(on?'off':'on'))],
  [button('🔙 Main Menu','admin:menu')]
 ]);
}
async function daysMenu(env,chat,p){
 const rows=[];
 for(let d=0;d<7;d++){
  const exists=await setting(env,fileKey(p,d));
  rows.push([button((exists?'✅ ':'⚙️ ')+DAYS[d]+'နေ့','greeting:set:'+p+':'+d),button('Test','greeting:test:'+p+':'+d)]);
 }
 return say(env,chat,PERIODS[p].name+' '+PERIODS[p].time+' (MMT)\nနေ့အလိုက် ပုံသတ်မှတ်ပါ။ Test ကို Private Chat ထဲသာ ပို့ပါမည်။',[...rows,back()]);
}
export async function greetingCallback(env,chat,value){
 if(value==='greeting:menu'||value==='greeting:cancel'){
  await del(env,draftKey(chat));return greetingMenu(env,chat);
 }
 let m=value.match(/^greeting:days:(morning|night)$/);
 if(m){await del(env,draftKey(chat));return daysMenu(env,chat,m[1]);}
 m=value.match(/^greeting:(set|test):(morning|night):([0-6])$/);
 if(m){
  const [,action,p,s]=m,d=Number(s);
  if(action==='test'){
   await del(env,draftKey(chat));
   const file=await setting(env,fileKey(p,d));
   if(!file)return say(env,chat,'ပုံ မသတ်မှတ်ရသေးပါ။',[back()]);
   try{return await sendGreeting(env,chat,p,d,file);}
   catch{return say(env,chat,'ပုံ/စာသား စမ်းသပ်ပို့ခြင်း မအောင်မြင်ပါ။ ပုံအသစ် ပြန်သတ်မှတ်ပြီး Test လုပ်ပါ။',[back()]);}
  }
  await del(env,'sticker:v1:ai-test:'+chat);
  await put(env,draftKey(chat),JSON.stringify({period:p,day:d,expires:Date.now()+600000}));
  return say(env,chat,PERIODS[p].name+' — '+DAYS[d]+'နေ့\nသုံးမည့် ဘုရားပုံကို Photo အဖြစ် ဒီ Private Chat ထဲ ပို့ပါ။ ပုံပဲ သိမ်းပါမည်။ ဆုတောင်းစာ အဆင်သင့်ရှိပါသည်။',[[button('Cancel','greeting:cancel')]]);
 }
 m=value.match(/^greeting:enable:(on|off)$/);
 if(m){
  await del(env,draftKey(chat));
  if(m[1]==='on'){
   const counts=await Promise.all(Object.keys(PERIODS).map(p=>countReady(env,p)));
   if(counts.some(n=>n!==7))return say(env,chat,'မနက် ၇ ပုံနှင့် ည ၇ ပုံ အရင်သတ်မှတ်ပေးပါ။',[back()]);
  }
  await put(env,PREFIX+'enabled',m[1]==='on'?'1':'0');
  return greetingMenu(env,chat);
 }
}
export async function captureGreetingPhoto(env,msg){
 if(msg.chat?.type!=='private'||!isAdmin(env,msg.from?.id)||!msg.photo?.length)return false;
 const chat=msg.chat.id;
 let d;try{d=JSON.parse(await setting(env,draftKey(chat)));}catch{return false;}
 if(!d||!valid(d.period,d.day)||d.expires<=Date.now())return false;
 const file=msg.photo.at(-1)?.file_id;
 if(typeof file!=='string'||!file)return false;
 await put(env,fileKey(d.period,d.day),file);
 await del(env,draftKey(chat));
 await say(env,chat,'✅ '+DAYS[d.day]+'နေ့ ပုံ သိမ်းဆည်းပြီးပါပြီ။');
 await daysMenu(env,chat,d.period);
 return true;
}
export async function runGreetingScheduled(env,now=new Date()){
 const slot=greetingSlot(now);
 if(!slot)return {status:'inactive'};
 if(await setting(env,PREFIX+'enabled')!=='1'||await setting(env,'auto_paused')==='1')return {status:'paused'};
 const {period,day,date}=slot;
 const file=await setting(env,fileKey(period,day));
 if(!file)return {status:'unconfigured'};
 const targets=[...new Set((await liveTargets(env)).map(t=>t.id))];
 if(!targets.length)return {status:'no-targets'};
 await env.DB.prepare("DELETE FROM nightowl_sticker_claims WHERE claim_key LIKE 'greeting:v1:%' AND created_at<datetime('now','-14 days')").run();
 let sent=0,failed=0;
 for(let i=0;i<targets.length;i+=4)await Promise.all(targets.slice(i,i+4).map(async id=>{
  const key=PREFIX+date+':'+period+':'+id;
  const r=await env.DB.prepare('INSERT OR IGNORE INTO nightowl_sticker_claims(claim_key) VALUES(?)').bind(key).run();
  if(!r.meta?.changes)return;
  try{await sendGreeting(env,id,period,day,file);sent++;}
  catch(e){
   failed++;
   if(e.definitelyRejected&&!e.photoAlreadySent)await env.DB.prepare('DELETE FROM nightowl_sticker_claims WHERE claim_key=?').bind(key).run();
   console.warn('Prayer delivery failed',period,'telegramCode',e.telegramCode||'unknown','photoAlreadySent',Boolean(e.photoAlreadySent));
  }
 }));
 return {status:failed?'partial':sent?'sent':'already-sent',sent,failed};
}
