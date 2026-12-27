import {StudioError} from '../studio-fields.mjs';
import {validateFilm} from '../playable-film.mjs';
import {filmPlan,sequencePlan} from './film.mjs';
import {routes,movieWaitSeconds} from './rehearsal.mjs';
import {renderClips} from './movie.mjs';

// A scene plays once up to its choice. Each response plays through the
// payoff and into the next opening, so no extra button interrupts a cut.
// A shared destination needs only one pair of final clips.
export function movieSize({scenes,next}){
  const [opening,...others]=scenes;
  let frames=opening.handoff+2*(opening.reaction+opening.payoff);
  for(const arm of routes)frames+=scenes[next[arm]]?.handoff??0;
  for(const scene of others)frames+=2*(scene.reaction+scene.payoff);
  return {frames,clips:3+2*others.length,endings:routes.reduce((n,arm)=>n+(next[arm]==null?1:2),0)};
}

export function moviePlan(takes,next){
  if(takes.length<2)throw new StudioError('Choose a following scene before rendering a linked movie.');
  const scenes=takes.map(t=>t.scene);
  const size=movieSize({scenes,next}),cuts=[],nodes=[];
  const plan=(index,arm)=>{
    const {scene,location}=takes[index];
    return filmPlan(arm?{...scene,film:arm}:scene,location);
  };
  let offset=0;
  function clip(label,picture,start,end,choice,carry){
    const range={start,end,offset,total:size.frames};
    cuts.push({source:'story-branch',plan:picture,range});
    offset+=end-start;
    const cues=picture.shots.filter(s=>s.start>=start&&s.end<=end)
      .map(s=>({start:s.start-start,line:s.line,clue:s.clue}));
    const pictureText={fps:24,cues};
    const node={id:'s'+(nodes.length+1),label,choices:[],pictureText};
    if(choice!=null){
      const scene=scenes[choice];
      const to=arm=>'s'+(2+2*choice+routes.indexOf(arm));
      node.choices=routes.map(arm=>({label:scene[arm],next:to(arm)}));
      node.timing={mode:'after',seconds:movieWaitSeconds,next:to(scene.film)};
      pictureText.afterSkip=carry?carry+' '+scene.reminder:scene.reminder;
    }
    nodes.push(node);
  }
  const [first]=scenes;
  clip('Opening',plan(0),0,first.handoff,0);
  for(const arm of routes){
    const response=plan(0,arm),index=next[arm];
    const picture=index==null?response:sequencePlan([response,plan(index)]);
    const end=response.frames+(scenes[index]?.handoff??0);
    clip(first[arm],picture,response.handoff,end,index,first[arm+'Later']);
  }
  for(let i=1;i<takes.length;i++)for(const arm of routes){
    const ending=plan(i,arm);
    clip(scenes[i][arm],ending,ending.handoff,ending.frames);
  }
  if(size.clips!==nodes.length||offset!==size.frames)throw new StudioError('Recheck the linked movie timing.',409);
  function graph(previews){
    const result={title:first.title,opening:'s1',scenes:nodes.map((n,i)=>({...n,renderId:previews[i].id}))};
    validateFilm(result);
    return result;
  }
  return {cuts,graph};
}

export async function makePathMovie({id,takes,next,filmPrinter,webBuilds,check,save}){
  return renderClips({...moviePlan(takes,next),key:id+'/linked-movie',filmPrinter,webBuilds,check,save});
}
