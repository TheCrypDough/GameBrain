import { engineReference, findSpecialist } from './specialist-roster.mjs';
import { StudioError } from './studio-fields.mjs';

// Links are derived from validated role IDs. The lead’s free-form text can
// never become a source, a version choice or a request to a public service.
export function researchRoles(crew) {
  if (!Array.isArray(crew?.people) || (crew.later !== undefined && !Array.isArray(crew.later))) return [];
  return [...new Set([...crew.people, ...(crew.later ?? [])])].map(findSpecialist).filter(role => role && engineReference(role));
}

const engineNames={
  'unreal-specialist':'Unreal(?: Engine)?|UE',
  'three-js-specialist':'Three[ .]?js|3[ .]?js',
  'babylon-js-specialist':'Babylon[ .]?js',
  'ren-py-specialist':"Ren[ '’.]?Py",
  'roblox-studio-specialist':'Roblox(?: Studio)?'
};
const platforms=['Windows','Linux','macOS','Mac','Omarchy','Android','iOS','Steam Deck','Xbox','PlayStation','Nintendo Switch','WebGL','Web','Browser'];
const one=matches=>new Set(matches.map(value=>value.toLowerCase())).size===1 ? matches[0] : '';

// Only suggest a version immediately qualified by this product. When a
// migration or platform comparison is ambiguous, the creator can specify it.
export function researchSetup(role,brief) {
  const engine=role && engineReference(role);
  if (!engine) throw new StudioError('Choose an engine specialist for this research.', 409);
  const name=engine.product ?? role.name.replace(/ Specialist$/u,'');
  const product=engineNames[role.id] ?? RegExp.escape(name);
  const pattern=new RegExp('\\b(?:'+product+')\\s*(?:version\\s+|v)?(r?\\d+(?:\\.\\d+){0,3}(?:[abfp]\\d+)?(?:-(?:stable|rc\\d+|alpha\\d+|beta\\d+))?)(?!\\w|\\.\\d|\\s*[-+])','giu');
  const versions=role.id==='custom-engine-specialist' ? [] : [...brief.matchAll(pattern)].map(result=>result[1]);
  const ambiguous=/\b(?:migrat(?:e|ing|ion)|upgrad(?:e|ing)|downgrad(?:e|ing)|versus|vs|preview|release candidate|beta|alpha|rc|(?:to|or|and|from)\s+(?:v|r)?\d+(?:\.\d+)*)\b/iu.test(brief);
  // Avoid attributing another tool’s target to this engine across sentences.
  const context=brief.replace(/\bweb game\b/giu, 'game');
  const systems=platforms.filter(platform=>new RegExp('\\b'+RegExp.escape(platform)+'\\b','iu').test(context));
  const target=one(systems);
  const adjacent=brief.split(/[.!?]\s+|[\n;]/u).filter(sentence=>new RegExp('\\b(?:'+product+')(?![a-z])','iu').test(sentence)).join(' ');
  const explicit=target && new RegExp('\\b(?:on|for|target(?:ing)?)\\s+'+RegExp.escape(target)+'\\b','iu').test(adjacent);
  return {version:ambiguous?'':one(versions),target:explicit?target:''};
}

export function fromCrew(db,projectId,taskId,role) {
  const row=db.prepare(`SELECT m.id,m.goal,j.result -> '$.crewSuggestion' AS crew,
      t.input ->> '$.specialistWork.canvasSource.canvasReference.label' AS label
    FROM mission m JOIN mission_task t ON t.mission_id=m.id
    JOIN mission_run r ON r.task_id=t.id JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
    WHERE m.project_id=? AND t.id=? AND t.position=1
      AND t.input ->> '$.specialistWork.suggestCrew' = 1 AND t.input ->> '$.specialistWork.roleId' = 'project-lead'
      AND j.provider='ollama' AND r.state='completed' AND j.status='completed' AND j.answer=r.answer`).get(projectId,taskId);
  if(!role || !row?.crew || !researchRoles(JSON.parse(row.crew)).includes(role)) {
    throw new StudioError('Open an engine from a completed Project Lead suggestion in this project.',404);
  }
  return {taskId,missionId:row.id,label:row.label,brief:row.goal,...researchSetup(role,row.goal)};
}
