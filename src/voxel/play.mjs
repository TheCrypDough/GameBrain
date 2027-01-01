import {move,playEvents,screening} from '../levels/film.mjs';
import {index,layout,spot,height,side,editable,change} from './track.mjs';
import {location,stand,walk,route,start,path} from './walk.mjs';
import {summit,mapPanel} from './map.mjs';
import {islandScene} from './scene.mjs';
import {ink} from '../blocks/palette.mjs';

export function island(root,data,edit=null){
  const el=k=>root.querySelector('[data-vx'+(k?'-'+k:'')+']');
  const shell=el(''),view=el('view'),note=el('note'),stats=el('stats');
  const picture=el('picture'),map=el('map'),how=el('how'),run=el('run');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const direction=['↑','→','↓','←'];
  const drawMap=mapPanel(map,pick);
  let idle=0;
  let world=layout(data),state=start(world),mode=!edit,angle=0,selected=summit(world.volume,16,16);
  let guided=0,pending=[],jump=false,facing=0,step=null,after=0,frame=0,scene,clock=0,issue='';
  const current=()=>mode?state.at:selected;
  const point=()=>world.points[state.next];
  const label=at=>Object.keys(ink).find(key=>ink[key]===world.volume.data[at]);
  const valid=()=>scene&&view.value!=='Map';
  const focus=()=>{(valid()?picture:map).focus({preventScroll:true});};
  const project=()=>edit?.changed(world.rules.edits);
  const center=()=>location(current());
  const turn=()=>valid()?angle:0;
  const viewDirection=action=>direction[(action+turn())%4];
  const localDir=d=>(d+4-turn())%4;
  function select(i){
    selected=i;
    const [x,y,z]=spot(i),site=world.points.find(p=>Math.abs(x-p.x)<=1&&Math.abs(z-p.z)<=1);
    el('position').textContent=x+', '+y+', '+z+' · '+label(i);
    note.textContent=site?'Protected · '+site.label:'Block '+(x+1)+' of '+side+' east, '+(z+1)+' south · layer '+y;
    el('count').textContent=data.edits.length+' changed';
    update();
  }
  function warn(error){
    el('warning').hidden=false;el('warning').textContent=error;
  }
  function fallback(){
    scene=null;view.value='Map';view.disabled=true;
    warn('WebGL 2 is unavailable. Continue on the map. The same movement and block edits apply.');
    angle=0;
  }
  try{scene=islandScene(picture,world);}catch{fallback();}
  picture.addEventListener('webglcontextlost',()=>{fallback();update();});
  function draw(){
    if(!valid())return false;
    const at=location(state.at),player={...at,ground:at.y};
    let stride=0;
    if(step){
      const {start,from,duration,leap}=step,amount=Math.min(1,(clock-start)/duration);
      const t=amount*amount*(3-2*amount);
      for(const k of ['x','y','z'])player[k]=from[k]+(at[k]-from[k])*t;
      player.ground=player.y;
      const hop=Math.sin(Math.PI*amount);
      if(leap){
        const peak=from.y+world.rules.rise;
        player.y=peak-(peak-(amount<.5?from.y:at.y))*(2*amount-1)**2;
      }else player.y+=hop*.14;
      stride=hop*(state.steps%2?1:-1)*1.6;
      if(amount>=1)step=null;
    }
    const result=scene.render(world,{view:view.value,angle,center:mode?player:center(),player,
      next:state.next,selected:mode?null:selected,facing,stride,clock:reduced?0:clock});
    const text=mode?progress():
      result.drawn+' chunks · '+(issue||'Route open');
    if(text!==stats.textContent)stats.textContent=text;
    return result.pending;
  }
  function schedule(){if(!frame&&!document.hidden)frame=requestAnimationFrame(tick);}
  function tick(now){
    frame=0;
    if(screening())return;
    clock=now/1000;
    if(pending.length&&clock>=after)advance(pending.shift(),true);
    if(draw()||step||pending.length)schedule();
    else if(valid()&&!reduced&&!idle)idle=setTimeout(()=>{idle=0;schedule();},65);
  }
  function progress(){
    const count=(n,label)=>n+' '+label+(n===1?'':'s');
    return count(state.steps,'move')+' · '+count(state.jumps,'jump')+' · '+count(state.crossings,'seam');
  }
  function update(){
    shell.classList.toggle('vx-flat',!valid());
    picture.hidden=!valid();
    for(const key of ['left','right'])el(key).disabled=!valid();
    if(!valid()){
      step=null;
      stats.textContent=mode?progress():issue||'Route open';
    }
    run.textContent=pending.length?'Take over':mode&&point()?'Walk to gate':mode?'Replay route':'Watch route';
    el('jump').setAttribute('aria-pressed',String(jump));
    el('jump').textContent=jump?'Jump ready':'Jump';
    drawMap(world,current(),state.next,mode);
    schedule();
  }
  function prompt(){
    const goal=point();
    if(!goal){pending=[];note.textContent='Gate reached · 3 lights · '+state.steps+' moves';return;}
    const {x,z}=location(state.at),dx=goal.x-x,dz=goal.z-z;
    const way=(v,i)=>v?viewDirection(v>0?i:i+2)+Math.abs(v)+'NESW'[(v>0?i:i+2)%4]:'';
    note.textContent=goal.label+' · '+[way(dx,1),way(dz,2)].filter(Boolean).join(' ')+' · '+(state.next-1)+'/3';
  }
  function advance(action,automatic=false){
    if(screening())return;
    const before=state.next;
    const from=location(state.at);
    if(!walk(world,state,action)){
      pending=[];note.textContent='Blocked · try another direction or use Next step.';
    }else{
      if(automatic)guided++;
      facing=action%4;
      const duration=action>=4?.32:.18;
      step=valid()&&!reduced?{start:clock,from,duration,leap:action>=4}:null;
      after=clock+duration;
      prompt();
      move(action>=4?'Jump':'Walk',point()?'On island':'At the gate');
      if(state.next!==before)playEvents([point()?'light-'+before:'won'],schedule);
    }
    jump=false;update();
  }
  function cancel(){
    if(pending.length){pending=[];prompt();update();}
  }
  function reset(play){
    guided=0;pending=[];jump=false;step=null;state=start(world);mode=play;facing=angle=0;
    if(scene)view.value=mode?'Close':'Island';
    shell.classList.toggle('vx-play',mode);
    if(edit){
      el('play').hidden=mode;el('edit').hidden=mode;el('back').hidden=!mode;
    }
    el('pads').hidden=!mode;el('reset').hidden=!mode;
    how.textContent=mode?'Reach lights 1, 2 and 3 in order, then walk through G. Move with WASD or arrows. Choose Jump or press Space before a direction to travel two blocks. Tap a block to walk there. Arrows follow the camera. Map keys always use north up.':
      'Select a block. Choose Close or Top to inspect it. The map shows chunk boundaries. Watch route tries your current island.';
    if(mode){prompt();update();}else select(selected);
  }
  function guide(){
    if(pending.length){cancel();focus();return;}
    if(!mode||!point())reset(true);
    const trial=route(world,state.at,state.next);
    if(trial.issue)note.textContent=trial.issue+' Return to the last light to try again.';
    else{pending=trial.actions;after=0;}
    update();focus();
  }
  function request(at){
    if(!mode){select(at);return;}
    if(!point())return;
    cancel();
    const steps=path(world,state.at,at);
    if(!steps){note.textContent='No clear landing. Pick a different block.';return;}
    pending=steps;after=0;
    if(steps.length)note.textContent='Walking · '+steps.length+' moves';
    else prompt();
    update();
  }
  function pick(x,z){
    request(summit(world.volume,x,z));
  }
  function rotate(delta){angle=(angle+delta+4)%4;if(mode)prompt();update();}
  function go(dir,leap=false,northUp=false){
    const which=northUp?dir:localDir(dir);
    if(mode){
      if(!point())return;
      cancel();advance(which+(jump||leap?4:0));
    }else{
      const {x,z}=center(),a=x+[0,1,0,-1][which],b=z+[-1,0,1,0][which];
      if(a>=0&&a<side&&b>=0&&b<side)pick(a,b);
    }
  }
  function adjust(delta){
    const [x,y,z]=spot(selected);
    if(y+delta>=0&&y+delta<height)select(index(x,y+delta,z));
  }
  function modify(action){
    if(mode)return;
    const mat=ink[el('paint').value],v=world.volume;
    let target=selected;
    if(action==='add'){
      const [x,y,z]=spot(selected);
      if(y===height-1||v.get(x,y+1,z)){note.textContent='Choose a free space above the block.';return;}
      target=index(x,y+1,z);
    }
    const value=action==='restore'?null:action==='cut'?0:mat;
    if(!editable(target)){note.textContent='Keep camp, lights, the gate and the base clear.';return;}
    try{
      change(world,target,value);project();
      issue=route(world).issue;
      select(target);
    }catch(error){note.textContent=error.message;}
  }
  function key(e){
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const k=e.key.toLowerCase(),d=['arrowup','arrowright','arrowdown','arrowleft','w','d','s','a'].indexOf(k);
    if(d>=0)go(d%4,e.shiftKey,e.currentTarget===map);
    else if(k===' '&&mode){if(!e.repeat)el('jump').click();}
    else if(k==='escape')cancel();
    else if(!mode&&k==='pageup')adjust(1);
    else if(!mode&&k==='pagedown')adjust(-1);
    else if(!mode&&k==='enter')modify('dye');
    else if(!mode&&k==='delete')modify('cut');
    else return;
    e.preventDefault();
  }
  picture.onkeydown=map.onkeydown=key;
  picture.onclick=e=>{
    const index=scene?.hit(e);
    if(index!=null)request(index);
  };
  view.onchange=()=>{if(mode)prompt();update();focus();};
  el('left').onclick=()=>rotate(-1);el('right').onclick=()=>rotate(1);
  run.onclick=guide;
  el('reset').onclick=()=>{reset(true);focus();};
  el('hint').onclick=()=>{
    cancel();
    if(!point())return;
    const leg=path(world,state.at,stand(point()));
    note.textContent=leg?'Next move · '+(leg[0]>=4?'Jump ':'Step ')+viewDirection(leg[0])+' · map '+['North','East','South','West'][leg[0]%4]:'No route here. Return to the last light.';
  };
  el('recover').onclick=()=>{
    if(!point())return;
    cancel();state.at=stand(world.points[state.next-1]);jump=false;step=null;prompt();update();focus();
  };
  el('jump').onclick=()=>{cancel();jump=!jump;update();focus();};
  for(const pad of root.querySelectorAll('[data-vx-dir]'))pad.onclick=()=>go(Number(pad.dataset.vxDir));
  root.closest('main')?.addEventListener('gamebrain:guide',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else schedule();});
  new ResizeObserver(schedule).observe(shell);
  if(edit){
    el('play').onclick=()=>{reset(true);focus();};
    el('back').onclick=()=>{reset(false);focus();};
    el('higher').onclick=()=>adjust(1);el('lower').onclick=()=>adjust(-1);
    el('top').onclick=()=>{const [x,,z]=spot(selected);pick(x,z);};
    el('seam').onclick=()=>{if(scene)view.value='Close';pick(16,16);focus();};
    for(const key of ['add','cut','dye','restore'])el(key).onclick=()=>modify(key);
    issue=route(world).issue;
  }
  reset(mode);
  function readout(){
    if(!state.steps)return null;
    const label=guided===state.steps?'Auto walk':guided?'Assisted playtest':'Playtest';
    const help=guided&&guided!==state.steps?', '+guided+' automatic':'';
    return [label,progress()+help+', '+Math.min(3,state.next-1)+'/3 lights'+(point()?'':', gate reached')];
  }
  return {pause:cancel,readout,photograph:take=>valid()?scene.photograph(take):null,volume:()=>world.volume,sync(){
    world=layout({...data,title:'Island'});issue=route(world).issue;
    if(mode)reset(false);
    else select(selected);
  }};
}
