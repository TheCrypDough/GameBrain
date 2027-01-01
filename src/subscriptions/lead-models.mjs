import { leadReviewTeam, roundtableTeam } from '../lead-review.mjs';
import { canConsultSpecialists, departmentNominees, specialistConsultant } from '../specialist-roster.mjs';
import { StudioError } from '../studio-fields.mjs';
import { clientAssignments } from './routing.mjs';
import { fingerprint } from './host.mjs';
import { localDefaultName, specialistModelName } from './page.mjs';

// Read only the host catalogue and the project’s routing table. Opening a
// meeting must never start a client, discover an account or send project text.
export function leadModels(projectId, routing, runner) {
  const clients = clientAssignments(projectId, routing);
  return roundtableTeam.map(role => {
    const id = role.roleId ?? role.guideRoleId;
    const model = routing.selected.get(id);
    const client = clients?.[id];
    const available = runner.roleModelAvailable?.(model) ?? (model || !runner.needsRoleModel);
    return {
      id, name: role.name, core: leadReviewTeam.some(item => item.id === role.id),
      department: Boolean(role.nominate), online: Boolean(client),
      label: model ? specialistModelName(model) : !available ? 'Unassigned' : localDefaultName(runner.configuredLocalModel),
      ...(model && { key: client?.key ?? fingerprint([projectId,id,model.provider,model.id,model.model,model.digest]).slice(0,32) }),
      ...(!available && { blocked:true })
    };
  });
}

export class ReviewModelsChanged extends StudioError {
  constructor(choices, message) {
    super(message,409);
    this.reviewModels=choices;
  }
}

export function checkLeadModels(projectId, routing, runner, team, receipt) {
  const choices=leadModels(projectId,routing,runner);
  const members=new Set(team.map(role=>role.roleId??role.guideRoleId));
  const selected=choices.filter(choice=>members.has(choice.id));
  if(selected.length!==members.size||selected.some(choice=>choice.key!==receipt[choice.id]?.key)){
    throw new ReviewModelsChanged(choices,'The team’s models changed. Review the current destinations before sending.');
  }
  const missing=selected.find(choice=>choice.blocked);
  if(missing)throw new ReviewModelsChanged(choices,'Choose an available model for the '+missing.name+' in Studio team first.');
}

// Follow-up Plan jobs need a named role to reuse an explicit model.
// Do not offer an unconfigured generic producer or director as a fallback.
export function leadAssignments(assignments, scope, routing) {
  const invited=[];
  for(const entry of assignments){
    const role=leadReviewTeam.find(role=>role.id===entry.agentId);
    if(!role || !routing.selected.has(role.guideRoleId)){
      invited.push(entry);
    }else if(canConsultSpecialists(scope)&&entry.actions.includes('plan')){
      invited.push({agentId:specialistConsultant.id,roleId:role.guideRoleId,name:role.name,actions:['plan']});
    }
  }
  return invited.map((entry,index)=>({...entry,number:index+1}));
}

// Freeze only the unavailable specialist IDs for each invited head.
// This stays in Studio. A nomination never shares a client or an account.
export function unavailableNominees(team, routing, runner) {
  const unavailable=new Map();
  for(const lead of team.filter(person=>person.nominate)){
    const held=departmentNominees(lead.roleId).filter(role=>{
      const model=routing.selected.get(role.id);
      return !(runner.roleModelAvailable?.(model)??(model||!runner.needsRoleModel));
    }).map(role=>role.id);
    if(held.length)unavailable.set(lead.roleId,held);
  }
  return unavailable;
}

export function projectLeadModels({choices,mode}, full, base, escape) {
  const members=choices?.filter(choice=>full||choice.core);
  if(!members?.some(choice=>choice.key||choice.blocked))return '';
  const online=members.filter(choice=>choice.online);
  const count=online.filter(choice=>choice.core).length;
  return `<details class="review"${online.length?' open':''}><summary>Review the models for this brief</summary>
    <p>${mode==='yolo'?'Scoped YOLO · A request starts the review immediately.':'Mission approval · Review the draft before it starts.'}
    ${online.length?`Subscription assignments · Studio leads ${count}${full?' · Full roundtable '+online.length:''}.`:''}</p>
    <p>Ask studio leads includes the three studio leads.${full?' The full roundtable also includes the Project Lead and every department head.':''}
    Assigned services can receive your brief, project context and earlier replies. <a href="${base}/providers">Review models</a></p>
    <ul>${members.map(choice=>`<li>${escape(choice.name)} · ${escape(choice.label)}${choice.blocked?' · Check model':''}
      ${choice.key?`<input type="hidden" name="model-${escape(choice.id)}" value="${escape(choice.key)}">`:''}</li>`).join('')}</ul></details>`;
}
