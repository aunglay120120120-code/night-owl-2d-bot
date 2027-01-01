import { IMAGES } from './nightowl-images.js';
import { myanmarFont, streaks } from './missing-stats.js';

export const ROUNDS = ['05:00 PM','06:00 PM','07:00 PM','08:00 PM','09:00 PM','10:00 PM','11:00 PM','12:00 AM'];
export const KINDS = ['calendar','eight_times','pair_5_6','pair_7_8','pair_9_10','pair_11_12','missing'];
export const LABELS = ['Calendar','8 TIMES','5PM / 6PM','7PM / 8PM','9PM / 10PM','11PM / 12AM','ပျောက်ကဒ်'];
export const SIZES = Object.freeze(Object.fromEntries(KINDS.map(kind=>[kind,kind==='calendar'?[1215,1191]:kind==='missing'?[864,1536]:[1152,1536]])));
export const shift = (d,n) => { const x=new Date(d+'T00:00:00Z'); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10); };
export const validDate = d => typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d+'T00:00:00Z')) && new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
export const valid2d = v => {const s=String(v??'').trim();return /^\d{2}$/.test(s)?s:null;};
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const displayDate=d=>d.split('-').reverse().join('-');
const numCenter = (a,b)=>(a+b)/2;
const centers = xs=>xs.slice(0,-1).map((x,i)=>numCenter(x,xs[i+1]));

// Pixel coordinates measured directly on the supplied, unaltered WebP artwork.
const CAL_X = [[24,156,208,260,311,362,414,465,517,568],[641,773,824,875,926,977,1029,1080,1132,1183]].map(centers);
const CAL_BOUNDS = [265,314,362,410,458,506,553,600,648,694,739,785,828,873,917,961,1005,1049,1091,1135,1177,1219,1262,1305,1350];
const CAL_Y = centers(CAL_BOUNDS);
const CAL_TOP=265, CAL_BOTTOM=1005, ART_BOTTOM=1350, ART_HEIGHT=1536;
const CAL_ROWS=15;
const calScale=()=>(CAL_BOTTOM-CAL_TOP)/(CAL_BOUNDS[CAL_ROWS]-CAL_TOP);
const calY=i=>CAL_TOP+(CAL_Y[i]-CAL_TOP)*calScale();

