import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';

// The same movie may hand off to a different take, a later approval or
// another frame. The private Canvas subject identifies the entire decision.
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
export function cutSubject(take,{board,version,review,frame}){
  return ['cut',take,board,version,review,frame].join('.');
}

export function parseCutSubject(value){
  const [kind,take,board,version,review,frame,...rest]=value.split('.');
  if(kind!=='cut'||rest.length||![take,board,version,review].every(id=>uuid.test(id))||
    !/^(0|[1-9]\d{0,3})$/u.test(frame))throw new StudioError('Choose a movie, approved take and exact frame.');
  return {take,cut:{board,version,review,frame:Number(frame)}};
}

export function cutReviewPath(take,cut,discussion){
  const query=new URLSearchParams({board:cut.board,version:cut.version,review:cut.review,frame:String(cut.frame)});
  if(discussion)query.set('discussion',discussion);
  return '/story-lab/'+take+'/cut?'+query+(discussion?'#cut-notes':'');
}

// Recheck project, joined sources, timing and review at the instant the
// post is attached, even if the crew took time to prepare a workspace.
function reference(db,p,{take,cut}){
  return db.prepare(`SELECT t.version FROM beat_take t
    JOIN beat_review a ON a.take=t.id AND a.decision='approve'
    JOIN beat_passage pin ON pin.take=t.id
    JOIN chapter_storyboard c ON c.decision=pin.decision AND c.start=pin.start AND c.end=pin.end
    JOIN storyboard s ON s.id=c.storyboard_id AND s.project_id=t.project_id
    JOIN chapter_reel r ON r.storyboard_id=s.id
    JOIN project_library_version v ON v.version_id=r.version_id AND v.project_id=t.project_id
    WHERE t.project_id=? AND t.id=? AND s.id=? AND r.version_id=? AND a.id=? AND ?<c.first+c.middle+c.last
      AND NOT EXISTS(SELECT 1 FROM json_each(r.choices) input WHERE input.value!='card'
        AND NOT EXISTS(SELECT 1 FROM project_library_version source WHERE source.project_id=t.project_id AND
          source.version_id=CASE input.type WHEN 'object' THEN input.value ->> '$.clip' ELSE input.value END))
      AND NOT EXISTS(SELECT 1 FROM beat_review WHERE take=t.id AND rowid>a.rowid)
      AND NOT EXISTS(SELECT 1 FROM beat_take WHERE story=t.story AND version>t.version)
      AND NOT EXISTS(SELECT 1 FROM chapter_decision WHERE prior=pin.decision)`)
    .get(p,take,cut.board,cut.version,cut.review,cut.frame);
}

function view(store,p,{take,cut}){
  const {board,version,review,frame}=cut;
  const opening=store.storyMovies.opening(p,take,review,cut);
  const {scene,version:number}=store.storyLab.approved(p,take,review);
  const selected=store.chapterReels.get(p,board,version).choices[opening.shot-1];
  const media=selected.clip?'Footage · source F'+(selected.from+opening.offset):selected==='card'?'Written card':'Still';
  const assembly=[
    'Shot '+opening.shot+' · F'+frame+' · +'+opening.offset+' from the start of this shot.',
    (frame+1)+' frames at 24 fps before control. Frames count from zero.',
    media+' · '+(selected.sound?'recorded sound on':'sound off')+' in this shot.',
    'After Skip the last picture and clue remain. A reminder replaces the spoken line.',
    'Two choices. The film continues after five seconds unless the viewer turns off the timer.'
  ];
  const prompt=reviewQuestions(['Private playable cut. You have timing and test conditions only. You have not seen or heard it.',
    ...assembly],{
    editor:'Editor, suggest one nearby frame to compare with F'+frame+'. Explain what I should look for before offering control.',
    'sound-effects-designer':selected.sound?
      'Sound Effects Designer, propose a listening test at the final picture. What might the cut interrupt?':
      'Sound Effects Designer, suggest a test of the silence at the choice. Avoid assuming a preceding sound.',
    'gameplay-designer':'Gameplay Designer, test the choice with and without the timer. How would I tell a deliberate choice from a missed cue?',
    'narrative-continuity-specialist':'Narrative Continuity Specialist, give me one question to ask a fresh viewer after Skip. Check that they can name the risk without seeing either ending.'
  });
  // Only an explicit choice to substitute the editable lines in Canvas
  // puts these words into a request. Notes and manuscript stay out.
  const direction=[...assembly,'Line · '+scene.line,'Clue · '+scene.clue,'After Skip · '+scene.reminder,
    'A · '+scene.left,'B · '+scene.right,
    'Compare what the viewer knows in each case. Give me one test in your craft before I change this cut.'].join('\n');
  return {title:'Frame '+frame+' · Take',version:number,assembly,...prompt,direction,link:cutReviewPath(take,cut),
    reopen:'Return to F'+frame,
    disclosure:'The default question shares timing, picture type and sound settings. Footage, audio, manuscript, lines and review notes stay here. Only add dialogue if you want the crew to read it.'};
}

export const cutReview={label:'Playable cut',reference,view};
