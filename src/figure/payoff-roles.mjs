import {memoryLabel,visits} from './branch-rules.mjs';

const rows=[
  ['storyline-specialist','paySeed','Find a detail in the earlier action that can return later.',[
    ['seed','Plant',122,'Name the earlier fact the audience could remember.'],
    ['link','Return',135,'Explain how it changes the meaning of the later choice.']
  ]],
  ['character-development-specialist','payMotive','Give the person who made that choice a personal reason to care.',[
    ['want','Motive',118,'What do they want now because of the earlier action?'],
    ['cost','Cost',130,'Name a believable cost either action might carry.']
  ]],
  ['narrative-systems-designer','payRule','Define the observable change and protect the path without that decision.',[
    ['change','Change',132,'One difference the player can notice without a replay.'],
    ['otherwise','Without it',138,'Describe what the other path must keep true.']
  ]],
  ['game-writer','payQuestion','Rewrite the question after the earlier choice. Both existing buttons must still fit.',[
    ['question','Question',100,'One short question for the player. Keep the choice open and end with a question mark.'],
    ['reason','Reason',139,'Explain how both buttons remain fair.']
  ]],
  ['screenwriter','payEndings','Write a distinct consequence of each button in the altered situation.',[
    ['left','Left result',144,'One sentence for the player immediately after the left button. Include an observable consequence.'],
    ['right','Right result',144,'One sentence after the right button with a different outcome.']
  ]],
  ['narrative-continuity-specialist','payReview','Compare the question and both outcomes against the earlier choice.',[
    ['watch','Watch for',192,'Identify one specific assumption or continuity risk in these lines.'],
    ['skip','Skip check',177,'Test what still makes sense if someone skips directly to the decision.']
  ]]
];
export const payoffForms=Object.fromEntries(rows.map(([,shape,,fields])=>[shape,fields]));
export const payoffShapes=Object.fromEntries(rows.map(([role,shape])=>[role,shape]));
export const payoffJobs=rows.map(([role,,task])=>[role,task]);
const [seed,motive,rule,question,outcome,review]=rows.map(row=>row[0]);
export const payoffPasses=[
  [seed,'link',motive],
  [seed,'seed',rule],[motive,'want',rule],
  [seed,'link',question],[motive,'want',question],[rule,'change',question],
  [motive,'cost',outcome],[rule,'change',outcome],[question,'question',outcome],
  [question,'question',review],[outcome,'left',review],[outcome,'right',review]
];
export const proposedFields=['question','left','right'];
export const sameChoice=(a,b)=>a&&b&&a.target===b.target&&a.from===b.from&&a.side===b.side;
export function payoffBrief(earlier,side,later,note){
  return [
    'Before · '+earlier.question,
    (visits.includes(side)?'Encounter · ':'Chose · ')+memoryLabel(earlier,side),
    'Later · '+later.question,
    'Left · '+later.left.label,
    'Right · '+later.right.label,
    note
  ].filter(Boolean).join('\n');
}
