import {regionAt,proposeExposure,improves} from './light-repair.mjs';
import {lightMeters,lightValues,proofView} from './light-meters.mjs';
import {gradePixels} from './grade.mjs';
import {meterLine} from './reference-lines.mjs';

const modes={
  color:'Original on the left, adjustment on the right. Pick a patch to compare the same area in both.',
  mono:'Look for a clear edge without relying on color. Check the same outline at phone size.',
  clip:'Orange marks new highs, cyan marks new lows, and pink marks both. The gray background helps you locate them.',
  change:'Gold shows change. Brighter areas changed more across the three color channels.'
};
function plot(canvas,reading){
  const {width:w,height:h}=canvas,pen=canvas.getContext('2d');
  pen.clearRect(0,0,w,h);
  pen.fillStyle='#414640';
  for(let i=1;i<4;i++)pen.fillRect(i*w/4,0,1,h);
  const peak=Math.max(...reading.a,...reading.b);
  for(const [series,color,x] of [[reading.a,'#94e0cf',0],[reading.b,'#ffc571',4]]){
    pen.fillStyle=color;
    for(const [i,n] of series.entries())if(n)pen.fillRect(i*9+x,h,4,-Math.max(1,Math.round(n/peak*(h-4))));
  }
}

export function reviewLight({root,get,frame,look,message,add,keep}){
  const box=get('proof'),el=k=>get('proof-'+k);
  const canvas=el('picture'),grid=el('grid'),wipe=el('wipe'),stage=el('stage');
  const left=document.createElement('canvas'),right=document.createElement('canvas');
  const buttons=box.querySelectorAll('[data-proof-mode]');
  let image,treated,meters,mode,small,line;
  const light=el('light'),warmth=el('warmth');
  let selected=-1,source,proposed,ticket=0,readings;
  const region=table=>selected<0?table.all:table.areas[selected];
  const different=()=>proposed.light!==look.grade.light||proposed.warmth!==look.grade.warmth;
  function settings(){
    const changed=different();
    el('lamp').textContent=light.value=String(proposed.light);
    el('heat').textContent=warmth.value=String(proposed.warmth);
    el('keep').disabled=el('reset').disabled=!changed;
    el('share').hidden=changed;
    el('fix').disabled=!region(meters).clipped;
    el('close').textContent=changed?'Discard trial':'Back to color';
    const what=lightValues(region(meters));
    el('status').textContent=!changed?'':what?
      'New clipping here · '+lightValues(region(source)).clipped+'% → '+what.clipped+'%. Check the whole frame before keeping.':
      'No visible pixels here. Try the whole frame.';
  }
  function applyTrial(values,guard){
    cancelAnimationFrame(ticket);ticket=0;
    const {data,width,height}=image;
    const output=gradePixels(data,width,height,{...look,grade:{...look.grade,...values}});
    const next=lightMeters(image,output);
    if(guard&&!improves(meters,next,selected))return false;
    meters=next;treated=output;proposed=values;
    const split=wipe.value;
    display(mode);
    wipe.value=Number(split)===0?'100':split;draw();
    select(selected);
    return true;
  }
  function reduce(){
    const candidate=proposeExposure(image,{...look,grade:{...look.grade,...proposed}},meters,selected);
    if(!candidate||!applyTrial(candidate,true))
      el('status').textContent='No safer step found nearby. Try a smaller warmth change or check contrast and glow.';
  }
  function starting(){return {light:look.grade.light,warmth:look.grade.warmth};}
  light.oninput=warmth.oninput=()=>{
    if(ticket)return;
    el('fix').disabled=el('keep').disabled=true;
    el('share').hidden=true;
    ticket=requestAnimationFrame(()=>{
      ticket=0;
      if(box.open)applyTrial({light:light.valueAsNumber,warmth:warmth.valueAsNumber},false);
    });
  };
  el('fix').onclick=reduce;
  el('reset').onclick=()=>applyTrial(starting(),false);
  el('keep').onclick=()=>{
    if(!ticket&&different()){keep(proposed);box.close();}
  };
  function reference(){
    const reading=readings[el('area').value];
    const index=regionAt(meters,reading);
    const {before,after,high,low,light,warmth}=reading;
    el('prior').textContent='Brief · '+before+' → '+after+' · New lows '+low+'% · Highs '+high+'% · Exposure '+light+' · Warmth '+warmth+'. '+
      (index===null?'Different grid. Showing the whole frame.':'Check this position on the current picture.');
    select(index??-1);
  }
  el('area').onchange=reference;
  el('locate').onclick=reference;
  function recall(history){
    readings=history??[];
    el('reference').hidden=!readings.length;
    el('area').replaceChildren();
    if(!readings.length)return select(-1);
    for(const [i,r] of readings.entries()){
      const label=r.row?'R'+r.row+' · C'+r.col:'Whole frame';
      el('area').add(new Option((i+1)+' · '+label,String(i)));
    }
    el('area').value=String(readings.length-1);
    reference();
  }
  function draw(){
    const {width:w,height:h}=image;
    const pen=canvas.getContext('2d');
    const split=Math.round(w*(100-wipe.valueAsNumber)/100);
    pen.clearRect(0,0,w,h);
    if(split)pen.drawImage(left,0,0,split,h,0,0,split,h);
    if(split<w)pen.drawImage(right,split,0,w-split,h,split,0,w-split,h);
    if(split>0&&split<w){
      pen.fillStyle='#141914';pen.fillRect(split-3,0,6,h);
      pen.fillStyle='#fff9de';pen.fillRect(split-1,0,2,h);
    }
    const ratio=(100-wipe.valueAsNumber)+'% original, '+wipe.value+'% '+el('after').textContent.toLowerCase();
    wipe.setAttribute('aria-valuetext',ratio);
    canvas.setAttribute('aria-label',ratio+(mode==='mono'?' in grayscale':''));
  }
  function display(key){
    mode=key;
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.proofMode===mode));
    const {data,width,height}=image;
    const before=mode==='mono'?proofView(data,data,mode):data;
    left.getContext('2d').putImageData(new ImageData(before,width,height),0,0);
    right.getContext('2d').putImageData(new ImageData(proofView(data,treated,mode),width,height),0,0);
    el('key').textContent=modes[mode];
    el('after').textContent=mode==='clip'?'Clipping':mode==='change'?'Change':'Adjusted';
    wipe.value=mode==='color'||mode==='mono'?'50':'100';
    draw();
  }
  function phone(enabled){
    small=enabled;
    el('phone').setAttribute('aria-pressed',String(small));
    stage.classList.toggle('proof-small',small);
  }
  function select(index){
    selected=index;
    settings();
    el('peak').disabled=meters.peak<0||!meters.areas[meters.peak].change;
    el('peak').textContent=meters.all.clipped?'Find clipping':'Find change';
    const {cols,rows,areas,all}=meters;
    const r=index<0?all:areas[index],reading=lightValues(r);
    const row=index<0?0:1+Math.floor(index/cols),col=index<0?0:1+index%cols;
    for(const [i,button] of [...grid.children].entries()){
      button.setAttribute('aria-pressed',String(i===index));
      button.tabIndex=i===Math.max(0,index)?0:-1;
    }
    el('full').setAttribute('aria-pressed',String(index<0));
    el('position').textContent=index<0?'Whole frame':'Row '+row+' · Column '+col;
    el('info').hidden=!reading;
    line=null;
    if(!reading){
      el('reading').textContent='No visible pixels in common. Pick another area.';
      return;
    }
    plot(el('chart'),r);
    const {before,after,clipped,high,low,change}=reading;
    el('reading').textContent='Brightness '+before+' → '+after;
    el('chart').setAttribute('aria-label','Original and adjusted brightness distributions. Average '+before+' to '+after+' of 255.');
    el('impact').textContent='New lows '+low+'% · New highs '+high+'%';
    el('total').textContent=clipped+'% reached a new color limit. Average channel change '+change+' of 255.';
    const {light,warmth}=proposed;
    line=meterLine({row,col,cols,rows,before,after,high,low,light,warmth});
    el('line').textContent=line;
  }
  function makeGrid(){
    const {cols,rows,areas}=meters;
    grid.replaceChildren();
    grid.style.gridTemplateColumns='repeat('+cols+',1fr)';
    grid.style.gridTemplateRows='repeat('+rows+',1fr)';
    areas.forEach((r,i)=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.setAttribute('aria-label','Row '+(1+Math.floor(i/cols))+', column '+(1+i%cols));
      btn.onclick=()=>select(i);
      btn.onkeydown=event=>{
        const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[event.key];
        if(!delta)return;
        event.preventDefault();
        const j=i+delta;
        if(j<0||j>=areas.length||['ArrowLeft','ArrowRight'].includes(event.key)&&Math.floor(j/cols)!==Math.floor(i/cols))return;
        select(j);grid.children[j].focus({preventScroll:true});
      };
      grid.append(btn);
    });


  }
  function open(view,check,readings){
    cancelAnimationFrame(ticket);ticket=0;
    image=frame();
    if(!image){message('Pause on a visible frame, then check the light.');return;}
    const {data,width,height}=image;
    treated=gradePixels(data,width,height,look);
    source=meters=lightMeters(image,treated);proposed=starting();
    for(const surface of [canvas,left,right]){surface.width=width;surface.height=height;}
    stage.style.setProperty('--proof-width',Math.max(1,width*63/height)+'dvh');
    el('task').textContent=check||'';
    el('task').hidden=!check;
    el('share').open=false;
    makeGrid();
    phone(view==='phone');
    display(Object.hasOwn(modes,view)?view:'color');
    recall(readings);
    box.showModal();
    box.scrollTop=0;
  }
  for(const button of buttons)button.onclick=()=>display(button.dataset.proofMode);
  wipe.oninput=draw;
  el('before').onclick=()=>{wipe.value='0';draw();};
  el('after').onclick=()=>{wipe.value='100';draw();};
  el('phone').onclick=()=>phone(!small);
  el('full').onclick=()=>select(-1);
  el('peak').onclick=()=>select(meters.peak);
  el('close').onclick=()=>box.close();
  el('add').onclick=()=>{
    if(!line||ticket||different())return;
    box.close();
    get('lk-ask').open=true;
    add(line,'These readings are already in the brief.','Only the displayed readings were added. Review the brief before preparing it.');
  };
  root.addEventListener('click',event=>{
    const button=event.target.closest('[data-light-review]');
    if(!button)return;
    const info=button.closest('[data-art]');
    open(button.dataset.lightReview,button.dataset.lightCue,info?JSON.parse(info.dataset.art).readings:null);
  });
  function release(){
    if(box.open)return;
    cancelAnimationFrame(ticket);ticket=0;
    image=treated=meters=source=readings=proposed=line=null;
    grid.replaceChildren();
    for(const surface of [canvas,left,right,el('chart')])surface.getContext('2d').clearRect(0,0,surface.width,surface.height);
    for(const surface of [canvas,left,right])surface.width=surface.height=1;
  }
  box.addEventListener('close',release);
  window.addEventListener('pagehide',()=>{if(box.open)box.close();release();});
}
