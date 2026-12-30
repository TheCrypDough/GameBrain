import {draftStamp} from '../workspace/critique-store.mjs';
import {StudioError} from '../studio-fields.mjs';
import {maxCues} from '../game-cinematics.mjs';
import {webBuildFingerprint} from '../web-build.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {intercutPasses,intercutShapes,intercutForms,returnLock,returnFact} from './intercut-roles.mjs';

function requireCut(test,message='Open the saved cut discussion for this game.',status=409){
  if(!test)throw new StudioError(message,status);
}

export function canCompareMoments({store,p,revisionId,source}){
  return source.kind==='level'&&source.events.size>1&&
    (store.levels.original(p,revisionId)||store.visits.original(p,revisionId)||store.landscapes.original(p,revisionId));
}

// No asset labels, IDs, file paths or metadata in the message. Both menus
// come from the compiled game, independently of what the browser submits.
export function planIntercut(context,fields,scenes){
  const {store,p,current,source,currentId}=context;
  requireCut(canCompareMoments(context));
  const {a,b,video,requestId}=fields;
  requireCut(fields.snapshot===webBuildFingerprint(current.build));
  requireCut(source.events.has(a)&&source.events.has(b)&&a!==b,
    'Choose two different events from this game.',400);
  const note=fields.description?.trim().replace(/\s+/gu,' ');
  const fact=fields.continuity?.trim().replace(/\s+/gu,' ');
  requireCut(!fact||fact.length<=120&&fact.isWellFormed()&&!/\p{Cc}/u.test(fact),
    'Keep the return fact to 120 characters.',400);
  requireCut(note&&note.length<=200&&note.isWellFormed()&&!/\p{Cc}/u.test(note),
    'Describe the scene in 200 characters or fewer.',400);
  const {sha256}=store.library.videoSource(p,video);
  const scene=scenes.get(video);
  const options={A:{event:a,label:source.events.get(a)},B:{event:b,label:source.events.get(b)}};
  const brief=`Scene · ${note}\nA · ${options.A.label}\nB · ${options.B.label}`;
  const cut={revision:currentId,game:fields.snapshot,video,sha256,options,
    ...(scene&&{track:scene.captions?.sha256??''})};
  return store.workflows.planCut(p,requestId,brief,cut,intercutPasses,fact?returnLock(fact):undefined).id;
}

export function cutChoices(details){
  const {entry,threads}=details;
  if(entry.plan.key!=='intercut'||!entry.plan.cut)return;
  const {options,revision,sceneSet}=entry.plan.cut;
  const replies=threads.map(thread=>({
    mission:thread.mission,exact:thread.sameMoments,
    voices:thread.tasks.flatMap(task=>{
      const {role,contribution}=task;
      if(!contribution||contribution.shape!==intercutShapes[role])return [];
      const {moment,reason}=contribution.fields;
      const [field,craft]=intercutForms[contribution.shape][2];
      return [{role,name:findSpecialist(role).name,moment,reason,craft,detail:contribution.fields[field],task:task.id,stamp:draftStamp(task)}];
    })
  })).filter(group=>group.voices.length);
  return {id:entry.id,version:entry.version,revision,sceneSet,options,replies,continuity:returnFact(entry.plan),brief:entry.plan.brief,playback:entry.plan.playback};
}

export function tryIntercut(context,query){
  if(!query.has('cutTeam'))return null;
  const {store,p,currentId,current,source,previous}=context;
  const moment=query.get('moment');
  requireCut(canCompareMoments(context)&&query.size===2&&(moment==='A'||moment==='B'));
  const details=store.workflows.details(p,query.get('cutTeam'));
  const view=cutChoices(details);
  const cut=details.entry.plan.cut;
  requireCut(view&&cut.revision===currentId&&cut.game===webBuildFingerprint(current.build));
  const {event,label}=cut.options[moment];
  requireCut(source.events.get(event)===label);
  const pin=store.library.videoSource(p,cut.video);
  requireCut(pin.sha256===cut.sha256,'Pin the original video again or start a new discussion.');
  const old=previous?.cues??[];
  const index=old.findIndex(item=>item.event===event);
  requireCut(index>=0||old.length<maxCues,'This game already has twelve scenes. Free an event in a new revision first.');
  const rows=old.slice();
  rows[index<0?rows.length:index]={event,versionId:cut.video};
  return {...view,moment,rows,replacing:index>=0&&old[index].versionId!==cut.video,cut};
}

// A changed choice remains a normal creator edit. Never attach a team
// credit to a different clip, event or set of caption timings.
export function creditIntercut(trial,movie){
  if(!trial)return;
  const {id,moment,cut}=trial;
  const event=cut.options[moment].event;
  const saved=movie.cues.find(cue=>cue.event===event);
  if(saved?.versionId===cut.video&&saved.sha256===cut.sha256&&
    (saved.scene?.captions?.sha256??'')===(cut.track??'')){
    movie.placement={workflow:id,moment,event};
  }
}
