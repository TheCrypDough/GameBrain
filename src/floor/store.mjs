import {crewCounts} from './inbox-store.mjs';
import {producerPrompt} from './production.mjs';
import {shootDesks,shootLink} from './shoot.mjs';
import { recipe } from '../titles/motion.mjs';
import { flags } from '../responsibilities/activity.mjs';
import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { findSpecialist, specialistNamed } from '../specialist-roster.mjs';

const capacity = 6;
const visibleTasks = 8;
const running = new Set(['sending', 'queued', 'starting', 'running']);
const states = {
  queued:'Queued', starting:'Starting', running:'Running', completed:'Completed',
  interrupted:'Interrupted', failed:'Failed', cancelled:'Cancelled', uncertain:'Check delivery',
  'needs-evidence':'Report missing', 'closed-unconfirmed':'Closed unconfirmed'
};

// This projection never calls the worker or a provider. A paused mission can
// still have an earlier send in progress. Show both states in that case.
function task(row) {
  const { id, title, mission, specialist, at, state, position } = row;
  const role = (findSpecialist(row.role) ?? specialistNamed(specialist))?.id;
  const paused = row.gate === 'paused';
  const status = running.has(state) && row.requests ? 'Request open'
    : running.has(state) && row.error ? 'Retry pending'
    : state === 'sending' ? row.sent ? 'Awaiting receipt' : 'Preparing'
    : state ? states[state] ?? 'Check mission'
    : paused ? 'Paused' : row.gate === 'draft' ? 'Draft' : 'Waiting';
  return { id, title, mission, specialist, position, at, role, paused, status,
    attention:row.priority === 0 || ['failed','interrupted'].includes(state), active:running.has(state) };
}

const jobs = `WITH work AS (
  SELECT m.title, m.id AS mission, m.state AS gate, t.id, t.specialist, t.position,
    coalesce(t.input ->> '$.specialistWork.roleId', t.input ->> '$.leadReview.roleId') AS role,
    r.state, r.first_sent_at IS NOT NULL AS sent, r.last_error IS NOT NULL AS error,
    coalesce(r.attention_count, 0) AS requests,
    coalesce(r.updated_at, unixepoch(coalesce(m.ready_at,m.created_at),'subsec') * 1000) AS at,
    CASE WHEN r.state IN ('uncertain','needs-evidence') OR
      (r.state IN ('sending','queued','starting','running') AND (r.last_error IS NOT NULL OR r.attention_count > 0)) THEN 0
      WHEN r.state IN ('sending','queued','starting','running') THEN 1
      WHEN r.state IS NULL AND m.state = 'ready' THEN 2
      WHEN m.state = 'draft' THEN 3 ELSE 4 END AS priority
  FROM mission m JOIN mission_task t ON t.mission_id=m.id LEFT JOIN mission_run r ON r.task_id=t.id
  WHERE m.project_id=?
)
SELECT * FROM work ORDER BY priority, at DESC, mission, position LIMIT ?`;

