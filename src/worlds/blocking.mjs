import {stageSetup} from '../figure/pitch.mjs';
import {placeActions} from '../figure/choice-layout.mjs';
import {footprint} from '../figure/stage-floor.mjs';
import {prop,stageLayout} from '../figure/stage-dressing.mjs';
import {readStage,shot,fps,maxDuration,lights,sets} from '../figure/stage.mjs';
import {blockingFor,stageStory} from '../figure/stage-story.mjs';
import {StudioError} from '../studio-fields.mjs';

// Round the total once. Keep complete camera moves when possible. A very
// short trim needs fewer setups. A long one needs additional coverage.
export function fitShots(setups,frames){
  if(!Number.isInteger(frames)||frames<3||frames>maxDuration)return;
  const shots=setups.slice(0,Math.floor(frames/3));
  while(shots.length*240<frames)shots.push(shot(shots.length%2?'a':'stage',48));
  const total=shots.reduce((n,s)=>n+s.frames,0);
  let elapsed=0,used=0;
  return shots.map((setup,i)=>{
    elapsed+=setup.frames;
    const left=shots.length-i-1;
    const target=Math.round(frames*elapsed/total)-used;
    const min=Math.max(3,frames-used-left*240),max=Math.min(240,frames-used-left*3);
    const length=Math.max(min,Math.min(max,target));
    used+=length;
    return {...setup,frames:length};
  });
}

// A newly proposed room can make space for two side pieces. Keep them
// facing in, in walking range, and clear overlapping scenery before use.
// Never remove an object from a creator's existing arrangement.
export function dressForActions(items,pair,gap,objects,fresh){
  try{return placeActions(items,pair,gap,objects).items;}
  catch{
    if(!fresh)throw new StudioError('These objects need more space. Try the room on its own and use Place both actions on Film stage.',409);
  }
  const pieces=[prop(objects.left,-276,14,'teal',64),prop(objects.right,276,14,'brass',-64)];
  const safe=pieces.map(footprint);
  const behind=items.filter(item=>{
    if(item.kind==='rug')return true;
    const {x,z,hx,hz}=footprint(item);
    return safe.every(box=>box.distance(x,z)>Math.hypot(hx,hz)+.04);
  });
  return placeActions([...pieces,...behind],pair,gap,objects).items;
}

// Only the approved run can supply edits. The URL contains picks, never
// lighting values, actor poses, story words or directions from the model.
function direct(store,p,row,plan,pair,labels,{team,use}){
  const run=store.storyPreviews.plans(p,row,team).find(x=>x.mission===team);
  if(!run||!use.length||use.length>4||new Set(use).size!==use.length||use.some(key=>!run.picks.some(item=>item.area===key)))
    throw new StudioError('Choose one or more proposals from the same handoff.',409);
  const selected=run.picks.filter(item=>use.includes(item.area));
  const {room,objects,light,camera}=Object.fromEntries(selected.map(item=>[item.area,item.value]));
  if(room){
    plan.dressing=stageLayout(room);
    plan.set='studio';
    delete plan.a.glance;
  }
  if(objects)plan.dressing=dressForActions(plan.dressing??[],pair,plan.gap,objects,!!room);
  if(light)plan.light=light;
  if(camera){
    const first=shot(camera==='pull'?'a':'stage',plan.shots[0].frames);
    first.size=camera==='pull'?'close':'room';
    first.move={pull:'out',push:'in',arc:'left',wide:'fixed'}[camera];
    if(camera==='arc')first.height='high';
    plan.shots[0]=first;
  }
  // Keep the cast and motion. Replace labels derived from the previous setup.
  labels.splice(2,labels.length,sets[plan.set],lights[plan.light],
    ...selected.filter(item=>item.area!=='light').map(item=>item.text));
}

// Explicit choices keep their own clock even when the trim has a different length.
export function fromOpening(store,p,id,play,selection){
  const row=store.storyPreviews.get(p,id);
  const clip=store.takes.get(p,row.take);
  if(play&&!row.choice)throw new StudioError('Choose a story with an approved playable scene.',409);
  const story=play?stageStory(store.storyLab,p,row.choice+'.'+row.decision):undefined;
  const target=Math.round((clip.end_ms-clip.start_ms)*fps/1000);
  const {plan,a,b,labels}=stageSetup(row.passage);
  const shots=story?blockingFor(story).shots:fitShots(plan.shots,target);
  if(shots){
    plan.shots=shots;
    plan.b.delay=b&&shots.length>1?shots[0].frames:0;
    if(plan.a.glance){
      plan.a.glance.at=Math.floor(shots[0].frames/2);
      const name=labels.findIndex(s=>s.startsWith('Glance ·'));
      if(name!==-1)labels[name]='Glance · frame '+(plan.a.glance.at+1);
    }
  }
  if(selection)direct(store,p,row,plan,!!b,labels,selection);
  const frames=plan.shots.reduce((n,s)=>n+s.frames,0);
  const timing=story?'Story Lab timing':shots?'Trim timing at 24 fps':'New timing · trim outside the 3 to 576 frame range';
  return {plan:readStage(plan,!!b),a,b,story,start:{labels:[...labels,timing,frames+' frames'],
    fromStory:row.number,returnTo:'content/takes/'+row.take+'/story?draft='+row.id+'#stage-opening'}};
}
