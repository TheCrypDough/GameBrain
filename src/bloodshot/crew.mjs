import {StudioError} from '../studio-fields.mjs';
import {trimmed} from '../joins/timing.mjs';
import {assembleCut} from './project.mjs';

export function crewPair(store,p,id,fields){
  const {rehearsal,discussion,choice,stamp,rate}=fields;
  const model=store.content.joins.open(p,id,rehearsal,discussion);
  if(model.historical||model.stamp!==stamp||String(model.rate)!==rate)
    throw new StudioError('The source cut changed. Reopen its rehearsal.',409);
  const {item,post}=model.review;
  const pick=post?.replies.find(row=>row.pick&&row.testRole+'.'+row.pick.key===choice)?.pick;
  if(!pick||post.token!==discussion||item.pair[0]===pick.end&&item.pair[1]===pick.start)
    throw new StudioError('Choose a different timing shared by this rehearsal’s team.',409);
  return {item,pick};
}

// Rebuild just one team proposal. No clip ID, source path, trim or
// instruction is taken from the text of a free-form reply or the client.
export function crewProjects(kit,recipe,sources,selection,marker){
  const {item,pick}=selection;
  const {index,rate,trims}=item;
  const cuts=[trims,trims.with(index,[pick.end,pick.start])];
  const projects=cuts.map((settings,i)=>{
    const edit=trimmed(recipe.clips,settings,rate);
    if(!edit)throw new StudioError('Check the timings against this rehearsal again.',409);
    const copy=assembleCut({...recipe,clips:edit.shots},rate,sources,null,marker);
    const join=edit.shots[index+1].first;
    return {copy,join,frames:edit.frames,name:i?'proposal':'rehearsal'};
  });
  const before=Math.min(Math.floor(rate*1.5),...projects.map(x=>x.join));
  const after=Math.min(Math.ceil(rate*1.5),...projects.map(x=>x.frames-x.join));
  const notes=['# Compare a team timing','',
    'The two short renders put the incoming picture at frame '+before+'. The preceding picture ends one frame earlier.',
    'These alternatives use the saved rehearsal, including its other joins. Only this pair changes. Each clip keeps its own sound.',
    'Keep cut.json as the original timeline. Open a copy of an alternative to make further edits.',''];
  for(const {name,copy,join,frames} of projects){
    const path=name+'.json';
    kit.documents[path]=copy.documents['cut.json'];
    notes.push('## '+(name==='proposal'?'B · Team proposal':'A · Saved rehearsal'),'',
      'Incoming shot '+(index+2)+' starts at frame '+join+' of '+frames+' at '+rate+' fps.','',
      '    bloodshot project validate '+path,
      '    bloodshot project render '+path+' --from f'+(join-before)+' --to f'+(join+after)+' -o '+name+'.mp4','');
  }
  notes.push('## What to check','',pick.check,'',
    'Check the original, then look away and listen to each join. Keep the copy that serves the scene.',
    'To compare a new timing in Studio, open Edit in Bloodshot on the source cut and select that project JSON.',
    'A return requires a difference from the original and frame boundaries Studio can reproduce.',
    'Review narration, captions and cues separately in Studio. This folder carries only clip sound.','');
  kit.documents['Compare.md']=notes.join('\n');
  kit.filename='gamebrain-team-timing-'+rate+'fps.zip';
  return projects.map(({copy,join})=>({kit:copy,fields:{first:String(join-before),until:String(join+after)}}));
}
