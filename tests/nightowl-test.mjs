import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {renderNightOwlFallback} from '../src/nightowl-fallback.js';
import {KINDS,ROUNDS,calendarDates,calendarArtworkSvg,overlaySvg,reportHtml,missingSvg,missingSections,missingStats,groupMissing,shift,validDate,SIZES} from '../src/nightowl-layout.js';
import {normalizeApiRows,apiRows,syncRows,ensureNightSchema,report,runNightOwlScheduled,reportDate,albumCaption,sendPhotos,nightOwlCallback,nightOwlResultCaption,nightOwlCaptionPayload,nightOwlEmojiSet,sendNightOwlLivePhoto,runNightOwlLiveScheduled,nightOwlLiveSlot,captureNightOwlScreenshot,launchNightOwlBrowser,fallbackPublication} from '../src/nightowl.js';

const date='2026-12-29';
const all=ROUNDS.map((round_time,i)=>({result_date:date,round_time,result_2d:String(i).padStart(2,'0'),updated_at:'2026-12-29 12:00:00'}));
const duplicates=[...all,
 {result_date:'2026-12-30',round_time:'12:00 AM',result_2d:'88',published_at:'2026-12-29 17:30:05',updated_at:'2026-12-29 17:30:05'},
 {result_date:'2026-12-27',round_time:'12:00 AM',result_2d:'09',published_at:'2026-12-26 17:30:01',updated_at:'2026-12-26 17:30:01'},
 {result_date:'2026-12-28',round_time:'12:00 AM',result_2d:'10',published_at:'2026-12-28 17:30:01'},
 {result_date:'2026-12-30',round_time:'05:00 PM',result_2d:'99'},
 {result_date:'2026-12-29',round_time:'06:00 PM',result_2d:'--'},
 {result_date:'2026-12-99',round_time:'05:00 PM',result_2d:'11'},
];
const actualSchema=normalizeApiRows([{result_date:date,round_time:'08:00 PM',result_2d:'12',set_value:'12780.91',value_value:'50672.75'}],date);
assert.equal(actualSchema[0].set,'12780.91');
assert.equal(actualSchema[0].value,'50672.75');
const normalized=normalizeApiRows(duplicates,date);
assert.equal(normalized.filter(x=>x.date===date).length,8);
assert.equal(normalized.find(x=>x.date===date&&x.time===ROUNDS[7]).result,'88');
assert.equal(normalized.find(x=>x.date==='2026-12-26'&&x.time===ROUNDS[7]).result,'09');
assert.equal(normalized.find(x=>x.date==='2026-12-28'&&x.time===ROUNDS[7]).result,'10');
assert.equal(normalized.find(x=>x.time===ROUNDS[0]).result,'00');
assert.ok(!normalized.some(x=>x.date>date||x.result==='--'));
assert.equal(reportDate(new Date('2026-12-29T19:30:00Z')),date); // 02:00 Myanmar, next calendar day
assert.ok(!validDate('2026-02-31'));
assert.equal(calendarDates('2027-01-01')[0][0],'2026-12-17');
assert.equal(calendarDates('2027-01-01')[0].at(-1),'2026-12-31');
assert.equal(calendarDates('2027-01-16')[1].at(-1),'2027-01-31');
assert.deepEqual(calendarDates('2026-12-29').map(ds=>[ds[0],ds.at(-1),ds.length]),[['2026-12-02','2026-12-16',15],['2026-12-17','2026-12-31',15]]);
assert.deepEqual(calendarDates('2027-04-20').map(ds=>[ds[0],ds.at(-1),ds.length]),[['2027-04-01','2027-04-15',15],['2027-04-16','2027-04-30',15]]);
assert.deepEqual(calendarDates('2027-02-20').map(ds=>ds.length),[15,13]);
assert.deepEqual(calendarDates('2028-02-20').map(ds=>ds.length),[15,14]);
assert.deepEqual(calendarDates('2027-03-05').map(ds=>ds.length),[13,15]);
assert.deepEqual(calendarDates('2027-01-05').map(ds=>ds.length),[15,15]);
assert.equal(calendarDates('2026-12-15')[1][0],'2026-12-01');
assert.equal(calendarDates('2026-12-16')[0].at(-1),'2026-12-16');
assert.equal(calendarDates('2028-02-20')[1].at(-1),'2028-02-29');
const full=Array.from({length:45},(_,i)=>ROUNDS.map((time,j)=>({date:shift(date,i-44),time,result:String((i*9+j*11)%100).padStart(2,'0')}))).flat();
const cal=overlaySvg('calendar',full,date);
assert.ok(cal.includes('viewBox="0 0 1215 1191"'));
assert.ok(calendarArtworkSvg(date).includes('cal-footer')&&calendarArtworkSvg(date).includes('cal-spine'));
assert.equal((cal.match(/class="calendar-date"/g)||[]).length,30);
assert.equal((cal.match(/class="calendar-result"/g)||[]).length,28*8);
assert.ok(cal.includes('data-side="1"')&&cal.includes('data-time="12:00 AM"'));
assert.ok(!cal.includes('data-date="2026-12-30" class="calendar-result"'));
for(const d of ['2026-02-28','2027-01-01','2028-02-29','2027-03-16']){
 const halves=calendarDates(d);
 const svg=overlaySvg('calendar',[],d);
 assert.equal((svg.match(/class="calendar-date"/g)||[]).length,halves[0].length+halves[1].length);
 assert.ok(!calendarArtworkSvg(d).includes('NaN'));
 for(const side of [0,1]){
  const labels=[...svg.matchAll(/<text class="calendar-date" x="[^"]+" y="([^"]+)"[^>]*data-side="([01])"/g)].filter(m=>Number(m[2])===side);
  assert.equal(labels.length,halves[side].length);
  assert.ok(Number(labels.at(-1)[1])<1005&&Number(labels.at(-1)[1])>850);
  if(labels.length===15)assert.ok(Number(labels.at(-1)[1])>970);
 }
}
for(const year of [2026,2027,2028])for(let m=1;m<=12;m++)for(const day of ['01','16']){
 const d=year+'-'+String(m).padStart(2,'0')+'-'+day;
 const halves=calendarDates(d);
 assert.ok(halves.every(xs=>xs.length<=15&&xs.every(validDate)));
}
const eight=overlaySvg('eight_times',full,date);
assert.equal((eight.match(/class="digit"/g)||[]).length,64);
for(const k of KINDS.filter(k=>k.startsWith('pair_'))){
 const svg=overlaySvg(k,full,date);
 assert.equal((svg.match(/class="digit"/g)||[]).length,56); // 14 days x 4
 assert.ok(!svg.includes('data-row="14"')&&!svg.includes('data-row="15"'));
 if(k==='pair_11_12')assert.ok(svg.includes('12 AM'));
}
const stats=Object.fromEntries(missingStats([{date,time:ROUNDS[0],result:'00'},{date:shift(date,-1),time:ROUNDS[1],result:'12'}],date));
assert.equal(stats['ပျောက်သီး 0'],0);assert.equal(stats['ပျောက်သီး 1'],1);assert.equal(stats['ပျောက်သီး 9'],'≥2');
// Exact user-supplied Myanmar nakhat pairs, in both directions.
for(let n=0;n<100;n++){
 const result=String(n).padStart(2,'0');
 const pairs=new Set('07 70 18 81 24 42 35 53 69 96'.split(' '));
 const resultStats=Object.fromEntries(missingStats([{date,time:ROUNDS[0],result}],date));
 assert.equal(resultStats['နက္ခတ်'],pairs.has(result)?0:'≥1',result);
}
const nakhatDates=[
 ['2026-12-30','83 65 98 13 45 07 71 51'],
 ['2026-12-31','29 48 72 97 63 77 82 13'],
 ['2027-01-01','05 72 67 12 34 97 33 40']
].flatMap(([date,values])=>values.split(' ').map((result,i)=>({date,time:ROUNDS[i],result})));
assert.equal(Object.fromEntries(missingStats(nakhatDates,'2027-01-01'))['နက္ခတ်'],2);
assert.ok(missingSections(nakhatDates,'2027-01-01')[2].lines.some(line=>line.includes('နက္ခတ်')&&line.includes('၂ရက်မြောက်')));

assert.deepEqual(groupMissing([['ပျောက်သီး 1',2],['ပျောက်သီး 2',2],['ပျောက်သီး 3',0]],'ပျောက်သီး'),[{value:2,names:['1','2']}]);
// V27: centered Burmese missing card, with no tabular panels, retaining the exact streak values.
const missingDemo=[{date,time:ROUNDS[0],result:'00'},{date:shift(date,-1),time:ROUNDS[1],result:'12'}];
const sections=missingSections(missingDemo,date);
assert.deepEqual(sections.map(x=>x.heading),['ပျောက်ပတ်သီး','ပျောက်ဘရိတ်','အခြား']);
assert.ok(sections[0].lines.includes('၁/၂ပတ်သီး ၁ရက်မြောက်'));
assert.ok(sections[0].lines.some(x=>x.includes('≥၂ရက်မြောက်')));
assert.ok(missingSections([],date).every(s=>s.lines.every(x=>x.includes('မသိရသေး'))));
const allNumbers=Array.from({length:100},(_,n)=>({date,time:ROUNDS[n%8],result:String(n).padStart(2,'0')}));
assert.ok(missingSections(allNumbers,date).every(s=>s.lines.length===1&&s.lines[0]==='မရှိ'));
const missingArt=missingSvg(missingDemo,date);
assert.ok(missingArt.includes('ညဇီးကွက် ပျောက်ကဒ်'));
assert.ok(missingArt.includes('၁/၂ပတ်သီး ၁ရက်မြောက်'));
assert.ok(missingArt.includes('30*12*2026')&&missingArt.includes('text-anchor="middle"'));
assert.ok(missingArt.includes('paint-order="stroke fill"')&&!missingArt.includes('class="panel"'));
assert.ok(reportHtml('missing',missingDemo,date).includes('missing-background'));
// V28: the first heading always starts in the upper part of the card.
for(const data of [[],missingDemo,allNumbers]){
  const art=missingSvg(data,date);
  const positions=[...art.matchAll(/class="missing-(?:line|heading)"[^>]* y="([0-9.]+)"/g)].map(m=>+m[1]);
  assert.ok(positions[0]>=290&&positions[0]<400);
  assert.ok(positions.at(-1)<1380);
  assert.ok(positions.every((y,i)=>i===0||y>positions[i-1]));
}

for(const match of missingArt.matchAll(/class="missing-line"[^>]* y="([0-9.]+)"/g))assert.ok(+match[1]<1390);
for(const kind of KINDS){const [w,h]=SIZES[kind],html=reportHtml(kind,full,date);assert.ok(html.includes('data:image/webp;base64,'));assert.ok(html.includes(`viewBox="0 0 ${w} ${h}"`));}
assert.ok(albumCaption(date,KINDS,true,5).includes('5/8'));
let queryURL;
const fetcher=async url=>{queryURL=new URL(url);return {ok:true,json:async()=>({success:true,results:duplicates})};};
assert.equal((await apiRows({},date,fetcher)).length,normalized.length);
assert.equal(queryURL.origin,'https://night-owl-2d.aunglay120120120.workers.dev');
assert.equal(queryURL.searchParams.get('date'),'2026-12-30');
assert.equal(queryURL.searchParams.get('days'),'60');
await assert.rejects(apiRows({},date,async()=>({ok:false,status:503})),/503/);
// Live shape supplied by the owner: the 29th all 8 rounds, posted next morning.
const realShape=['83','97','54','78','04','12','29','30'].map((result_2d,i)=>({
 result_date:date,round_time:ROUNDS[i],result_2d,updated_at:'2026-12-30 04:11:00',published_at:'2026-12-30 04:11:00'
}));
let bindingRequest;
const bound={NIGHT_OWL_SERVICE:{async fetch(request){
 bindingRequest=request;
 return Response.json({success:true,results:realShape});
}}};
const viaBinding=await apiRows(bound,date,async()=>assert.fail('Service binding must not call public fetch'));
assert.ok(bindingRequest instanceof Request);
assert.equal(bindingRequest.method,'GET');
assert.equal(new URL(bindingRequest.url).pathname,'/api/results/history');
assert.equal(new URL(bindingRequest.url).searchParams.get('date'),'2026-12-30');
assert.equal(viaBinding.length,8);
assert.deepEqual(viaBinding.map(x=>x.result),realShape.map(x=>x.result_2d));
assert.equal(viaBinding.at(-1).result,'30');
await assert.rejects(apiRows({NIGHT_OWL_SERVICE:{fetch:()=>new Response('Not Found',{status:404})}},date,async()=>assert.fail('no silent fallback')),/404 \(service binding\)/);
await assert.rejects(apiRows({NIGHT_OWL_SERVICE:{fetch:()=>new Response('HTML')}},date),/JSON response/);


// Test the real SQL against an in-memory SQLite database. No Cloudflare or Telegram account accessed.
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
const DB={prepare(query){return {query,args:[],bind(...args){this.args=args;return this;},async run(){const res=sql.prepare(this.query).run(...this.args);return {meta:{changes:Number(res.changes)}};},async first(){return sql.prepare(this.query).get(...this.args)||null;},async all(){return {results:sql.prepare(this.query).all(...this.args)};}};},async batch(qs){return Promise.all(qs.map(q=>q.run()));}};
const env={DB,BOT_TOKEN:'test-only-token',ADMIN_USER_ID:'99'};
await ensureNightSchema(env);
sql.exec("INSERT INTO nightowl_groups(chat_id) VALUES('-1001'); INSERT INTO nightowl_settings(key,value) VALUES('channel_id','-1002')");
sql.exec("INSERT INTO nightowl_results(result_date,round_time,result) VALUES('2026-12-29','05:00 PM','91'),('2026-01-01','05:00 PM','55')");
const merged=await syncRows(env,date,fetcher);
assert.equal(merged.find(r=>r.date===date&&r.time===ROUNDS[0]).result,'00');
assert.equal(merged.find(r=>r.date==='2026-01-01').result,'55');
assert.equal(sql.prepare("SELECT result FROM nightowl_results WHERE result_date=? AND round_time=?").get(date,ROUNDS[0]).result,'00');
assert.ok(sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().every(x=>x.name.startsWith('nightowl_')));
sql.exec("DELETE FROM nightowl_groups WHERE chat_id='-1001'");
await ensureNightSchema(env);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM nightowl_groups WHERE chat_id='-1001'").get().n,0);
sql.exec("INSERT INTO nightowl_groups(chat_id) VALUES('-1001')");

let rendered=0,sent=[];
const deps={fetcher,renderer:async(_env,rows,dt,kinds)=>{rendered++;assert.equal(dt,date);assert.equal(rows.filter(r=>r.date===date).length,8);return kinds.map(k=>new Blob([k],{type:'image/png'}));},sender:async(_env,id,blobs,dt,kinds,test,count)=>{sent.push({id,kinds,test,count});assert.equal(blobs.length,kinds.length);}};
const at=new Date('2026-12-29T19:30:00Z');
assert.equal((await runNightOwlScheduled(env,new Date('2026-12-29T19:29:59Z'),deps)).status,'inactive');
assert.equal((await runNightOwlScheduled(env,at,deps)).sent,2);
assert.equal(rendered,1);assert.equal(sent.length,2);
assert.equal(sql.prepare('SELECT count(*) AS n FROM nightowl_deliveries').get().n,2);
assert.equal((await runNightOwlScheduled(env,at,deps)).status,'already-sent');
assert.equal(rendered,1);
assert.equal(await report(env,{date,target:'99',test:true,kinds:['calendar']},deps).then(x=>x.sent),1);
assert.equal(sent.at(-1).test,true);
assert.equal(sql.prepare('SELECT count(*) AS n FROM nightowl_deliveries').get().n,2);
assert.equal(sql.prepare("SELECT count(*) AS n FROM nightowl_settings WHERE key='browser_lock'").get().n,0);
sql.exec("DELETE FROM nightowl_report_claims; DELETE FROM nightowl_deliveries");
let failedSends=0;
await assert.rejects(report(env,{date}, {...deps,sender:async(_e,id)=>{if(id==='-1002'){failedSends++;const e=Error('mock Telegram failure');e.definitelyRejected=true;throw e;}}}),/1 sent/);
assert.equal(failedSends,1);
assert.equal(sql.prepare('SELECT count(*) AS n FROM nightowl_deliveries').get().n,1);
const retry=[];
assert.equal((await report(env,{date},{...deps,sender:async(_e,id)=>retry.push(id)})).sent,1);
assert.deepEqual(retry,['-1002']);
sql.exec('DELETE FROM nightowl_report_claims; DELETE FROM nightowl_deliveries');
await assert.rejects(report(env,{date},{...deps,sender:async(_e,id)=>{if(id==='-1002')throw Error('ambiguous timeout');}}),/Report send failed/);
assert.equal((await report(env,{date},{...deps,sender:async()=>assert.fail('ambiguous delivery must not auto-resend')})).status,'delivery-uncertain');

sql.exec("DELETE FROM nightowl_report_claims; DELETE FROM nightowl_deliveries; DELETE FROM nightowl_settings WHERE key LIKE 'snapshot:%'");
const partialFetch=async()=>({ok:true,json:async()=>({success:true,results:all.slice(0,4)})});
const waiting=await report(env,{date},{...deps,fetcher:partialFetch,renderer:async()=>assert.fail('scheduled incomplete report must not render')});
assert.equal(waiting.status,'waiting');assert.equal(waiting.count,4);
let captured;
const preview=await report(env,{date,target:'99',test:true,kinds:['missing']},{
 fetcher:partialFetch,renderer:async(e,rows)=>{assert.equal(rows.filter(r=>r.date===date).length,4);return [new Blob(['test'])];},
 sender:async(e,id,b,d,k,test,count)=>{captured={id,test,count};}
});
assert.equal(preview.sent,1);assert.deepEqual(captured,{id:'99',test:true,count:4});
assert.equal(sql.prepare('SELECT count(*) AS n FROM nightowl_deliveries').get().n,0);

let called;
const mockSend=async(url,opts)=>{called={url,form:opts.body};return {ok:true,json:async()=>({ok:true,result:[]})};};
await sendPhotos(env,'99',[new Blob(['x'])],date,['calendar'],true,4,mockSend);
assert.ok(called.url.endsWith('/sendPhoto'));assert.ok(called.form.get('caption').startsWith('🦉 Night Owl 2D 95Z'));
await sendPhotos(env,'99',KINDS.map(k=>new Blob([k])),date,KINDS,false,8,mockSend);
assert.ok(called.url.endsWith('/sendMediaGroup'));assert.equal(JSON.parse(called.form.get('media')).length,7);

// V31: no history or spinning live posts, one slot per destination, no duplicate capture.
sql.exec("INSERT INTO nightowl_groups(chat_id) VALUES('-1003')");
const liveDate='2026-12-29';
const liveRows=[{date:liveDate,time:ROUNDS[0],result:'27',set:'1,234.56',value:'12,345.67'}];
const liveSent=[];let captures=0,fetches=0;
const liveDeps={fetchRows:async()=>{fetches++;return liveRows;},capture:async(row)=>{captures++;assert(row.time);return new Blob(['nightowl-app-screenshot']);},sender:async(_e,id,blob,row,isChannel)=>{liveSent.push({id,row,isChannel});}};
const before=new Date('2026-12-29T09:50:00Z'); // 16:20 MMT
assert.equal((await runNightOwlLiveScheduled(env,before,liveDeps)).status,'outside-live-window');
assert.equal(fetches,0);assert.equal(captures,0);
assert.deepEqual(nightOwlLiveSlot(new Date('2026-12-29T17:30:00Z')),{date:liveDate,time:'12:00 AM'});
assert.equal(nightOwlLiveSlot(new Date('2026-12-29T18:30:00Z')),null);
const liveNow=new Date('2026-12-29T11:31:00Z'); // 18:01 MMT
assert.equal((await runNightOwlLiveScheduled(env,liveNow,liveDeps)).status,'waiting');
assert.equal(captures,0);
liveRows.push({date:liveDate,time:ROUNDS[1],result:'48',set:'1,235.00',value:'12,346.00'});
const secondLive=await runNightOwlLiveScheduled(env,liveNow,liveDeps);
assert.equal(secondLive.sent,3);assert.deepEqual(liveSent.map(x=>[x.id,x.isChannel]),[['-1001',false],['-1003',false],['-1002',true]]);
assert.equal(liveSent[0].row.result,'48');
assert.equal((await runNightOwlLiveScheduled(env,liveNow,liveDeps)).sent,0);
assert.equal(captures,1);
// Changed number within the same published round is not posted again.
liveRows[1].result='49';assert.equal((await runNightOwlLiveScheduled(env,liveNow,liveDeps)).sent,0);liveRows[1].result='48';
assert.equal(captures,1);
// A future timestamp is ignored; a pre-entered admin timestamp is permitted after slot start and screenshot confirmation.
const next=new Date('2026-12-29T12:31:00Z'); // 19:01 MMT
liveRows.push({date:liveDate,time:ROUNDS[2],result:'00',source_updated_at:'2026-12-29T12:40:00Z'});
assert.equal((await runNightOwlLiveScheduled(env,next,liveDeps)).status,'waiting');
liveRows[2].source_updated_at='2026-12-29T12:20:00Z';
const attempted=[];
await assert.rejects(runNightOwlLiveScheduled(env,next,{...liveDeps,sender:async(_e,id)=>{attempted.push(id);if(id==='-1001'){const e=Error('Telegram rejected');e.definitelyRejected=true;throw e;}if(id==='-1003')throw Error('ambiguous network timeout');}}),/live auto-post failed/);
assert.equal(attempted.length,3);
const retried=[];
assert.equal((await runNightOwlLiveScheduled(env,next,{...liveDeps,sender:async(_e,id)=>retried.push(id)})).sent,1);
assert.deepEqual(retried,['-1001']);
assert.equal((await runNightOwlLiveScheduled(env,next,liveDeps)).sent,0);
// First deployment during an active slot suppresses already-present results.
sql.exec("DELETE FROM nightowl_settings WHERE key='live_initialized_v31'");
assert.equal((await runNightOwlLiveScheduled(env,next,liveDeps)).status,'initialized');
// Persist rate-limit cooldown across cron invocations; no browser churn or claims.
const fourth=new Date('2026-12-29T13:31:00Z'); // 20:01 MMT
liveRows.push({date:liveDate,time:ROUNDS[3],result:'67',source_updated_at:'2026-12-29T13:28:00Z'});
let rateAttempts=0;
const rateDeps={...liveDeps,capture:async()=>{rateAttempts++;throw Error('Unable to create new browser: code: 429: message: Rate limit exceeded');}};
assert.equal((await runNightOwlLiveScheduled(env,fourth,rateDeps)).status,'browser-rate-limit');
assert.equal((await runNightOwlLiveScheduled(env,new Date(+fourth+60000),rateDeps)).status,'browser-cooldown');
assert.equal(rateAttempts,1);
assert.equal((await runNightOwlLiveScheduled(env,new Date(+fourth+120000),rateDeps)).status,'browser-rate-limit');
assert.equal(rateAttempts,2);
assert.equal((await runNightOwlLiveScheduled(env,new Date(+fourth+180000),rateDeps)).status,'browser-cooldown');
assert.equal(rateAttempts,2);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM nightowl_live_claims WHERE round_time=?").get(ROUNDS[3]).n,0);
const resumed=new Date(+fourth+360000);
let fourthCaptures=0, fourthPhotos=[];
await assert.rejects(runNightOwlLiveScheduled(env,resumed,{...liveDeps,capture:async()=>{fourthCaptures++;return new Blob(['one-shot']);},sender:async(_e,id,photo)=>{
 fourthPhotos.push(photo);
 if(id==='-1001'){const e=Error('Telegram rejected');e.definitelyRejected=true;throw e;}
 return {result:{photo:[{file_id:'small'},{file_id:'large-photo-id'}]}};
}}),/live auto-post failed/);
assert.equal(fourthCaptures,1);
assert.equal(fourthPhotos[2],'large-photo-id');
const recovered=[];
assert.equal((await runNightOwlLiveScheduled(env,new Date(+resumed+60000),{...liveDeps,capture:async()=>{throw Error('must reuse screenshot');},sender:async(_e,id,photo)=>recovered.push({id,photo})})).sent,1);
assert.deepEqual(recovered,[{id:'-1001',photo:'large-photo-id'}]);
// Check limits before acquiring, and don't launch when no acquisitions are available.
let launches=0;
await assert.rejects(launchNightOwlBrowser({}, {limits:async()=>({allowedBrowserAcquisitions:0,timeUntilNextAllowedBrowserAcquisition:30000}),launch:async()=>{launches++;}}),/429/);
assert.equal(launches,0);
await assert.rejects(launchNightOwlBrowser({}, {limits:async()=>({allowedBrowserAcquisitions:1,maxConcurrentSessions:1,activeSessions:[{id:'busy'}]}),launch:async()=>{launches++;}}),/429/);
assert.equal(launches,0);
assert.equal(await launchNightOwlBrowser({}, {limits:async()=>({allowedBrowserAcquisitions:1,maxConcurrentSessions:3,activeSessions:[]}),launch:async()=>{launches++;return 'browser';}}),'browser');
assert.equal(launches,1);
// DOM verification failure cannot send a result even when admin pre-entered it.
const fifth=new Date('2026-12-29T14:31:00Z');
liveRows.push({date:liveDate,time:ROUNDS[4],result:'91',source_updated_at:'2026-12-29T14:28:00Z'});
let falseSend=0;
assert.equal((await runNightOwlLiveScheduled(env,fifth,{...liveDeps,capture:async()=>{throw Error('result not published');},sender:async()=>{falseSend++;}})).status,'screenshot-retry');
assert.equal(falseSend,0);
assert.equal((await runNightOwlLiveScheduled(env,new Date(+fifth+60000),{...liveDeps,capture:async()=>{throw Error('must wait');}})).status,'browser-cooldown');
assert.equal((await runNightOwlLiveScheduled(env,new Date(+fifth+120000),liveDeps)).sent,3);
// Daily usage exhaustion is deferred to next UTC day instead of constant retries.
const sixth=new Date('2026-12-29T15:31:00Z');
liveRows.push({date:liveDate,time:ROUNDS[5],result:'23'});
const dailyLimit=await runNightOwlLiveScheduled(env,sixth,{...liveDeps,capture:async()=>{throw Error('429: Browser time limit exceeded for today');}});
assert.equal(dailyLimit.retryAt,'2026-12-30T00:00:00.000Z');
assert.equal((await runNightOwlLiveScheduled(env,new Date(+sixth+60000),liveDeps)).status,'browser-cooldown');
// Browserless fallback is restricted to explicit official publication in the active slot.
const fallbackDate='2026-12-30',fallbackNow=new Date('2026-12-30T10:32:00Z');
const officialRow={date:fallbackDate,time:ROUNDS[0],result:'05',published_at:'2026-12-30T10:30:09Z',set:'11769.60',value:'49675.31'};
assert.ok(fallbackPublication(officialRow,fallbackNow));
assert.equal(fallbackPublication({...officialRow,published_at:null,source_updated_at:'2026-12-30T10:31:00Z'},fallbackNow),null);
assert.equal(fallbackPublication({...officialRow,published_at:'2026-12-30T10:28:00Z'},fallbackNow),null);
const futureRow={...officialRow,time:ROUNDS[1],result:'88',published_at:'2026-12-30T10:30:05Z'};
let fallbackRenders=0,fallbackSends=0;
const fallbackDeps={fetchRows:async()=>[officialRow,futureRow],capture:async()=>{throw Error('429: Rate limit exceeded');},fallbackRenderer:async(rows,row,stamp)=>{
 fallbackRenders++;assert.deepEqual(rows,[officialRow]);assert.equal(row.result,'05');assert.equal(stamp.toISOString(),'2026-12-30T10:30:09.000Z');
 return new Blob(['fallback-image'],{type:'image/png'});
},sender:async(_e,_id,blob)=>{assert.equal(await blob.text(),'fallback-image');fallbackSends++;}};
assert.equal((await runNightOwlLiveScheduled(env,fallbackNow,fallbackDeps)).status,'checked-fallback');
assert.equal(fallbackRenders,1);assert.equal(fallbackSends,3);
assert.equal((await runNightOwlLiveScheduled(env,new Date(+fallbackNow+60000),fallbackDeps)).status,'already-sent');
assert.equal(fallbackRenders,1);
const png=Buffer.from(await (await renderNightOwlFallback([officialRow],officialRow,new Date(officialRow.published_at))).arrayBuffer());
assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
let idat=[],width,height;
for(let off=8;off<png.length;){const len=png.readUInt32BE(off),name=png.toString('ascii',off+4,off+8),data=png.subarray(off+8,off+8+len);if(name==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);}if(name==='IDAT')idat.push(data);off+=len+12;}
assert.equal(width,691);assert.equal(height,1465);assert.equal(inflateSync(Buffer.concat(idat)).length,(width+1)*height);
// Mock screenshot validates targeted crop and published DOM check.
let viewport,cropped=0,closed=0;
const page={addStyleTag:async()=>{},setViewport:async(v)=>{viewport=v},goto:async()=>({ok:()=>true}),waitForFunction:async(_fn,_opts,index,result)=>{assert.equal(index,1);assert.equal(result,'48')},evaluate:async(_fn,...args)=>args.length?true:undefined,$:async(selector)=>{assert.equal(selector,'main');return {screenshot:async(opts)=>{assert.equal(opts.type,'png');cropped++;return new Uint8Array([1,2,3])}}}};
const launcher={launch:async()=>({newPage:async()=>page,close:async()=>{closed++}})};
assert.equal((await captureNightOwlScreenshot({BROWSER:{}},liveRows[1],launcher)).size,3);
assert.equal(viewport.width,500);assert.equal(viewport.deviceScaleFactor,2);assert.equal(cropped,1);assert.equal(closed,1);
page.waitForFunction=async()=>{throw Error('result not published')};
await assert.rejects(captureNightOwlScreenshot({BROWSER:{}},liveRows[1],launcher),/not published/);
assert.equal(cropped,1);assert.equal(closed,2);
// Exact destination-specific plain captions, premium entities and safe fallback.
const example={date:'2027-01-01',time:'06:00 PM',result:'67'};
const channelExpected='🚨 Night Owl 2D Live RESULT 🎆\n\n🗓 1-1-2027 ✅\n\n　　🌜 Night Owl 2D 95z 🌛\n\n6:00 PM ထွက်ဂဏန်း 👇👇\n\n👉 67 ထွက်ပါတယ်ရှင့်..\n\n💌 ဆက်သွယ်မေးမြန်းရန် 👇👇\n\n　　👤 @NightOwl2D2027\n\n　　👤 @Night2D2027\n\n📢 ချန်နယ် ဂျိုင်းရန် 👇\n\n📎 https://t.me/Nightowl2d24\n\n　　🌜 ညဇီးကွက် 2D Official Live';
const groupExpected='🚨 ညဇီးကွက် 2D Live RESULT 🎆\n\n🗓 1-1-2027 ✅✅\n\n6:00 PM ထွက်ဂဏန်း ⤵️⤵️\n\n➡️ 6️⃣7️⃣ ထွက်ပါတယ်ရှင့်..\n\n🌜 ညဇီးကွက် 2D 🟢 Official Live 🟢';
assert.equal(nightOwlResultCaption(example,true),channelExpected);
assert.equal(nightOwlResultCaption(example,false),groupExpected);
const digits=['0️⃣','1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣'];
const seenSets=new Set();let previous=null;
for(let day=0;day<40;day++){
 for(const time of ROUNDS){
  const row={...example,date:shift(example.date,day),time};
  const set=nightOwlEmojiSet(row);
  assert.notEqual(set,previous);previous=set;seenSets.add(set);
  assert.equal(nightOwlEmojiSet(row),set);
  const premium=nightOwlCaptionPayload(row,false,true);
  const custom=premium.entities.filter(e=>e.type==='custom_emoji');
  assert.ok(custom.some(e=>e.custom_emoji_id===(time.endsWith('AM')?'6055363988496060767':'6057647644082179942')));
  for(const e of custom){
   assert.match(e.custom_emoji_id,/^\d{19}$/);
   assert.ok(e.offset>=0&&e.offset+e.length<=premium.caption.length);
   assert.ok(premium.caption.slice(e.offset,e.offset+e.length).length===e.length);
  }
 }
}
assert.equal(seenSets.size,6);
for(let n=0;n<100;n++){
 const result=String(n).padStart(2,'0');
 const emoji=[...result].map(d=>digits[Number(d)]).join('');
 assert.ok(nightOwlResultCaption({...example,result},false).includes(emoji+' ထွက်ပါတယ်ရှင့်..'));
}
const premium=nightOwlCaptionPayload(example,true,true);
assert.equal(premium.caption.split('\n\n').length,11);
assert.equal(channelExpected.split('\n\n').length,11);
assert.ok(premium.caption.includes('@NightOwl2D2027')&&premium.caption.includes('@Night2D2027'));
assert.ok(premium.entities.some(e=>e.type==='bold'&&premium.caption.slice(e.offset,e.offset+e.length)==='ဆက်သွယ်မေးမြန်းရန်'));
const titleIds=premium.entities.filter(e=>e.type==='custom_emoji');
assert.equal(titleIds.length,33);
assert.equal(new Set(titleIds.map(e=>e.custom_emoji_id)).size,33);
assert.deepEqual(premium.caption.split('\n\n').filter(line=>line.includes('❗️')).map(line=>line.match(/❗️/gu).length),[10,7,7,9]);
assert.deepEqual([titleIds[0],titleIds[9],titleIds[10],titleIds[16],titleIds[17],titleIds[23],titleIds[24],titleIds[32]].map(e=>e.custom_emoji_id),['6181606245695235146','6181275683537299161','6181710085119550775','6179159604690167119','6178947020988883109','6181406108809175540','6181249845014045480','6181201591056474139']);
for(const e of titleIds)assert.equal(premium.caption.slice(e.offset,e.offset+e.length),'❗️');
assert.equal(premium.entities.filter(e=>e.type==='mention').length,2);
assert.equal(premium.entities.filter(e=>e.type==='url').length,1);
for(const time of ROUNDS)for(const result of ['00','09','40','99']){
 const p=nightOwlCaptionPayload({...example,time,result},true,true);
 assert.ok(p.caption.includes(time.replace(/^0/,'')+' ထွက်ဂဏန်း'));
 assert.ok(p.caption.includes(result+' ထွက်ပါတယ်ရှင့်..'));
 assert.ok(p.caption.length<=1024);
}

