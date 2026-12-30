import {StudioError} from '../studio-fields.mjs';
import {webBuildFingerprint} from '../web-build.mjs';
import {assembleCinematics,cinematicScenes,maxCues} from '../game-cinematics.mjs';
import {canCompareMoments,creditIntercut} from './intercut.mjs';
import {matchups} from './moment-store.mjs';
import {returnFact} from './intercut-roles.mjs';

const check=(ok,note='Review the placement on the exact game and clip you chose.')=>{
  if(!ok)throw new StudioError(note,409);
};

export function placementDesk(store,p,entry){
  const {versions,pairs}=store.comparisons.placements.read(p,entry);
  const {revision,options,game}=entry.plan.cut;
  const {build}=store.revisionWebBuild(p,revision);
  const cues=build.cinematic?.cues??[];
  const full=cues.length>=maxCues;
  const busy=Object.keys(options).filter(k=>cues.some(c=>c.event===options[k].event));
  const available=Object.entries(matchups).filter(([mode,moments])=>
    !pairs[mode]&&!full&&!moments.some(k=>busy.includes(k))).map(([mode])=>mode);
  return {versions,pairs,available,game,full,busy};
}

export async function compareMoments(context,fields,webBuilds,libraryFiles,checkSession){
  const {store,p,currentId,current,source,previous,revisionId,build}=context;
  const {mode,snapshot,workflow}=fields;
  check(Object.keys(fields).length===4&&Object.hasOwn(matchups,mode)&&canCompareMoments(context));
  const entry=store.workflows.open(p,workflow);
  const cut=entry.plan.cut;
  check(cut&&entry.plan.key==='intercut'&&!entry.plan.playback&&cut.revision===currentId&&cut.game===snapshot&&snapshot===webBuildFingerprint(current.build));
  const desk=placementDesk(store,p,entry);
  if(desk.pairs[mode])return desk.pairs[mode].id;
  check(desk.available.includes(mode),'Choose an unused moment or edit a single version to replace existing footage.');
  checkSession();
  await webBuilds.verify(current.build);
  const pending=[];
  for(const moment of matchups[mode]){
    if(moment==='saved')continue;
    const {event,label}=cut.options[moment];
    check(source.events.get(event)===label);
    const prior=desk.versions[moment];
    if(prior)await webBuilds.verify(store.revisionWebBuild(p,prior).build);
    else pending.push(moment);
  }
  const shots=previous?.cues??[];
  const prepared=new Map();
  const validPins=()=>{
    checkSession();
    for(const {versionId,sha256} of [...shots,{versionId:cut.video,sha256:cut.sha256}]){
      const pin=store.library.videoSource(p,versionId,{optional:true});
      check(pin?.sha256===sha256,'Pin the original video versions again to create another cut.');
    }
  };
  if(pending.length)validPins();
  const scenes=pending.length?cinematicScenes(store,p,previous,Object.hasOwn(cut,'track')?cut.video:null,cut.track):null;

  // Nested assembly keeps temporary movies only after the pair commits.
  async function assemble(i){
    if(i===pending.length){
      if(prepared.size)validPins();
      else checkSession();
      return store.comparisons.placements.save(p,entry,mode,prepared);
    }
    const moment=pending[i],{event}=cut.options[moment];
    const picks={label:'Film placement '+moment,fingerprint:source.fingerprint};
    [...shots,{event,versionId:cut.video}].forEach((cue,n)=>{
      picks['clip'+n]=cue.versionId;
      picks['when'+n]=cue.event;
    });
    return assembleCinematics({projectId:p,revisionId,build,source,fields:picks,store,webBuilds,libraryFiles,previous,scenes},
      (_,candidate)=>{
        const movie=candidate.cinematic;
        creditIntercut({id:workflow,moment,cut},movie);
        check(movie.placement);
        shots.forEach((before,n)=>{
          const after=movie.cues[n];
          check(before.event===after.event&&before.versionId===after.versionId&&before.sha256===after.sha256&&
            before.scene?.captions?.sha256===after.scene?.captions?.sha256);
        });
        prepared.set(moment,candidate);
        return assemble(i+1);
      });
  }
  return assemble(0);
}
export function placementOrigin(store,p,id,build){
  const at=build?.cinematic?.placement;
  if(!at?.trial)return;
  const entry=store.workflows.open(p,at.workflow);
  const {pairs}=store.comparisons.placements.read(p,entry);
  const key=Object.keys(pairs).find(mode=>pairs[mode].id===id);
  if(!key)return;
  const labels=matchups[key].map(m=>m==='saved'?'Saved game':'Moment '+m);
  return {workflow:at.workflow,labels,continuity:returnFact(entry.plan)};
}
