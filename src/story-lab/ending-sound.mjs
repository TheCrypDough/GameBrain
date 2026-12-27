import {StudioError} from '../studio-fields.mjs';
import {printRehearsal} from '../manuscript/reel-job.mjs';
import {listeningPair} from '../manuscript/listening-copy.mjs';
import {mixPath} from '../manuscript/mix-review.mjs';

const stale=()=>{throw new StudioError('Open this note again to compare the current sound proposal.',409)};

// The team compares positions. The creator always chooses the pinned
// effect. Show the actual frame, including rounding from milliseconds.
export function cueTest(p,{store,filmPrinter,libraryFiles},{id,noteId,cut,side,original,latest}){
  const delay=latest?.cueDelay;
  if(!original||!latest?.replies.at(-1)?.proposals||typeof delay!=='string'||
    !/^\d{1,4}\.\d{3}$/u.test(delay)||Number(delay)<=0||Number(delay)>3600)return;
  const {board,version,frames}=original;
  const at=Math.round(Number(delay)*24);
  if(at<1||at>=frames[0])return {reason:'The proposed delay of '+delay+' s needs a different frame inside shot 1. '+
    'This shot runs from F0 to F'+(frames[0]-1)+'. Ask Sound for another delay on this note.'};
  const reels=store.chapterReels;
  const {job}=reels.verified(p,board,version);
  const first=job.choices[0];
  const effects=reels.effects(p);
  if(!effects.length)return {reason:'Pin a WAV or MP3 to this project in the Library, then reopen the note to try both timings.'};
  if(!filmPrinter?.ready||!filmPrinter.chapter||!libraryFiles)
    return {reason:'Enable local film rendering before making a private listening pair.'};
  const mission=latest.id;
  return {at,delay,effects,selected:first.effect?.id,clip:!!(first.picture??first).sound,
    action:'/studio/projects/'+p+'/story-lab/'+id+'/cut?sound=compare',
    fields:{...cut,direct:side,feedback:noteId,mission},
    source:{board,version,mission,cut,id,noteId}};
}

export async function compareCues(p,{store,libraryFiles,filmPrinter},fields,request,current){
  if(!request?.source||request.source.mission!==fields.mission||
    !request.effects.some(effect=>effect.version_id===fields.cue))stale();
  const {board,version,mission,cut,id,noteId}=request.source;
  const reels=store.chapterReels;
  const verify=()=>{
    current();
    store.storyMovies.opening(p,id,cut.review,cut);
    const latest=store.missions.filmDiscussions(p,noteId,true).find(item=>item.replies?.length);
    if(latest?.id!==mission||latest.cueDelay!==request.delay)stale();
  };
  verify();
  const {job}=reels.verified(p,board,version);
  const [first,...rest]=job.choices;
  const picture=first.picture??first;
  const pair=[];
  for(const at of [0,request.at]){
    const choices=[{picture,effect:{id:fields.cue,at,level:100}},...rest];
    const plan=reels.plan(p,board,choices,job.plan.quality);
    const film=await printRehearsal({store,p,id:board,job:plan,filmPrinter,libraryFiles,current,confirm:verify});
    verify();
    if(!film?.pinned)throw new StudioError('Pin the matching rehearsal in the Library before comparing.',409);
    pair.push(film.versionId);
  }
  const [a,b]=pair;
  const {review}=listeningPair(reels,p,board,{a,b});
  return '/studio/projects/'+p+mixPath(['mix',board,a,b,review.pair,'A',0].join('.'),null,mission);
}
