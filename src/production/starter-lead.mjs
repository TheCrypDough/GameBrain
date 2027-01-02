import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {starterKey,starterDiscussion} from './starter-crew.mjs';
import {playExercise} from './play-exercise.mjs';
import {teamCombinations,variations} from './variation.mjs';
import {choiceResult} from './choice-exercise.mjs';

function requireLead(ok,status=400){
  if(!ok)throw new StudioError('Choose a complete specialist discussion on this first pass.',status);
}
export function leadKey(subject){
  const [name,plan,piece,type,stamp,mission,...extra]=typeof subject==='string'?subject.split('.'):[];
  const original=['starter',plan,piece,type,stamp].join('.');
  requireLead(name==='passlead'&&!extra.length&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(mission??''));
  starterKey(original);
  return {plan,piece,original,mission};
}

export function leadPath(subject,reply){
  const {plan,piece,original,mission}=leadKey(subject);
  const query=new URLSearchParams({starter:original,reply:'mission.'+mission});
  if(reply)query.set('judge',reply);
  return '/production/'+plan+'/'+piece+'?'+query+'#first-lead';
}

const departments={scene:'cinematics-editorial-lead',drawing:'art-assets-lead',landscape:'environment-simulation-lead'};
const name=versions=>versions.map(v=>v.letter).join('+')||'Original';
const keys=versions=>versions.map(v=>v.key).join('.');
function testsFor(choice,suggestions){
  const changes=variations(choice.preview);
  const proposals=suggestions.map((r,index)=>{
    const setting=changes.find(c=>c.key===r.key);
    const {check,summary,proposal}=setting;
    return {key:r.key,check,setting:proposal??summary,letter:'ABC'[index],role:findSpecialist(r.testRole).name,
      rule:choice.preview.genre?playExercise(choice.preview,setting).fact:''};
  });
  const combinations=teamCombinations(choice.preview,proposals);
  const versions=[[],...proposals.map(item=>[item]),...combinations.map(row=>
    row.key.split('.').map(key=>proposals.find(p=>p.key===key)))];
  const tests=[];
  for(const after of versions.slice(1)){
    for(const change of after){
      const before=after.filter(item=>item!==change);
      if(!versions.some(v=>keys(v)===keys(before)))continue;
      tests.push({side:name(before)+' vs '+name(after),before:keys(before),after:keys(after),
        setting:change.setting,check:change.check,fixed:before.map(item=>item.setting.split(' · ')[0]+' at '+item.setting.split(' → ')[1])});
    }
  }
  return {tests,proposals};
}

// Never forward the team's prose or private conversation. Reconstruct
// labels from the original menu and wait for all recipients to finish
// so a late reply cannot silently change the meaning of A, B or C.
export function adviseFirstPass(db,owner,source,reply=null){
  const {subject:original,suggestions,choice,review,post}=source;
  const active=suggestions.filter(r=>r.key);
  if(active.length<2||active.length>3||!post?.mission||
    new Set(active.map(r=>r.testRole)).size!==active.length||
    db.prepare('SELECT count(*) AS n FROM mission_task WHERE mission_id=?').get(post.mission).n!==suggestions.length){
    requireLead(reply===null,404);
    return null;
  }
  const subject='passlead.'+original.slice('starter.'.length)+'.'+post.mission;
  const role=departments[choice.preview.kind]??'game-systems-lead';
  const lead=findSpecialist(role).name;
  const {tests,proposals}=testsFor(choice,active);
  const assembly=proposals.map(p=>p.letter+' · '+p.role+' · '+p.setting+(p.rule?' · '+p.rule:''));
  const job=lead+' · Choose one comparison to clarify what to keep. Choose whether to check the first impression, a tradeoff or consistency.';
  const request=reviewQuestions([
    choice.label+' · These are proposals from the team. Only the named settings are available. No one has to accept a change.',
    ...assembly,'Each comparison isolates one setting. + means combine. Choose from '+tests.map(t=>t.side).join(', ')+'.'
  ],{[role]:job});
  request.parts.leadTests=Object.fromEntries(tests.map(({side,setting,check})=>[side,{setting,check}]));
  const draft={...request,title:'Choose a comparison · '+choice.label,version:review.version,assembly,
    link:leadPath(subject),reopen:'Compare the proposals',disclosure:
      'Only the listed settings and roles go to the lead. Keep the question and ask for a separate reply to open a comparison. The team’s messages, project text and media stay out.'};
  const discussion=discussionFor(db,owner,subject,review.version,reply);
  let test;
  for(const answer of discussion?.replies??[]){
    if(answer.testRole!==role)continue;
    const result=choiceResult(answer.body,Object.keys(request.parts.leadTests));
    const accepted=result&&tests.find(t=>t.side===result.side&&t.check===result.check);
    if(accepted){test={...accepted,reason:result.why};break;}
  }
  return {subject,lead,role,draft,discussion,test};
}

function resolve(db,owner,subject){
  const {original,mission}=leadKey(subject);
  const source=starterDiscussion(db,owner,original,'mission.'+mission);
  const cycle=adviseFirstPass(db,owner,source);
  requireLead(cycle?.subject===subject,404);
  return cycle.draft;
}
export const leadReview={
  label:'Lead comparison',
  reference:resolve,
  view:(store,owner,subject)=>store.production.leadDraft(owner,subject)
};
