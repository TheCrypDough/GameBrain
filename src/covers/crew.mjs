import {formats} from './model.mjs';
import {topics} from './feedback.mjs';

const stillPinned=`NOT EXISTS(
    SELECT 1 FROM json_each(t.record,'$.cards') c WHERE NOT EXISTS(
      SELECT 1 FROM project_library_version p JOIN library_version v ON v.id=p.version_id
      WHERE p.project_id=t.project_id AND v.id=json_extract(c.value,'$.version')
        AND v.sha256=json_extract(c.value,'$.sha256')))`;

// A creator can add context to this draft. The artwork, titles and personal
// reasons are never inferred from the saved choice or fed to a provider.
export const coverReview={
  label:'Compare covers',
  reference:`SELECT t.version FROM cover_trial t WHERE t.project_id=? AND t.id=? AND ${stillPinned}`,
  view(store,p,id){
    const trial=store.coverTrials.open(p,id),format=formats[trial.format];
    const samePicture=new Set(trial.cards.map(c=>c.sha256)).size===1;
    const assembly=[
      trial.cards.length+' options · '+format.name+' · '+format.width+' px wide',
      'Creator chose '+String.fromCharCode(65+trial.pick)+' · '+Array.from(trial.cards[trial.pick].title).length+' title characters',
      samePicture?'Same picture across options':'Multiple pictures'
    ];
    return {title:'Compare covers',version:trial.version,assembly,question:[
      'Cover comparison '+trial.version+'. You have no artwork, titles or viewer results.',...assembly,
      'Audience Researcher, propose a fair first-glance test. Pass your question to the Store Copywriter.',
      'Store Copywriter, suggest how to test whether the title still makes sense when shortened.',
      'Concept Artist, explain how to check that the main subject reads at this crop and size. Ask what viewers should notice first.'
    ].join('\n'),crew:['audience-researcher','store-copywriter','concept-artist'],
    link:'/content/covers/'+id,reopen:'Open the cover comparison',
    disclosure:'Only the format, counts, option letter and whether the artwork varies enter this draft. Titles, pictures and your reason stay out.'};
  }
};

export const feedbackReview={
  label:'Cover feedback',
  reference:`SELECT f.version FROM cover_feedback f JOIN cover_trial t ON t.id=f.trial
    WHERE f.project_id=? AND f.id=? AND f.project_id=t.project_id AND ${stillPinned}`,
  view(store,p,id){
    const book=store.coverTrials,saved=book.feedback.open(p,id),trial=book.open(p,saved.trial);
    const all=saved.groups.flatMap(g=>g.notes),pending=all.filter(n=>!n.resolved);
    const themes=[...new Set(pending.map(n=>topics[n.category]))].join(', ');
    const assembly=[
      'Comparison '+trial.version+' · Feedback '+saved.version+' · '+formats[trial.format].name,
      saved.groups.length+' options reviewed · '+pending.length+' open · '+(all.length-pending.length)+' done',
      themes?'Open topics · '+themes:'All kept notes are marked done'
    ];
    return {title:'Cover feedback',version:saved.version,assembly,
      question:[...assembly,'You have no pictures, titles or reviewer comments. Ask before inferring a cause.',
        'Concept Artist, give the creator one small change to test for the first open topic, or a final crop check if all are done.',
        'Store Copywriter, explain how to isolate a title change while leaving the picture alone.',
        'Audience Researcher, propose a question that reveals what viewers expect before they open the game or film.'].join('\n'),
      crew:['concept-artist','store-copywriter','audience-researcher'],
      link:'/content/covers/'+trial.id+'/feedback/'+id,reopen:'Open these cover notes',
      disclosure:'The draft uses the format, review numbers, counts and open topics. The pictures, titles, marks, notes and choice stay private.'};
  }
};
