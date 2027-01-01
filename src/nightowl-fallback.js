import {WIDTH,HEIGHT,PNG_BASE,BLOCKS,ADLER_A,ADLER_B,GLYPHS,LOOKUP,CHARS,ADVANCES,MAIN_GLYPHS} from './nightowl-fallback-assets.js';
import {Buffer} from 'node:buffer';
const decode=s=>Buffer.from(s,'base64');
const glyphWidth=48,glyphHeight=68,STRIDE=WIDTH+1,RAW_LENGTH=STRIDE*HEIGHT;
const CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const clean=v=>/^[0-9][0-9,.\-]{0,15}$/.test(String(v??''))?String(v):'--';
const digit=v=>/^\d{2}$/.test(String(v??''))?String(v):'--';
const glyphs=decode(GLYPHS),lookup=decode(LOOKUP),main=decode(MAIN_GLYPHS);
function painter(png){
 let a=ADLER_A,b=ADLER_B;const touched=new Uint8Array(BLOCKS.length);
 function draw(value,cx,cy,fontSize,maxWidth,color=0,italic=false){
  const runs=Array.isArray(value)?value:[{text:String(value),color}],font=italic?1:0;
  const letters=runs.flatMap(run=>[...run.text].map(c=>({index:CHARS.indexOf(c),color:run.color}))).filter(c=>c.index>=0);
  const chars=CHARS.length,advance=letters.reduce((n,c)=>n+ADVANCES[font*chars+c.index],0);
  const scale=Math.min(fontSize/48,maxWidth/(advance||1)),cw=Math.round(glyphWidth*scale),ch=Math.round(glyphHeight*scale),top=Math.round(cy-ch/2);
  let pos=cx-advance*scale/2;
  for(const c of letters){
   const index=c.index,step=ADVANCES[font*chars+index]*scale,lut=(c.color??color)*2048;
   const start=Math.round(pos+step/2-cw/2),end=start+cw;pos+=step;
   if(CHARS[index]===' ')continue;
   for(let y=0;y<ch;y++){
    const py=top+y;if(py<0||py>=HEIGHT)continue;
    const gy=Math.min(glyphHeight-1,Math.floor(y*glyphHeight/ch)),glyphRow=((font*chars+index)*glyphHeight+gy)*glyphWidth;
    const blockIndex=py>>4,base=BLOCKS[blockIndex].start+(py&15)*STRIDE+1,rawRow=py*STRIDE+1;
    for(let x=start;x<end;x++){
     if(x<0||x>=WIDTH)continue;
     const gx=Math.min(glyphWidth-1,Math.floor((x-start)*glyphWidth/cw)),alpha=glyphs[glyphRow+gx];
     if(alpha<24)continue;
     const level=Math.min(7,Math.round(alpha*7/255)),at=base+x,old=png[at],next=lookup[lut+old*8+level],delta=next-old;
     if(!delta)continue;
     png[at]=next;a+=delta;b+=delta*(RAW_LENGTH-rawRow-x);touched[blockIndex]=1;
    }
   }
  }
 }
 function drawMain(value,cx,cy){
  const result=digit(value);if(result==='--'){draw(result,cx,cy,129,180);return;}
  const mw=100,mh=158,advance=72;
  // Full-size antialiased Arial-compatible glyphs; no upscaled bitmap text.
  for(let i=0;i<2;i++){
   const digitIndex=Number(result[i]),start=Math.round(cx+(i-.5)*advance-mw/2);
   for(const [blur,color,dy] of [[1,2,0],[0,3,3],[0,0,0]]){
    const top=Math.round(cy+dy-mh/2),offset=(digitIndex*2+blur)*mw*mh,lut=color*2048;
    for(let y=0;y<mh;y++){
     const py=top+y;if(py<0||py>=HEIGHT)continue;
     const blockIndex=py>>4,base=BLOCKS[blockIndex].start+(py&15)*STRIDE+1,rawRow=py*STRIDE+1;
     for(let x=0;x<mw;x++){
      const px=start+x;if(px<0||px>=WIDTH)continue;
      const alpha=main[offset+y*mw+x];if(alpha<24)continue;
      const level=Math.min(7,Math.round(alpha*7/255)),at=base+px,old=png[at],next=lookup[lut+old*8+level],delta=next-old;
      if(!delta)continue;
      png[at]=next;a+=delta;b+=delta*(RAW_LENGTH-rawRow-px);touched[blockIndex]=1;
     }
    }
   }
  }
 }
 function finish(){
  const last=BLOCKS.at(-1),adler=(((b%65521+65521)%65521)<<16|((a%65521+65521)%65521))>>>0;
  png.writeUInt32BE(adler,last.pos+8+last.len-4);touched[touched.length-1]=1;
  for(let i=0;i<touched.length;i++)if(touched[i]){
   const {pos,len}=BLOCKS[i];let crc=0xffffffff;
   for(let at=pos+4;at<pos+8+len;at++)crc=CRC_TABLE[(crc^png[at])&255]^(crc>>>8);
   png.writeUInt32BE((crc^0xffffffff)>>>0,pos+8+len);
  }
  return new Blob([png],{type:'image/png'});
 }
 return {draw,drawMain,finish};
}
export async function renderNightOwlFallback(rows,row,publicationDate){
 // No runtime image decoding, browser launch, font loading or compression.
 const p=painter(decode(PNG_BASE));
 const local=new Date(+publicationDate+23400000),pad=n=>String(n).padStart(2,'0'),h=local.getUTCHours();
 const stamp=pad(local.getUTCDate())+'/'+pad(local.getUTCMonth()+1)+'/'+local.getUTCFullYear()+' | '+pad(h%12||12)+':'+pad(local.getUTCMinutes())+':'+pad(local.getUTCSeconds())+' '+(h>=12?'PM':'AM');
 p.drawMain(row.result,346,392);
 p.draw('Updated : '+stamp,365,558,22,385,0,true);
 const rounds=['05:00 PM','06:00 PM','07:00 PM','08:00 PM','09:00 PM','10:00 PM','11:00 PM','12:00 AM'];
 for(const [i,time] of rounds.entries()){
  const col=i%2,line=Math.floor(i/2),center=col?512:181,r=rows.find(v=>v.time===time&&v.date===row.date);
  p.draw(digit(r?.result),center,680+157*line,56,150,1);
  p.draw([{text:'SET: ',color:1},{text:clean(r?.set),color:0},{text:'   |   ',color:0},{text:'VALUE:',color:1},{text:clean(r?.value),color:0}],center,736+157*line,16,276,0,true);
 }
 return p.finish();
}
