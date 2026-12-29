import {readLand,landSettings,readView} from './plan.mjs';
import {createGrid,landscapePlants} from './grid.mjs';
import {landscapeScene} from './scene.mjs';
import {sampleEnvironment} from '../environment/sampler.mjs';
import {arrival,changeFlight,clamp,distance,bearing,face,survey,travel} from './traversal.mjs';
import {addPlayer} from './traveller.mjs';
import {advanceStride,followEye,strideState} from './stride.mjs';
import {trailMap} from './compass.mjs';
import {playEvents,move as reportMove} from '../levels/film.mjs';
import {tripControls} from './trip-controls.mjs';

export function fieldTrip(root,recording){
  const el=key=>root.querySelector('[data-tr-'+key+']');
  const screen=el('screen'),map=el('map');
  const portable=!!root.dataset.tripData;
  const angles=[24,35,50,85];
  let site,player,scene,grid,plan,data,mapView,manifest,step,angle=0;
  const views=['Follow','Portrait','First person'];
  let opened=false,paused=true,last,request=0,time=0,lens=0,fast=false;
  const shown=new Set();
  let screening=false,resumeAfterCut=false;
  // Commit the world change first. Returning from a clip must not repeat a
  // movement step, a stop or a lens change, whether the viewer skips or waits.
  function cue(name){
    if(!portable||shown.has(name)||screening)return;
    shown.add(name);
    resumeAfterCut=!paused;
    if(!playEvents([name],()=>{
      screening=false;
      if(!opened)return;
      controls.reset();
      if(resumeAfterCut&&!document.hidden)play();
      resumeAfterCut=false;
      schedule();
    }))return;
    screening=true;
    pause(true);
    schedule();
  }
  function schedule(){
    if(!request&&opened)request=requestAnimationFrame(update);
  }
  function pause(forCut=false){
    if(!forCut)resumeAfterCut=false;
    shots?.pause();
    controls.reset();
    paused=true;
    el('time').textContent='Resume';
  }
  function play(){
    if(!opened||screening||!paused)return;
    paused=false;
    last=performance.now();
    el('time').textContent='Pause';
    schedule();
  }
  function toggle(){if(paused)play();else pause();}
  function turn(dx,dy){
    player.heading=((player.heading+dx)%360+360)%360;
    player.pitch=clamp(player.pitch+dy,-77,77);
    if(portable&&(dx||dy))reportMove('Look','Changed camera');
    schedule();
  }
  function mode(){
    el('flight').textContent=player.flying?'Land':'Fly';
    for(const b of root.querySelectorAll('[data-tr-go="up"],[data-tr-go="down"]'))b.hidden=!player.flying;
  }
  function flight(){
    if(!opened)return;
    controls.reset();
    const flying=player.flying;
    changeFlight(player,site);
    advanceStride(step,player,player,0,{});
    if(portable&&player.flying!==flying){
      reportMove(player.flying?'Take off':'Land',player.flying?'Flying':player.swimming?'Swimming':'Walking');
      cue(player.flying?'takeoff':'landing');
    }
    el('note').textContent=player.blocked;
    mode();
    schedule();
  }
  function move(input,dt){
    const before={east:player.east,north:player.north};
    const hit=travel(player,site,sampleEnvironment(plan.profile,time),input,dt);
    advanceStride(step,player,before,dt,input);
    if(portable&&(input.forward||input.right||input.lift&&player.flying))
      reportMove('Travel',hit?'Reached stop '+player.index:player.blocked?'Obstacle':'In play');
    if(!hit)return;
    const done=player.index===site.route.length;
    el('note').textContent=done?'All three stops reached. Keep exploring.':hit+' reached. Face the next stop.';
    el('face').textContent=done?'Face start':'Face stop';
    cue('stop-'+player.index);
  }
  function nudge(name){
    const step=(a,b)=>Number(name===a)-Number(name===b);
    move({forward:step('forward','back'),right:step('right','left'),lift:step('up','down'),boost:fast},.083);
    schedule();
  }
  const shots=recording?.({
    freeze:()=>{pause();draw();},
    pose:()=>({...player,lens:angles[lens]}),
    paint:({view,second})=>scene.render({data,plan,grid,style:manifest.style,state:sampleEnvironment(plan.profile,second),view}),
    restore:()=>draw()
  });
  const controls=tripControls(root,screen,{live:()=>opened&&!screening&&!shots?.active(),play,turn,flight,toggle,nudge});
  function state(){
    const target=site.route[player.index];
    el('goal').textContent=target?`${player.index+1} / 3 · ${target.name}`:'3 / 3 · Route complete';
    const degrees=((bearing(player,target??site.start)-player.heading)%360+540)%360-180;
    const way=Math.abs(degrees)<6?'Ahead':(degrees>0?'Right ':'Left ')+Math.abs(Math.round(degrees))+'°';
    const metres=Math.round(distance(player,target??site.start));
    el('range').textContent=(target?'':'Start · ')+metres+' m · '+way;
    const where=player.flying?'Flying':player.swimming?'Swimming':'Walking';
    const f=Math.round;
    el('state').textContent=`${where} · E ${f(player.east)} · N ${f(player.north)} · ${f(player.up)} m · ${player.blocked}`;
    if(!map.hidden)mapView(player);
  }
  function draw(){
    const weather=sampleEnvironment(plan.profile,time);
    const subject=manifest.player&&angle!==2?{player,step,site}:null;
    const view=subject?followEye(player,site,angles[lens],angle===1):{...player,lens:angles[lens]};
    scene.render({data,plan,grid,style:manifest.style,state:weather,view,subject});
    if(manifest.player){
      el('gesture').disabled=angle===2||player.swimming||player.flying;
      el('gesture').setAttribute('aria-pressed',String(step.acting));
      el('gesture').textContent=step.acting?'Stop action':'Perform';
    }
    state();
  }
  function update(now){
    request=0;
    if(!opened||shots?.active())return;
    if(!paused){
      const step=Math.max(0,Math.min(.2,(now-last)/1000));
      time+=step;
      last=now;
      const input=controls.read();
      if(input.pan||input.tilt)turn(input.pan*step*95,input.tilt*step*76);
      move({...input,boost:fast||input.boost},step);
      schedule();
    }
    draw();
  }
  function setView(){
    el('performer').hidden=el('actor-help').hidden=!manifest.player;
    root.querySelector('.tr-cross').hidden=angle!==2;
    el('camera').textContent=views[angle];
    el('camera').setAttribute('aria-label',views[angle]+'. Switch to '+views[(angle+1)%3]);
    screen.setAttribute('aria-label',views[angle]+' view. Drag to look around.');
  }
  function reset(){
    shown.clear();
    player=arrival(site);
    player.onFoot=!!manifest.player;
    step=strideState(player);
    angle=manifest.player?0:2;
    setView();
    time=readView(manifest).clock;
    controls.reset();
    mode();
    el('face').textContent='Face stop';
    el('note').textContent='Follow the gold stops or explore freely.';
    el('lens').textContent=angles[lens]+' mm';
    schedule();
  }
  function close(){
    pause();
    opened=false;
    shots?.close();
    cancelAnimationFrame(request);
    request=0;
  }
  function enter(recipe,design=false){
    close();
    manifest=recipe;
    data=readLand(recipe);
    plan=landSettings(data);
    grid=createGrid(plan);
    const plants=landscapePlants(grid,plan);
    site=survey(grid,plan,plants);
    shots?.reset(recipe,site);
    mapView=trailMap(map,site);
    scene??=landscapeScene(screen);
    scene.setPlayer(manifest.player?world=>addPlayer(world,manifest.player.figure):null);
    scene.setGrid(grid);
    scene.setPlants(plants,recipe.surface);
    opened=true;
    reset();
    try{draw();}
    catch(error){
      close();
      scene.dispose();
      scene=null;
      throw error;
    }
    if(!portable)root.showModal();
    screen.focus({preventScroll:true});
    if(design&&shots)shots.plan();
    else if(!matchMedia('(prefers-reduced-motion: reduce)').matches)play();
  }
  if(!portable){
    el('exit').onclick=()=>root.close();
    root.onclose=close;
  }
  el('camera').onclick=()=>{
    if(!opened||!manifest.player)return;
    angle=(angle+1)%3;
    if(angle===2)step.acting=false;
    setView();
    schedule();
  };
  el('gesture').onclick=()=>{
    if(!opened||!manifest.player||player.flying||player.swimming||angle===2)return;
    step.acting=!step.acting;
    step.pose=step.acting?'perform':'still';
    step.age=0;
    play();
    schedule();
  };
  el('time').onclick=toggle;
  el('reset').onclick=()=>{if(opened)reset();};
  el('flight').onclick=flight;
  el('face').onclick=()=>{if(opened){face(player,site);step.face=player.heading;schedule();}};
  el('speed').onclick=()=>{
    fast=!fast;
    el('speed').setAttribute('aria-pressed',String(fast));
  };
  el('map-toggle').onclick=()=>{
    map.hidden=!map.hidden;
    el('map-toggle').setAttribute('aria-pressed',String(!map.hidden));
    schedule();
  };
  el('lens').onclick=()=>{
    lens=(lens+1)%angles.length;
    if(portable){
      reportMove('Lens',angles[lens]+' mm');
      cue('lens');
    }
    el('lens').textContent=angles[lens]+' mm';
    schedule();
  };
  el('photo').onclick=()=>{
    if(!opened)return;
    pause();
    draw();
    screen.toBlob(blob=>{
      if(!blob){el('note').textContent='Could not save this view.';return;}
      const link=document.createElement('a');
      link.download='field-trip-'+angles[lens]+'mm.png';
      link.href=URL.createObjectURL(blob);
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
  };
  screen.addEventListener('webglcontextlost',()=>{
    close();
    el('note').textContent='3D view interrupted. Reopen the landscape to try again.';
  });
  window.addEventListener('blur',()=>{if(opened)pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&opened)pause();});
  window.addEventListener('pagehide',event=>{
    if(opened)pause();
    if(!event.persisted){close();scene?.dispose();}
  });
  return enter;
}