// Crop and rejoin the original template. Both halves have exactly 15 rows.
// Short months leave the unused date/results cells blank. The middle
// branding uses its own compressed slice so the footer and title survive.
export function calendarArtworkSvg(date) {
  if(!validDate(date))throw new Error('Invalid report date');
  const [w,h]=SIZES.calendar;
  const clip=(id,x,y,width,height)=>`<clipPath id="${id}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath>`;
  const piece=(id,transform='')=>`<g clip-path="url(#${id})"><use xlink:href="#calendar-art" ${transform?'transform="'+transform+'"':''}/></g>`;
  const stretch=(top,scale)=>`translate(0 ${top}) scale(1 ${scale}) translate(0 ${-top})`;
  return `<svg class="template" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
    <defs><image id="calendar-art" width="${w}" height="${ART_HEIGHT}" xlink:href="data:image/webp;base64,${IMAGES.calendar}"/>
      ${clip('cal-top',0,0,w,CAL_TOP)}
      ${clip('cal-left',0,CAL_TOP,585,CAL_BOTTOM-CAL_TOP)}
      ${clip('cal-right',630,CAL_TOP,w-630,CAL_BOTTOM-CAL_TOP)}
      ${clip('cal-spine',585,210,45,CAL_BOTTOM-210)}
      ${clip('cal-footer',0,CAL_BOTTOM,w,ART_HEIGHT-ART_BOTTOM)}
    </defs>
    ${piece('cal-top')}${piece('cal-left',stretch(CAL_TOP,calScale()))}
    ${piece('cal-right',stretch(CAL_TOP,calScale()))}
    ${piece('cal-spine',stretch(210,(CAL_BOTTOM-210)/(1250-210)))}
    ${piece('cal-footer',`translate(0 ${CAL_BOTTOM-ART_BOTTOM})`)}
  </svg>`;
}
const PAIR_X = centers([143,232,320,408,496]);
const PAIR_Y = [[176,253,330,406,484],[506,583,660,736,813],[835,912,988,1066,1143],[1165,1241,1319,1396,1473]].flatMap(centers);
const EIGHT_Y = centers([176,253,330,406,483,562,641,720,799,879,959,1038,1117,1195,1276,1357,1436]);
const PAIR_START = {pair_5_6:0,pair_7_8:2,pair_9_10:4,pair_11_12:6};
function monthDays(month) {
  const last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate();
  return Array.from({length:last},(_,i)=>month+'-'+String(i+1).padStart(2,'0'));
}
export function calendarDates(date) {
  const month=date.slice(0,7); const curr=monthDays(month);
  if(+date.slice(8)<16) {
    const previous=monthDays(shift(month+'-01',-1).slice(0,7));
    return [previous.slice(previous.length===31?16:15),curr.slice(0,15)];
  }
  // 31-day months show days 2–16 on the left and 17–31 on the right.
  // Day 1 is still present in the first-half report and remains in history.
  return curr.length===31?[curr.slice(1,16),curr.slice(16)]:[curr.slice(0,15),curr.slice(15)];
}
function resultMap(rows,date) {
  return new Map(rows.filter(r=>r.date<=date&&validDate(r.date)&&ROUNDS.includes(r.time)&&valid2d(r.result)).map(r=>[r.date+' '+r.time,r.result]));
}
function cell(x,y,value,size,fill='#171717',cls='',data={}) {
  if(value===''||value==null) return '';
  const extra=Object.entries(data).map(([k,v])=>` data-${k}="${esc(v)}"`).join('');
  return `<text class="${cls}" x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-weight="700" font-size="${size}" fill="${fill}"${extra}>${esc(value)}</text>`;
}
function pickDates(last,n) { return Array.from({length:n},(_,i)=>shift(last,i-n+1)); }
function digits(ns,xs,y,data) {return ns.flatMap(n=>n?[n[0],n[1]]:['','']).map((n,i)=>cell(xs[i],y,n,53,'#171717','digit',data)).join('');}
export function overlaySvg(kind,rows,date) {
  if(!KINDS.includes(kind)||kind==='missing') throw new Error('Invalid SVG report: '+kind);
  if(!validDate(date))throw new Error('Invalid report date');
  const [w,h]=SIZES[kind]; const map=resultMap(rows,date);
  const result=(d,t)=>map.get(d+' '+t)||'';
  let out=`<svg class="overlay" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`;
  if(kind==='calendar'){
    for(const [side,ds] of calendarDates(date).entries()) for(const [i,d] of ds.entries()){
      const [dateX,...roundX]=CAL_X[side],y=calY(i);
      out+=cell(dateX,y,displayDate(d),20,'#24110d','calendar-date',{date:d,side});
      ROUNDS.forEach((t,j)=>{out+=cell(roundX[j],y,result(d,t),31,'#fff1bd','calendar-result',{date:d,time:t,side});});
    }
  } else if(kind==='eight_times'){
    const end=ROUNDS.some(t=>result(date,t))?date:shift(date,-1);
    pickDates(end,4).forEach((d,i)=>{for(let j=0;j<4;j++){
      const slots=ROUNDS.slice(j*2,j*2+2);
      out+=digits(slots.map(t=>result(d,t)),PAIR_X,EIGHT_Y[i*4+j],{date:d,roundpair:j});
    }});
  } else {
    const offset=PAIR_START[kind], slots=ROUNDS.slice(offset,offset+2);
    const end=slots.some(t=>result(date,t))?date:shift(date,-1);
    pickDates(end,14).forEach((d,i)=>{out+=digits(slots.map(t=>result(d,t)),PAIR_X,PAIR_Y[i],{date:d,row:i});});
    // Two blank rows are intentionally retained, as in the original bot's pair reports.
    // Supplied 11/12 template says 12 PM; the actual published round is midnight.
    if(kind==='pair_11_12'){
      out+='<rect x="324" y="104" width="169" height="49" fill="#d00012"/>'+cell(408,129,'12 AM',34,'#fff','midnight-label');
    }
  }
  return out+'</svg>';
}