let calls=[];
const photoMock=async(url,opts)=>{calls.push({url,form:opts.body});return {ok:true,json:async()=>({ok:true})};};
await sendNightOwlLivePhoto(env,'-1002',new Blob(['png']),example,true,photoMock);
assert.equal(calls.length,1);
assert.equal(calls[0].form.get('caption'),premium.caption);
assert.deepEqual(JSON.parse(calls[0].form.get('caption_entities')),premium.entities);
assert.equal(await calls[0].form.get('photo').text(),'png');
calls=[];
await sendNightOwlLivePhoto(env,'-1001',new Blob(['png']),example,false,photoMock);
assert.equal(calls.length,1);
assert.equal(calls[0].form.get('caption'),nightOwlCaptionPayload(example,false,true).caption);
assert.ok(!calls[0].form.get('caption').includes('@NightOwl2D2027'));
calls=[];
await sendNightOwlLivePhoto(env,'-1002',new Blob(['png']),example,true,async(url,opts)=>{
 calls.push({url,form:opts.body});
 return calls.length===1?{ok:false,status:400,json:async()=>({ok:false,error_code:400,description:'custom emoji not allowed'})}:{ok:true,json:async()=>({ok:true})};
});
assert.equal(calls.length,2);
assert.equal(calls[1].form.get('caption'),channelExpected);
assert.ok(JSON.parse(calls[1].form.get('caption_entities')).every(e=>e.type!=='custom_emoji'));
assert.equal(await calls[1].form.get('photo').text(),'png');
calls=[];
await sendNightOwlLivePhoto(env,'-1002',new Blob(['png']),example,true,async(url,opts)=>{
 calls.push({url,body:opts.body});
 return {ok:true,json:async()=>({ok:true,result:{message_id:99,caption_entities:[]}})};
});
assert.equal(calls.length,2);
assert.ok(calls[1].url.endsWith('/editMessageCaption'));
assert.equal(JSON.parse(calls[1].body).caption,channelExpected);
assert.equal(JSON.parse(calls[1].body).message_id,99);
calls=[];
await sendNightOwlLivePhoto(env,'-1002','cached-telegram-photo-id',example,true,photoMock);
assert.equal(calls[0].form.get('photo'),'cached-telegram-photo-id');
let attempts=0;
await assert.rejects(sendNightOwlLivePhoto(env,'-1002',new Blob(['png']),example,true,async()=>{attempts++;throw Error('timeout');}),/connection failed/);
assert.equal(attempts,1);

sql.close();
console.log('Night Owl tests passed: 7 layouts, dates & midnight, API authority, D1 isolation, schedule, retries, idempotency, preview and Telegram payloads');

assert.ok(albumCaption('2026-12-30',KINDS,false,8,new Date('2026-12-30T19:30:00Z')).includes('31.12.2026'));
// The header always uses the publication date in Myanmar, even in private tests.
for (const preview of [true,false]) {
 const caption=albumCaption('2027-01-01',KINDS,preview,8,new Date('2027-01-02T02:55:00Z'));
 assert.deepEqual(caption.split('\n').slice(1,3),['📅 02.01.2027','Report date: 01.01.2027']);
 assert.equal(caption.includes('Test only'),preview);
}
assert.deepEqual(albumCaption('2026-12-31',KINDS,true,8,new Date('2026-12-31T17:30:00Z')).split('\n').slice(1,3),['📅 01.01.2027','Report date: 31.12.2026']);
