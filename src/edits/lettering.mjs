import {loadType} from '../motion/picture.mjs';

// Draw once at delivery resolution. The preview and the local printer
// move this same transparent plate on the retained frame clock.
const even=x=>2*Math.ceil(x/2);
const serif='GameBrainFraunces',sans='GameBrainBarlow';
const font=(name,n)=>'700 '+n+'px '+name+', sans-serif';

function setLines(c,text,family,preferred,available){
  if(!text)return {height:0,rows:[],width:0};
  const letters=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),x=>x.segment);
  for(let size=preferred;size>=18;size-=2){
    c.font=font(family,size);
    const measure=line=>{
      const metrics=c.measureText(line);
      return Math.max(metrics.width,metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight);
    };
    const width=measure(text),step=even(size*1.24);
    if(width<=available)return {rows:[text],width,step,height:step,font:c.font};
    if(width>available*2.12)continue;
    // Prefer a balanced word break. Fall back to grapheme boundaries for
    // a single long name or a language that doesn't use spaces.
    let best;
    for(let i=1;i<letters.length;i++){
      const a=letters.slice(0,i).join('').trim(),b=letters.slice(i).join('').trim();
      if(!a||!b)continue;
      const longest=Math.max(measure(a),measure(b));
      const cost=longest+(/^\s$/u.test(letters[i-1])?0:available);
      if(longest<=available&&(!best||cost<best.cost))best={rows:[a,b],width:longest,cost};
    }
    if(best)return {...best,step,height:step*2,font:c.font};
  }
  throw Error('Shorten the label so it fits this picture.');
}

export async function lettering(item,format){
  await loadType();
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  const news=item.look==='signal',narrow=format==='portrait';
  const available=narrow?554:680,pad=news?38:30;
  const title=setLines(c,item.name,news?sans:serif,news?62:52,available);
  const detail=setLines(c,item.detail,sans,30,available);
  const gap=detail.height?4:0;
  const w=canvas.width=even(Math.max(216,title.width,detail.width)+2*pad);
  const h=canvas.height=even(44+title.height+gap+detail.height);
  const accent=news?'#c2fa59':'#ffd28e';
  c.fillStyle=news?'rgba(9,21,29,.97)':'rgba(12,32,42,.96)';
  if(news){
    c.beginPath();c.moveTo(0,0);c.lineTo(w,0);c.lineTo(w,h-26);
    c.lineTo(w-26,h);c.lineTo(0,h);c.closePath();c.fill();
    c.fillStyle=accent;c.fillRect(0,0,12,h);
    for(let i=0;i<3;i++)c.fillRect(w-30+i*8,12,4,12);
  }else{
    c.fillRect(0,0,w,h);
    c.fillStyle=accent;
    c.fillRect(pad,0,72,4);
    c.fillRect(pad+78,0,8,4);
    c.fillRect(pad,h-3,w-2*pad,1);
  }
  function lines(type,y,color){
    if(!type.rows.length)return;
    c.font=type.font;c.fillStyle=color;
    for(const row of type.rows){
      const metrics=c.measureText(row);
      const baseline=(type.step+metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
      c.fillText(row,pad,Math.round(y+baseline));
      y+=type.step;
    }
  }
  if(news){
    lines(title,20,'#fafff5');lines(detail,20+title.height+gap,accent);
  }else{
    lines(detail,22,accent);lines(title,22+detail.height+gap,'#fffaf0');
  }
  return canvas;
}
