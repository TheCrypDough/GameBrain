import {StudioError} from '../studio-fields.mjs';
import {assetCodes,kinds} from '../references/codes.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {reviewAnswers} from '../review-answers.mjs';
import {crafts,breakdownAction} from './breakdown-exercise.mjs';

const types=new Map(Object.values(kinds));
export const breakdownSubject=(id,notes)=>'breakdown.'+id+'.'+(notes?'marks':'page');
export function breakdownKey(subject){
  const match=subject.match(/^breakdown\.([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\.(page|marks)$/u);
  if(!match)throw new StudioError('Choose a saved script and one breakdown view.');
  return {id:match[1],notes:match[2]==='marks'};
}

// Counts are a property of the saved script. Pins, names and latest file
// versions can all change while a draft invitation is open.
function tally(script,notes){
  const totals=new Map(),codes=new Set(),families=new Map(),sceneCount=new Map();
  let follows=0,tagged=0;
  for(const scene of script.scenes){
    const marks=[...assetCodes(scene.heading+'\n'+scene.body),...(notes?assetCodes(scene.notes):[])];
    if(marks.length)tagged++;
    for(const {code,revision} of marks){
      codes.add(code);
      const key=code.split('-')[0];
      if(!families.has(key))families.set(key,new Set());
      families.get(key).add(code+'@'+revision);
      if(!revision)follows++;
    }
    for(const code of new Set(marks.map(m=>m.code))){
      const prefix=code.slice(0,2);
      totals.set(prefix,1+(totals.get(prefix)||0));
      sceneCount.set(code,1+(sceneCount.get(code)||0));
    }
  }
  if(!tagged)throw new StudioError('Mark at least one asset in this version first.');
  const sorted=[...totals.keys()].sort((a,b)=>totals.get(b)-totals.get(a));
  const repeated=[...sceneCount.values()].filter(n=>n>1).length;
  const changes=[...families.values()].filter(set=>set.size>1).length;
  const assembly=[
    'Marked scenes '+tagged+'/'+script.scenes.length+' · Distinct codes '+codes.size+' · Repeated across scenes '+repeated+'.',
    'Mentions following latest '+follows+' · Families with different marks '+changes+'.',
    'Scene uses by type · '+sorted.map(key=>types.get(key)+' '+totals.get(key)).join(' · ')
  ];
  return {assembly,plan:{version:script.version,follows,repeated,changes,crafts:sorted.slice(0,2)}};
}
export const breakdownReview={
  label:'Script breakdown',
  reference(db,p,{id,notes}){
    const row=db.prepare('SELECT version FROM screenplay_revision WHERE project=? AND id=?').get(p,id);
    if(row)tally({version:row.version,scenes:db.prepare('SELECT heading,body,notes FROM screenplay_scene WHERE revision=?').all(id)},notes);
    return row;
  },
  view(store,p,{id,notes}){
    const script=store.screenplays.open(p,id);
    const {assembly,plan}=tally(script,notes);
    const jobs={
      'asset-librarian':'Asset Librarian, choose a register check to prevent a wasted shoot.',
      'continuity-editor':'Continuity Editor, choose a comparison to catch unintended changes.'
    };
    for(const prefix of plan.crafts)
      jobs[crafts[prefix][0]]=types.get(prefix)+' specialist, pick a concrete test for this type of asset before filming or playtesting.';
    const draft=reviewQuestions(['Suggest checks from counts alone. No script, files or pin status are attached.',...assembly],jobs);
    draft.parts.breakdown=plan;
    return {title:'Script v'+script.version+(notes?' · Page and private marks':' · Page only'),version:script.version,
      assembly,...draft,link:'/manuscript/screenplays?script='+id+'&breakdown='+(notes?'notes':'1')+'#asset-team',
      reopen:'Return to this breakdown',
      disclosure:(notes?'Counts include codes in private notes. ':'Only codes on the page are counted. ')+
        'Your crew gets asset types and counts. Names, codes, words, files and pin status stay out. Separate replies each get one task. Editing or handing off shares the full question.'};
  }
};

export function breakdownReplies(db,p,script,notes){
  const subject=breakdownSubject(script.id,notes);
  const replies=reviewAnswers(db,p,subject,script.version);
  if(!replies.length)return [];
  const {plan}=tally(script,notes);
  return replies.map(({author,body,role,kind})=>({author,body,
    action:kind==='breakdown'?breakdownAction(role,plan,body):undefined}));
}
