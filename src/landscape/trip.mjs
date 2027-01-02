import {driveDesk} from './ride-desk.mjs';
import {readLand,landSettings,readView} from './plan.mjs';
import {createGrid,landscapePlants} from './grid.mjs';
import {landscapeScene} from './scene.mjs';
import {sampleEnvironment} from '../environment/sampler.mjs';
import {arrival,changeFlight,clamp,distance,bearing,face,survey,travel} from './traversal.mjs';
import {addCast} from './traveller.mjs';
import {partner} from './partner.mjs';
import {meeting} from './meeting.mjs';
import {advanceStride,followEye,strideState} from './stride.mjs';
import {trailMap} from './compass.mjs';
import {playEvents,move as reportMove} from '../levels/film.mjs';
import {tripControls} from './trip-controls.mjs';
import {cameraFrames,lenses as angles} from './shots.mjs';
import {openingPlayer,arrivalView} from './opening-player.mjs';

export function fieldTrip(root,recording,mountTrim){
  const el=key=>root.querySelector('[data-tr-'+key+']');
  const screen=el('screen'),map=el('map');
  const portable=!!root.dataset.tripData;
  let race,plants,raceOpening=false;
  let site,player,scene,grid,plan,data,mapView,manifest,step,angle=0;
  const views=['Follow','Portrait','First person'];
  let opened=false,paused=true,last,request=0,time=0,lens=angles[0],fast=false;
  let movie=null,previousControls,bookmark=null;
  const back=el('back-shot');
  function clearMark(){
    bookmark=null;
    back.hidden=true;
  }
  const lensText=()=>Number(lens.toFixed(2))+' mm';
  const shown=new Set();
  const events=[];
  let companion,journey;
  let screening=false,resumeAfterCut=false,withOpening=false;
  // Commit the world change first. Returning from a clip must not repeat a
  // movement step, a stop or a lens change, whether the viewer skips or waits.
  function cue(name){
    if(!portable||screening)return;
    if(name)events.push(name);
    const ready=events.splice(0).filter(id=>{
      if(shown.has(id))return false;
      shown.add(id);
      return true;
    });
    if(!ready.length)return;
    resumeAfterCut=!paused;
    if(!playEvents(ready,()=>{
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
    race?.stopReview();
    opening?.pause();
    shots?.pause();
    controls.reset();
    paused=true;
    if(!forCut)journey=null;
    el('time').textContent='Resume';
  }
  function play(){
    if(!opened||screening||opening?.active()||!paused||race?.reviewing()||race?.done())return;
    paused=false;
    last=performance.now();
    el('time').textContent='Pause';
    schedule();
  }
  function toggle(){if(paused)play();else pause();}
  function turn(dx,dy){
    if(race)return;
    journey=null;
    companion?.release();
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
    if(!opened||race)return;
    journey=null;
    controls.reset();
    const flying=player.flying;
    changeFlight(player,site);
    advanceStride(step,player,player,0,{});
    companion?.update(0,player.flying!==flying);
    if(portable&&player.flying!==flying){
      reportMove(player.flying?'Take off':'Land',player.flying?'Flying':player.swimming?'Swimming':'Walking');
      cue(player.flying?'takeoff':'landing');
    }
    el('note').textContent=player.blocked;
    mode();
    schedule();
  }
  function move(input,dt){
    if(race)return race.advance(input,dt,second=>sampleEnvironment(plan.profile,second));
    if(journey){
      if(input.forward||input.right||input.lift||input.boost||input.pan||input.tilt)journey=null;
      else{
        const stop=journey===companion.guest?1.85:8;
        const room=distance(player,journey)-stop;
        if(room<=.01){
          if(journey===companion.guest)flight();
          journey=null;
          return;
        }
        player.heading=(bearing(player,journey)+360)%360;
        input={forward:Math.min(1,room/(26*dt||1)),right:0,lift:0,boost:false};
      }
    }
    const before={east:player.east,north:player.north};
    const hit=travel(player,site,sampleEnvironment(plan.profile,time),input,dt);
    advanceStride(step,player,before,dt,input);
    if(portable&&(input.forward||input.right||input.lift&&player.flying))
      reportMove('Travel',hit?'Reached stop '+player.index:player.blocked?'Obstacle':'In play');
    if(companion){
      companion.update(dt,player.east!==before.east||player.north!==before.north);
      if(journey&&journey!==companion.guest&&journey!==companion.target())journey=null;
      if(!hit)cue();
    }
    if(!hit)return;
    const done=player.index===site.route.length;
    el('note').textContent=done?'All three stops reached. Keep exploring.':hit+' reached. Face the next stop.';
    el('face').textContent=done?'Face start':'Face stop';
    cue('stop-'+player.index);
  }
  function nudge(name){
    const step=(a,b)=>Number(name===a)-Number(name===b);
    move({forward:step('forward','back'),right:step('right','left'),lift:step('up','down'),boost:!race&&fast},.083);
    schedule();
  }
  const paint=({view,second})=>scene.render({data,plan,grid,style:manifest.style,state:sampleEnvironment(plan.profile,second),view});
  const opening=openingPlayer(root,paint,land);
  function land(last,index){
    if(!opened)return;
    if(raceOpening){
      time=last.second;
      startRace();
      return;
    }
    const result=arrivalView(site,last,manifest.guest);
    controls.reset();
    time=result.second;
    if(result.pose){
      Object.assign(player,result.pose);
      step=strideState(player);
      angle=2;
      // During a zoom the exact film lens can fall between the presets.
      lens=last.view.lens;
      el('lens').textContent=lensText();
      setView();mode();
    }
    el('note').textContent=companion?'Meet the visitor. Choose a reply or move to explore.':
      player.flying?'You have control. Fly toward the gold stop or land on clear ground.':
      'You have control. Move toward the first gold stop.';
    if(Number.isInteger(index)){
      bookmark=index;
      back.hidden=false;
      back.textContent='Back to picture '+(index+1);
    }
    if(movie||bookmark!==null){
      const moved=Math.abs(player.up-last.view.up)>.005;
      el('note').textContent=`Picture ${(movie?.index??bookmark)+1} · Weather ${time.toFixed(2)} s. `+
        (moved?'Height adjusted to stay clear of the ground, water or flight limit. ':'')+'Move to take control.';
    }
    draw();
    screen.focus({preventScroll:true});
    cue();
  }
  const shots=recording?.({
    freeze:()=>{pause();draw();},
    pose:()=>({...player,lens}),
    paint,
    restore:()=>draw(),
    invalidate:clearMark
  });
  const controls=tripControls(root,screen,{live:()=>opened&&!screening&&!race?.reviewing()&&!opening?.active()&&!shots?.active(),play,turn,flight,toggle,nudge});
  const panel=meeting(root,id=>{
    if(!companion||!opened||screening||opening?.active()||shots?.active())return;
    journey=null;
    const fly=id==='travel';
    const point=companion.act(fly?'guide':id);
    if(point){
      player.heading=(bearing(player,point)+360)%360;
      player.pitch=0;
      step.face=player.heading;
      if(angle===1){angle=0;setView();}
      if(fly){
        play();
        if(!player.flying)flight();
        journey=point;
      }
    }
    if(companion.frame(!!manifest.player&&angle!==2))step.face=bearing(player,companion.guest);
    if(portable)reportMove('Conversation',id);
    controls.reset();
    // Commit dialogue before playing a cut, even with a slow GPU or a
    // paused world. A second tap must see the new set of valid options.
    state();
    cue();
    schedule();
  });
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
    if(companion){
      const info=companion.status();
      if(journey){
        info.options=[{id:'cancel',label:'Stop flight'}];
        info.hint='Steer to take over.';
      }else if(info.options.some(row=>row.id==='guide')){
        info.options.unshift({id:'travel',label:companion.target()?'Fly to beacon':'Fly to partner'});
      }
      panel.draw(info);
    }
    if(!map.hidden)mapView(player,companion?.guest,companion?.target());
  }
  function draw(){
    if(race)return race.draw();
    const weather=sampleEnvironment(plan.profile,time);
    const subject=manifest.player&&angle!==2?{player,step,site}:null;
    const frame=companion?.frame(!!subject);
    root.querySelector('.tr-cross').hidden=angle!==2||!!frame;
    screen.parentElement.classList.toggle('tr-speaking',!!frame);
    const mapOn=!frame&&!map.hidden;
    if(el('map-toggle').getAttribute('aria-pressed')!==String(mapOn))
      el('map-toggle').setAttribute('aria-pressed',String(mapOn));
    const view=frame??(subject?followEye(player,site,lens,angle===1):{...player,lens});
    scene.render({data,plan,grid,style:manifest.style,state:weather,view,subject,guest:companion?.subject});
    if(manifest.player){
      el('gesture').disabled=angle===2||player.swimming||player.flying;
      el('gesture').setAttribute('aria-pressed',String(step.acting));
      el('gesture').textContent=step.acting?'Stop action':'Perform';
    }
    state();
  }
  function update(now){
    request=0;
    if(!opened||opening?.active()||shots?.active())return;
    if(!paused){
      const step=Math.max(0,Math.min(.2,(now-last)/1000));
      if(!race)time+=step;
      last=now;
      const input=controls.read();
      if(input.pan||input.tilt)turn(input.pan*step*95,input.tilt*step*76);
      move({...input,boost:!race&&!journey&&fast||input.boost},step);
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
    clearMark();
    if(withOpening||movie){
      fast=false;
      lens=angles[0];
      el('speed').setAttribute('aria-pressed','false');
    }
    shown.clear();
    player=arrival(site);
    player.onFoot=!!manifest.player;
    step=strideState(player);
    journey=null;
    events.length=0;
    panel.reset();
    companion=manifest.guest?partner(manifest.guest,player,site,id=>{if(portable)events.push(id);}):null;
    angle=manifest.player?0:2;
    if(companion?.frame(!!manifest.player))step.face=bearing(player,companion.guest);
    setView();
    time=readView(manifest).clock;
    controls.reset();
    mode();
    el('face').textContent='Face stop';
    el('note').textContent='Follow the gold stops or explore freely.';
    el('lens').textContent=lensText();
    schedule();
  }
  function loadCast(){
    scene.setPlayer(manifest.player||manifest.guest?world=>addCast(world,manifest):null);
    scene.setPlants(plants,manifest.surface);
  }
  const ride=el('ride');
  function leaveRace(){
    pause();
    race.close();
    race=null;
    if(!portable)raceOpening=false;
    ride.setAttribute('aria-pressed','false');
    ride.textContent='Race';
    setView();
    schedule();
  }
  const focus=()=>screen.focus({preventScroll:true});
  function startRace(){
    pause();
    const paint=(view,subject,second)=>scene.render({data,plan,grid,style:manifest.style,
      state:sampleEnvironment(plan.profile,second),view,subject});
    race=driveDesk(root,{mountTrim,scene,site,plants,surface:manifest.surface,paint,clock:time,pause,schedule,focus,restore:loadCast,
      crossing(name,result){
        if(!portable)return;
        reportMove(name==='rejoin'?'Return to gate':'Drive',result);
        if(name)cue(name);
      }
    });
    if(portable){
      ride.removeAttribute('aria-pressed');
      ride.hidden=!withOpening;
      ride.textContent='Replay opening';
    }else{
      ride.setAttribute('aria-pressed','true');
      ride.textContent='End race';
    }
    focus();
    schedule();
  }
  if(ride)ride.onclick=()=>{
    if(!opened||screening||shots?.active()||opening?.active())return;
    if(!race)return startRace();
    leaveRace();
    if(portable&&withOpening){reset();begin();}
    else focus();
  };
  function close(){
    if(race)leaveRace();
    pause();
    opened=false;
    opening?.cancel();
    shots?.close();
    cancelAnimationFrame(request);
    request=0;
  }
  const sequence=()=>shots?{...manifest,shots:shots.list()}:manifest;
  back.onclick=()=>{
    if(!opened||screening||opening?.active()||shots?.active()||bookmark===null)return;
    const at=bookmark;
    pause();
    reset();
    opening.start(sequence(),site,at);
  };
  function begin(){
    if(movie){
      pause();
      land(movie.frame);
      return;
    }
    if(withOpening){
      pause();
      const file=sequence();
      if(opening.start(raceOpening?{...file,race:true}:file,site))return;
    }
    if(raceOpening)return startRace();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)play();
    cue();
  }
  function enter(recipe,design=false){
    close();
    if(movie)({lens,fast}=previousControls);
    else if(!angles.includes(lens))lens=angles[0];
    movie=null;
    const index=design?.picture;
    const matching=index!==undefined;
    manifest=recipe;
    raceOpening=design==='race-opening'||!!(portable&&manifest.race);
    withOpening=!!opening&&(design==='opening'||design==='race-opening')&&!!(recipe.shots?.length||portable&&recipe.handoff?.length);
    data=readLand(recipe);
    plan=landSettings(data);
    grid=createGrid(plan);
    plants=landscapePlants(grid,plan);
    site=survey(grid,plan,plants);
    if(matching){
      const frame=Number.isInteger(index)&&cameraFrames(recipe,site)[index];
      if(!frame||recipe.guest||recipe.player)throw new Error('Select a frame of the scenery movie.');
      previousControls={lens,fast};
      movie={index,frame};
    }
    if(!portable){
      root.toggleAttribute('data-tr-film',matching);
      const desk=root.querySelector('.tr-shot-list');
      if(desk)desk.hidden=matching;
      const exit=el('exit');
      exit.dataset.defaultLabel??=exit.textContent;
      exit.textContent=matching?'Back to movie':exit.dataset.defaultLabel;
    }
    if(!matching)shots?.reset(recipe,site);
    mapView=trailMap(map,site);
    scene??=landscapeScene(screen);
    scene.setGrid(grid);
    loadCast();
    opened=true;
    el('speed').setAttribute('aria-pressed',String(fast));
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
    if(design==='race'&&ride)startRace();
    else if(design===true&&shots)shots.plan();
    else begin();
  }
  if(!portable){
    el('exit').onclick=()=>root.close();
    root.onclose=close;
  }
  el('camera').onclick=()=>{
    if(!opened||!manifest.player)return;
    companion?.release();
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
  el('reset').onclick=()=>{if(opened&&!screening&&!opening?.active()){
    if(race){
      shown.clear();
      events.length=0;
      return race.reset();
    }
    reset();
    if(withOpening||movie)begin();else cue();
  }};
  el('flight').onclick=flight;
  el('face').onclick=()=>{if(opened){companion?.release();face(player,site);step.face=player.heading;journey=null;schedule();}};
  el('speed').onclick=()=>{
    fast=!fast;
    el('speed').setAttribute('aria-pressed',String(fast));
  };
  el('map-toggle').onclick=()=>{
    const speaking=screen.parentElement.classList.contains('tr-speaking');
    if(speaking)companion?.release();
    map.hidden=!speaking&&!map.hidden;
    el('map-toggle').setAttribute('aria-pressed',String(!map.hidden));
    schedule();
  };
  el('lens').onclick=()=>{
    companion?.release();
    lens=angles.find(next=>next>lens)??angles[0];
    if(portable){
      reportMove('Lens',lensText());
      cue('lens');
    }
    el('lens').textContent=lensText();
    schedule();
  };
  el('photo').onclick=()=>{
    if(!opened)return;
    pause();
    draw();
    screen.toBlob(blob=>{
      if(!blob){el('note').textContent='Could not save this view.';return;}
      const link=document.createElement('a');
      link.download='field-trip-'+Number(lens.toFixed(2))+'mm.png';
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
