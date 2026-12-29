import {proposals} from './directions.mjs';
import {projectDesk} from './project.mjs';
import {at,compact,empty,ensure,limits,pose,spriteMap,timeline} from './sequence.mjs';
import {pack,unpack} from './file.mjs';
import {board,draw,png,prepareAll,sheet} from './pictures.mjs';
import {desk,get,stage,download,setup,tell,metrics,expose,project} from './view.mjs';

let state={plan:empty(),pictures:[],index:0,dirty:false},undo=null;
let t,frame=0,playing=false,clock,busy=false,drag=null;
const updateCrew=proposals(change,()=>state,pause);
let updateDesk=()=>{};
function refresh(rebuild=true){
  t=timeline(state.plan,state.pictures.length);
  updateCrew(t,state.credit);updateDesk();
  if(rebuild)expose(t,state.pictures,choose);
  setup(t,state.index);
  get('undo').disabled=!undo;
  project(t,state.pictures,frame,playing);
}
function seek(n){
  const row=at(t,n);
  if(!row)return;
  frame=n;state.index=row.index;
  setup(t,state.index);
  project(t,state.pictures,n,false);
}
function pause(){
  if(!playing)return;
  playing=false;cancelAnimationFrame(clock);
  get('play').textContent='Play';
  seek(frame);
}
function choose(i){pause();seek(t.exposures[i].start)}
function toggle(){
  if(!t.frames||busy)return;
  if(playing)return pause();
  if(frame===t.frames-1)seek(0);
  const start=performance.now(),initial=frame;
  playing=true;
  get('play').textContent='Pause';
  function tick(now){
    if(!playing)return;
    const next=initial+Math.floor(Math.max(0,now-start)*t.fps/1000);
    if(!get('loop').checked&&next>=t.frames){frame=t.frames-1;pause();return}
    frame=next%t.frames;
    const current=at(t,frame).index;
    if(current!==state.index){
      state.index=current;
      setup(t,current);
    }
    project(t,state.pictures,frame,true);
    clock=requestAnimationFrame(tick);
  }
  tick(start);
}
function fail(error){
  tell(error.message||'Could not complete this change.',true);
  refresh(false);
}
function set(next,message){
  const time=timeline(next.plan,next.pictures.length);
  undo=state;state=next;
  frame=time.exposures[next.index]?.start??0;
  refresh();tell(message);
}
function change(fn,description,credit){
  if(busy)return;
  pause();drag=null;
  const plan=structuredClone(state.plan);
  try{
    const i=state.index,result=fn(plan,plan.rows[i],i);
    const prior=state.plan;
    const same=prior.fps===plan.fps&&prior.rows.length===plan.rows.length&&
      prior.rows.every(({hold,source},i)=>plan.rows[i].hold===hold&&plan.rows[i].source===source);
    set({...compact(plan,state.pictures),index:Number.isInteger(result)?result:i,dirty:true,
      credit:credit??(same?state.credit:null)},
      description??'Changed on this device · Save take to keep your edits.');
  }catch(error){fail(error)}
}
get('undo').onclick=()=>{
  if(!undo||busy)return;
  pause();drag=null;
  state=undo;undo=null;
  frame=state.plan.rows.slice(0,state.index).reduce((sum,row)=>sum+row.hold,0);
  refresh();tell('Undid the last change.');
};
get('play').onclick=toggle;
get('scrub').oninput=e=>{const n=Number(e.target.value);pause();seek(n)};
get('prev').onclick=()=>{pause();choose(Math.max(0,state.index-1))};
get('next').onclick=()=>{pause();choose(Math.min(t.exposures.length-1,state.index+1))};
for(const key of ['ghost','grid','loop'])get(key).onchange=()=>project(t,state.pictures,frame,playing);
for(const key of ['fps','screen','fit','hold','x','y','zoom']){
  const input=get(key);
  input.onfocus=pause;
  input.onkeydown=e=>{if(e.key==='Enter'&&input.type==='number')input.blur()};
  input.onchange=()=>{
    const v=input.type==='number'?input.valueAsNumber:input.value;
    change((plan,row)=>{(Object.hasOwn(plan,key)?plan:row)[key]=v});
  };
}
get('reset').onclick=()=>change((plan,row)=>{Object.assign(row,{x:0,y:0,zoom:100})});
get('all').onclick=()=>change(({rows},row)=>{for(const r of rows)r.hold=row.hold});
get('copy').onclick=()=>change(({rows},row,i)=>{rows.splice(i+1,0,{...row});return i+1});
get('remove').onclick=()=>change(({rows},row,i)=>{rows.splice(i,1);return Math.max(0,Math.min(i,rows.length-1))});
for(const [key,d] of [['left',-1],['right',1]])get(key).onclick=()=>change(({rows},row,i)=>{
  if(!rows[i+d])return i;
  rows[i]=rows[i+d];rows[i+d]=row;return i+d;
});
stage.onpointerdown=e=>{
  if(e.button||drag||busy)return;
  pause();stage.setPointerCapture(e.pointerId);
  const {width,height}=stage.getBoundingClientRect();
  drag={id:e.pointerId,start:e,rect:[width,height],row:t.exposures[state.index]};
};
stage.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {start,row,rect:[w,h]}=drag;
  const move=(pos,delta,size)=>Math.max(-100,Math.min(100,pos+Math.round(100*delta/size)));
  drag.to={...row,x:move(row.x,e.clientX-start.clientX,w),y:move(row.y,e.clientY-start.clientY,h)};
  project(t,state.pictures,frame,false,drag.to);
};
stage.onlostpointercapture=stage.onpointercancel=()=>{drag=null;project(t,state.pictures,frame,playing)};
stage.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return;
  const to=drag.to;drag=null;
  if(to)change((plan,row)=>{row.x=to.x;row.y=to.y});
};
desk.onkeydown=e=>{
  if(e.target.closest('dialog')||!t.frames||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||busy||drag||
    e.target.closest('input,select,textarea,summary,[contenteditable]'))return;
  if(e.key===' '&&!e.target.closest('button,a')){e.preventDefault();toggle()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();pause();seek(frame+(e.key==='ArrowLeft'?-1:1));
  }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('beforeunload',e=>{
  if((state.dirty&&state.plan.rows.length)||busy){e.preventDefault();e.returnValue=true}
});

async function run(fn){
  if(busy)return;
  pause();busy=true;drag=null;
  const focus=document.activeElement;
  get('project-desk').inert=true;get('drop').inert=true;get('strip').inert=true;desk.querySelector('header').inert=true;
  desk.setAttribute('aria-busy','true');
  try{return await fn()}catch(error){fail(error)}
  finally{
    busy=false;
    get('project-desk').inert=false;get('drop').inert=false;get('strip').inert=false;desk.querySelector('header').inert=false;
    desk.removeAttribute('aria-busy');
    if(desk.contains(focus))focus.focus({preventScroll:true});
  }
}
const progress=(i,n)=>tell(`Preparing picture ${i} of ${n}…`);
function add(files){
  if(!files.length)return;
  run(async()=>{
    const {plan,pictures}=state;
    ensure(plan.rows.length+files.length<=limits.count,'Add up to 48 poses per take. Try a smaller batch.');
    if(get('sort').checked)files.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    const extra=await prepareAll(files,pictures,progress);
    const rows=plan.rows.concat(extra.map((p,i)=>pose(i+pictures.length)));
    set({plan:{...plan,rows},pictures:pictures.concat(extra),index:plan.rows.length,dirty:true},
      `Added ${extra.length} · Save take to keep editing later.`);
  });
}
async function loadFile(file,credit=null,managed=false){
  const {plan,pictures}=await unpack(file);
  const ready=await prepareAll(pictures.map(p=>p.png),[],progress,pictures);
  // A verified Studio take already contains normalized picture bytes.
  // Do not create another source asset just because a different browser
  // compressed the same pixels differently. Local imports still normalize.
  if(managed)for(const [i,item] of ready.entries()){
    item.png=pictures[i].png;item.size=item.png.size;
  }
  set({plan,pictures:ready,index:0,dirty:false,credit},'Take reopened on this device.');
  undo=null;get('undo').disabled=true;
}
function open(file){
  if(!file||busy)return;
  if(state.dirty&&state.plan.rows.length&&!confirm('Replace this unsaved take? Save it first to keep a copy.'))return;
  run(()=>loadFile(file));
}
for(const [key,input] of [['add','files'],['camera','photo'],['load','open']]){
  get(key).onclick=()=>{pause();get(input).click()};
  get(input).onchange=e=>{
    const files=[...e.target.files];e.target.value='';
    if(key==='load')open(files[0]);else add(files);
  };
}
const drop=get('drop');
drop.ondragover=e=>{e.preventDefault();drop.classList.add('lt-over')};
drop.ondragleave=()=>drop.classList.remove('lt-over');
drop.ondrop=e=>{
  e.preventDefault();drop.classList.remove('lt-over');
  const files=[...e.dataTransfer.files];
  if(files.length===1&&files[0].name.toLowerCase().endsWith('.gbframes'))open(files[0]);
  else add(files);
};
document.addEventListener('paste',e=>{
  if(e.defaultPrevented||e.target.closest('input,textarea,[contenteditable]')||document.querySelector('dialog[open]'))return;
  const files=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));
  if(files.length){e.preventDefault();add(files)}
});
get('save').onclick=()=>run(()=>{
  download('take.gbframes',pack(state));state.dirty=false;
  tell('Take download requested · Check that it saved before leaving.');
});
get('size').onchange=()=>metrics(t);
get('still').onclick=()=>run(async()=>{
  const c=board(t.width,t.height);
  draw(c.getContext('2d'),t,t.exposures[state.index],state.pictures);
  download('pose-'+(state.index+1)+'.png',await png(c));
});
get('sheet').onclick=()=>run(async()=>{
  const size=Number(get('size').value);
  download('sprites-'+size+'.png',await png(sheet(t,state.pictures,size)));
});
get('timing').onclick=()=>run(()=>{
  const size=Number(get('size').value);
  download('sprites-'+size+'.json',new Blob([JSON.stringify(spriteMap(t,size),null,2)],{type:'application/json'}));
});
updateDesk=projectDesk(run,loadFile,()=>state);
refresh();
