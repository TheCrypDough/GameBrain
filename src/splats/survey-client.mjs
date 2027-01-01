import {firstContact} from './foot.mjs';
import {wallLimit} from './plan.mjs';
import {levelLabel,levelOf,onLevel} from './storeys.mjs';
import {doorway,lengthOf,wallCandidates,reach} from './survey.mjs';

const pieces=row=>row.gap?doorway(row.line,row.at,row.gap):[row.line];
const towards=(a,b,t)=>a+(b-a)*t;

function surveyMap(canvas){
  const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas;
  let hits=[];
  function pick(ev){
    const box=canvas.getBoundingClientRect();
    const x=(ev.clientX-box.left)*w/box.width,y=(ev.clientY-box.top)*h/box.height;
    let best=25,index=-1;
    for(const [i,a,b,u,v] of hits){
      const t=Math.max(0,Math.min(1,((x-a)*(u-a)+(y-b)*(v-b))/Math.max(1,(u-a)**2+(v-b)**2)));
      const d=Math.hypot(x-towards(a,u,t),y-towards(b,v,t));
      if(d<best){best=d;index=i;}
    }
    return index;
  }
  function draw(state){
    const {stop,rows,index,sample,path,plan,zoom}=state;
    const zoomed=zoom&&rows[index];
    const [a,b,u,v]=zoomed?rows[index].line:[stop.east,stop.north,stop.east,stop.north];
    const x=(a+u)/2,y=(b+v)/2;
    const scale=zoomed?Math.min((w-120)/Math.max(5,Math.abs(a-u)),(h-120)/Math.max(5,Math.abs(b-v))):
      (h-52)/(reach*2);
    const xy=(e,n)=>[w/2+(e-x)*scale,h/2-(n-y)*scale];
    ctx.fillStyle='#08121e';ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#162d41';ctx.lineWidth=1;
    ctx.beginPath();
    for(let i=-15;i<=15;i++){
      const [p,q]=xy(Math.round(x)+i,Math.round(y)+i);
      ctx.moveTo(p,0);ctx.lineTo(p,h);ctx.moveTo(0,q);ctx.lineTo(w,q);
    }
    ctx.stroke();
    const dot=Math.min(10,Math.max(3,scale*.09));
    for(const row of sample.cells.values()){
      const [p,q]=xy(row.x+stop.east,row.z+stop.north);
      ctx.fillStyle='#375266';ctx.fillRect(p-dot/2,q-dot/2,dot,dot);
    }
    for(const row of sample.tall){
      const [p,q]=xy(row.x+stop.east,row.z+stop.north);
      ctx.fillStyle='#d9eefa';ctx.fillRect(p-dot*.58,q-dot*.58,dot*1.16,dot*1.16);
    }
    let first=true;
    ctx.strokeStyle='#8eb5ff';ctx.lineWidth=5;ctx.beginPath();
    for(const p of path.images){
      if(p.riding||levelOf(p)!==levelOf(stop)){first=true;continue;}
      if(first)ctx.moveTo(...xy(p.east,p.north));else ctx.lineTo(...xy(p.east,p.north));
      first=false;
    }
    ctx.stroke();
    ctx.fillStyle='#8eb5ff';ctx.beginPath();ctx.arc(...xy(stop.east,stop.north),10,0,Math.PI*2);ctx.fill();
    const segment=([e,n,end,top],color,weight)=>{
      ctx.beginPath();ctx.moveTo(...xy(e,n));ctx.lineTo(...xy(end,top));
      ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.stroke();
    };
    for(const line of onLevel(plan.walls,levelOf(stop)))segment(line,'#7ae8d9',7);
    hits=[];
    for(let k=1;k<=rows.length;k++){
      const i=(index+k)%rows.length,row=rows[i],selected=i===index;
      const color=selected?'#ffce73':row.keep?'#7ae8d9':'#c2d1e9';
      const [e,n,end,top]=row.line;
      const [x1,y1]=xy(e,n),[x2,y2]=xy(end,top);
      hits.push([i,x1,y1,x2,y2]);
      const parts=pieces(row);
      if(row.gap){
        const [,,x,z]=parts[0],[a,b]=parts[1],dir=Math.atan2(z-b,a-x);
        const from=xy(x,z),to=xy(a,b);
        segment([x,z,a,b],'#07101b',17);
        ctx.save();ctx.translate(...from);ctx.rotate(dir);
        const gap=Math.hypot(to[0]-from[0],to[1]-from[1]);
        ctx.strokeStyle='#7ae8d9';ctx.lineWidth=3;
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-gap);
        ctx.moveTo(0,-gap);ctx.arc(0,0,gap,-Math.PI/2,0);ctx.stroke();
        ctx.restore();
      }
      for(const line of parts){
        segment(line,'#07101b',selected?14:9);
        if(!row.keep)ctx.setLineDash(selected?[15,5]:[6,6]);
        segment(line,color,selected?8:4);ctx.setLineDash([]);
      }
      if(!zoomed||selected){
        const len=Math.hypot(x2-x1,y2-y1);
        const x=x1+(x2-x1)*.2-24*(y2-y1)/len,y=y1+(y2-y1)*.2+24*(x2-x1)/len;
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,selected?21:16,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#101927';ctx.font='bold 22px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(String(i+1),x,y+1);
        hits.push([i,x,y,x,y]);
      }
    }
    ctx.fillStyle='#08121ee8';ctx.fillRect(0,0,97,49);ctx.fillRect(0,h-54,scale+88,54);
    ctx.fillStyle='#e1ebf9';ctx.textAlign='left';ctx.textBaseline='middle';ctx.font='600 23px sans-serif';
    ctx.fillText('N ↑',18,26);ctx.fillRect(17,h-28,scale,4);ctx.fillText('1 m',scale+28,h-26);
  }
  return {draw,pick};
}

