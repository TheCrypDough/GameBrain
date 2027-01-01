import {reviewQuestions} from '../review-questions.mjs';
import {decisions,stages} from './takes.mjs';

// This subject names one immutable decision. Later revisions, the current
// board and other takes must never replace what the crew was asked about.
export const takeReview={
  label:'Take review',
  reference:`SELECT r.revision AS version FROM shot_take_review r
    JOIN shot_take t ON r.take_id=t.id WHERE t.project_id=? AND r.id=?`,
  view(store,p,id){
    const {row,review,references}=store.takes.decision(p,id);
    const seconds=ms=>(ms/1000).toFixed(3)+' s';
    const when=review.mark_ms===null?'the whole take':seconds(review.mark_ms)+' from the start of the trim';
    const assembly=[
      stages[row.stage]+' · '+seconds(row.end_ms-row.start_ms)+' · '+decisions[review.decision],
      'Review '+when+'.',
      references.join(' · ')||'No registered assets attached.'
    ];
    const game=store.project(p).media==='game';
    const lines=['You have no footage or audio. Give a check I can run myself.',
      ...assembly];
    const jobs={
      'continuity-editor':'Continuity Editor, give one visible sign to check against the action just before and after this beat.',
      'asset-librarian':'Asset Librarian, give one way to verify the source and variant before making another file.',
      'film-director':'Film Director, propose one change in blocking or framing. How can I test it without generating new footage?',
      ...(game&&{'gameplay-designer':'Gameplay Designer, check control or game state after watching and after skipping.'})
    };
    const timing={mark:review.mark_ms};
    const plain=reviewQuestions(lines,jobs);
    plain.parts.take=timing;
    const words=review.note&&reviewQuestions([...lines,'My observation about this take only:',review.note],jobs);
    if(words)words.parts.take=timing;
    return {title:row.slate+' · Decision',version:review.revision,assembly,...plain,
      ...(words&&{direction:words.question,selectedParts:words.parts,selectionLabel:'Include my note about this moment'}),
      link:'/content/takes/'+row.board+'/'+row.version+'/'+row.shot+'#decision-'+review.id,
      reopen:'Return to this decision',
      disclosure:'On an unchanged draft, independent specialists each choose a test and explain the risk. The draft includes timing, decision, take type and registered asset counts. Add your note only if you want the crew to read it. Footage and prompts stay private.'};
  }
};
