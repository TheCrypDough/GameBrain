import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {advicePassages} from './advice-check.mjs';
import {specialistConsultant} from './specialist-roster.mjs';
import {specialistMessageLimit} from './specialist-conversations.mjs';
import {StudioError} from './studio-fields.mjs';

const stale=()=>new StudioError('Choose one line each from two or three different replies to the same Canvas question. Reopen the replies if they changed.',409);
const stamp=row=>createHash('sha256').update(JSON.stringify([
  row.mission_id,row.id,row.author,row.reply_role,row.reply_goal,row.body
])).digest('hex');

// Only use shared answers already on this page. Place a single invitation
// next to the most recent response to each question, even if replies interleave.
export function replyOffers(recent){
  const groups=new Map(),offers=new Map();
  for(const row of recent){
    if(row.kind!=='handoff'||!row.canvas_question_mission||!row.reply_role||!row.reply_goal||
        row.message_id||row.lead_proposal||row.suggested_crew||!row.body?.trim())continue;
    const question=row.catch_root??row.mission_id;
    if(!groups.has(question))groups.set(question,[]);
    groups.get(question).push(row);
  }
  for(const rows of groups.values()){
    if(new Set(rows.map(row=>row.reply_role)).size<2)continue;
    const last=rows.at(-1);
    const replies=rows.map(row=>({id:row.id,author:row.author,stamp:stamp(row),lines:advicePassages(row.body)}));
    offers.set(last.id,JSON.stringify({question:last.reply_goal,replies}));
  }
  return offers;
}

export function selectionKeys(value){
  let keys;
  try{ keys=JSON.parse(value); }catch{ throw stale(); }
  if(!Array.isArray(keys)||keys.length<2||keys.length>3||keys.some(item=>
    !Array.isArray(item)||item.length!==3||typeof item[0]!=='string'||item[0].length>64||
    !Number.isSafeInteger(item[1])||item[1]<0||typeof item[2]!=='string'||!/^[a-f0-9]{64}$/u.test(item[2])))throw stale();
  return keys;
}

// The browser specifies positions, never authors or text. Re-read completed,
// shared specialist answers under the mission write lock. Keep their links
// inside Studio. The next specialist receives only the attributed passages.
export function selectedReplies(db,projectId,keys){
  const query=db.prepare(`SELECT t.id,m.id AS mission_id,t.specialist AS author,m.goal AS reply_goal,
      first.input ->> '$.canvasQuestion.catchUp.root' AS catch_root,
      t.input ->> '$.specialistWork.roleId' AS reply_role,r.answer AS body
    FROM mission_task t JOIN mission m ON t.mission_id=m.id
    JOIN mission_task first ON first.mission_id=m.id AND first.position=1
    JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
    WHERE m.project_id=? AND t.id=? AND t.agent_id=?
      AND json_type(t.input,'$.canvasQuestion')='object'
      AND t.input ->> '$.specialistWork.suggestCrew' IS NOT 1
      AND NOT EXISTS (SELECT 1 FROM specialist_message s WHERE s.mission_id=m.id)`);
  const roles=new Set();
  let missionId;
  const quotes=keys.map(([postId,index,digest])=>{
    const row=query.get(projectId,postId,specialistConsultant.id);
    if(!row?.reply_role||!row.body||stamp(row)!==digest||roles.has(row.reply_role)||
       (missionId&&missionId!==(row.catch_root??row.mission_id)))throw stale();
    const line=advicePassages(row.body)[index];
    if(!line)throw stale();
    missionId=row.catch_root??row.mission_id;
    roles.add(row.reply_role);
    return {postId,author:row.author,index,line,...(row.catch_root&&{round:row.mission_id})};
  });
  const body=quotes.map(({author,line})=>author+' · '+line).join('\n\n');
  if(body.length>specialistMessageLimit)throw new StudioError('Choose shorter lines so they fit together in one question.');
  return {kind:'direct',author:'Selected replies',body,selection:{missionId,quotes,keys}};
}

export function verifySelectedReplies(db,projectId,input,current){
  const source=input.specialistWork.canvasSource;
  if(!input.reviewOnly||input.canvasQuestion?.scopeId!==current?.id)throw stale();
  const fresh=selectedReplies(db,projectId,source.selection.keys);
  if(!isDeepStrictEqual({...fresh,excerpt:false},source))throw stale();
}
