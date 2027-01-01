import {WIDTH,HEIGHT,PNG_BASE,BLOCKS,ADLER_A,ADLER_B,GLYPHS,LOOKUP,CHARS} from './nightowl-fallback-assets.js';
import {Buffer} from 'node:buffer';
const decode=s=>Buffer.from(s,'base64');
const glyphWidth=36,glyphHeight=58,STRIDE=WIDTH+1,RAW_LENGTH=STRIDE*HEIGHT;
const CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const clean=v=>/^[0-9][0-9,.\-]{0,15}$/.test(String(v??''))?String(v):'--';
const digit=v=>/^\d{2}$/.test(String(v??''))?String(v):'--';
const glyphs=decode(GLYPHS),lookup=decode(LOOKUP);
function painter(png){
 let a=ADLER_A,b=ADLER_B;const touched=new Uint8Array(BLOCKS.length);
 function draw(value,cx,cy,targetHeight,maxWidth,white=false){
  const text=String(value).toUpperCase(),scale=Math.min(targetHeight/glyphHeight,maxWidth/(text.length*glyphWidth||1));
  const cw=glyphWidth*scale,ch=Math.max(1,Math.round(glyphHeight*scale)),left=Math.round(cx-text.length*cw/2),top=Math.round(cy-ch/2),lut=white?2048:0;
  for(let i=0;i<text.length;i++){
   const index=CHARS.indexOf(text[i]);if(index<0)continue;
   const start=Math.round(left+i*cw),end=Math.round(left+(i+1)*cw);
   for(let y=0;y<ch;y++){
    const py=top+y;if(py<0||py>=HEIGHT)continue;
    const gy=Math.min(glyphHeight-1,Math.floor(y/scale)),glyphRow=(index*glyphHeight+gy)*glyphWidth;
    const blockIndex=py>>4,base=BLOCKS[blockIndex].start+(py&15)*STRIDE+1,rawRow=py*STRIDE+1;
    for(let x=start;x<end;x++){
     if(x<0||x>=WIDTH)continue;
     const gx=Math.min(glyphWidth-1,Math.floor((x-start)*glyphWidth/Math.max(1,end-start))),alpha=glyphs[glyphRow+gx];
     if(alpha<24)continue;
     const level=Math.min(7,Math.round(alpha*7/255)),at=base+x,old=png[at],next=lookup[lut+old*8+level],delta=next-old;
     if(!delta)continue;
     png[at]=next;a+=delta;b+=delta*(RAW_LENGTH-rawRow-x);touched[blockIndex]=1;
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
 return {draw,finish};
}
export async function renderNightOwlFallback(rows,row,publicationDate){
 // No runtime image decoding, browser launch, font loading or compression.
 const p=painter(decode(PNG_BASE));
 const local=new Date(+publicationDate+23400000),pad=n=>String(n).padStart(2,'0'),h=local.getUTCHours();
 const stamp=pad(local.getUTCDate())+'/'+pad(local.getUTCMonth()+1)+'/'+local.getUTCFullYear()+' | '+pad(h%12||12)+':'+pad(local.getUTCMinutes())+':'+pad(local.getUTCSeconds())+' '+(h>=12?'PM':'AM');
 p.draw(digit(row.result),346,392,136,188);
 p.draw('UPDATED: '+stamp,364,558,26,385);
 const rounds=['05:00 PM','06:00 PM','07:00 PM','08:00 PM','09:00 PM','10:00 PM','11:00 PM','12:00 AM'];
 for(const [i,time] of rounds.entries()){
  const col=i%2,line=Math.floor(i/2),center=col?512:181,r=rows.find(v=>v.time===time&&v.date===row.date);
  p.draw(digit(r?.result),center,678+157*line,66,112,true);
  p.draw('SET: '+clean(r?.set)+' | VALUE: '+clean(r?.value),center,736+157*line,23,278);
 }
 return p.finish();
}
