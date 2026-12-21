import {sourceAt} from '../edits/timeline.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {categories} from './notes.mjs';

function region(note){
  const points=note.marks.flatMap(m=>m.points);
  if(!points.length)return 'Check the whole picture.';
  function third(axis){
    const values=points.map(p=>p[axis]);
    return Math.min(2,Math.floor((Math.max(...values)+Math.min(...values))*1.5));
  }
  return 'Area to watch in the picture · '+[['Upper left','Top centre','Upper right'],['Middle left','Centre','Middle right'],
    ['Lower left','Bottom centre','Lower right']][third('y')][third('x')];
}

// Build the draft from fixed labels and numbers. Neither a note nor a
// proposed instruction in an imported file becomes a message to a model.
export const frameReview={
  label:'Frame notes',
  reference:`SELECT n.version FROM frame_note_pass n JOIN project_library_version p
    ON p.project_id=n.project_id AND p.version_id=n.movie WHERE n.project_id=? AND n.id=?`,
  view(store,p,id){
    const {file,pass,clock,source}=store.frameNotes.review(p,id);
    const note=pass.notes.find(n=>n.id===pass.focus);
    const related=source.edit?' · primary source frame '+sourceAt(source.edit,note.frame):'';
    const assembly=[
      'Frame '+note.frame+related+' · zero-based',
      Number(clock.fps.toFixed(3))+' fps · '+(source.clock?'render clock':'review grid, check playback'),
      (note.resolved?'Resolved':'Unresolved')+' review note about '+categories[note.category].toLowerCase()+'.',
      region(note)
    ];
    const cue=store.project(p).media==='game'?' after a player action':'';
    const replay='the Replay cue button at review frame '+note.frame;
    return {title:'Frame notes',version:pass.version,assembly,
      ...reviewQuestions(['Review pass '+pass.version+'. You have no footage, audio or note text.',...assembly],{
        editor:'Editor, ask what visible change I expect'+cue+'. Then give me a timing test using '+replay+'.',
        'sound-effects-designer':'Sound Effects Designer, ask what sound, if any, I expect here. Then give me a listening test using '+replay+'.'
      }),link:'/content/frame-notes/'+file.id+'/'+pass.id,
      reopen:'Open the marked frame',
      disclosure:'Only the selected timing, topic, region and status enter this draft. Words, drawings, media and filenames stay out.'};
  }
};
