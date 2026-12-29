import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {individualPlan,workflowMessage} from './store.mjs';
import {exportable,fits} from './transfers.mjs';
import {producer,main} from './meeting-roles.mjs';
import {stepLimit} from './paths.mjs';

function ensure(condition,message){
  if(!condition)throw new StudioError(message);
}
function output(plan,position,field){
  const option=exportable(plan).find(o=>o.field===field);
  ensure(option,'Reopen Lead reviews to check the available fields.');
  return {option,position};
}

// Fit the maximum length of each answer and the longer creator credit. A
// short last group goes forward intact instead of summarizing one voice.
export function compareReviews(plans,question){
  ensure(plans.length>=2,'Choose details for at least two lead requests to compare recommendations.');
  const make=role=>individualPlan(role,question);
  const first=make(producer);
  const together=(plan,parts)=>parts.length<=6&&fits(plan,parts.map(item=>item.option));
  const steps=[];
  function assign(plan,items){
    const position=plans.length+steps.length+1;
    ensure(position<=stepLimit,'These comparisons need more than '+stepLimit+' steps. Use fewer details or a shorter question.');
    const role=plan.jobs[0][0];
    const sources=items.map(({position,option:{role,field}})=>({position,role,field}));
    const reads=items.map(({position,option})=>position+' · '+option.author+' · '+option.label);
    steps.push({role,position,recipient:findSpecialist(role).name,question:workflowMessage(plan).question,sources,reads});
  }
  let round=plans.map((plan,i)=>output(plan,i+1,'pick'));
  if(together(first,round))assign(first,round);
  else{
    const final=make(main);
    while(!together(final,round)||!steps.length){
      const next=[];
      for(let i=0;i<round.length;){
        if(i===round.length-1){next.push(round[i]);break;}
        let size=2;
        ensure(together(first,round.slice(i,i+size)),'Shorten the shared question to fit two complete proposals.');
        while(i+size<round.length&&together(first,round.slice(i,i+size+1)))size++;
        // Make groups of three and two in preference to four and one.
        if(size>2&&i+size===round.length-1)size--;
        assign(first,round.slice(i,i+size));
        next.push(output(first,steps.at(-1).position,'scope'));
        i+=size;
      }
      round=next;
      if(round.length===1)break;
    }
    if(round.length>1)assign(final,round);
  }
  return steps;
}

// Don't re-create a suggestion after a changed brief, changed step, or a
// change to a specialist contract. Every actual send uses room stamps too.
export function savedComparison(db,p,id,rows){
  if(!rows.every(row=>row.stamp&&!row.work?.decision))return;
  const count=rows.findIndex(row=>!row.work);
  if(count<2||!rows.slice(0,count).every(row=>row.plan.need?.type==='choice'))return;
  const tag=db.prepare(`SELECT j.stamp FROM crew_collaboration j JOIN lineup_step s ON s.workflow=j.workflow
    JOIN crew_lineup l ON l.id=s.lineup WHERE l.project_id=? AND s.lineup=? AND s.position=1 AND s.prior IS NULL
    AND j.stamp LIKE 'heads:compare:%'`).get(p,id)?.stamp;
  if(!tag)return;
  try{
    const plans=rows.slice(0,count).map(row=>row.plan);
    const steps=compareReviews(plans,plans[0].brief);
    if(rows.length===count+steps.length&&steps.every(step=>{
      const dest=rows[step.position-1];
      return dest.receive&&!dest.work&&dest.key==='@'+step.role&&dest.message.question===step.question;
    })&&tag.endsWith(':'+fingerprint([plans,steps])))return steps;
  }catch(error){if(!(error instanceof StudioError))throw error;}
}
