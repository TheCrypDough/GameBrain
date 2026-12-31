import {hasMotion,motions,paces,moveWords,movement} from './lettering-motion.mjs';

// Times in this editor are frames of the rendered preview. Both formats
// use half-open intervals. Studio's absolute millisecond cues enter once.
export function captionRange(cues,{start,end,fps},frames=false){
  const frame=frames?n=>n:ms=>Math.ceil(ms*fps/1000);
  const results=[];
  for(const {start:a,end:b,text} of cues){
    const first=Math.max(0,frame(a)-start),until=Math.min(end,frame(b))-start;
    if(first>=until)continue;
    results.push({first,until,text,style:'clear',place:'low'});
  }
  return results;
}

// Standalone sidecars are always relative to the beginning of this
// picture, including on an excerpt that starts partway through a cut.
export function subtitleCards(cues,{frames,fps},previous){
  const styles=new Map(previous.map(row=>[row.first+'/'+row.until,row]));
  const endMs=Math.round(1000*frames/fps);
  const result=cues.map(({start,end,text},i)=>{
    const first=Math.ceil(start*fps/1000);
    const until=end===endMs?frames:Math.ceil(end*fps/1000);
    if(first>=frames||end>endMs)throw Error('Cue '+(i+1)+' · Keep the whole cue inside this preview, starting from zero.');
    if(first>=until)throw Error('Cue '+(i+1)+' · Allow at least one frame for these words.');
    const old=styles.get(first+'/'+until);
    return old?{...old,text}:{first,until,text,style:'clear',place:'low'};
  });
  return checkCards(result,frames);
}

export const faces={
  clear:{name:'Subtitles',family:'sans-serif',weight:'bold',ratio:.058,ink:'#FFFFFF',plate:'#07100FEB'},
  film:{name:'Cinema',family:'serif',weight:'normal',ratio:.081,ink:'#FFEAC6',plate:'#1B100BC7'},
  bold:{name:'Headline',family:'sans-serif',weight:'bold',ratio:.093,ink:'#FFD16F',plate:'#15110BF0'}
};

export function checkCards(list,frames){
  if(!Array.isArray(list)||list.length>90)throw Error('Keep up to 90 lines in this preview.');
  let last=0;
  for(const [i,card] of list.entries()){
    const {first,until,text,style,place}=card??{};
    const label='Line '+(i+1)+' · ';
    if(!Number.isInteger(first)||!Number.isInteger(until)||first<0||until<=first||until>frames)
      throw Error(label+'Keep both ends in this preview.');
    if(first<last)throw Error(label+'Leave a separate time for each line.');
    last=until;
    if(typeof text!=='string'||!text.trim()||text.length>180||!text.isWellFormed()||
      /[\u0000-\u0008\u000b-\u001f\u007f]|\n\s*\n|-->/u.test(text)||text.split('\n').length>2)
      throw Error(label+'Use one or two lines of plain text, up to 180 characters.');
    if(typeof style!=='string'||!Object.hasOwn(faces,style)||!['high','center','low'].includes(place))
      throw Error(label+'Choose a style and position.');
    if(hasMotion(card)&&(typeof card.motion!=='string'||!Object.hasOwn(motions,card.motion)||
      typeof card.pace!=='string'||!Object.hasOwn(paces,card.pace)))
      throw Error(label+'Choose a movement and a pace.');
  }
  return list;
}

export function atFrame(cards,i){
  return cards.find(card=>i>=card.first&&i<card.until);
}

// Break on words when possible. Never split a combined character, including
// emoji or scripts with combining marks. A hard line break stays intentional.
function wrap(ctx,text,available){
  if(ctx.measureText(text).width<=available)return [text];
  const breaks=[...text.matchAll(/\s+/gu)].map(m=>m.index);
  if(!breaks.length&&typeof Intl.Segmenter==='function'){
    const parts=new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text);
    for(const {index} of parts)if(index)breaks.push(index);
  }
  let best=Infinity,result=[];
  for(const i of breaks){
    const a=text.slice(0,i).trim(),b=text.slice(i).trim();
    if(!a||!b)continue;
    const w=Math.max(ctx.measureText(a).width,ctx.measureText(b).width);
    if(w<best&&w<=available){result=[a,b];best=w;}
  }
  return result;
}
export function letterBox(ctx,{style,place,text},width,height){
  const face=faces[style];
  const edge=Math.min(width,height),available=Math.floor(width*.84);
  const minimum=Math.max(10,Math.ceil(edge*.032));
  const hard=text.trim().split('\n').map(line=>line.trim());
  for(let size=Math.max(minimum,Math.round(edge*face.ratio));size>=minimum;size--){
    const font=face.weight+' '+size+'px '+face.family;
    ctx.font=font;
    const lines=hard.length===1?wrap(ctx,hard[0],available):hard;
    if(!lines.length||lines.some(line=>ctx.measureText(line).width>available))continue;
    const lineHeight=Math.ceil(size*1.36/2)*2;
    const w=Math.min(width,Math.ceil((Math.max(...lines.map(s=>ctx.measureText(s).width))+size)/2)*2);
    const h=Math.ceil((lineHeight*lines.length+size*.32)/2)*2;
    const margin=Math.ceil(height*.077/2)*2;
    const y=place==='high'?margin:place==='low'?height-h-margin:2*Math.floor((height-h)/4);
    return {font,size,w,h,lineHeight,lines,x:2*Math.floor((width-w)/4),y,ink:face.ink,plate:face.plate};
  }
  throw Error('Shorten the text to make it legible on this picture.');
}

export function layoutLine(ctx,card,width,height,fps){
  const box=letterBox(ctx,card,width,height);
  const transform=movement(card,fps,box,height);
  return {first:card.first,until:card.until,...box,...(transform?{transform}:{})};
}

export function paintWords(ctx,box,frame){
  if(!box)return;
  const {font,size,w,h,lines,x,y,ink,plate,lineHeight}=box;
  ctx.save();
  moveWords(ctx,box,frame);
  ctx.fillStyle=plate;
  ctx.fillRect(x,y,w,h);
  ctx.font=font;
  ctx.textBaseline='middle';
  ctx.textAlign='center';
  ctx.fillStyle=ink;
  for(const [i,line] of lines.entries()){
    const offset=(i-(lines.length-1)/2)*lineHeight;
    ctx.fillText(line,x+w/2,y+h/2+offset+size*.04);
  }
  ctx.restore();
}

export function sidecar(items,fps){
  // Floor to milliseconds so Bloodshot's ceiling rule recovers the
  // original frame at every Studio frame rate, even at a shared boundary.
  const clock=n=>Math.floor(1000*n/fps);
  return {cues:items.map(({first,until,text})=>({start:clock(first),end:clock(until),text}))};
}
