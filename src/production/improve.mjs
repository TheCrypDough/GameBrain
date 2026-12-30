import {confirmedService} from '../subscriptions/page.mjs';
import {retryAction} from './retest.mjs';
import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {formats,verdicts} from './plan.mjs';
import {stagesFor,teamLink} from './steps.mjs';

// A role can receive a different question for a different craft, even when
// another piece uses the same project and evidence. These are proposals only.
const craft={
  book:['narrative-continuity-specialist','Change one beat without breaking point of view or a payoff.'],
  film:['editor','Try one cut that changes how the audience reads the scene.'],
  series:['screenwriter','Adjust one reveal while protecting a later episode.'],
  interactive:['playable-film-assembly-specialist','Protect the first input. Compare watch, skip and timeout.'],
  stopmotion:['animator','Isolate one pose or hold. What needs a reshoot?'],
  animation:['cel-animator','Pick a drawing or hold to try. Preserve readable movement.'],
  feature:['animator','Adjust one contact or pose. Keep the performance readable.'],
  game:['gameplay-designer','Change one rule or cue. Keep the intended challenge.'],
  mmo:['multiplayer-engineer','Trace one shared action through disconnect and rejoin.'],
  ar:['geospatial-mapping-specialist','Isolate one anchor or scale error and a recovery path.'],
  vr:['immersiveness-specialist','Try one reach or motion change and give a comfort stop.'],
  ad:['positioning-strategist','Clarify the offer without adding an unsupported claim.'],
  trailer:['trailer-and-shorts-producer','Replace one promise with a moment that proves it.'],
  short:['editor','Tighten an opening beat while keeping the payoff.'],
  other:['overall-design-specialist','Propose one reversible change to the experience.']
};

function partner(kind,stage){
  if(stage==='candidate')return ['asset-rights-specialist','Name one missing permission and what would verify it.'];
  if(stage==='receipt')return ['publishing-coordinator','What would prove the audience got the intended version?'];
  if(stage==='outside')return ['marketing-audience-lead','Ask a neutral question that could change the diagnosis.'];
  if(stage==='study')return ['creative-director','Name the creative strength to protect. How could it be lost?'];
  if(stage==='device'){
    if(kind==='book')return ['accessibility-qa-specialist','Suggest a readability check in print or on a screen.'];
    if(kind==='interactive')return ['debugging-specialist','Test the first input after a full run and after skipping.'];
    if(['game','mmo','ar','vr'].includes(kind))return ['debugging-specialist','Distinguish input, state and timing with a minimal repro.'];
    if(kind==='other')return ['test-engineer','Isolate one setting. Compare two attempts with it changed.'];
    return ['film-delivery-specialist','Separate playback faults from an issue in the master.'];
  }
  return ['qa-playtest-lead','Describe the shortest independent attempt at this test.'];
}

export function improvementCrew(kind,stage){
  return Object.fromEntries([craft[kind],partner(kind,stage),
    ['independent-evidence-reviewer','Give a retest and a reason to reject the proposed fix.']]);
}

export const observationReference=`SELECT p.version,o.id AS output
  FROM production_observation n JOIN production_output o ON o.id=n.output_id
  JOIN production_plan p ON p.id=o.plan_id WHERE p.project_id=? AND n.id=?`;

export function improveTest({kind,version,plan,id},note){
  const label=stagesFor(kind)[note.stage];
  const title=formats[kind]+' · '+label;
  const crew=improvementCrew(kind,note.stage);
  const asks=Object.fromEntries(Object.entries(crew).map(([role,ask])=>[role,findSpecialist(role).name+' · '+ask]));
  const heading=title+' · '+verdicts[note.result]+'.';
  const request=reviewQuestions([heading,'No test notes shared. Propose a small experiment. State what you need first.'],asks);
  const playback=kind==='interactive'&&note.stage==='device';
  const duties=Object.fromEntries(request.crew.map((role,i)=>[role,{duty:['craft','isolate','verify'][i],playback}]));
  request.parts.improvement=duties;
  const selected=reviewQuestions([heading,'Owner notes only. Propose, never execute.',note.observed,
    ...(note.keep?['Keep · '+note.keep]:[]),...(note.next?['Next · '+note.next]:[])],asks);
  return {
    ...request,title,version,assembly:Object.values(asks),
    direction:selected.question,selectedParts:{...selected.parts,improvement:duties},selectionLabel:'Include my observations and what to keep or change',
    disclosure:(playback?'For this exercise each specialist chooses a playback test from Studio’s prepared options. ':'')+'The draft shares the format, milestone and result. You can include and edit your observations below. No files, evidence labels, locations or other tests are attached. The crew proposes changes. You run the test.',
    link:'/production/'+plan+'/'+id+'#test-'+note.id,reopen:'Return to this test'
  };
}

// Only a post attached to this exact test, piece, project and plan version
// can be selected. The ordinary project and export reads never fetch replies.
export function feedbackFor(db,p,row,token){
  const posted=db.prepare(`SELECT DISTINCT n.id FROM production_observation n JOIN creative_discussion d
    ON d.project_id=? AND d.subject='improve.'||n.id AND d.version=?
    WHERE n.output_id=?`).all(p,row.version,row.id);
  const result=new Map();
  let chosen;
  if(token!==null){
    chosen=db.prepare(`SELECT subject FROM creative_discussion WHERE project_id=? AND version=?
      AND coalesce('mission.'||mission_id,'brief.'||brief_id)=?`).get(p,row.version,token)?.subject;
    if(!posted.some(n=>chosen==='improve.'+n.id))throw new StudioError('Choose a discussion from this test log.',404);
  }
  for(const {id} of posted){
    const subject='improve.'+id;
    const post=discussionFor(db,p,subject,row.version,subject===chosen?token:null);
    if(post)result.set(id,post);
  }
  return result;
}

export function testReview({here,root,row,n,post,latest},e){
  const roles=Object.keys(improvementCrew(row.kind,n.stage)).map(role=>findSpecialist(role).name);
  const select=(token,label)=>`<a href="${here}?discussion=${e(token)}#test-${n.id}">${label}</a>`;
  return `<div class="pp-improve" data-improve="${n.id}">
    ${post?`<div class="pp-between"><h4>Team review</h4>
      <div class="pp-links">${post.older?select(post.older,'Earlier'):''}${post.newer?select(post.newer,'Later'):''}
      ${post.mission?`<a href="${root}/missions/${post.mission}">Mission ↗</a>`:''}</div></div>
      <details><summary>${post.mission?'Your request':'Your direction note'}</summary><p>${e(post.body)}</p></details>
      ${post.replies.map(r=>`<section data-improvement-reply>
        <h4>${e(r.author)}</h4>${confirmedService(r,e)}<p>${e(r.body)}</p>
        ${latest?retryAction(n,r,e):''}
      </section>`).join('')}
      ${post.mission&&!post.replies.length?'<p>No shared replies yet. Open the mission for approval and progress.</p>':''}`:''}
    <div class="pp-links"><a href="${teamLink(root,n)}">${post?'Ask again':'Ask for improvements'} →</a>
      ${latest?retryAction(n,null,e):''}</div>
    <small>${e(roles.join(' · '))}</small>
    <small>Review the draft in Canvas. Your notes stay here unless you choose to include them.</small>
  </div>`;
}
