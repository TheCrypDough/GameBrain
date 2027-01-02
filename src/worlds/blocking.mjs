import {stageSetup} from '../figure/pitch.mjs';
import {readStage,shot,fps,maxDuration} from '../figure/stage.mjs';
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

// This creates editable staging only. No story text is placed into the
// shot labels, actor records or direction. Explicit choice rehearsals use
// the approved clock even when the logged film trim is a different length.
export function fromOpening(store,p,id,play){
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
  const frames=plan.shots.reduce((n,s)=>n+s.frames,0);
  const timing=story?'Story Lab timing':shots?'Trim timing at 24 fps':'New timing · trim outside the 3 to 576 frame range';
  return {plan:readStage(plan,!!b),a,b,story,start:{labels:[...labels,timing,frames+' frames'],
    fromStory:row.number,returnTo:'content/takes/'+row.take+'/story?draft='+row.id+'#stage-opening'}};
}
