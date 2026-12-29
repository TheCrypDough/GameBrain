const holds=new Set(['interrupted','failed','cancelled','needs-evidence','uncertain']);
function status(step){
  if(!step)return 'open';
  if(step.transfer)return step.transfer.state==='waiting'?'busy':'held';
  if(step.tasks.length&&step.tasks.every(t=>t.state==='completed'))return 'ready';
  if(step.retired||step.state==='paused'||step.tasks.some(t=>holds.has(t.state)))return 'held';
  return step.state==='draft'?'draft':'busy';
}

function snapshot(store,p,id,total){
  const {steps}=store.producer.updates(p,id);
  const counts={open:total,draft:0,held:0,busy:0,ready:0};
  const positions={};
  for(const step of steps){
    const state=status(step);
    counts.open--;
    counts[state]++;
    positions[step.position]={state,...(step.mission&&{mission:step.mission}),...(step.workflow&&{workflow:step.workflow})};
  }
  return {id,total,counts,positions};
}

export function crewProgress(store,p,crew){
  const groups=crew.parts.map(group=>snapshot(store,p,group.id,group.steps.length));
  const now=store.workflows.desk.heads.recent(p,crew.id)[0];
  const latest=now&&store.workflows.lineups.open(p,now.id);
  const leads=latest&&snapshot(store,p,latest.id,latest.rows.length);
  const counts={open:0,draft:0,held:0,busy:0,ready:0};
  for(const group of groups)for(const key of Object.keys(counts))counts[key]+=group.counts[key];
  const check=list=>list.find(g=>g.counts.held)||list.find(g=>g.counts.draft);
  const attention=check(leads?[leads,...groups]:groups);
  let action;
  if(attention){
    const target=attention.counts.held?'held':'draft';
    const first=Object.values(attention.positions).find(r=>r.state===target);
    action={label:target==='held'?'Review a hold':'Review a draft',
      path:first.mission?'/missions/'+first.mission:'/workspace/lineups?room='+attention.id};
  }else if(leads){
    const finished=leads.counts.ready===leads.total;
    action={label:finished?'Read lead replies':'Open review lineup',
      path:'/workspace/lineups?'+(finished?'replies=':'room=')+leads.id};
  }else if(counts.ready){
    action={label:'Compare replies',path:'/workspace/lineups?desk='+crew.id};
  }else{
    action={label:counts.busy?'Follow the teams':'Choose who starts',path:'/workspace/lineups?call='+crew.id};
  }
  return {groups,counts,action,leads:leads&&{...leads,version:latest.version}};
}