export function missingStats(rows,date) {
  return streaks(rows.filter(r=>validDate(r.date)&&valid2d(r.result)).map(r=>({result_date:r.date,round_time:r.time,result:r.result})),date,ROUNDS);
}
export function groupMissing(items,prefix='') {
  const by=new Map();
  for(const [label,value] of items){
    if(value===0)continue;
    const name=prefix&&label.startsWith(prefix+' ')?label.slice(prefix.length+1):label;
    if(!by.has(value))by.set(value,[]);
    by.get(value).push(name);
  }
  const rank=v=>v==='—'?-1:Number(String(v).replace('≥',''))||0;
  return [...by.entries()].sort((a,b)=>rank(b[0])-rank(a[0])).map(([value,names])=>({value,names}));
}
const myDigits = s=>String(s).replace(/[0-9]/g,n=>'၀၁၂၃၄၅၆၇၈၉'[+n]);
function centeredMissingText(y,label,size,cls='',fill='#fff'){
  // Keep long grouped rows inside the portrait margins. Ignore Burmese
  // combining marks when estimating the width, and size conservatively.
  const len=[...label.replace(/\p{Mark}/gu,'')].length;
  size=Math.min(size,736/Math.max(1,len*.74));
  return `<text class="${cls}" x="432" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="Myanmar, Noto Sans Myanmar, Arial, sans-serif" font-size="${size.toFixed(1)}" font-weight="700" fill="${fill}" stroke="#07101b" stroke-width="${(size*.13).toFixed(1)}" paint-order="stroke fill" stroke-linejoin="round">${esc(label)}</text>`;
}
function missingLines(groups,suffix,cap){
  if(!groups.length)return ['မရှိ'];
  const out=[];
  for(const {names,value} of groups){
    for(let i=0;i<names.length;i+=cap){
      const name=myDigits(names.slice(i,i+cap).join('/'))+suffix;
      const duration=value==='—'?'မသိရသေး':myDigits(value)+'ရက်မြောက်';
      out.push(name+' '+duration);
    }
  }
  return out;
}
export function missingSections(rows,date){
  const stats=missingStats(rows,date);
  return [
    {heading:'ပျောက်ပတ်သီး',lines:missingLines(groupMissing(stats.slice(0,10),'ပျောက်သီး'),'ပတ်သီး',5)},
    {heading:'ပျောက်ဘရိတ်',lines:missingLines(groupMissing(stats.slice(10,20),'ပျောက်ဘရိတ်'),'ဘရိတ်',5)},
    {heading:'အခြား',lines:missingLines(groupMissing(stats.slice(20)),'',2)},
  ];
}
export function missingSvg(rows,date){
  if(!validDate(date))throw new Error('Invalid report date');
  const sections=missingSections(rows,date);
  const valid=rows.filter(r=>r.date<=date&&validDate(r.date)&&ROUNDS.includes(r.time)&&valid2d(r.result));
  const first=valid.reduce((a,r)=>r.date<a?r.date:a,date);
  const n=sections.reduce((a,s)=>a+s.lines.length+1,0);
  // Start directly below the title, even when only a few streaks exist.
  // Distribute the three groups over the entire portrait without adding
  // artificial rows, and progressively tighten spacing on dense reports.
  const top=290, bottom=1380;
  const gap=n<=8?88:n<=12?46:18;
  const pitch=(bottom-top-2*gap)/n;
  const size=Math.min(57,pitch*.62);
  let y=top+pitch/2;
  let out='<svg class="overlay" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 864 1536" width="864" height="1536">';
  // Full-size owner-supplied photo with a contrast veil, not a replacement
  // illustration. Delicate gold border echoes the sample's gold frame.
  out+='<defs><linearGradient id="owl-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#041226" stop-opacity=".44"/><stop offset=".25" stop-color="#041226" stop-opacity=".16"/><stop offset=".48" stop-color="#041226" stop-opacity=".36"/><stop offset="1" stop-color="#041226" stop-opacity=".58"/></linearGradient></defs><rect width="864" height="1536" fill="url(#owl-shade)"/><rect x="14" y="14" width="836" height="1508" rx="8" fill="none" stroke="#ad7e34" stroke-width="3"/><rect x="21" y="21" width="822" height="1494" rx="5" fill="none" stroke="#f1cc76" stroke-width="1.5"/>';
  out+=centeredMissingText(108,shift(date,1).split('-').reverse().join('*'),53,'missing-date');
  out+=centeredMissingText(213,'ညဇီးကွက် ပျောက်ကဒ်',60,'missing-title','#fff');
  for(const section of sections){
    out+=centeredMissingText(y,section.heading,size*1.08,'missing-heading');
    y+=pitch;
    for(const line of section.lines){
      out+=centeredMissingText(y,line,size,'missing-line');
      y+=pitch;
    }
    y+=gap;
  }
  out+=centeredMissingText(1444,valid.length?'မှတ်တမ်း '+displayDate(first)+' မှ '+displayDate(date)+' အထိ':'ရရှိသော မှတ်တမ်း မရှိသေးပါ',25,'missing-history','#f8e9c5');
  if(sections.some(s=>s.lines.some(line=>line.includes('≥'))))
    out+=centeredMissingText(1481,'≥ = အနည်းဆုံး သိရှိရက်',23,'missing-legend','#f8e9c5');
  return out+'</svg>';
}
export function reportHtml(kind,rows,date) {
  if(!KINDS.includes(kind)||!validDate(date))throw new Error('Invalid report type or date');
  const [w,h]=SIZES[kind];
  const art=IMAGES[kind];
  return `<!doctype html><html lang="my"><head><meta charset="utf-8"><style>
  @font-face{font-family:Myanmar;src:url('${myanmarFont}') format('truetype');font-display:block}
  *{box-sizing:border-box;margin:0;padding:0}html,body{width:${w}px;height:${h}px;overflow:hidden;background:#fff}
  .template,.overlay{position:absolute;inset:0;width:${w}px;height:${h}px}
  .missing-background{object-fit:cover;object-position:center}
  </style></head><body>${kind==='calendar'?calendarArtworkSvg(date):'<img class="template'+(kind==='missing'?' missing-background':'')+'" alt="" src="data:image/webp;base64,'+art+'">'}${kind==='missing'?missingSvg(rows,date):overlaySvg(kind,rows,date)}</body></html>`;
}
