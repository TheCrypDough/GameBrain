import { findSpecialist } from './specialist-roster.mjs';
import { researchReference } from './delivery-research.mjs';
import { researchSetup } from './engine-mentions.mjs';
import { StudioError } from './studio-fields.mjs';

// Links are derived from validated role IDs. The lead’s free-form text can
// never become a source, a version choice or a request to a public service.
export function researchRoles(crew) {
  if (!Array.isArray(crew?.people) || (crew.later !== undefined && !Array.isArray(crew.later))) return [];
  return [...new Set([...crew.people, ...(crew.later ?? [])])].map(findSpecialist).filter(role => role && researchReference(role));
}

export function completedCrew(db,projectId,taskId) {
  const row=db.prepare(`SELECT m.id,m.goal,j.result -> '$.crewSuggestion' AS crew,
      t.input ->> '$.specialistWork.canvasSource.canvasReference.label' AS label
    FROM mission m JOIN mission_task t ON t.mission_id=m.id
    JOIN mission_run r ON r.task_id=t.id JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
    WHERE m.project_id=? AND t.id=? AND t.position=1
      AND t.input ->> '$.specialistWork.suggestCrew' = 1 AND t.input ->> '$.specialistWork.roleId' = 'project-lead'
      AND j.provider='ollama' AND r.state='completed' AND j.status='completed' AND j.answer=r.answer`).get(projectId,taskId);
  return row?.crew ? { ...row, crew:JSON.parse(row.crew) } : undefined;
}

export function fromCrew(db,projectId,taskId,role) {
  const row = completedCrew(db, projectId, taskId);
  if(!role || !researchRoles(row?.crew).includes(role)) {
    throw new StudioError('Open a research specialist from a completed Project Lead suggestion in this project.',404);
  }
  return {taskId,missionId:row.id,label:row.label,brief:row.goal,...researchSetup(role,row.goal)};
}
