import {spotParts,spotFields,splitPlaces} from './places.mjs';
import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {options} from '../skill-choices.mjs';
import {endingIds,filmSelection} from './endings.mjs';
import {movieWaitSeconds} from './rehearsal.mjs';

// The same movie may hand off to a different take, a later approval or
// another frame. The private Canvas subject identifies the entire decision.
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
export function cutSubject(take,cut){
  const {board,version,review,frame}=cut;
  return ['cut',take,board,version,review,frame,...endingIds(cut),...spotParts(cut)].join('.');
}

export function parseCutSubject(value){
  const [kind,take,board,version,review,frame,...parts]=value.split('.');
  const {pair:rest,...layout}=splitPlaces(parts);
  if(kind!=='cut'||![0,2].includes(rest.length)||![take,board,version,review].every(id=>uuid.test(id))||
    !/^(0|[1-9]\d{0,3})$/u.test(frame))throw new StudioError('Choose a movie, approved take and exact frame.');
  const pair=rest.length?filmSelection({version,endingA:rest[0],endingB:rest[1]}):{};
  return {take,cut:{board,version,review,frame:Number(frame),...pair,...layout}};
}

export function cutReviewPath(take,cut,discussion){
  const query=new URLSearchParams({board:cut.board,version:cut.version,review:cut.review,frame:String(cut.frame),...filmSelection(cut),...spotFields(cut.spots)});
  if(discussion)query.set('discussion',discussion);
  return '/story-lab/'+take+'/cut?'+query+(discussion?'#cut-notes':'');
}

// Recheck project, joined sources, timing and review at the instant the
// post is attached, even if the crew took time to prepare a workspace.
function reference(reels,p,{take,cut},lab){
  try{
    const {version,passage}=lab.approved(p,take,cut.review);
    reels.opening(p,passage,cut,take);
    return {version};
  }catch(error){
    if(!(error instanceof StudioError))throw error;
  }
}

// A quarter second earlier, or later at the start. For short films
// use the farther endpoint. The three shots each have at least one frame.
export function comparisonFrame(frame,frames){
  if(frame>=6)return frame-6;
  if(frame+6<frames)return frame+6;
  return 2*frame>=frames-1?0:frames-1;
}

// No audio reaches the adviser. It selects the most useful rehearsal
// and Studio fills in the known range, with no guessed transcript or cue.
export function listeningCheck({first,last,sound}){
  const span=first===last?'F'+last:'F'+first+' through F'+last;
  const checks=sound?{
    tail:'Play the saved cut with sound. At F'+last+', listen for an abrupt stop. Check the original clip at the same volume. Would a longer tail help the sound finish naturally?',
    repeat:'Replay the saved cut twice at normal speed with sound. During '+span+', listen for a click at the join. If it repeats, compare the same moment in the original clip.'
  }:{
    isolate:'Play the saved cut with sound enabled. Expect silence at '+span+'. If you hear anything, replay muted. A noise that persists may come from outside the player.',
    join:'Play the saved cut twice with sound enabled. Expect silence at '+span+'. Listen for a click where the choices appear. If it repeats, compare the original movie at the same volume.'
  };
  return options({test:Object.keys(checks)},
    'Select a listening test for the creator. You have no recording. No test has been run.\n'+
    Object.entries(checks).map(([key,step])=>key+' · '+step).join('\n'),
    ({test})=>'My pick from Studio’s listening tests · '+checks[test]);
}

// Film frames stop when the choice appears. Let the designer choose what
// to compare without inferring intent from the path or an opening frame.
export function timerCheck({seconds,automatic}){
  if(seconds!==movieWaitSeconds||!['A','B'].includes(automatic))throw new Error('Check the approved timer settings.');
  const checks={
    same:'Let the timer expire, then turn it off and choose '+automatic+' yourself. You can reach the same path both ways. Compare the labels before counting a choice.',
    pressure:'Ask a viewer to choose with the timer on, then off. Ask which option they meant to pick each time. Record timeouts separately.',
    read:'With the timer on, ask the viewer to read both options before choosing. Try again without a limit. Did they finish reading before time ran out?'
  };
  const labels='After control passes, “Timer ran out · '+automatic+'” marks a '+seconds+'-second timeout. “You chose” marks a button press.';
  return options({trial:Object.keys(checks)},
    'Select a test of the decision timer. The movie is paused while the timer runs. '+labels+'\n'+
    Object.entries(checks).map(([key,step])=>key+' · '+step).join('\n'),
    ({trial})=>'My pick from Studio’s timer tests · '+checks[trial]+' '+labels);
}