export function wallSurvey({by,read,apply}){
  const dialog=by('survey'),el=k=>by('trace-'+k);
  const map=surveyMap(el('map')),select=el('pick');
  const gap=el('gap'),at=el('at'),keep=el('keep');
  let state;
  const selected=()=>state.rows[state.index];
  const marked=()=>state.rows.filter(c=>c.keep).flatMap(pieces);
  function show(){
    const {index,rows,plan,path}=state,row=selected();
    map.draw(state);
    const lines=marked(),room=wallLimit-(plan.walls?.length??0);
    const total=rows.filter(c=>c.keep).length;
    const conflict=lines.length&&firstContact({...plan,walls:lines},path);
    el('count').textContent=lines.length>room?'Only '+room+' more segments fit.':
      total+' kept'+(conflict?' · Blocks frame '+conflict.frame:'');
    el('use').disabled=!lines.length||lines.length>room;
    if(!row)return;
    for(const [i,item] of rows.entries()){
      select.options[i].textContent=(item.keep?'✓ ':'')+'Wall '+(i+1)+' · '+lengthOf(item.line).toFixed(2)+' m';
    }
    select.selectedIndex=index;
    const len=lengthOf(row.line);
    for(const option of gap.options)option.disabled=+option.value>0&&len<+option.value+.32;
    gap.value=String(row.gap);at.value=row.at;
    el('slider').hidden=!row.gap;
    el('zoom').setAttribute('aria-pressed',String(state.zoom));
    const note=row.gap?' · '+(row.at/100*(len-row.gap-.32)+.16).toFixed(2)+' m before the opening':'';
    el('size').textContent=row.support+' squares at 3+ heights'+note;
    at.setAttribute('aria-valuetext',row.at+'%'+note);
    keep.setAttribute('aria-pressed',String(row.keep));
    keep.textContent=row.keep?'✓ Kept · Remove':'Keep this wall';
    const hit=firstContact({...plan,walls:pieces(row)},path);
    el('hit').toggleAttribute('data-blocked',!!hit);
    el('hit').textContent=hit?'Blocks play at frame '+hit.frame+'. Check the opening.':'This wall clears the camera route.';
  }
  function visit(index){
    state.index=(index+state.rows.length)%state.rows.length;
    show();
  }
  by('trace').onclick=()=>{
    const {model,plan,path,index}=read();
    const stop=plan.stops[index];
    const sample=wallCandidates(model,stop,plan.walls,plan.climbs);
    const rows=sample.choices.map(c=>({...c,keep:false,gap:0,at:50}));
    state={plan,path,stop,rows,sample,index:0,zoom:false};
    select.replaceChildren(...rows.map(()=>new Option()));
    el('where').textContent='Stop '+(index+1)+' · '+levelLabel(levelOf(stop))+' · 9 m each way';
    el('evidence').textContent=sample.count.toLocaleString()+' points from 20 cm to 1.96 m above this floor. Only straight runs over 1.3 m are suggested.';
    el('options').hidden=!rows.length;
    el('none').hidden=!!rows.length;
    el('none').textContent=sample.dense?'Too many overlapping surfaces. Draw walls manually.':
      'No new wall stands out here. Try a different stop or use Draw player walls.';
    el('back').disabled=el('next').disabled=rows.length<2;
    show();dialog.showModal();dialog.scrollTop=0;
  };
  el('map').onclick=e=>{const i=map.pick(e);if(i>=0)visit(i);};
  select.onchange=()=>visit(select.selectedIndex);
  el('back').onclick=()=>visit(state.index-1);
  el('next').onclick=()=>visit(state.index+1);
  el('zoom').onclick=()=>{state.zoom=!state.zoom;show();};
  gap.onchange=()=>{selected().gap=+gap.value;show();};
  at.oninput=()=>{selected().at=+at.value;show();};
  keep.onclick=()=>{selected().keep=!selected().keep;show();};
  el('close').onclick=()=>dialog.close();
  el('use').onclick=()=>{
    const lines=marked(),source=state.plan;
    dialog.close();apply(source,lines);
  };
  dialog.onclose=()=>{if(!dialog.open)state=null;};
}
