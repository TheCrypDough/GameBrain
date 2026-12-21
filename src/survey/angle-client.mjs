import { area,columns,rows,tally,average,section,reverse,selection,shotList } from './retakes.mjs';

function paint(canvas,grid){
  const c=canvas.getContext('2d'),w=canvas.width/columns,h=canvas.height/rows;
  c.clearRect(0,0,canvas.width,canvas.height);
  c.lineCap='round';
  for(let i=0;i<area;i++){
    const value=grid[i];
    if(value==='2')continue;
    const x=(i%columns+.5)*w,y=(Math.floor(i/columns)+.5)*h;
    c.beginPath();
    if(value==='-'){
      c.moveTo(x-6,y-6);c.lineTo(x+6,y+6);c.moveTo(x+6,y-6);c.lineTo(x-6,y+6);
    }else if(value==='0')c.arc(x,y,8,0,Math.PI*2);
    else{c.moveTo(x-7,y);c.lineTo(x+7,y);}
    c.lineWidth=8;c.strokeStyle='#04121bbd';c.stroke();
    c.lineWidth=4;c.strokeStyle=value==='-'?'#ffffff':value==='0'?'#ff966c':'#ffdc82';c.stroke();
  }
}

function band(canvas,samples,at){
  const n=samples.length,step=canvas.width/n;
  const c=canvas.getContext('2d');
  c.clearRect(0,0,canvas.width,canvas.height);
  samples.forEach((count,i)=>{
    c.fillStyle=count<area/2?'#ffd087':'#95dbbc';
    const height=Math.max(1,Math.round(17*count/area));
    c.fillRect(i*step,20-height,Math.ceil(step),height);
  });
  const width=Math.min(12,step),x=Math.min(canvas.width-6,Math.max(6,(at+.5)*step));
  c.fillStyle='#142027';c.fillRect(x-width/2-3,0,width+6,20);
  c.fillStyle='#fff';c.fillRect(x-width/2,0,width,20);
}

export function photoCheck($,{path,state,save,restore,see,pause,refresh,warn}){
  const panel=$('angle-panel'),grid=$('angle-grid'),run=$('angle-run'),brief=$('angle-brief');
  const passes=['film','back'];
  let record,planRef,bands,navigation=0,open=false,busy=false,direction='film',last='';
  const active=()=>open&&state().mode==='film';
  function close(){
    grid.hidden=panel.hidden=true;
    $('eye').disabled=false;
    open=false;last='';direction='film';
  }
  function sync(){
    const {plan,saving,dirty,saved,frames}=state();
    if(plan!==planRef){close();record=null;planRef=plan;}
    $('angles').hidden=!plan.anchor;
    run.disabled=busy||saving||!frames.length;
    run.textContent=busy?'Checking…':open?'Close check':record?'Show check':dirty||!saved?'Save & check photos':'Check both directions';
    brief.textContent=!frames.length?'Add two camera marks first.':record?
      'v'+record.layout+' · '+record.result.counts.join(' + ')+' cameras · '+(record.result.metric?'Supplied scale':'Estimated scale'):
      'Where do you need more photos?';
  }
  function stop(){
    navigation++;close();sync();refresh();
  }
  function look(side,index){
    direction=side;last='';
    for(const k of passes)$('look-'+k).setAttribute('aria-pressed',String(side===k));
    $('angle-tip').textContent=side==='back'?
      'Looking back at eye height. Camera edits and movies use the forward shot.':'Film view. The bars compare angles across the whole move.';
    see(index);
  }
  const focusView=()=>$('view').scrollIntoView({block:'start'});
  function show(){
    const {result,id}=record;
    open=true;panel.hidden=false;
    $('eye').checked=false;$('eye').disabled=true;
    $('angle-ask').href=path.split('/places/')[0]+'/canvas?studioWork=angles.'+id;
    bands={};
    for(const side of passes){
      const pass=result[side];
      bands[side]=pass.map(row=>tally(row).multiple);
      $('average-'+side).textContent='Avg '+average(pass)+' / '+area;
      $('band-'+side).width=Math.max(480,pass.length*2);
    }
    const shots=selection(result,state().frames);
    $('pickups').replaceChildren(...shots.map(({index,side,region})=>{
      const b=document.createElement('button');
      b.type='button';
      b.textContent=(side==='back'?'Back':'Film')+' '+(index+1)+' · '+region;
      b.onclick=()=>{look(side,index);focusView();};
      return b;
    }));
    sync();
    look(shots[0].side,shots[0].index);
    focusView();
  }
  function draw(){
    if(!active()){grid.hidden=true;return;}
    const at=state().frame;
    const row=record.result[direction][at];
    grid.hidden=!$('angle-ink').checked;
    const key=direction+at+String(grid.hidden);
    if(last===key)return;
    last=key;
    if(!grid.hidden)paint(grid,row);
    for(const side of passes)band($('band-'+side),bands[side],at);
    const n=tally(row);
    $('angle-score').textContent='Frame '+(at+1)+' · '+n.multiple+' of '+area+' with two angles · '+
      n.empty+' empty · '+n.missing+' without a close angle · '+n.single+' with one. Check the '+section(row)+'.';
  }
  for(const side of passes)$('look-'+side).onclick=()=>look(side,state().frame);
  $('angle-ink').onchange=refresh;
  $('field-notes').onclick=()=>{
    if(!active())return;
    const {frames,standing}=state();
    const data=shotList(record.result,frames,record.layout,standing);
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));
    link.href=url;link.download='private-photo-list-v'+record.layout+'.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  async function check(id){
    if(busy)return;
    if(open)return stop();
    if(record&&!id)return show();
    const previous=state().plan,visit=navigation;
    pause();busy=true;sync();
    let message='';
    try{
      const match=()=>state().plan===previous&&!state().dirty&&!state().saving;
      if(id&&!match())throw Error('Check the changes to your plan before opening this check.');
      if(!id&&(!state().saved||state().dirty)&&!await save())throw Error('Check the save message first.');
      if(visit!==navigation)return;
      if(!match())throw Error('The layout changed. Check the new version.');
      const saved=state().saved;
      const res=await fetch(path+'/angles'+(id?'/'+id:''),{redirect:'error',cache:'no-store',
        ...(!id&&{method:'POST',body:new URLSearchParams({source:saved.id,digest:saved.sha256})})});
      const data=await res.json();
      if(visit!==navigation)return;
      if(!res.ok)throw Error(data.error||'Could not open this photo check.');
      if(!match()||saved?.id!==state().saved?.id)throw Error('The layout changed. Open the check from its original version.');
      const source=id?data.layout:saved;
      if(id&&id!==saved?.id&&!restore(source.plan))throw Error('Reopen the saved layout and try again.');
      record={id:source.id,layout:source.revision,result:data.result};
      show();
      if(id&&id!==saved?.id)warn('An earlier check. Undo to return, or save this plan as a new version.');
    }catch(e){
      if(visit!==navigation)return;
      message=e instanceof TypeError||e instanceof SyntaxError?'Check your connection and Studio sign-in.':e.message;
      if(id)warn(message);
    }finally{busy=false;sync();if(message)brief.textContent=message;}
  }
  run.onclick=()=>check();
  const target=/^#angles-([a-f0-9-]{36})$/.exec(location.hash);
  if(target)queueMicrotask(()=>check(target[1]));
  return {sync,stop,draw,pose:p=>active()&&direction==='back'?reverse(p):p};
}
