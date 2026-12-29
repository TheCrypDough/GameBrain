import {findSpecialist} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';
import {workflows} from './workflows.mjs';
import {startingTeams} from './starting-teams.mjs';
import {expectedShape,promised} from './deliverable.mjs';
import {labels} from './paths.mjs';

// Index the actual editable orders. A lead oversees a step but has no
// field to deliver unless they also have an individual assignment.
function step(key){
  const solo=key.startsWith('@')?key.slice(1):null;
  const workflow=solo?null:workflows.get(key);
  const jobs=solo?[[solo,roleSkill(solo).purpose]]:workflow.jobs;
  const members=new Map(jobs.map(([id,job])=>{
    const shape=expectedShape(solo?'solo':key,id,job);
    return [id,{job,fields:promised(shape)}];
  }));
  if(workflow)members.set(workflow.lead,{lead:true,job:workflow.goal});
  return {title:solo?findSpecialist(solo).name:workflow.title,solo,members};
}

function index(){
  const byRole=new Map(),seen=new Map();
  for(const plan of startingTeams(workflows.values())){
    const order=plan.steps.map(key=>{
      if(!seen.has(key))seen.set(key,step(key));
      return seen.get(key);
    });
    const crew=new Set(order.flatMap(item=>[...item.members.keys()]));
    for(const id of crew){
      const steps=order.map(row=>({title:row.title,part:row.members.get(id)}));
      const direct=order.some(row=>row.solo===id)||plan.key===id;
      const appearances=steps.filter(row=>row.part).length;
      const score=Number(direct)*10+appearances;
      if(!byRole.has(id))byRole.set(id,[]);
      byRole.get(id).push({key:plan.key,title:plan.title,kind:plan.kind,format:labels[plan.kind],
        ask:plan.ask,check:plan.check,count:crew.size,steps,score});
    }
  }
  return byRole;
}

let routes;
export function rolePaths(id,media){
  routes??=index();
  const rank=item=>item.score+(item.kind===media?0.5:0);
  return [...(routes.get(id)??[])].sort((a,b)=>rank(b)-rank(a));
}

export function rolePathPanel(role,base,media,e){
  const paths=rolePaths(role.id,media);
  if(!paths.length)return '';
  return `<section class="specialist-path" data-role-paths aria-labelledby="rp-heading">
    <div class="rp-invite">
      <h2 id="rp-heading">Build a team around this person</h2>
      <form method="get" action="${base}/workspace/lineups">
        <label>What do you want to make?
          <select name="make">${paths.map(path=>`<option value="${e(path.key)}">${e(path.title)}</option>`).join('')}</select>
        </label>
        <input type="hidden" name="follow" value="${e(role.id)}">
        <p data-rp-ask></p>
        <button class="action">Review the lineup →</button>
        <small>Write the brief and adjust the team there. No messages are sent.</small>
      </form>
    </div>
    <div class="rp-work" data-rp-orders="${e(JSON.stringify(paths))}" hidden>
      <p data-rp-title></p>
      <strong data-rp-count aria-live="polite" aria-atomic="true"></strong>
      <ol></ol>
      <details><summary>How to check the result</summary><p></p></details>
    </div>
    <script type="module" src="/workspace/role-paths-client.mjs"></script>
  </section>`;
}
