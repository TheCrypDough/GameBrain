// A payoff belongs to the exact question or setup the author linked.
// A downstream event, a newer draft, or a matching name is never an answer.
export const formats=['book','film','game'];
export const startsThread=row=>row.kind==='setup'||row.kind==='question';
const response=row=>row.kind==='payoff'||row.kind==='mystery';
const applies=(item,medium)=>item.medium==='all'||item.medium===medium;
const scopes=item=>item.medium==='all'?formats:[item.medium];

function answersByPick(rows){
  return Map.groupBy(rows.filter(row=>response(row)&&row.follows),row=>row.follows);
}

export function pendingClues(active){
  const replies=answersByPick(active.filter(row=>!row.issue));
  return active.filter(row=>row.kind==='setup'&&!row.issue&&scopes(row).some(medium=>
    !(replies.get(row.pick)??[]).some(reply=>applies(reply,medium))));
}

// Compare just the cited passages in the selected, immutable outline.
// The order of saving references has no bearing on the reader's experience.
function ordered(plan,catalog){
  const steps=new Map(),chapters=new Set();
  plan.steps.forEach((step,i)=>{
    if(!step.revision)return;
    steps.set(step.revision,i+1);
    chapters.add(catalog.get(step.revision)?.chapter);
  });
  function locate(row){
    if(!row.revision)return {reason:'no linked passage'};
    const step=steps.get(row.revision);
    if(step)return {step};
    return {reason:chapters.has(catalog.get(row.revision)?.chapter)?'another chapter version':'missing chapter'};
  }
  return {id:plan.id,title:plan.title,version:plan.version,medium:plan.medium,latest:plan.id===plan.latest,locate};
}

function placement(order,start,reply){
  const a=order.locate(start),b=order.locate(reply);
  if(a.reason||b.reason)return {type:'unknown',text:[a.reason&&'Setup · '+a.reason,b.reason&&'Payoff · '+b.reason].filter(Boolean).join(' / ')};
  if(a.step===b.step){
    if(start.end<=reply.start)return {type:'later',text:'Later in step '+a.step};
    if(reply.end<=start.start)return {type:'early',text:'Payoff first in step '+a.step};
    return {type:'overlap',text:'Passages overlap in step '+a.step};
  }
  return {type:a.step<b.step?'later':'early',
    text:(a.step<b.step?'In order':'Payoff first')+' · setup '+a.step+' / payoff '+b.step};
}

function line(start,medium,answers,versions,orders){
  const linked=answers.filter(answer=>applies(answer,medium));
  const explained=linked.some(x=>x.kind==='payoff'),mystery=linked.some(x=>x.kind==='mystery');
  const conflict=explained&&mystery;
  const check=start.issue||linked.some(x=>x.issue)||conflict;
  const state=check?'review':explained?'answered':mystery?'mystery':'open';
  const drafts=versions.filter(row=>applies(row,medium));
  const outcomes=linked.map(answer=>({answer,positions:answer.kind==='payoff'&&!start.issue&&!answer.issue?
    orders.filter(plan=>applies(plan,medium)).map(plan=>({plan,...placement(plan,start,answer)})):[]}));
  return {medium,state,outcomes,drafts,conflict};
}

export function questionsAndPayoffs({active,items},catalog,plans,scope='all'){
  const sources=active.filter(startsThread);
  const picks=new Set(sources.map(row=>row.pick));
  const answers=answersByPick(active);
  const proposals=items.filter(row=>!row.used||row.used.id!==row.id);
  const drafts=answersByPick(proposals);
  const chapters=new Map(catalog.flat().map(x=>[x.id,x]));
  const orders=plans.map(plan=>ordered(plan,chapters));
  const include=row=>scope==='all'||applies(row,scope);
  const sourceRows=sources.filter(include).map(start=>{
    const formats=scopes(start).filter(m=>scope==='all'||m===scope);
    return {start,lines:formats.map(m=>line(start,m,answers.get(start.pick)??[],drafts.get(start.pick)??[],orders))};
  });
  const totals={review:0,open:0,answered:0,mystery:0};
  for(const row of sourceRows)for(const item of row.lines)totals[item.state]++;
  const detached=row=>response(row)&&!picks.has(row.follows);
  return {orders,chapters,sourceRows,totals,scope,
    pending:proposals.filter(x=>include(x)&&(startsThread(x)||detached(x))),
    separate:active.filter(x=>include(x)&&detached(x))};
}
