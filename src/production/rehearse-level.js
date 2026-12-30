import {exercises,replayInputs} from './level-input.mjs';

// Use the editor's display code. Only a named setting changes between
// panes. Nothing in the proposal can replace a route script or a player.
export async function rehearse({data,genre},canvas,signal){
  const result={exercises:exercises[genre]};
  const bind=(fps,start)=>{
    result.fps=fps;
    result.start=i=>Object.assign(result,start(i));
    return result.start(0);
  };
  if(genre==='quest'){
    const [{atlas,width,height},{begin},{rehearse}]=await Promise.all([
      import('../quest/atlas.mjs'),import('../quest/rules.mjs'),import('../quest/rehearse.mjs')]);
    signal.throwIfAborted();
    canvas.width=width;canvas.height=height;
    const paint=atlas(canvas);
    return bind(3,i=>{
      const tape=rehearse(data,i<2?'maker':'envoy',i%2?'second':'first',i<2?'decline':'skip');
      const states=[begin(),...tape.map(row=>row.after)];
      return {frames:states.length,draw(n){
        const s=states[n];
        paint(data,s);
        return (s.finished?'Exit':'Turn '+n)+' · '+s.xp+' XP · '+s.stock+' supplies';
      }};
    });
  }
  if(genre==='life'){
    const [{stage},rules]=await Promise.all([import('../life/scene.mjs'),import('../life/rules.mjs')]);
    signal.throwIfAborted();
    canvas.classList.add('pp-home');
    const room=stage(canvas);
    signal.addEventListener('abort',room.dispose,{once:true});
    return bind(2,i=>{
      const at=replayInputs(rules,genre,data,null,i);
      return {frames:rules.turns+1,draw(n){
        const s=at(n);room.show(data,s,'over');
        return rules.stamp(s.hour)+' · '+s.made+' made · '+s.trust+' trust · meetings '+s.met;
      }};
    });
  }
  if(genre==='voxel'){
    const [{layout},{mapPanel},walk]=await Promise.all([
      import('../voxel/track.mjs'),import('../voxel/map.mjs'),import('../voxel/walk.mjs')]);
    signal.throwIfAborted();
    canvas.width=canvas.height=672;
    const map=mapPanel(canvas,()=>{}),world=layout(data),{actions,issue}=walk.route(world);
    canvas.onclick=null;
    const state=walk.start(world),states=[{...state}];
    for(const move of actions){
      if(!walk.walk(world,state,move))throw Error('Check the route');
      states.push({...state});
    }
    return bind(12,()=>({frames:states.length,draw(n){
      const s=states[n];
      map(world,s.at,s.next,true);
      return n===actions.length&&issue?'Blocked · '+issue:'Steps '+s.steps+' · jumps '+s.jumps+' · crossings '+s.crossings;
    }}));
  }
  const modules={
    scroll:()=>Promise.all([import('../levels/track.mjs'),import('../levels/physics.mjs'),import('../levels/art.mjs')]),
    stealth:()=>Promise.all([import('../patrol/track.mjs'),import('../patrol/physics.mjs'),import('../patrol/art.mjs')]),
    shooter:()=>Promise.all([import('../range/track.mjs'),import('../range/physics.mjs'),import('../range/art.mjs'),import('../range/scene.mjs')])
  };
  const [track,rules,art,range]=await modules[genre]();
  signal.throwIfAborted();
  canvas.width=960;canvas.height=560;
  const world=track.layout(data);
  const paint=range?firstPerson(canvas,art,range,signal,rules.metres):r=>{
    art.paint(canvas,data,world,r.camera??0,{run:r,grid:false,trace:true});
    if(genre==='scroll')return 'Column '+(Math.floor(r.x)+1)+' · '+r.stars.size+' / '+world.total+' sparks · retries '+r.retries;
    return r.heat+' · alerts '+r.alerts+' · retries '+r.retries;
  };
  return bind(rules.hz,i=>{
    const at=replayInputs(rules,genre,data,world,i);
    return {frames:6*rules.hz+1,draw:n=>paint(at(n))};
  });
}

function firstPerson(canvas,art,range,signal,metres){
  const scene=document.createElement('canvas'),hud=document.createElement('canvas');
  hud.width=960;hud.height=560;
  const camera=range.scene(scene),screen=canvas.getContext('2d');
  signal.addEventListener('abort',()=>camera.dispose(),{once:true});
  scene.addEventListener('webglcontextlost',()=>canvas.dispatchEvent(new Event('webglcontextlost')),{once:true});
  return run=>{
    camera.draw(run);
    art.overlay(hud.getContext('2d'),run,false);
    screen.drawImage(scene,0,0);screen.drawImage(hud,0,0);
    return 'Pulses '+run.shots+' · '+run.lit.size+' lit · '+(run.walked*metres).toFixed(1)+' m';
  };
}
