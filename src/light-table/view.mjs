import {at,spriteMap} from './sequence.mjs';
import {board,draw} from './pictures.mjs';

export const desk=document.querySelector('[data-light-table]');
export const get=name=>desk.querySelector('[data-'+name+']');
export const stage=get('screen-view');

export function tell(message,error=false){
  get('status').textContent=message;
  get('status').toggleAttribute('data-error',error);
}
export function metrics(t){
  const map=spriteMap(t,Number(get('size').value));
  get('map').textContent=`${map.width} × ${map.height} px · ${map.columns} columns × ${map.rows} rows. Keep the PNG with its matching timing file.`;
}
export function setup(t,index){
  const row=t.exposures[index],n=t.exposures.length;
  get('stage').hidden=get('poses').hidden=get('strip').hidden=get('adjust').hidden=!row;
  get('empty').hidden=!!row;
  get('save').disabled=!row;
  get('prev').disabled=get('left').disabled=index===0;
  get('next').disabled=get('right').disabled=index===n-1;
  get('copy').disabled=n>=48;
  for(const key of ['screen','fit','fps'])get(key).value=t[key];
  get('selection').textContent=row?`Pose ${index+1} of ${n}`:'New take';
  get('hold').disabled=!row;
  get('hold').value=row?.hold??2;
  const rate=t.fps/(row?.hold??2);
  get('tip').textContent=`At ${t.fps} FPS, holding each picture for ${row?.hold??2} frames gives ${Number(rate.toFixed(2))} poses per second.`;
  if(!row)return;
  for(const key of ['x','y','zoom'])get(key).value=row[key];
  get('length').textContent=`${t.frames} frames · ${(t.frames/t.fps).toFixed(2)} s`;
  get('scrub').max=t.frames-1;
  if(stage.width!==t.width)stage.width=t.width;
  if(stage.height!==t.height)stage.height=t.height;
  metrics(t);
}
export function expose(t,pictures,choose){
  const strip=get('poses');
  strip.replaceChildren(...t.exposures.map(row=>{
    const b=document.createElement('button'),n=row.index+1;
    const scale=Math.min(180/t.width,128/t.height);
    const c=board(Math.round(scale*t.width),Math.round(scale*t.height));
    draw(c.getContext('2d'),t,row,pictures,c.width,c.height);
    b.setAttribute('aria-label',`Pose ${n}, frame ${row.start}, hold ${row.hold}`);
    b.append(c,`${String(n).padStart(2,'0')} × ${row.hold}f`);
    b.onclick=()=>choose(row.index);
    return b;
  }));
}
export function project(t,pictures,frame,playing,move){
  const row=at(t,frame);
  if(!row)return;
  get('time').textContent=`Frame ${frame} / ${t.frames-1}`;
  get('scrub').value=frame;
  const strip=get('poses'),b=strip.children[row.index];
  if(!b.hasAttribute('aria-current')){
    strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
    b.setAttribute('aria-current','true');
    const left=b.getBoundingClientRect().left-strip.getBoundingClientRect().left;
    if(left<0||left+b.offsetWidth>strip.clientWidth)strip.scrollLeft+=left-6;
  }
  const ctx=stage.getContext('2d');
  ctx.clearRect(0,0,t.width,t.height);
  draw(ctx,t,move??row,pictures);
  if(playing)return;
  if(get('ghost').checked&&t.exposures.length>1&&(row.index||get('loop').checked)){
    ctx.save();ctx.globalAlpha=.38;
    draw(ctx,t,t.exposures.at(row.index-1),pictures);
    ctx.restore();
  }
  if(get('grid').checked){
    ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#ffffffa1';ctx.shadowColor='#061413';ctx.shadowBlur=3;
    ctx.beginPath();
    for(const part of [1/3,2/3]){
      ctx.moveTo(t.width*part,0);ctx.lineTo(t.width*part,t.height);
      ctx.moveTo(0,t.height*part);ctx.lineTo(t.width,t.height*part);
    }
    ctx.stroke();ctx.restore();
  }
}
export function download(name,blob){
  const a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(blob);
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
