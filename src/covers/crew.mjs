import {formats} from './model.mjs';

// A creator can add context to this draft. The artwork, titles and personal
// reasons are never inferred from the saved choice or fed to a provider.
export const coverReview={
  label:'Compare covers',
  reference:`SELECT t.version FROM cover_trial t WHERE t.project_id=? AND t.id=? AND NOT EXISTS(
    SELECT 1 FROM json_each(t.record,'$.cards') c WHERE NOT EXISTS(
      SELECT 1 FROM project_library_version p JOIN library_version v ON v.id=p.version_id
      WHERE p.project_id=t.project_id AND v.id=json_extract(c.value,'$.version')
        AND v.sha256=json_extract(c.value,'$.sha256')))`,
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
