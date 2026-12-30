import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {connectScenes,revisionId,sceneMemory} from './branch-rules.mjs';
import {payoffForms,payoffShapes,payoffPasses,proposedFields,payoffBrief,sameChoice} from './payoff-roles.mjs';

function check(ok,why='Choose matching lines from this film discussion.',status=409){
  if(!ok)throw new StudioError(why,status);
}
function single(text,max=80){
  check(typeof text==='string'&&text.isWellFormed()&&text.length<=max&&!/\p{Cc}/u.test(text),
    'Check the film title, label and direction note.',400);
  return text;
}
function ideas(id,mission,task){
  const {role,contribution}=task;
  const shape=contribution?.shape;
  if(!shape||shape!==payoffShapes[role])return [];
  return payoffForms[shape].map(([key,title])=>({
    id,mission,task:task.id,key,title,role,held:!!contribution.held?.includes(key),
    name:findSpecialist(role).name,word:contribution.fields[key]
  }));
}
function linked(store,p,id,only=null){
  check(revisionId(id));
  const {entry,threads}=store.workflows.details(p,id,only);
  const {payoff}=entry.plan;
  check(entry.plan.key==='payoff'&&payoff,'Open the discussion linked to this film.');
  const groups=threads.map(({mission,tasks})=>({
    mission,items:tasks.flatMap(task=>ideas(id,mission,task))
  })).filter(group=>group.items.length);
  return {id,version:entry.version,payoff,groups};
}
export function payoffTeam(store,p,id){
  const {payoff,groups,version}=linked(store,p,id);
  return {id,groups,version,decision:payoff.decision,draft:payoff};
}

// Resolve even older credits against their exact discussion and task. The
// client can choose a field but cannot supply attribution or replacement text.
export function payoffCredits(store,p,memories,items=[]){
  check(Array.isArray(items)&&items.length<=3*memories.length);
  const exact=new Map(),seen=new Set();
  return items.map(input=>{
    check(input&&revisionId(input.id)&&revisionId(input.mission)&&revisionId(input.task)&&proposedFields.includes(input.key));
    const {id,mission,task,key}=input;
    const lookup=id+'/'+mission;
    if(!exact.has(lookup))exact.set(lookup,linked(store,p,id,mission));
    const {groups,payoff:{decision}}=exact.get(lookup);
    const row=memories.find(item=>sameChoice(item,decision));
    const credited=groups.find(group=>group.mission===mission)?.items.find(item=>item.task===task&&item.key===key);
    const cell=decision.target+'/'+key;
    check(credited&&row&&row[key]===credited.word&&!seen.has(cell));
    seen.add(cell);
    return {...credited,...decision};
  });
}
// Keep direction notes in Studio. Only the note for the requested
// decision becomes part of that team's brief.
export function directionNotes(memories,input=[]){
  check(Array.isArray(input)&&input.length<=memories.length,'Check your direction notes.',400);
  const used=new Set();
  return input.map(row=>{
    check(memories.some(item=>sameChoice(item,row))&&!used.has(row.target),'Check the choice for this direction.',400);
    const {target,from,side}=row;
    used.add(target);
    return {target,from,side,note:single(row.note,85)};
  });
}

export async function preparePayoff(tools,p,playable){
  const {request,formData,response,reply,store}=tools;
  const {data}=await formData(request,98304,['data']);
  let body,graph,memories;
  const lines=new Map();
  const resolve=id=>{if(!lines.has(id))lines.set(id,playable(store,p,id).settings);return lines.get(id);};
  try{
    body=JSON.parse(data);
    graph=connectScenes(body.rows);
    memories=sceneMemory(graph,body.memories,true,i=>resolve(graph.rows[i].id)).memories;
  }catch(e){
    if(e instanceof StudioError)throw e;
    throw new StudioError(e instanceof SyntaxError?'Check this decision.':e.message);
  }
  const directions=directionNotes(memories,body.directions);
  const title=single(body.title),label=single(body.label);
  const selected=memories.find(item=>item.target===body.target);
  check(selected,'Choose an earlier action first.',400);
  const credits=payoffCredits(store,p,memories,body.credits);
  const {target,from,side}=selected;
  const {rows}=graph;
  for(const {id} of rows)resolve(id);
  const note=directions.find(item=>item.target===target)?.note.trim();
  const brief=payoffBrief(lines.get(from),side,lines.get(target),note);
  const payoff={decision:{target,from,side},rows,memories,title,label,credits,directions};
  tools.check();
  const entry=store.workflows.planReturn(p,body.request,brief,payoff,payoffPasses);
  return reply(response,{id:entry.id},201);
}
export function payoffLink({entry},base){
  const {plan,id}=entry;
  if(plan.key!=='payoff')return '';
  if(!plan.payoff)return `<p>To try lines on a playable film, join two paths in <a href="${base}/branching-film">Branching film</a> and select Remember a choice.</p>`;
  return `<section class="ws-next"><strong>Rehearse the earlier choice</strong>
    <p>Review the lines beside the scene. Trace both routes. Your film draft stays private.</p>
    <a data-ws-payoff class="ws-run" href="${base}/branching-film?crew=${id}">Open the film draft →</a></section>`;
}
