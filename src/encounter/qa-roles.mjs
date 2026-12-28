import {options} from './rules.mjs';

// Only the original, replay-specific assignment for a given specialist
// asks for an executable proposal. Ordinary QA assignments stay open.
export const trialSeats={
  'debugging-specialist':['guardTrace','Isolate the timing of the recorded guard. Choose a single press and predict contact.'],
  'workarounds-and-fixes-specialist':['guardTuning','Choose a reversible guard window. Keep the same press and compare against the saved window.'],
  'test-engineer':['guardEdge','Choose a boundary case for regression. Predict contact and test an adjacent press.'],
  'independent-evidence-reviewer':['guardControl','Check for a dodge that would also have worked without guarding. Ask for the control case.']
};
export function trialShape(id,job){
  if(!Object.hasOwn(trialSeats,id))return null;
  const [shape,assignment]=trialSeats[id];
  return assignment===job?shape:null;
}
const saved='Saved window';
const windowChoices=[saved,...options.guard[1].map(n=>n+' ticks')];
const conditions=['Last early tick','First valid tick','Final valid tick','Recorded attempt'];
export const hypotheses=['Guarded','Hit','Dodged'];
function choices(name,label,items,hint){
  return [name,label,Math.max(...items.map(s=>s.length)),hint+' Choose one of '+items.join(', ')+'.',items];
}
function plan(presses,windows,control,decisions){
  return [
    choices('press','Guard timing',presses,'Select when to try the guard relative to the original window.'),
    choices('window','Guard window',windows,'Choose how many ticks before contact the guard can start.'),
    choices('prediction','Predicted result',hypotheses,'Predict the outcome of the chosen timing, before the comparison.'),
    choices('check','Compare against',control,'Select a second run. Only the listed setting changes.'),
    choices('handoff','Next question',decisions,'Pick a question for the next person.')
  ];
}
export const trialForms={
  guardTrace:plan(conditions,[saved],['No guard','One tick earlier','One tick later'],[
    'Does the timing account for the hit?','Could the player read the cue sooner?','Was movement enough to dodge?']),
  guardTuning:plan(['Recorded attempt','Last early tick','First valid tick'],windowChoices.slice(1),['Saved window'],[
    'Would the new window help a beginner?','Does the new window remove a useful challenge?','Is a different cue enough?']),
  guardEdge:plan(conditions.slice(0,3),[saved],['One tick earlier','One tick later'],[
    'Does a single tick change contact?','Which boundary needs a repeat?','Can we repeat this with a different lane?']),
  guardControl:plan(conditions,[saved],['No guard'],[
    'Was a guard needed at all?','Would standing still change the result?','Can we check this with a second player?'])
};
export const trialJob=Object.fromEntries(Object.entries(trialSeats).map(([role,[,job]])=>[role,job]));
export function testingPlan(plan){
  return {...plan,
    goal:'Pick a guard timing and predict what happens. The Studio runs your test and comparison against this round.',
    test:'Preserve the recorded moves and original window as the reference. Separate your prediction from game results.',
    jobs:Object.entries(trialJob)};
}
