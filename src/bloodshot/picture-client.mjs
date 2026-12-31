import {offerRoom} from '../rooms/match-frame.mjs';
import {lightReel} from './reel.mjs';
import {lightDesk} from './light-desk.mjs';
import {readTrial} from './shot-color.mjs';
import {reportedStudy} from './study.mjs';

const rounded=number=>String(Math.round(number));
const color=rgb=>'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
const change=({a,b})=>{
  const diff=Math.round(b)-Math.round(a);
  return diff===0?'Similar brightness':diff>0?'Brighter by '+diff:'Darker by '+(-diff);
};

// The room player counts from 1. Its URL, cut clock and trim source
// all count from 0. Use the actual shot placement, including its in point.
export function savedCamera(panel,link,where,shot,frame,rate){
  const source=Number(shot.in)+frame-Number(shot.start);
  const limit=Number(shot.roomFrames);
  if(!shot.roomUrl||source<0||source*24>=limit*rate){
    panel.hidden=true;
    link.removeAttribute('href');
    where.textContent='';
    return;
  }
  const index=Math.min(limit-1,Math.round(source*24/rate));
  link.href=shot.roomUrl+index;
  where.textContent=shot.roomTake+' · '+(rate===24?'Frame ':'Near frame ')+(index+1)+' · 24 fps';
  panel.hidden=false;
}

