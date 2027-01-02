import {runLedgerScheduled} from './nightowl-ledger.js';
import {runGreetingScheduled} from './nightowl-greetings.js';
import {runStickerScheduled} from './nightowl-stickers.js';
import { ensureNightSchema, tg, runNightOwlLiveScheduled, runNightOwlScheduled, isAdmin } from './nightowl.js';
import { handleUpdate, processJob, safeError } from './admin.js';

export const SERVICE='Night Owl 2D 95Z Standalone';
const configReady=env=>Boolean(env.DB&&env.BOT_TOKEN&&env.ADMIN_USER_ID&&env.WEBHOOK_SECRET&&env.SETUP_KEY);
function equalSecret(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!a||!b)return false;
  const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);
  let n=x.length^y.length;
  for(let i=0;i<Math.max(x.length,y.length);i++)n|=(x[i]||0)^(y[i]||0);
  return n===0;
}
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Night Owl 2D · Webhook Setup</title><style>body{font:16px system-ui;max-width:480px;margin:40px auto;padding:18px;background:#101826;color:#ebf2fd}form{background:#1c2b40;padding:24px;border-radius:14px}input,button{box-sizing:border-box;font:inherit;width:100%;padding:12px;border-radius:8px;margin-top:12px}button{background:#82b7ff;color:#13233b;font-weight:700;border:0}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
<h1>🦉 Night Owl 2D 95Z</h1><form id="f"><label for="key">Private webhook setup key</label><input id="key" type="password" required autocomplete="off"><button>Set Telegram webhook</button><pre id="status" role="status"></pre></form>
<script>const form=document.getElementById('f'),key=document.getElementById('key'),out=document.getElementById('status');form.onsubmit=async(e)=>{e.preventDefault();out.textContent='Connecting…';try{const r=await fetch('/setup-webhook',{method:'POST',headers:{Authorization:'Bearer '+key.value}});out.textContent=JSON.stringify(await r.json(),null,2)}catch(e){out.textContent='Connection failed'}finally{key.value=''}}</script></html>`;
export async function setupWebhook(env,origin){
  await ensureNightSchema(env);
  await tg(env,'setWebhook',{
    url:origin+'/webhook', secret_token:env.WEBHOOK_SECRET,
    allowed_updates:['message','edited_message','callback_query','my_chat_member'],drop_pending_updates:false,
  });
  await tg(env,'setMyCommands',{commands:[
    {command:'start',description:'Open Night Owl bot'},
    {command:'nightowl',description:'Admin menu / register group'},
    {command:'test',description:'Admin report tests'},
    {command:'id',description:'Show your Telegram user ID'},
  ]});
  return {ok:true,webhook:origin+'/webhook'};
}
export async function runScheduled(env,now=new Date(),deps={}){
  if(!configReady(env))return {status:'not-configured'};
  await ensureNightSchema(env);
  const results={};
  // Check a fresh scheduled timestamp, not the host local timezone.
  for(const [key,fn] of [
    ['stickers',()=> (deps.stickers||runStickerScheduled)(env,now)],
    ['greetings',()=> (deps.greetings||runGreetingScheduled)(env,now)],
    ['ledger',()=> (deps.ledger||runLedgerScheduled)(env,now)],
    ['live',()=> (deps.live||runNightOwlLiveScheduled)(env,now)],
    ['daily',()=> (deps.daily||runNightOwlScheduled)(env,now)],
    ['admin',()=> (deps.jobs||processJob)(env,now)],
  ]){
    try{results[key]=await fn();}
    catch(e){results[key]={status:'error',error:safeError(env,e)};console.error(key,results[key].error);}
  }
  console.log('Night Owl cron',JSON.stringify(results));
  return results;
}
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    if(request.method==='GET'&&url.pathname==='/health'){
      return Response.json({ok:configReady(env),service:SERVICE,dbBound:Boolean(env.DB),browserBound:Boolean(env.BROWSER),apiServiceBound:Boolean(env.NIGHT_OWL_SERVICE),botConfigured:Boolean(env.BOT_TOKEN),adminConfigured:Boolean(env.ADMIN_USER_ID),webhookSecretConfigured:Boolean(env.WEBHOOK_SECRET),setupKeyConfigured:Boolean(env.SETUP_KEY)});
    }
    if(request.method==='GET'&&url.pathname==='/setup')return new Response(html,{headers:{'content-type':'text/html;charset=UTF-8','cache-control':'no-store','referrer-policy':'no-referrer'}});
    if(request.method==='POST'&&url.pathname==='/setup-webhook'){
      if(!configReady(env))return Response.json({ok:false,error:'Worker configuration incomplete'},{status:503});
      if(!equalSecret(request.headers.get('Authorization'), 'Bearer '+env.SETUP_KEY))return Response.json({ok:false,error:'Unauthorized'},{status:401});
      try{return Response.json(await setupWebhook(env,url.origin));}
      catch(e){return Response.json({ok:false,error:safeError(env,e)},{status:500});}
    }
    if(request.method==='POST'&&url.pathname==='/webhook'){
      if(!configReady(env))return new Response('Not configured',{status:503});
      if(!equalSecret(request.headers.get('X-Telegram-Bot-Api-Secret-Token'),env.WEBHOOK_SECRET))return new Response('Unauthorized',{status:401});
      let update;try{update=await request.json();}catch{return new Response('Invalid JSON',{status:400});}
      if(!update||typeof update!=='object'||!Number.isInteger(update.update_id))return new Response('Invalid update',{status:400});
      // Quick admin actions plus D1 queue insertion only. Long rendering runs in cron.
      ctx.waitUntil(handleUpdate(env,update).catch(e=>console.error('Webhook',safeError(env,e))));
      return new Response('OK');
    }
    if(request.method==='GET'&&url.pathname==='/')return new Response(SERVICE+'\n/health · /setup',{headers:{'content-type':'text/plain;charset=UTF-8'}});
    return new Response('Not found',{status:404});
  },
  async scheduled(controller,env){await runScheduled(env,new Date(controller.scheduledTime));}
};
