import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {filmNote,outcomePaths,recordedOutcome} from '../film-outcomes.mjs';
import {cutReviewPath,parseCutSubject} from './cut-review.mjs';
import {endingSide} from './endings.mjs';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const wrong=()=>{throw new StudioError('Open this pair from the original ending note.',409)};

// Rebuild the private links from the saved note and the two printed
// rehearsals. A caller cannot supply a replacement picture or timeline.
export async function endingLinks(p,{store,webBuilds},mark,missionId){
  if(!uuid.test(missionId))wrong();
  const {chapterReels:reels,storyMovies:movies}=store;
  const {brief_id:noteId,tasks,complete}=store.missions.details(p,missionId);
  const last=tasks.at(-1);
  if(!complete||!last?.lead_proposal||!uuid.test(noteId)||
    JSON.parse(tasks[0].input).specialistWork?.canvasSource?.canvasReference?.filmOutcome?.noteId!==noteId)wrong();
  const delay=JSON.parse(last.input).canvasTeamReview?.cueDelay;
  if(typeof delay!=='string'||!/^\d{1,4}\.\d{3}$/u.test(delay))wrong();
  const note=filmNote(store,p,noteId);
  const revision=note.revision_id;
  const {build,paths}=await outcomePaths(store,webBuilds,p,revision);
  const {reference}=recordedOutcome(paths,note.filmOutcome);
  const side=endingSide(reference);
  const subject=build.playableFilm.studioSource;
  if(!side||!subject?.startsWith('cut.'))wrong();
  const {take,cut}=parseCutSubject(subject);
  const target='ending'+side;
  if(!cut[target]||movies.find(p,take,cut.review,cut)!==revision)wrong();
  const path='/revisions/'+revision+'/outcomes?note='+noteId;
  const reply={side,action:reference.action,wait:reference.trigger==='wait',path,missionId};
  // Earlier mixes remain listenable if another take has been approved.
  // They may no longer stand in for the choice now in production.
  const changed=!movies.desk(p,revision)?.direct;
  const source=changed?reels.get(p,mark.board,cut[target]):reels.verified(p,mark.board,cut[target]).job;
  if(!source)wrong();
  const quality=changed?source.report.quality:source.plan.quality;
  const [first,...rest]=source.choices;
  const picture=first.picture??first;
  const plans=[mark.a,mark.b].map(v=>reels.verified(p,mark.board,v).job);
  const sound=plans[0].choices[0].effect?.id;
  if(!sound)wrong();
  const choices=plans.map(({plan,choices},i)=>{
    const at=choices[0].effect?.at;
    if((i?!(at>0&&at===Math.round(Number(delay)*24)):at!==0)||plan.quality!==quality||
      !isDeepStrictEqual(choices,[{picture,effect:{at,id:sound,level:100}},...rest]))wrong();
    if(changed)return;
    const version=i?mark.b:mark.a;
    const mix=i?'B':'A';
    if(version===cut.version||version===cut[side==='A'?'endingB':'endingA'])return {mix,at,duplicate:true};
    const next={...cut,[target]:version};
    movies.opening(p,take,cut.review,next);
    const candidate=movies.find(p,take,cut.review,next);
    return {mix,at,current:version===cut[target],url:cutReviewPath(take,next),
      compare:candidate&&candidate!==revision?path+'&candidate='+candidate:undefined};
  });
  return changed?{...reply,changed:true}:{...reply,choices};
}

// Suggest the matching action only for a sibling cut of the same take.
// A timeout is not interchangeable with choosing the very same footage.
export function pairedEndingPath(original,selected,candidate){
  if(!candidate)return;
  const {reference:ref}=selected;
  const side=endingSide(ref);
  const match=candidate.paths.get(ref.key);
  if(!side||!match||selected.from.sha256!==match.from.sha256||
    ['action','trigger','mode','seconds'].some(key=>match.reference[key]!==ref[key]))return;
  const [first,last]=[original,candidate].map(item=>item.build?.playableFilm?.studioSource);
  if(typeof first!=='string'||typeof last!=='string')return;
  try{
    const a=parseCutSubject(first),b=parseCutSubject(last);
    const target='ending'+side;
    if(!a.cut[target]||!b.cut[target]||a.cut[target]===b.cut[target])return;
    if(a.take===b.take&&isDeepStrictEqual({...a.cut,[target]:b.cut[target]},b.cut))return ref.key;
  }catch(error){
    if(!(error instanceof StudioError))throw error;
  }
}
