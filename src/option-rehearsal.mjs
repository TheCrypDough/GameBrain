import {createHash} from 'node:crypto';
import {StudioError} from './studio-fields.mjs';
import {studioLead} from './lead-review.mjs';
import {setCues} from './figure/set-direction.mjs';

const desks=[
  ['film-stage','Direct a shot'],['levels','Play a level'],
  ['story-lab/short','Outline a short film'],['story-lab/moment','Write a playable scene']
];
const keyFor=(mission,task,index,option)=>({option:[mission,task,index,
  createHash('sha256').update(JSON.stringify([mission,task,index,option])).digest('hex')]});
const failure=()=>new StudioError('Reopen the original planning review and choose a current option.',409);
const elsewhere='target="_blank" rel="noopener noreferrer"';
const query=keys=>'?lines='+encodeURIComponent(JSON.stringify(keys));

export function compareOptions(base,mission,task,options,e){
  const ids=options.map((option,index)=>keyFor(mission,task,index,option).option[3]);
  const pair=encodeURIComponent(JSON.stringify([mission,task,...ids]));
  return `<a class="compare-options" ${elsewhere} href="${e(base)}/canvas/options?pair=${pair}">Compare in motion ↗</a>`;
}

export function readOptions(missions,project,query){
  const raw=query.get('pair');
  let pair;
  if(query.size!==1||!raw||raw.length>400)throw failure();
  try{pair=JSON.parse(raw);}catch{throw failure();}
  if(!Array.isArray(pair)||pair.length!==4)throw failure();
  const [mission,task,...ids]=pair;
  return ids.map((hash,index)=>missions.canvasLines(project,JSON.stringify({option:[mission,task,index,hash]})));
}

export function tryOption(base,mission,task,index,option,e){
  const suffix=query(keyFor(mission,task,index,option));
  return `<details class="try-option" data-option="try-${index}">
    <summary>Try option ${index+1}</summary>
    <p>Open a private draft in a new tab. Try both before you decide. Nothing is saved or sent.</p>
    <nav aria-label="Try option ${index+1}">${desks.map(([route,title])=>
      `<a ${elsewhere} href="${e(base+'/'+route+suffix)}">${title} ↗</a>`).join('')}</nav>
  </details>`;
}

// This path is for editor GETs only. A planning option is not a quoted
// specialist reply and cannot be submitted as one to another model.
export function optionRehearsal(db,project,raw){
  let keys;
  try{keys=JSON.parse(raw);}catch{return;}
  if(!keys||!Object.hasOwn(keys,'option'))return;
  if(Object.keys(keys).length!==1||!Array.isArray(keys.option)||keys.option.length!==4)throw failure();
  const [mission,task,index,digest]=keys.option;
  if(![mission,task].every(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/u.test(id))||
    ![0,1].includes(index)||typeof digest!=='string'||!/^[0-9a-f]{64}$/u.test(digest))throw failure();
  const row=db.prepare(`SELECT j.result -> '$.leadProposal.options' AS options,
    t.input ->> '$.leadReview.brief' AS brief,
    t.input ->> '$.leadReview.reviewFocus.goal' AS aim,t.input ->> '$.leadReview.reviewFocus.guard' AS guard
    FROM mission m JOIN mission_task t ON t.mission_id=m.id JOIN mission_run r ON r.task_id=t.id
    JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.provider='ollama'
    WHERE m.project_id=? AND m.id=? AND t.id=? AND t.agent_id=? AND t.action='plan'
      AND r.state='completed' AND j.status='completed' AND j.answer=r.answer
      AND t.input ->> '$.leadReview.intentReview'=1 AND json_type(t.input,'$.roundtableRecipes') IS NULL`)
    .get(project,mission,task,studioLead.id);
  const options=JSON.parse(row?.options??'null');
  if(!Array.isArray(options)||options.length!==2||!options[index]||!options[1-index]||
      digest!==keyFor(mission,task,index,options[index]).option[3])throw failure();
  const {title,goal,tasks,tradeoff}=options[index];
  // Keep both the tradeoff and the creator's constraints out of the cue
  // parser. A risk ("losing the blue sky") isn't a direction to stage it.
  return {keys,lines:[goal,...tasks.map(task=>task.instructions)],
    option:{index,title,tradeoff,room:setCues(row.brief),aim:row.aim,guard:row.guard,base:'/studio/projects/'+project,mission,task,
      other:query(keyFor(mission,task,1-index,options[1-index]))}};
}

export function optionContext(option,route,e){
  if(!option)return '';
  const {index,title,tradeoff,aim,guard,base,mission,task,other}=option;
  return `<div class="option-context">
    <p><strong>Option ${index+1} · ${e(title)}</strong></p>
    ${aim?`<p>Audience · ${e(aim)}</p>`:''}${guard?`<p>Constraint · ${e(guard)}</p>`:''}
    <p>Tradeoff · ${e(tradeoff)}</p>
    <nav aria-label="Review options">
      <a ${elsewhere} href="${e(base+'/'+route+other)}">Try option ${2-index} ↗</a>
      <a ${elsewhere} href="${e(base+'/missions/'+mission+'#task-'+task)}">Team review ↗</a>
    </nav>
  </div>`;
}