// The specialist selects what to observe. The two stops come from the same
// opening and in the same order as the player's Replay both control.
export function timingCheck({frame,frames}){
  if(!Number.isSafeInteger(frames)||frames<3||!Number.isSafeInteger(frame)||frame<0||frame>=frames)
    throw new Error('Check the held frame and movie length.');
  const other=comparisonFrame(frame,frames);
  const gap=Math.abs(frame-other);
  const longer=Math.max(frame,other);
  const compare='Replay both stops, first F'+frame+', then F'+other+'. The opening through F'+longer+
    ' gives the viewer '+gap+' more '+(gap===1?'frame.':'frames.');
  const checks={
    detail:'Ask what stood out just before the choice. If the detail only registers on the second viewing, swap the order with someone new.',
    clarity:'Ask a fresh viewer to describe the choice after one stop. Show someone else the other stop. Compare what each can explain without hints.',
    rhythm:'Ask when the viewer was ready to act. Did the switch interrupt them, keep them waiting, or feel right? Compare the two stops.'
  };
  return options({observe:Object.keys(checks)},
    'Choose a viewing test. You have no pictures or viewing results. '+compare+'\n'+
    Object.entries(checks).map(([key,step])=>key+' · '+step).join('\n'),
    ({observe})=>'My pick from Studio’s timing tests · '+compare+' '+checks[observe]);
}

export function cutExercise({cutListening,cutTiming,cutTimer}){
  if(cutTiming)return timingCheck(cutTiming);
  if(cutListening)return listeningCheck(cutListening);
  if(cutTimer)return timerCheck(cutTimer);
}

function view(store,p,{take,cut}){
  const {board,version,review,frame}=cut;
  const opening=store.storyMovies.opening(p,take,review,cut);
  const {scene,version:number}=store.storyLab.approved(p,take,review);
  const entry=opening.stage?{clip:true,from:frame-opening.offset,sound:opening.sound}:
    store.chapterReels.get(p,board,version).choices[opening.shot-1];
  const selected=entry.picture??entry;
  const effect=entry.effect&&entry.effect.at<=opening.offset?entry.effect:null;
  const media=selected.clip?'Footage · source F'+(selected.from+opening.offset):selected==='card'?'Written card':'Still';
  const {shot,offset,frames}=opening;
  const other=comparisonFrame(frame,frames);
  const shared=[
    'Shot '+shot+' starts at F'+(frame-offset)+'. This cut ends at F'+frame+'.',
    (frame+1)+(frame?' frames':' frame')+' at 24 fps before control. Frames count from zero.'
  ];
  const layer=effect?'pinned sound from F'+(frame-offset+effect.at):'';
  const audio=media+' · '+(selected.sound?'recorded sound on'+(layer?' and '+layer:''):layer||'sound off')+' in this shot.';
  const quiet=offset===0?'Only the final frame of this opening belongs to this shot.':
    'The last '+(offset+1)+' pictures run from F'+(frame-offset)+' through F'+frame+'.';
  const skip='After Skip the last picture and clue remain. A reminder replaces the spoken line. Options A and B are now available.';
  const automatic=scene.film==='left'?'A':'B';
  const wait=movieWaitSeconds===5?'five':String(movieWaitSeconds);
  const timer='Options A and B. With the timer on, waiting '+wait+' seconds selects '+automatic+'. With it off, the viewer has unlimited time.';
  const assembly=['Shot '+shot+' · F'+frame+' · +'+offset+' from the start of this shot.',shared[1],audio,skip,timer];
  if(cut.spots)assembly.push('The player can also tap A or B on this held picture. The same two buttons stay available.');
  if(opening.endings)opening.endings.forEach((film,i)=>{
    const from=film.fromFrame??0;
    assembly.push('Ending '+(i?'B':'A')+' · '+(film.frames-from)+' frames. The last shot starts at F'+(film.frame-film.offset-from)+'.');
  });
  // The five seconds belong to gameplay. The soundtrack ends at the
  // handoff. Send each department just the facts needed for its test.
  const prompt=reviewQuestions(['Private playable cut. You have timing only. You have not seen or heard it. '+
    'Ask about unknowns. Omit invented story details, examples and test results.',...shared],{
    editor:'Editor, compare stopping at F'+frame+' with stopping at F'+other+'. How would I find out if the viewer needs the extra time to read the picture?',
    'sound-effects-designer':'Sound Effects Designer, '+audio+' '+quiet+' Choose a Studio listening test for this transition.',
    'gameplay-designer':'Gameplay Designer, '+timer+' I will test once with the timer on and once with it off. How can I tell a deliberate choice from a timeout?',
    'narrative-continuity-specialist':'Narrative Continuity Specialist, '+skip+' What could the viewer lose by choosing A or B? Turn that into one open question for them.'
  });
  prompt.parts.listening={first:frame-offset,last:frame,sound:Boolean(selected.sound||effect)};
  prompt.parts.timer={seconds:movieWaitSeconds,automatic};
  prompt.parts.timing={frame,frames};
  // Only an explicit choice to substitute the editable lines in Canvas
  // puts these words into a request. Notes and manuscript stay out.
  const direction=[...assembly,'Line · '+scene.line,'Clue · '+scene.clue,'After Skip · '+scene.reminder,
    'A · '+scene.left,'B · '+scene.right,
    'Compare what the viewer knows in each case. Give me one test in your craft before I change this cut.'].join('\n');
  return {title:'Frame '+frame+' · Take',version:number,assembly,...prompt,direction,link:cutReviewPath(take,cut),
    reopen:'Return to F'+frame,
    disclosure:'The default question shares timing, picture type, sound settings and how Skip and the timer work. Footage, audio, manuscript, lines and review notes stay here. Only add dialogue if you want the crew to read it.'};
}

export const cutReview={label:'Playable cut',reference,view};
