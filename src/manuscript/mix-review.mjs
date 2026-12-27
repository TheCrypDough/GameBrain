import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {listeningPair} from './listening-copy.mjs';

const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
const invalid=()=>{throw new StudioError('Choose a frame on this saved pair of mixes.',409)};

// Both movie identities, their order, and the mark matter. The digest also
// covers the plan stamps and exact bytes used by a returned listening note.
export function parseMixSubject(value){
  const [kind,board,a,b,pair,mix,frame,...extra]=value.split('.');
  if(kind!=='mix'||extra.length||![board,a,b].every(id=>uuid.test(id))||a===b||
    !/^[a-f0-9]{64}$/u.test(pair)||!['A','B'].includes(mix)||!/^(0|[1-9]\d{0,3})$/u.test(frame))invalid();
  return {board,a,b,pair,mix,frame:Number(frame)};
}

export function mixPath(subject,discussion,ending){
  const {board}=parseMixSubject(subject);
  const query=new URLSearchParams({listen:subject});
  if(discussion)query.set('discussion',discussion);
  if(ending)query.set('ending',ending);
  return '/content/storyboards/'+board+'/1/reel?'+query+'#film';
}

export function reviewMix(reels,p,mark){
  const {board,pair,mix,frame}=mark;
  const {review}=listeningPair(reels,p,board,mark);
  if(review.pair!==pair||frame>=review.frames)invalid();
  const shot=review.starts.findLastIndex(f=>f<=frame);
  const start=review.starts[shot],end=review.starts[shot+1]??review.frames;
  const shared=[
    'Two private edits use the same pictures. You have timing and track settings only. You have no media or audience results.',
    'Review mix '+mix+' at F'+frame+' in shot '+(shot+1)+' (F'+start+' to F'+(end-1)+').',
    'At 24 fps, frames count from 0 to '+(review.frames-1)+'. Only these sound choices differ.',
    ...review.changes.map(({shot,a,b})=>'Shot '+shot+' · A '+a+' · B '+b)
  ];
  return {assembly:shared.slice(1),shared,check:{frame,start,end,mix,changes:review.changes.map(c=>c.frame)}};
}

function view(store,p,mark){
  const {frame,mix,board,a,b,pair}=mark;
  const subject=['mix',board,a,b,pair,mix,frame].join('.');
  const {assembly,shared,check}=reviewMix(store.chapterReels,p,mark);
  const prompt=reviewQuestions(shared,{
    'sound-effects-designer':'Sound Effects Designer, pick one way to compare the two soundtracks at this mark.',
    editor:'Editor, choose a replay to test how the sound affects the timing of a cut.',
    'film-director':'Film Director, choose a test for what a viewer feels or remembers. Keep the answer open.'
  });
  prompt.parts.mixCheck=check;
  return {title:'Mix '+mix+' · F'+frame+' · Board',version:1,assembly,...prompt,
    link:mixPath(subject),reopen:'Return to '+mix+' · F'+frame,
    disclosure:'The standard questions share the mark, timing and sound settings. The crew doesn’t get your film, text, audio, filenames or a listener’s note. Review any words you add before sending.'};
}

export const mixReview={label:'Sound comparison',view,reference(reels,p,mark){
  reviewMix(reels,p,mark);
  return {version:1};
}};
