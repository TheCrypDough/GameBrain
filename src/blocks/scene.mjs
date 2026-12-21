import {restore,edit} from './volume.mjs';
import {createStage,orbit} from './stage.mjs';
import {controls} from './input.mjs';
import {walker} from './walker.mjs';
import {bench} from './bench.mjs';
import {projectPanel} from './project.mjs';
import {editingUI,fileTools,movie,save} from './tools.mjs';

const $=id=>document.getElementById(id);
const canvas=$('scene');
const format=n=>n.toLocaleString('en-US');
let timer;
function notify(text,persist=false){
  clearTimeout(timer);$('notice').textContent=text;
  if(!persist&&text)timer=setTimeout(()=>notify(''),3600);
}
function start(){
  const state=JSON.parse($('seed').textContent),{cell}=state;
  const world=restore(state.blocks);
  fileTools(canvas,world,cell);
  if(document.querySelector('meta[name="studio"]')){
    $('back').href=location.pathname.split('/blocks/')[0];
    $('back').hidden=false;$('brand').hidden=true;
  }
  const engine=createStage(canvas,world),body=walker(world,cell);
  if(['clear','warm','cool'].includes(state.light)){
    $('light').value=state.light;
    engine.light(state.light);
  }
  let dish=engine.initial(),view=dish,mode='orbit',at=0,time=0;
  if(state.camera)Object.assign(dish,state.camera);
  let refresh=()=>{};
  let changed=true,locked=false,active=true,tool,hovered=null,count=0;
  let last=0,animation=0,paused=false;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const history=[],later=[];
  function viewChanged(){
    hovered=null;engine.marker(null);changed=true;
    if(mode==='orbit')refresh();
  }
  function summary(){
    count=world.data.reduce((sum,v)=>sum+(v?1:0),0);
    $('count').textContent=format(count)+' blocks · '+format(engine.faces())+' faces';
    $('meta').textContent=Math.round(cell*100)+' cm per block · Open roof';
    $('undo').disabled=locked||!history.length;
    $('redo').disabled=locked||!later.length;
  }
  function aim(at){
    if(locked||mode==='fly')return;
    hovered=at;
    engine.marker(at?engine.target(...at):null,tool.mode,tool.radius);
  }
  tool=editingUI(()=>aim(hovered));
  const movement=controls(canvas,{view:()=>locked||mode==='fly'?null:view,
    update:viewChanged,hover:aim,walk:body.move,tap});
  function setMode(next){
    if(locked)return;
    if(next==='walk'){
      const start=body.spawn();
      if(!start){notify('No clear footing. Try undoing a cut.');return;}
      view=start;notify('Move with WASD or hold an arrow. Drag to look around.');
    }
    if(next==='orbit'){view=dish;notify('');}
    if(next==='fly'){view={...dish};at=performance.now();notify('One orbit · 10 seconds');}
    mode=next;viewChanged();movement.clear();
    for(const id of ['orbit','walk','fly'])$(id).setAttribute('aria-pressed',String(id===mode));
    $('zoom').hidden=mode!=='orbit';$('play').hidden=mode!=='fly';$('pad').hidden=mode!=='walk';
    $('aim').hidden=mode==='fly'||tool.mode==='look';
    canvas.focus({preventScroll:true});
  }
  const controlsSelector='#content button,#content select,#content input';
  function lock(){
    locked=true;
    movement.clear();engine.marker(null);
    for(const el of document.querySelectorAll(controlsSelector)){
      if(el.id==='cancel'||el.id==='finish')continue;
      el.disabled=true;
    }
    $('aim').hidden=true;
    $('views').hidden=$('pad').hidden=$('zoom').hidden=true;
  }
  function unlock(){
    for(const el of document.querySelectorAll(controlsSelector))el.disabled=false;
    locked=false;$('views').hidden=false;
    setMode('orbit');summary();refresh();
  }
  const film=movie(canvas,msg=>{unlock();notify(msg);});
  const test=bench({engine,world,canvas,light:$('light'),lock,unlock,save,notify:text=>notify(text,true),
    initial:state.test,refresh:()=>refresh()});
  refresh=projectPanel({state,world,test,lock,unlock,busy:()=>locked,
    camera:()=>({yaw:dish.yaw%(2*Math.PI),tilt:dish.tilt,scale:dish.scale})});
  function recover(){
    if(mode==='walk'&&!body.valid(view)){
      setMode('orbit');
      notify('The edit changed your footing. Choose Walk to start again.');
    }
  }
  function apply(list,to){
    if(!list.length)return false;
    try{engine.change(world);}
    catch(error){
      for(const [i,v] of list)world.put(i,v);
      engine.change(world);notify(error.message);return false;
    }
    to.push(list);
    let n=0;
    for(let i=to.length-1;i>=0;i--){
      n+=to[i].length;
      if(n>90000||to.length-i>60){to.splice(0,i+1);break;}
    }
    test.clear();refresh(true);viewChanged();summary();recover();
    return true;
  }
  function replay(from,to){
    if(locked||!from.length)return;
    const changes=from.pop();
    const opposite=changes.map(([i,v])=>{
      const old=world.data[i];world.put(i,v);return [i,old];
    });
    if(!apply(opposite,to))from.push(changes);
    summary();
  }
  function tap(at){
    if(locked||mode==='fly'||$('save-dialog').open)return;
    if(tool.mode==='look'){notify('Choose Cut, Add or Paint to edit. Drag to look around.');return;}
    const hit=engine.target(...at);
    if(!hit){notify('Choose a block on the island.');return;}
    const list=edit(world,hit,tool.mode,tool.color,tool.radius,$('floor').checked);
    if(!list.length){notify(tool.mode==='cut'&&$('floor').checked?'Ground is protected. Uncheck it to dig.':'No change here. Try a different face.');return;}
    if(!world.data.some(Boolean)){
      for(const [i,v] of list)world.put(i,v);
      notify('Keep one block to build from.');return;
    }
    notify('');
    if(apply(list,history)){later.length=0;summary();}
  }

  $('undo').onclick=()=>replay(history,later);
  $('redo').onclick=()=>replay(later,history);
  $('home').onclick=()=>{dish=engine.initial();setMode('orbit');};
  $('spawn').onclick=()=>setMode('walk');
  for(const id of ['orbit','walk','fly'])$(id).onclick=()=>setMode(id);
  $('light').onchange=e=>{engine.light(e.target.value);test.clear();};
  for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{
    if(mode==='fly')setMode('orbit');
    for(const item of document.querySelectorAll('[data-tab]')){
      $(item.dataset.tab).hidden=b!==item;
      item.setAttribute('aria-pressed',String(b===item));
    }
    if(b.dataset.tab==='test')document.querySelector('[data-tool=look]').click();
  };
  $('record').onclick=()=>{
    view={...dish};engine.marker(null);engine.draw(view,time);
    if(film.start()){
      lock();at=performance.now();notify('Recording orbit…',true);
    }
  };
  $('finish').onclick=()=>{if(film.running())film.stop(true);else setMode('orbit');};
  document.addEventListener('visibilitychange',()=>{
    paused=document.hidden;
    if(paused&&film.running())film.stop(true);
    if(!paused){last=0;changed=true;}
  });
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();active=false;film.stop(true);test.stop();
    notify('Graphics paused. Save the HTML to preserve your blocks.',true);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    active=true;engine.change(world,true);changed=true;notify('Graphics restored.');
  });
  new ResizeObserver(()=>{if(film.running()&&engine.resize())film.stop(true);changed=true;}).observe(canvas);
  function frame(now){
    const dt=last?Math.min(.08,Math.max(0,(now-last)/1000)):0;
    last=now;
    if(!paused&&active&&!test.running()){
      movement.tick(dt);
      time+=dt;
      if(mode==='fly'){
        const portion=Math.max(0,Math.min(1,(now-at)/10000));
        view=orbit(dish,portion);
        if(portion===1){
          if(film.running())film.stop();
          else {setMode('orbit');notify('Orbit complete.');}
        }
        changed=true;
      }
      const water=!reduce.matches&&now-animation>=100;
      if(changed||water||engine.pending()){
        engine.draw(view,reduce.matches?0:time);
        changed=false;animation=now;
      }
    }
    requestAnimationFrame(frame);
  }
  notify('');summary();frame(performance.now());
  if($('private-tab')&&location.hash==='#project')$('private-tab').click();
}

try{start();}
catch{notify('This view needs WebGL 2 and a current browser. Reopen a complete workshop file.',true);}
