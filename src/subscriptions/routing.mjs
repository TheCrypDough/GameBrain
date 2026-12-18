import { specialistTeams, studioLeadership, findSpecialist } from '../specialist-roster.mjs';
import { StudioError } from '../studio-fields.mjs';
import { fingerprint, isSubscription } from './host.mjs';

export const teams = [
  {id:'leadership', name:'Project leads', roles:studioLeadership},
  ...specialistTeams.map(t=>({id:t.lead.id,name:t.name,roles:[t.lead,...t.specialists]}))
];
export const allRoles=teams.flatMap(t=>t.roles);

// Group assignment snapshots today's named roles. Adding someone to the roster
// in a future release never grants that person permission to send a prompt.
export function reviewAssignment(fields, routing, choices) {
  if (fields.stamp!==routing.stamp) throw new StudioError('Assignments changed. Review the current team before saving.',409);
  const group=fields.group==='all'?{id:'all',name:'All named roles',roles:allRoles}:teams.find(t=>t.id===fields.group);
  if (!group) throw new StudioError('Choose the project leads, a department or the full crew.');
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
