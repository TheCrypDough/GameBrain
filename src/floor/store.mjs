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

const desks = {
  chapter_version:['Manuscript', '/manuscript/'],
  beat_take:['Story lab', '/story-lab/'],
  actor_pair:['Character test', '/auditions/'],
  harbor_world:['Shared world', '/harbor/'],
  frame_sheet:['Animation', '/content/frames/'],
  recording_edit:['Recording edit', '/content/recordings/', 'saved'],
  motion_board:['Launch clip', '/content/launch-clips/']
};
const recentDesks = Object.entries(desks).map(([table,[,,date='created']]) =>
  `SELECT * FROM (SELECT '${table}' AS desk, id, version, ${date} AS saved FROM ${table}
    WHERE project_id=$project ORDER BY ${date} DESC,rowid DESC LIMIT 1)`).join(' UNION ALL ');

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
      CASE WHEN i.direction IS NULL THEN substr(b.body,1,90) END AS idea
    FROM project p LEFT JOIN studio_idea i ON i.project_id=p.id
    LEFT JOIN project_brief b ON b.id=i.brief_id AND b.project_id=p.id
    ORDER BY p.rowid LIMIT ? OFFSET ?`).all(capacity, offset);
  const revision = revisions(db, '');
  const play = revisions(db, 'JOIN revision_web_build g ON g.revision_id=v.id');
  const watch = revisions(db, `JOIN revision_preview f ON f.revision_id=v.id
    LEFT JOIN revision_caption c ON c.revision_id=v.id`,
    `, c.track ->> '$.language' AS language, c.track ->> '$.label' AS caption, c.track ->> '$.burned' AS burned`);
  const tasks = db.prepare(jobs);
  const alerts = db.prepare(`SELECT kind,count(*) AS n FROM (${flags}) WHERE project_id=? GROUP BY kind`);
  const desk = db.prepare(recentDesks+' ORDER BY saved DESC, desk');
  const last = db.prepare(`SELECT max(at) AS at FROM (
    SELECT unixepoch(max(created_at),'subsec')*1000 AS at FROM project_brief WHERE project_id=$project
    UNION ALL SELECT unixepoch(max(w.created_at),'subsec')*1000 FROM revision v
      JOIN review w ON w.revision_id=v.id WHERE v.project_id=$project
    UNION ALL SELECT unixepoch(max(coalesce(ready_at,created_at)),'subsec')*1000 FROM mission WHERE project_id=$project
    UNION ALL SELECT max(r.updated_at) FROM mission m JOIN mission_task t ON t.mission_id=m.id
      JOIN mission_run r ON r.task_id=t.id WHERE m.project_id=$project
    UNION ALL SELECT unixepoch(max(created_at),'subsec')*1000 FROM production_plan WHERE project_id=$project
  )`);
  const rooms = projects.map(({ id, media, title, idea, created }, i) => {
    const recent = desk.all({ $project:id }).map(({desk,version,id,saved}) =>
      ({label:desks[desk][0]+' · v'+version, path:desks[desk][1]+id, saved}));
    const work = tasks.all(id, visibleTasks + 1);
    const head = revision.get(id);
    const at = Math.max(Date.parse(created), last.get({ $project:id }).at ?? 0,
      Date.parse(head?.updated) || 0, Date.parse(recent[0]?.saved) || 0);
    return { id, number:offset+i+1, title:idea || title, idea:Boolean(idea), media, at,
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