// Keep private titles and prompt text off the floor. Use the same saved
// identities on both pages, including the parent of a nested scene or sheet.
const desks = {
  chapter_version:['Manuscript', '/manuscript/', 'created'],
  screenplay_revision:['Screenplay','/manuscript/screenplays?script=','created'],
  story_outline:['Outline','/manuscript/outlines?plan=','created'],
  writing_reference:['Continuity','/manuscript/continuity?ref=','created'],
  opening_title:['Title Studio','/titles/','created_at','d.number'],
  splat_walk:['Splat camera','/splats/','created'],
  cover_trial:['Compare covers','/content/covers/','created'],
  cover_feedback:['Cover feedback','/content/covers/','created','d.version','/feedback/','cover_trial','trial'],
  landscape_take:['Landscape','/landscape/'],
  location_scout:['Location scout','/scout/','created'],
  story_preview:['Story opening','/content/takes/','created','d.number','/story?draft=',null,'take'],
  beat_take:['Story lab', '/story-lab/', 'created'],
  actor_pair:['Character test', '/auditions/', 'created'],
  harbor_world:['Shared world', '/harbor/', 'created'],
  frame_sheet:['Animation', '/content/frames/', 'created'],
  recording_edit:['Recording edit', '/content/recordings/', 'saved'],
  motion_board:['Launch clip', '/content/launch-clips/', 'created'],
  figure_take:['Performance Studio','/actors/'],
  crew_workflow:['Crew workflow','/workspace/'],
  crew_lineup:['Producer room','/workspace/lineups?room='],
  level_take:['Level Studio','/levels/'],
  encounter_take:['Encounter Studio','/encounters/'],
  system_version:['Systems lab','/systems/'],
  cel_version:['Cel Studio','/cels/'],
  plane_take:['Multiplane Studio','/multiplane/'],
  plane_game:['Playable scene','/multiplane/plays/'],
  project_look:['Look Studio','/look/'],
  content_cut:['Rough cut','/content/cuts/','created_at','NULL'],
  performance_scene:['Film stage','/actors/','created_at','d.number','/stage/','figure_take','take'],
  figure_shot:['Camera','/actors/','created_at','d.number','/film/','figure_take','take'],
  workflow_output:['Production sheet','/workspace/','created_at','d.version','/output/',null,'workflow'],
  quest_party:['Quest party','/parties/play/','updated','d.step','', 'level_take','level']
};
const projectColumn=new Set(['story_preview','screenplay_revision','story_outline','writing_reference']);
const recentDesks = [
  ...Object.entries(desks).map(([table,[,,date='created_at',version='d.version',,parent,key]]) =>
    `SELECT * FROM (SELECT '${table}' AS desk,d.id,${version} AS version,d.${date} AS saved,
      ${key?'d.'+key:'NULL'} AS owner,NULL AS scene FROM ${table} d
      ${parent?`JOIN ${parent} p ON p.id=d.${key}`:''}
      WHERE ${parent?'p':'d'}.${projectColumn.has(table)?'project':'project_id'}=$project ORDER BY d.${date} DESC,d.rowid DESC LIMIT 1)`),
  ...shootDesks,
  `SELECT * FROM (SELECT 'title_movie',o.id,o.number,v.created_at,m.move,m.seconds
    FROM opening_title o JOIN title_movie m ON m.title_id=o.id JOIN library_version v ON v.id=m.version_id
    WHERE o.project_id=$project ORDER BY v.created_at DESC,m.rowid DESC LIMIT 1)`,
  `SELECT * FROM (SELECT 'performance_rehearsal',d.id,d.number,d.created_at,s.take,d.scene
    FROM performance_rehearsal d JOIN performance_scene s ON s.id=d.scene
    JOIN figure_take t ON t.id=s.take WHERE t.project_id=$project
    ORDER BY d.created_at DESC,d.rowid DESC LIMIT 1)`,
  `SELECT * FROM (SELECT 'production_plan',o.id,d.version,d.created_at,d.id,NULL
    FROM production_plan d JOIN production_output o ON o.plan_id=d.id
    WHERE d.project_id=$project ORDER BY d.created_at DESC,d.rowid DESC,o.position LIMIT 1)`
].join(' UNION ALL ')+' ORDER BY saved DESC, desk';

function recentWork(rows){
  return rows.map(({desk,version,id,saved,owner,scene})=>{
    const shoot=shootLink(desk,id,version,owner,scene);
    if(shoot)return {desk,saved,...shoot};
    if(desk==='title_movie'){
      const plan=recipe(owner,scene);
      return {desk,label:'Title motion · Opening '+version,saved,path:'/titles/'+encodeURIComponent(id)+
        (plan?'#motion='+plan.move+'-'+plan.seconds:'')};
    }
    if(desk==='performance_rehearsal')return {desk,label:'Playable rehearsal · v'+version,saved,
      path:'/actors/'+encodeURIComponent(owner)+'/stage/'+encodeURIComponent(scene)+'/inside?rehearsal='+encodeURIComponent(id)};
    if(desk==='production_plan')return {desk,label:'Production plan · v'+version,saved,
      path:'/production/'+encodeURIComponent(owner)+'/'+encodeURIComponent(id)};
    const [label,base,,,sub]=desks[desk];
    const suffix=desk==='opening_title'?'Opening ':desk==='quest_party'?'Step ':desk==='performance_scene'?'Scene ':desk==='figure_shot'?'Shot ':'v';
    return {desk,label:label+(version==null?'':' · '+suffix+version),
      path:base+(sub?encodeURIComponent(owner)+sub:'')+encodeURIComponent(id)+(desk==='writing_reference'?'#reference':''),saved};
  });
}

const alertsByKind=`SELECT kind,count(*) AS n FROM (${flags}) WHERE project_id=? GROUP BY kind`;

export function projectActivity(db,id,services){
  const rows=db.prepare(recentDesks).all({$project:id});
  const recent=recentWork(rows);
  let coach;
  if(recent[0]?.desk==='opening_title'){
    const row=db.prepare(`SELECT design->>'$.kind' AS kind FROM opening_title
      WHERE project_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1`).get(id);
    if(row.kind==='game')coach='game_opening';
    if(row.kind==='film')coach='film_opening';
  }
  if(recent[0]?.desk==='splat_walk'){
    const row=db.prepare(`SELECT decision FROM splat_review WHERE walk=(
      SELECT id FROM splat_walk WHERE project_id=? ORDER BY created DESC,rowid DESC LIMIT 1
    ) ORDER BY rowid DESC LIMIT 1`).get(id);
    if(row?.decision==='approve')coach='approved_pass';
  }
  if(recent[0]?.desk==='performance_rehearsal'){
    const row=db.prepare(`SELECT d.content->>'$.incomplete' AS incomplete, json_type(d.content,'$.settings.talk') AS talk
      FROM performance_rehearsal d JOIN performance_scene s ON s.id=d.scene
      JOIN figure_take t ON t.id=s.take WHERE t.project_id=? ORDER BY d.created_at DESC,d.rowid DESC LIMIT 1`).get(id);
    coach=row.incomplete?'unfinished_rehearsal':row.talk?'conversation_rehearsal':undefined;
  }
  return {
    recent,coach,inbox:crewCounts(db,id),prompt:producerPrompt(db,id,rows[0],services),
    lastCrew:db.prepare('SELECT id FROM crew_call WHERE project_id=? ORDER BY rowid DESC LIMIT 1').get(id)?.id,
    alerts:Object.fromEntries(db.prepare(alertsByKind).all(id).map(row=>[row.kind,row.n])),
    tasks:db.prepare(jobs).all(id,visibleTasks).map(task),
    play:revisions(db,'JOIN revision_web_build b ON b.revision_id=v.id').get(id),
    watch:revisions(db,'JOIN revision_preview f ON f.revision_id=v.id').get(id)
  };
}

