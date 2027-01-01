import {StudioError} from '../studio-fields.mjs';
import {maxStoryboardShots} from '../storyboard-store.mjs';
import {reviewQuestions} from '../review-questions.mjs';

// A number is stable only within the specified immutable board version.
// Never reconstruct this invitation from the latest edit or take log.
export function shootKey(subject){
  const match=subject.match(/^shoot\.([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\.([1-9]\d{0,9})\.([1-9]\d?)$/u);
  if(!match||Number(match[3])>maxStoryboardShots)throw new StudioError('Choose a shot in this saved sequence.');
  return {id:match[1],version:Number(match[2]),number:Number(match[3])};
}
function state(shot){
  if(shot.video)return 'clip · '+(shot.video.end-shot.video.start)/1000+' s';
  if(shot.still)return 'still, needs footage';
  if(shot.standIn)return 'stand-in, needs footage';
  return 'needs footage';
}
export const shootReview={
  label:'Shot plan',
  reference(db,p,{id,version,number}){
    return db.prepare(`SELECT v.version FROM storyboard_version v JOIN storyboard b ON b.id=v.storyboard_id
      WHERE b.project_id=? AND b.id=? AND v.version=? AND json_array_length(v.content,'$.shots')>=?`)
      .get(p,id,version,number);
  },
  view(store,p,{id,version,number}){
    const board=store.storyboards.get(p,id,version),shots=board.shots;
    const shot=shots[number-1];
    if(!shot)throw new StudioError('This version has no such shot.',404);
    const game=store.project(p).media==='game';
    const assembly=[
      'Plan shot '+number+' of '+shots.length+' · '+board.format+' · '+shots.filter(s=>!s.video).length+' without footage.',
      ...shots.flatMap((s,i)=>Math.abs(i+1-number)>1?[]:[(i+1===number?'Selected · ':'')+'Shot '+(i+1)+' · '+state(s)])
    ];
    const context=['Plan a private rehearsal. No picture or audio is attached.',...assembly];
    const jobs={
      'film-director':'Film Director, propose one camera or blocking test. Give the next person a visible action to follow.',
      'continuity-editor':'Continuity Editor, suggest one detail to check at the edge of this shot. What should the director preserve?',
      'asset-librarian':'Asset Librarian, identify one check for a reusable reference before creating anything new.',
      ...(game?{'gameplay-designer':'Gameplay Designer, suggest a control or state check after watching and skipping the sequence.'}:
        {'supervising-sound-editor':'Supervising Sound Editor, give the picture editor one listening test for the transition.'})
    };
    const prepare=lines=>{
      const result=reviewQuestions(lines,jobs);
      result.parts.shoot={number,version};
      return result;
    };
    const expanded=prepare([...context,'My framing and action for this shot only:',shot.picture]);
    return {title:'Shot '+number+' · Storyboard',version,assembly,...prepare(context),
      direction:expanded.question,selectedParts:expanded.parts,selectionLabel:'Include framing and action for shot '+number,
      link:'/content/matches/'+id+'/'+version+'#shoot-'+number,reopen:'Return to shot '+number+' in shoot progress',
      disclosure:'The draft gives the team shot numbers, format, missing footage and nearby trim lengths. Choose whether to share this shot’s framing and action. With separate replies each specialist gets one assignment. Editing the request or using a handoff shares the full draft.'};
  }
};
