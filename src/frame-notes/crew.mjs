import {sourceAt} from '../edits/timeline.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {categories} from './notes.mjs';

function region(note){
  const points=note.marks.flatMap(m=>m.points);
  if(!points.length)return 'No drawing';
  function third(axis){
    const values=points.map(p=>p[axis]);
    return Math.min(2,Math.floor((Math.max(...values)+Math.min(...values))*1.5));
  }
  return [['Upper left','Top centre','Upper right'],['Middle left','Centre','Middle right'],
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
      categories[note.category]+' · '+region(note)+(note.resolved?' · marked done':' · open')
    ];
    const cue=store.project(p).media==='game'?'the action and its visible response':'the action and its cut';
    return {title:'Frame notes',version:pass.version,assembly,
      ...reviewQuestions(['Review pass '+pass.version+'. Timing and approximate region only.',...assembly],{
        editor:'Editor, suggest a way to compare '+cue+' before and after this frame. Hand the same moment to Sound.',
        'sound-effects-designer':'Sound Effects Designer, give one listening test on both sides. You have no picture, audio or written corrections. Ask before assuming what happened.'
      }),link:'/content/frame-notes/'+file.id+'/'+pass.id,
      reopen:'Open the marked frame',
      disclosure:'Only the selected timing, topic, region and status enter this draft. Words, drawings, media and filenames stay out.'};
  }
};
