import { specialistTeams, studioLeadership, findSpecialist } from '../specialist-roster.mjs';
import { StudioError } from '../studio-fields.mjs';
import { teamChanged } from '../crew-destinations.mjs';
import { fingerprint, isSubscription, providers } from './host.mjs';

export const teams = [
  {id:'leadership', name:'Project leads', roles:studioLeadership},
  ...specialistTeams.map(t=>({id:t.lead.id,name:t.name,roles:[t.lead,...t.specialists]}))
];
export const allRoles=teams.flatMap(t=>t.roles);

// Include explicit selections even if a client went offline. Two accounts
// can show the same model name. Keep their pinned references separate.
// The group's first member identifies it only within the reviewed snapshot.
export function groupsByModel({selected}) {
  const groups=new Map();
  for(const role of allRoles) {
    const source=selected.get(role.id);
    if (!source) continue;
    const {id,provider,model,digest}=source;
    const key=JSON.stringify([id,provider,model,digest]);
    if (!groups.has(key)) groups.set(key,{id:'using-'+role.id,source,roles:[]});
    groups.get(key).roles.push(role);
  }
  return [...groups.values()];
}

// Group assignment snapshots today's named roles. Adding someone to the roster
// in a future release never grants that person permission to send a prompt.
export function reviewAssignment(fields, routing, choices) {
  if (fields.stamp!==routing.stamp) throw new StudioError('Assignments changed. Review the current team before saving.',409);
  const group=fields.group==='all'?{id:'all',name:'All named roles',roles:allRoles}
    :teams.find(t=>t.id===fields.group) ?? groupsByModel(routing).find(g=>g.id===fields.group);
  if (!group) throw new StudioError('Choose a team or a current model.');
  if (group.source && fields.replace!=='yes') throw new StudioError('Select Replace existing choices to switch everyone using this model.',409);
  const option=choices.find(o=>o.id===fields.modelId);
  if (fields.modelId!=='' && !option) throw new StudioError('Refresh the available models before assigning a team.',409);
  const replace=fields.replace==='yes';
  const changes=group.roles.filter(r=>{
    const old=routing.selected.get(r.id);
    return old ? replace && (old.id!==option?.id || old.provider!==option?.provider || old.model!==option?.model ||
      option?.digest && old.digest!==option.digest) : Boolean(option);
  });
  if (!changes.length) throw new StudioError('No assignments would change. Choose another model or allow replacement.',409);
  const receipt=fingerprint([routing.stamp,group.id,replace,changes.map(r=>r.id),
    option?.id,option?.provider,option?.model,option?.digest]);
  return {group,option,replace,changes,receipt};
}

export async function confirmedModel(runner, fields, routing) {
  const {modelId,stamp,allow}=fields;
  if (stamp!==undefined && stamp!==routing.stamp) throw new StudioError('Assignments changed. Review the current team before saving.',409);
  if (modelId==='') return;
  const choice=runner.specialistModelOptions?.().find(item=>item.id===modelId);
  if (!choice || !runner.specialistModel) throw new StudioError('Choose a configured model for this specialist.');
  if (isSubscription(choice.provider) && (stamp!==routing.stamp || allow!=='yes'))
    throw new StudioError('Review which service can receive this project’s text before saving.',409);
  const model=await runner.specialistModel(modelId);
  if (!model || choice.id!==model.id || choice.provider!==model.provider || choice.model!==model.model ||
      isSubscription(model.provider) && choice.digest!==model.digest)
    throw new StudioError('The connection changed. Review the new model before saving.',409);
  return model;
}

// Snapshot just the subscription destinations. The key is scoped to a
// project and role. Neither the account fingerprint nor the client path goes
// into the directory, a message, a model prompt or the portable planner.
export function clientAssignments(projectId,{selected}) {
  const clients=[];
  for (const [id,choice] of selected) {
    if (!isSubscription(choice.provider)) continue;
    const role=findSpecialist(id);
    if(!role)continue;
    const {model,provider,digest}=choice;
    const key=fingerprint([projectId,id,provider,model,digest]).slice(0,32);
    clients.push([id,{name:role.name,service:providers[provider].name,model,key}]);
  }
  return clients.length?Object.fromEntries(clients):undefined;
}

export class TeamModelsChanged extends StudioError {
  constructor(current,members) {
    super('The selected models changed. Your draft is still here. Review the updated choices before sending.',409);
    this.models=current??{};
    this.members=members;
  }
}

export function reviewedTeam(fields) {
  return Object.fromEntries(Object.entries(fields).filter(([name])=>name.startsWith('model-'))
    .map(([name,key])=>[name.slice(6),{key}]));
}

export function verifyTeamModels(projectId,routing,members,receipt) {
  const current=clientAssignments(projectId,routing);
  if (teamChanged(receipt,current,members)) throw new TeamModelsChanged(current,members);
}

export function modelRouting(projectId, db) {
  const rows = db.prepare('SELECT role_id,model_ref FROM specialist_model WHERE project_id=? ORDER BY role_id').all(projectId);
  const selected = new Map(rows.map(r=>[r.role_id,JSON.parse(r.model_ref)]));
  return {selected,stamp:fingerprint([projectId,teams.map(t=>[t.id,t.roles.map(r=>r.id)]),rows])};
}

export function updateRouting(projectId,db,ids,model,{stamp,replace=false}={}) {
  const before=modelRouting(projectId,db);
  if (stamp!==undefined && stamp!==before.stamp) throw new StudioError('Assignments changed. Review the current team before saving.',409);
  if (!ids.length || ids.some(id=>!findSpecialist(id))) throw new StudioError('Specialist not found.',404);
  const changed=ids.filter(id=>replace || !before.selected.has(id));
  if (!changed.length) throw new StudioError('All these roles have a model. Allow replacement to change the assignments.',409);
  if (!model) {
    const clear=db.prepare('DELETE FROM specialist_model WHERE project_id = ? AND role_id = ?');
    for (const id of changed) clear.run(projectId,id);
    return;
  }
  const {id,provider,model:name,digest}=model;
  if (!/^[a-z][a-z0-9-]{0,31}$/u.test(id) || typeof provider!=='string' || typeof name!=='string' ||
      !/^[a-f0-9]{64}$/u.test(digest) || isSubscription(provider) && id!=='sub-'+digest.slice(0,24))
    throw new StudioError('Choose a verified model for this specialist.',409);
  const put=db.prepare('INSERT INTO specialist_model VALUES (?, ?, ?) ON CONFLICT(project_id, role_id) DO UPDATE SET model_ref = excluded.model_ref');
  const json=JSON.stringify({id,provider,model:name,digest});
  for(const role of changed)put.run(projectId,role,json);
}