export function pictureDesk(desk,shots,playhead){
  const panel=desk.querySelector('[data-pair]');
  if(!panel)return;
  const get=name=>panel.querySelector('[data-pair-'+name+']');
  const form=desk.querySelector('form[data-bs-export]');
  const a=get('a'),b=get('b'),join=get('join'),status=get('status'),run=get('run');
  const total=Number(panel.dataset.count),fps=Number(panel.dataset.fps);
  const canvas=get('canvas'),wipe=get('wipe'),grid=get('grid'),ask=get('ask');
  const shot=n=>shots.findLastIndex(button=>Number(button.dataset.start)<=n)+1;
  const views=panel.querySelectorAll('[data-pair-view]');
  let job,result,images=[],selected,mapped=false,graded;
  const room=offerRoom(get);
  const reel=lightReel(get,form,playhead,(look,full)=>trial.pick(look,full));
  const trial=lightDesk(get,()=>{
    if(!result)return;
    mapped=false;
    graded=trial.state();
    if(graded&&wipe.value==='0')wipe.value='50';
    draw();choose(selected);
  },(grade,version,full)=>{
    if(!grade)return reel.update(null);
    const frame=result.frames[1],number=shot(frame);
    const {start,length}=shots[number-1].dataset;
    reel.update({number,frame,version,full,light:grade.light,warmth:grade.warmth,at:Number(start),length:Number(length),fps,total});
  });
  const pair=()=>[a.valueAsNumber,b.valueAsNumber];
  function reset(){
    job?.abort();job=null;
    for(const image of images)image.close();
    images=[];result=graded=null;
    trial.clear();reel.reset();room?.clear();
    for(const item of [canvas,...panel.querySelectorAll('[data-pair-detail]')])item.width=1;
    get('results').hidden=true;
    grid.replaceChildren();
    ask.removeAttribute('href');
    get('note').textContent='';
    get('stop').hidden=true;
    run.hidden=false;
    const [x,y]=pair();
    const valid=x!==y&&[x,y].every(n=>Number.isInteger(n)&&n>=0&&n<total);
    run.disabled=!valid;
    status.textContent=valid?'':'Choose two different frames between 0 and '+(total-1)+'.';
    if(join)join.value=valid&&x+1===y&&[...join.options].some(o=>o.value===String(y))?String(y):'';
  }
  function question(){
    if(!result)return;
    const {frames:[x,y],cols,regions}=result,r=regions[selected];
    const key=[fps,shot(x),x,shot(y),y,cols,1+Math.floor(selected/cols),1+selected%cols,rounded(r.a),rounded(r.b),rounded(r.delta)];
    const suffix='#bloodshot-p-'+key.join('-'),note=reportedStudy(suffix);
    get('note').textContent=note??'Choose a different pair to prepare a question.';
    if(note)ask.href=ask.dataset.team+get('role').value+suffix;
    else ask.removeAttribute('href');
  }
  function draw(){
    if(!result)return;
    const {width:w,height:h,cols,rows,regions}=result;
    const pen=canvas.getContext('2d');
    const edge=Math.round(w*(100-wipe.valueAsNumber)/100);
    pen.drawImage(images[0],0,0);
    if(edge<w)pen.drawImage(graded||images[1],edge,0,w-edge,h,edge,0,w-edge,h);
    if(mapped){
      const peak=Math.max(1,...regions.map(r=>r.delta));
      regions.forEach(({delta},i)=>{
        const x=(i%cols)*w/cols,y=Math.floor(i/cols)*h/rows;
        pen.fillStyle='rgba(10,17,19,.64)';pen.fillRect(x,y,w/cols,h/rows);
        pen.fillStyle='rgba(255,185,63,'+(.8*delta/peak)+')';pen.fillRect(x,y,w/cols,h/rows);
      });
    }
    if(edge>0&&edge<w){
      pen.fillStyle='#151713';pen.fillRect(edge-3,0,6,h);
      pen.fillStyle='#fff9de';pen.fillRect(edge-1,0,2,h);
    }
    const ratio=(100-wipe.valueAsNumber)+'% A and '+wipe.value+'% B';
    wipe.setAttribute('aria-valuetext',ratio);
    canvas.setAttribute('aria-label',(mapped?'Change map over ':'Split at ')+ratio+(graded?' with a trial correction on B':''));
    for(const view of views)view.setAttribute('aria-pressed',String(view.dataset.pairView===wipe.value));
    get('map').setAttribute('aria-pressed',String(mapped));
    get('legend').hidden=!mapped;
  }
  function choose(index){
    selected=index;
    const {width,height,cols,rows,regions,whole,frames}=result;
    const r=regions[index],x=index%cols,y=Math.floor(index/cols);
    trial.select(r);
    for(const [i,tile] of [...grid.children].entries()){
      tile.setAttribute('aria-pressed',String(i===index));
      tile.tabIndex=i===index?0:-1;
    }
    get('place').textContent='Row '+(y+1)+' · Column '+(x+1);
    const w=width/cols,h=height/rows;
    let current=r;
    [images[0],graded||images[1]].forEach((image,i)=>{
      const chip=panel.querySelectorAll('[data-pair-detail]')[i];
      chip.width=w;chip.height=h;
      const context=chip.getContext('2d',{willReadFrequently:true});
      context.drawImage(image,x*w,y*h,w,h,0,0,w,h);
      if(i&&graded)current={...r,...readTrial(context.getImageData(0,0,w,h).data)};
      chip.setAttribute('aria-label','Selected area at cut frame '+frames[i]+(i&&graded?' with a trial correction':''));
      const tint=panel.querySelectorAll('[data-pair-tint]')[i];
      tint.style.backgroundColor=color(i?current.colorB:r.colorA);
      panel.querySelectorAll('[data-pair-value]')[i].textContent=(i?'B':'A')+' · '+rounded(i?current.b:r.a);
    });
    get('now').textContent=graded?'B · '+rounded(r.b)+' → '+rounded(current.b)+' here. '+change(current)+' vs A.':
      change(r)+' here · Mean change '+rounded(r.delta);
    get('rest').hidden=Boolean(graded);
    get('active').textContent=graded?'The map shows the original change. Your specialist gets only the original readings.':'';
    get('rest').textContent='Whole frame · '+change(whole).toLowerCase()+' · Mean change '+rounded(whole.delta);
    question();
  }
  function largest(){
    const deltas=result.regions.map(r=>r.delta);
    choose(deltas.indexOf(Math.max(...deltas)));
  }
  function display(){
    const {width,height,cols,rows,regions,frames:[x,y]}=result;
    const title=get('title');
    title.textContent='A · Shot '+shot(x)+' f'+x+' / B · Shot '+shot(y)+' f'+y;
    trial.prepare(images[1],shot(y),shot(x)===shot(y));
    room?.offer(images[1],shot(y),y,fps);
    if(get('saved'))savedCamera(get('saved'),get('camera'),get('location'),shots[shot(y)-1].dataset,y,fps);
    graded=trial.state();
    canvas.width=width;canvas.height=height;
    grid.classList.toggle('bp-tall',width<height);
    const active=regions.some(r=>r.delta>0);
    get('max').disabled=get('map').disabled=!active;
    regions.forEach(({a,b},i)=>{
      const tile=document.createElement('button');
      tile.type='button';
      tile.setAttribute('aria-label','Row '+(1+Math.floor(i/cols))+', column '+(i%cols+1)+'. Brightness '+rounded(a)+' to '+rounded(b));
      tile.onclick=()=>choose(i);
      tile.onkeydown=event=>{
        const delta={ArrowUp:-cols,ArrowDown:cols,ArrowLeft:-1,ArrowRight:1}[event.key];
        if(!delta)return;
        event.preventDefault();
        const next=i+delta;
        if(next<0||next>=cols*rows||Math.abs(delta)===1&&Math.floor(next/cols)!==Math.floor(i/cols))return;
        choose(next);
        grid.children[next].focus({preventScroll:true});
      };
      grid.append(tile);
    });
    wipe.value='50';mapped=false;
    draw();largest();
    status.textContent=active?'':'These frames match at the measured precision.';
    get('results').hidden=false;
    title.focus({preventScroll:true});
    title.scrollIntoView({block:'start'});
  }
  async function compare(){
    if(job||run.disabled)return;
    const [x,y]=pair();
    playhead();reset();
    const controller=job=new AbortController();
    const loaded=[];
    run.hidden=true;get('stop').hidden=false;
    get('stop').focus({preventScroll:true});
    status.textContent='Rendering two stills on this Studio host…';
    const body=new URLSearchParams({stamp:form.elements.stamp.value,rate:String(fps),frameA:String(x),frameB:String(y)});
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body,signal:controller.signal});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Check the saved cut and try again.');
      if(data.frames?.[0]!==x||data.frames?.[1]!==y||data.fps!==fps||data.images?.length!==2)
        throw Error('Reopen the saved cut to compare this pair.');
      for(const bytes of data.images){
        controller.signal.throwIfAborted();
        const source=new Blob([Uint8Array.from(atob(bytes),ch=>ch.charCodeAt(0))],{type:'image/png'});
        loaded.push(await createImageBitmap(source));
      }
      if(job!==controller)return;
      result=data;delete result.images;
      images=loaded;
      display();
    }catch(error){
      if(job!==controller)return;
      reset();
      status.textContent=error.message||'Check this pair on the Studio host.';
      run.focus({preventScroll:true});
    }finally{
      if(images!==loaded)for(const image of loaded)image.close();
      if(job===controller){job=null;run.hidden=false;get('stop').hidden=true;}
    }
  }
  if(join)join.onchange=()=>{
    if(!join.value){a.focus();return;}
    a.value=Number(join.value)-1;b.value=join.value;reset();
  };
  a.oninput=b.oninput=reset;
  for(const button of panel.querySelectorAll('[data-pair-take]'))button.onclick=()=>{
    const target=button.dataset.pairTake==='A'?a:b;
    target.value=playhead();reset();
  };
  for(const button of views)button.onclick=()=>{wipe.value=button.dataset.pairView;draw();};
  wipe.oninput=draw;
  get('map').onclick=()=>{
    mapped=!mapped;
    if(mapped&&graded){trial.showOriginal();graded=trial.state();choose(selected);}
    draw();
  };
  get('max').onclick=largest;
  get('role').onchange=question;
  run.onclick=compare;
  get('stop').onclick=()=>{reset();run.focus();status.textContent='Comparison canceled.';};
  panel.addEventListener('toggle',()=>{if(!panel.open&&job)reset();});
  window.addEventListener('pagehide',reset);
  reset();panel.hidden=false;
}
