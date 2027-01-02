import {createHash} from 'node:crypto';
import {inboxCombination} from '../selected-replies.mjs';
import {StudioError} from '../studio-fields.mjs';

// Filing is personal organization only. The mission, its answers and every
// decision stay untouched. Store a list of reply identities, never a copy
// of the answers. The arrival of another reply reopens the conversation.
export const crewInboxSchema=`
  CREATE TABLE IF NOT EXISTS crew_inbox (
    mission TEXT PRIMARY KEY REFERENCES mission(id),
    revision INTEGER NOT NULL CHECK(revision>0),
    filed TEXT CHECK(filed IS NULL OR json_valid(filed)),
    request TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=285;
`;

// Shared with the project conversation. A private consultation must stay
// invisible, even to the unread counter, until it is shared on Canvas.
export const visibleReply=`r.state='completed' AND r.answer IS NOT NULL
  AND (c.id IS NULL OR c.shared_at IS NOT NULL)`;
export const discussionColumns=`
          item.subject AS studio_work, item.label AS work_label, item.version AS work_version,
          CASE WHEN item.subject GLOB 'improve.*' THEN (
            SELECT '/production/'||pl.id||'/'||o.id FROM production_observation n
            JOIN production_output o ON o.id=n.output_id JOIN production_plan pl ON pl.id=o.plan_id
            WHERE pl.project_id=item.project_id AND pl.version=item.version AND n.id=substr(item.subject,9)
          ) END AS improvement_path,
          CASE WHEN item.subject GLOB 'pitch.*' THEN (
            SELECT '/production/'||pl.id||'/'||o.id||'/audience?draft='||a.id FROM audience_study a
            JOIN production_output o ON o.id=a.output_id JOIN production_plan pl ON pl.id=o.plan_id
            WHERE pl.project_id=item.project_id AND a.version=item.version AND a.id=substr(item.subject,7)
          ) END AS pitch_path
`;

const replies=`FROM mission m JOIN mission_task t ON t.mission_id=m.id
  JOIN mission_run r ON r.task_id=t.id
  LEFT JOIN specialist_message c ON c.mission_id=m.id
  WHERE m.project_id=$project AND ${visibleReply}`;
const summary=`SELECT m.id,max(coalesce(c.shared_at,r.updated_at)) AS latest,count(*) AS n,
  json_group_array(json_array(t.id,r.updated_at,c.shared_at) ORDER BY t.position) AS contents`;
const letters=`WITH groups AS (${summary} ${replies} GROUP BY m.id)
  SELECT g.id,g.latest,g.n,coalesce(b.filed=g.contents,0) AS filed
  FROM groups g LEFT JOIN crew_inbox b ON b.mission=g.id`;
const perPage=12;
const invalid=()=>new StudioError('Open a conversation from Crew inbox in this project.',404);
const stamp=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex');

export function crewCounts(db,p){
  return db.prepare(`SELECT count(*) AS total,count(*) FILTER (WHERE NOT filed) AS active FROM (${letters})`)
    .get({$project:p});
}

const snapshots=`WITH g AS (${summary} ${replies} AND m.id=$id GROUP BY m.id)
  SELECT g.*,b.request,coalesce(b.revision,0) AS revision,coalesce(b.filed=g.contents,0) AS filed
  FROM g LEFT JOIN crew_inbox b ON b.mission=g.id`;
function readGroup(db,p,id){
  const row=db.prepare(snapshots).get({$project:p,$id:id});
  if(!row)throw invalid();
  return {...row,stamp:stamp(p,row.id,row.revision,row.contents)};
}

export function crewInbox(db,write,project){
  function list(p,{filed=false,page=1}={}){
    const offset=(page-1)*perPage;
    if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(offset))throw new StudioError('Open a valid inbox page.');
    const rows=db.prepare(`SELECT g.id,g.n,g.latest,
        coalesce(d.label,CASE WHEN c.id IS NULL THEN m.title ELSE 'Shared conversation' END) AS title,d.version,
        json_group_array(substr(r.answer,1,111) ORDER BY t.position)->>0 AS excerpt,
        json_group_array(t.specialist ORDER BY t.position) AS authors
      FROM (SELECT * FROM (${letters}) WHERE filed=$filed ORDER BY latest DESC,id DESC LIMIT $limit OFFSET $offset) g
      JOIN mission m ON m.id=g.id JOIN mission_task t ON t.mission_id=m.id
      JOIN mission_run r ON r.task_id=t.id LEFT JOIN specialist_message c ON c.mission_id=m.id
      LEFT JOIN creative_discussion d ON d.mission_id=m.id AND d.project_id=m.project_id
      WHERE ${visibleReply} GROUP BY g.id ORDER BY g.latest DESC,g.id DESC`)
      .all({$project:p,$filed:Number(filed),$limit:perPage+1,$offset:offset});
    return {project:project(p),filed,page,more:rows.length>perPage,
      rows:rows.slice(0,perPage).map(r=>({...r,authors:JSON.parse(r.authors)}))};
  }
  function open(p,id){
    const group=readGroup(db,p,id);
    const context=db.prepare(`SELECT m.id AS mission_id,
      CASE WHEN c.id IS NULL THEN m.title ELSE 'Shared conversation' END AS title,
      CASE WHEN c.id IS NULL AND json_type(t.input,'$.canvasQuestion.recipients')='array' THEN m.goal END AS question,
      ${discussionColumns}
      FROM mission m JOIN mission_task t ON t.mission_id=m.id AND t.position=1
      LEFT JOIN specialist_message c ON c.mission_id=m.id
      LEFT JOIN creative_discussion item ON item.mission_id=m.id AND item.project_id=m.project_id
      WHERE m.project_id=? AND m.id=?`).get(p,id);
    const rows=db.prepare(`SELECT t.id,t.specialist,r.answer AS body,coalesce(c.shared_at,r.updated_at) AS sent,
        coalesce(c.role_id,t.input->>'$.specialistWork.roleId',t.input->>'$.leadReview.roleId') AS role,
        EXISTS(SELECT 1 FROM local_job j WHERE j.id=r.delivery_id AND j.task_id=t.id AND j.provider='ollama'
          AND j.result->>'$.leadProposal' IS NOT NULL) AS proposal
      ${replies} AND m.id=$id ORDER BY t.position`).all({$project:p,$id:id});
    return {project:project(p),context,rows,id,stamp:group.stamp,filed:!!group.filed};
  }
  function change(p,id,action,expected){
    if(!['file','return'].includes(action)||typeof expected!=='string'||!/^[a-f0-9]{64}$/u.test(expected))
      throw new StudioError('Choose File or Return on the conversation.');
    return write(()=>{
      const row=readGroup(db,p,id);
      const request=stamp(action,expected);
      if(row.request===request)return;
      if(row.stamp!==expected||!!row.filed===(action==='file'))
        throw new StudioError('Your replies changed. Reopen the conversation to see the latest answers.',409);
      db.prepare(`INSERT INTO crew_inbox(mission,revision,filed,request) VALUES (?,?,?,?)
        ON CONFLICT(mission) DO UPDATE SET revision=excluded.revision,filed=excluded.filed,request=excluded.request`)
        .run(id,row.revision+1,action==='file'?row.contents:null,request);
    });
  }
  return {list,open,change,combination:(p,id)=>inboxCombination(db,p,id)};
}
