import {readLand,landSettings,readView} from './plan.mjs';
import {createGrid,landscapePlants} from './grid.mjs';
import {landscapeScene} from './scene.mjs';
import {sampleEnvironment} from '../environment/sampler.mjs';
import {arrival,changeFlight,clamp,distance,bearing,face,survey,travel} from './traversal.mjs';
import {trailMap} from './compass.mjs';
import {tripControls} from './trip-controls.mjs';

export function fieldTrip(root){
  const el=key=>root.querySelector('[data-tr-'+key+']');
  const screen=el('screen'),map=el('map');
  const portable=!!root.dataset.tripData;
  const angles=[24,35,50,85];
  let site,player,scene,grid,plan,data,mapView,manifest;
  let opened=false,paused=true,last,request=0,time=0,lens=0,fast=false;
  function schedule(){
    if(!request&&opened)request=requestAnimationFrame(update);
  }
  function pause(){
    controls.reset();
    paused=true;
    el('time').textContent='Resume';
  }
  function play(){
    if(!opened||!paused)return;
    paused=false;
    last=performance.now();
    el('time').textContent='Pause';
    schedule();
  }
  function toggle(){if(paused)play();else pause();}
  function turn(dx,dy){
    player.heading=(player.heading+dx+360)%360;
    player.pitch=clamp(player.pitch+dy,-77,77);
    schedule();
  }
  function mode(){
    el('flight').textContent=player.flying?'Land':'Fly';
    for(const b of root.querySelectorAll('[data-tr-go="up"],[data-tr-go="down"]'))b.hidden=!player.flying;
  }
  function flight(){
    if(!opened)return;
    controls.reset();
    changeFlight(player,site);
    el('note').textContent=player.blocked;
    mode();
    schedule();
  }
  function move(input,dt){
    const hit=travel(player,site,sampleEnvironment(plan.profile,time),input,dt);
    if(!hit)return;
    const done=player.index===site.route.length;
    el('note').textContent=done?'All three stops reached. Keep exploring.':hit+' reached. Face the next stop.';
    el('face').textContent=done?'Face start':'Face stop';
  }
  function nudge(name){
    const step=(a,b)=>Number(name===a)-Number(name===b);
    move({forward:step('forward','back'),right:step('right','left'),lift:step('up','down'),boost:fast},.083);
    schedule();
  }
  const controls=tripControls(root,screen,{live:()=>opened,play,turn,flight,toggle,nudge});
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
    scene.render({data,plan,grid,state:weather,view:{...player,lens:angles[lens]}});
    state();
  }
  function update(now){
    request=0;
    if(!opened)return;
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
  function reset(){
    player=arrival(site);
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
    cancelAnimationFrame(request);
    request=0;
  }
  function enter(recipe){
    close();
    manifest=recipe;
    data=readLand(recipe);
    plan=landSettings(data);
    grid=createGrid(plan);
    const plants=landscapePlants(grid,plan);
    site=survey(grid,plan,plants);
    mapView=trailMap(map,site);
    scene??=landscapeScene(screen);
    scene.setGrid(grid);
    scene.setPlants(plants);
    opened=true;
    reset();
    draw();
    if(!portable)root.showModal();
    screen.focus({preventScroll:true});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)play();
  }
  if(!portable){
    el('exit').onclick=()=>root.close();
    root.onclose=close;
  }
  el('time').onclick=toggle;
  el('reset').onclick=()=>{if(opened)reset();};
  el('flight').onclick=flight;
  el('face').onclick=()=>{if(opened){face(player,site);schedule();}};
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
