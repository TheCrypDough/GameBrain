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

// A quarter second earlier, or later at the start. For short films
// use the farther endpoint. The three shots each have at least one frame.
export function comparisonFrame(frame,frames){
  if(frame>=6)return frame-6;
  if(frame+6<frames)return frame+6;
  return 2*frame>=frames-1?0:frames-1;
}

function view(store,p,{take,cut}){
  const {board,version,review,frame}=cut;
  const opening=store.storyMovies.opening(p,take,review,cut);
  const {scene,version:number}=store.storyLab.approved(p,take,review);
  const selected=store.chapterReels.get(p,board,version).choices[opening.shot-1];
  const media=selected.clip?'Footage · source F'+(selected.from+opening.offset):selected==='card'?'Written card':'Still';
  const {shot,offset,frames}=opening;
  const other=comparisonFrame(frame,frames);
  const shared=[
    'Shot '+shot+' · F'+frame+' · +'+offset+' from the start of this shot.',
    (frame+1)+(frame?' frames':' frame')+' at 24 fps before control. Frames count from zero.'
  ];
  const audio=media+' · '+(selected.sound?'recorded sound on':'sound off')+' in this shot.';
  const quiet=offset===0?'Only the final frame of this opening belongs to this shot.':
    'The last '+(offset+1)+' pictures run from F'+(frame-offset)+' through F'+frame+'.';
  const skip='After Skip the last picture and clue remain. A reminder replaces the spoken line.';
  const timer='Two choices. The film continues after five seconds unless the viewer turns off the timer.';
  const assembly=[...shared,audio,skip,timer];
  // The five seconds belong to gameplay. The soundtrack ends at the
  // handoff. Send each department just the facts needed for its test.
  const prompt=reviewQuestions(['Private playable cut. You have timing only. You have not seen or heard it. '+
    'Ask about unknowns. Omit invented story details, examples and test results.',...shared],{
    editor:'Editor, compare stopping at F'+frame+' with stopping at F'+other+'. Give one sign to look for when I replay these two cuts.',
    'sound-effects-designer':'Sound Effects Designer, '+audio+' '+quiet+(selected.sound?
      ' What should I listen for at the end of this recording when I replay the cut?':
      ' Give one listening test for unintended sound in these quiet frames. Do not assume any earlier sound.'),
    'gameplay-designer':'Gameplay Designer, '+timer+' How can I tell a deliberate choice from a missed cue? Give me a timed and an untimed test.',
    'narrative-continuity-specialist':'Narrative Continuity Specialist, '+skip+' Write only a single question to ask a viewer about the risk of each choice. Use no story specifics or examples.'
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