// Separate the newest revision from the newest private, locally attached
// play and watch targets. An external-only update must not replace either.
function revisions(db, join, fields = '') {
  return db.prepare(`SELECT v.id,v.label,w.decision${fields},coalesce(w.created_at,v.created_at) AS updated
    FROM revision v ${join} LEFT JOIN review w ON w.revision_id=v.id
    WHERE v.project_id=? ORDER BY v.rowid DESC LIMIT 1`);
}

function read(db, level) {
  const count = db.prepare('SELECT count(*) AS n FROM project').get().n;
  const levels = Math.max(1, Math.ceil(count / capacity));
  if (!Number.isSafeInteger(level) || level < 1 || level > levels) throw new StudioError('Choose an available floor.');
  const offset = (level - 1) * capacity;
  const projects = db.prepare(`SELECT p.id, p.media, p.title, p.created_at AS created,
      CASE WHEN i.direction IS NULL THEN substr(b.body,1,90) END AS idea,
      (SELECT value FROM studio_working_title WHERE project_id=p.id ORDER BY rowid DESC LIMIT 1) AS working
    FROM project p LEFT JOIN studio_idea i ON i.project_id=p.id
    LEFT JOIN project_brief b ON b.id=i.brief_id AND b.project_id=p.id
    ORDER BY p.rowid LIMIT ? OFFSET ?`).all(capacity, offset);
  const revision = revisions(db, '');
  const play = revisions(db, 'JOIN revision_web_build g ON g.revision_id=v.id');
  const watch = revisions(db, `JOIN revision_preview f ON f.revision_id=v.id
    LEFT JOIN revision_caption c ON c.revision_id=v.id`,
    `, c.track ->> '$.language' AS language, c.track ->> '$.label' AS caption, c.track ->> '$.burned' AS burned`);
  const tasks = db.prepare(jobs);
  const alerts = db.prepare(alertsByKind);
  const desk = db.prepare(recentDesks);
  const last = db.prepare(`SELECT max(at) AS at FROM (
    SELECT unixepoch(max(created_at),'subsec')*1000 AS at FROM project_brief WHERE project_id=$project
    UNION ALL SELECT unixepoch(max(w.created_at),'subsec')*1000 FROM revision v
      JOIN review w ON w.revision_id=v.id WHERE v.project_id=$project
    UNION ALL SELECT unixepoch(max(coalesce(ready_at,created_at)),'subsec')*1000 FROM mission WHERE project_id=$project
    UNION ALL SELECT max(r.updated_at) FROM mission m JOIN mission_task t ON t.mission_id=m.id
      JOIN mission_run r ON r.task_id=t.id WHERE m.project_id=$project
    UNION ALL SELECT unixepoch(max(created_at),'subsec')*1000 FROM production_plan WHERE project_id=$project
  )`);
  const rooms = projects.map(({ id, media, title, idea, created, working }, i) => {
    const recent = recentWork(desk.all({$project:id}));
    const work = tasks.all(id, visibleTasks + 1);
    const head = revision.get(id);
    const at = Math.max(Date.parse(created), last.get({ $project:id }).at ?? 0,
      Date.parse(head?.updated) || 0, Date.parse(recent[0]?.saved) || 0);
    return { id, number:offset+i+1, title:working || idea || title, idea:Boolean(idea), media, at,
      revision:head, play:play.get(id), watch:watch.get(id), recent,
      alerts:Object.fromEntries(alerts.all(id).map(row=>[row.kind,row.n])),
      tasks:work.slice(0,visibleTasks).map(task), more:work.length > visibleTasks };
  });
  const view = { count, level, levels, rooms };
  const stamp = createHash('sha256').update(JSON.stringify(view)).digest('hex');
  return { ...view, stamp };
}

export function studioFloor(db, level = null, room = null) {
  if (typeof level === 'string' && /^[1-9]\d{0,9}$/u.test(level)) level = Number(level);
  // One consistent snapshot, including while another device is working.
  db.exec('BEGIN');
  try {
    if (level === null && room !== null) {
      const position = db.prepare(`SELECT (SELECT count(*) FROM project p WHERE p.rowid < here.rowid) AS earlier
        FROM project here WHERE here.id=?`).get(room);
      if (!position) throw new StudioError('Choose a room on this floor.',404);
      level = Math.floor(position.earlier / capacity) + 1;
    }
    const result = read(db, level ?? 1);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
