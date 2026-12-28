import {crewCounts,roleAssignments} from './workspace/role-work.mjs';
import { incidentReview } from './skill-incident.mjs';
import { motifPlayback } from './skill-motif.mjs';
import { scoreComposerId } from './score-sketch.mjs';
import { opinionFocusLimit, opinionOffer } from './skill-opinion.mjs';
import { isDeepStrictEqual } from 'node:util';
import { guidedCrewLimit, handoffLeads } from './creative-guide.mjs';
import { pairOfCues, panelArtist, panelPlan, panelRequest } from './panel-pair.mjs';
import { requestedWords } from './short-replies.mjs';
import { canConsultSpecialists, findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { modelRouting, updateRouting } from './subscriptions/routing.mjs';

// Both account history and a shared reply can identify a service only
// from an accepted Plan result tied to that exact task, model and account.
// t is the task, r the completed run and j its local queue delivery.
export const confirmedPlanSql = `t.action='plan' AND r.state='completed' AND j.status='completed'
  AND json_type(j.result,'$.subscriptionReply')='true'
  AND j.input ->> '$.provider' IN ('codex','claude','antigravity')
  AND j.input ->> '$.provider'=t.input ->> '$.specialistModel.provider'
  AND j.input ->> '$.model'=t.input ->> '$.specialistModel.model'
  AND j.input ->> '$.digest'=t.input ->> '$.specialistModel.digest'`;

export const confirmedReplyServiceSql=`CASE WHEN ${confirmedPlanSql} AND j.answer=r.answer
  THEN json_object('provider',j.input ->> '$.provider','model',j.input ->> '$.model') END`;

export const specialistConversationSchema = `
  CREATE TABLE specialist_message (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    role_id TEXT NOT NULL,
    body TEXT NOT NULL,
    mission_id TEXT NOT NULL UNIQUE REFERENCES mission(id),
    created_at TEXT NOT NULL,
    shared_at INTEGER
  ) STRICT;
  CREATE INDEX specialist_thread ON specialist_message(project_id, role_id);
  PRAGMA user_version = 15;
`;
export const specialistMessageLimit = 1600;
export const specialistGuideSchema = `
  CREATE TABLE specialist_guide (
    project_id TEXT NOT NULL REFERENCES project(id),
    role_id TEXT NOT NULL,
    version_id TEXT NOT NULL REFERENCES library_version(id),
    PRIMARY KEY (project_id, role_id, version_id)
  ) STRICT;
  PRAGMA user_version = 41;
`;
export const specialistModelSchema = `
  CREATE TABLE specialist_model (
    project_id TEXT NOT NULL REFERENCES project(id),
    role_id TEXT NOT NULL,
    model_ref TEXT NOT NULL CHECK(json_valid(model_ref)),
    PRIMARY KEY (project_id, role_id)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 57;
`;
const guideCountLimit = 3;
const guideBytesLimit = 4096;
const pageSize = 20;
const messageId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

const replies = `
  FROM specialist_message c JOIN mission m ON m.id = c.mission_id
  JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
  LEFT JOIN mission_run r ON r.task_id = t.id
`;

export function createSpecialistConversations(db, write, { project, scope, create, insertTask, startReady, library, projectDecisions }) {
  function guides(projectId, roleId) {
    return db.prepare(`SELECT v.id, v.asset_id AS assetId, a.title, v.label, v.size,
      p.version_id IS NOT NULL AS pinned
      FROM specialist_guide g JOIN library_version v ON g.version_id = v.id JOIN library_asset a ON v.asset_id = a.id
      LEFT JOIN project_library_version p ON p.project_id = g.project_id AND p.version_id = g.version_id
      WHERE g.project_id = ? AND g.role_id = ? ORDER BY g.rowid`).all(projectId, roleId);
  }

  function guideReferences(projectId, roleId) {
    return guides(projectId, roleId).map(guide => {
      if (!guide.pinned) throw new StudioError('Pin the missing specialist guide again or remove it from this specialist.', 409);
      return library.referenceIdentity(projectId, guide.id);
    });
  }

  function modelReference(projectId, roleId) {
    const row = db.prepare('SELECT model_ref FROM specialist_model WHERE project_id = ? AND role_id = ?').get(projectId, roleId ?? '');
    return row ? JSON.parse(row.model_ref) : undefined;
  }

  function taskSettings(projectId, roleId) {
    return { specialistGuides: guideReferences(projectId, roleId), specialistModel: modelReference(projectId, roleId) };
  }

  function selectedDecisions(projectId, panel) {
    const current = projectDecisions.context(projectId);
    if (!panel || panel==='open' || current.some(d=>d.id===panel)) return current;
    const older = db.prepare(`SELECT d.id,d.title,d.direction,d.outcome,d.rationale FROM project_decision d
      WHERE d.project_id=? AND d.id=? AND NOT EXISTS(SELECT 1 FROM project_decision n WHERE n.supersedes=d.id)`).get(projectId,panel);
    if (!pairOfCues(older)) throw new StudioError('Choose a current pair of cues from this project.',409);
    return [older,...current.slice(0,-1)];
  }

  // Only one finished exchange is eligible. Never search a conversation for
  // "the latest reply", which can change while a creator is reading.
  function opinionSource(projectId, reviewer, message, scopeId, settings, decisions) {
    if (typeof message !== 'string' || !messageId.test(message)) throw new StudioError('Select one reply.');
    const source = db.prepare(`SELECT c.id, c.mission_id AS missionId, c.role_id AS author,
        c.body AS question, r.answer
      ${replies} WHERE c.id = ? AND c.project_id = ? AND m.project_id = c.project_id
        AND t.input ->> '$.consultation.roleId' = c.role_id
        AND t.input -> '$.consultation.opinion' IS NULL AND t.agent_id = ? AND t.action = 'plan'
        AND r.state = 'completed' AND length(trim(r.answer)) > 0`)
      .get(message, projectId, specialistConsultant.id);
    const report = source && incidentReview(source.author,source.question);
    if (report) {
      if (!report.allows(source.answer)) throw new StudioError('Start a fresh player report to share an anonymous check with QA.',409);
      source.question = report.summary;
      source.anonymous = true;
    }
    return opinionOffer({ projectId, reviewer, scopeId, source, settings, decisions });
  }

  return {
    previewOpinion(projectId, reviewer, message) {
      const current = scope(projectId);
      if (!canConsultSpecialists(current)) throw new StudioError('Allow Plan for a second opinion.', 409);
      const settings = taskSettings(projectId, reviewer);
      const decisions = projectDecisions.context(projectId);
      const offer = opinionSource(projectId, reviewer, message, current.id, settings, decisions);
      const { newer } = db.prepare(`SELECT COUNT(*) AS newer FROM specialist_message
        WHERE project_id=? AND role_id=? AND rowid > (SELECT rowid FROM specialist_message WHERE id=?)`)
        .get(projectId, offer.author, message);
      return { offer, settings, decisions, page: Math.floor(newer / pageSize) + 1 };
    },
    assignments(projectId,role,before=null){
      project(projectId);
      return roleAssignments(db,projectId,role,before);
    },
    directoryHistory(projectId) {
      project(projectId);
      const activity = new Map(db.prepare(`SELECT role_id, COUNT(*) questions
        FROM specialist_message WHERE project_id=? GROUP BY role_id`).all(projectId)
        .map(({role_id,questions})=>[role_id,{questions}]));
      for (const {role_id,guides} of db.prepare(`SELECT role_id, COUNT(*) guides
          FROM specialist_guide WHERE project_id=? GROUP BY role_id`).all(projectId)) {
        activity.set(role_id,{...activity.get(role_id),guides});
      }
      for(const {role,assignments,completed,recent} of crewCounts(db,projectId)){
        activity.set(role,{...activity.get(role),assignments,completed,recent});
      }
      // Reuse identities and order only. Look at a bounded set of recent
      // missions. Earlier instructions, inputs and answers stay on the job.
      const recent=db.prepare(`SELECT m.id, m.state, t.input ->> '$.specialistWork.roleId' AS lead,
          t.input -> '$.specialistWork.crew' AS crew
        FROM mission m JOIN mission_task t ON t.mission_id=m.id AND t.position=1
        WHERE m.project_id=? AND t.agent_id=? AND t.action='plan'
          AND t.input ->> '$.canvasQuestion.delegate'='custom'
        ORDER BY m.rowid DESC LIMIT 24`).all(projectId,specialistConsultant.id);
      const crews=[],seen=new Set();
      for(const {id,state,lead,crew} of recent) {
        const members=JSON.parse(crew);
        if(!Array.isArray(members) || !handoffLeads.some(role=>role.id===lead) || members.length<2 || members.length>guidedCrewLimit ||
            !members.every(findSpecialist) || new Set([lead,...members]).size!==members.length+1) continue;
        const key=[lead,...members].join(',');
        if(seen.has(key)) continue;
        seen.add(key);
        crews.push({id,state,lead,members});
        if(crews.length===4) break;
      }
      return {activity,crews};
    },
    guides,
    guideReferences,
    modelReference,
    taskSettings,
    routing(projectId) {
      project(projectId);
      return modelRouting(projectId, db);
    },
    // This history belongs to the private project. A task's assignment or a
    // completed local calculation alone says nothing about provider access.
    subscriptionReplies(projectId) {
      project(projectId);
      const rows=db.prepare(`SELECT digest, missionId, taskId, answered FROM (
        SELECT j.input ->> '$.digest' AS digest, m.id AS missionId, t.id AS taskId, r.updated_at AS answered,
          row_number() OVER (PARTITION BY j.input ->> '$.digest' ORDER BY r.updated_at DESC, t.id) AS ordinal
        FROM mission m JOIN mission_task t ON t.mission_id=m.id
        JOIN mission_run r ON r.task_id=t.id
        -- Let SQLite look up each delivery by ID after narrowing to this project.
        CROSS JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.provider='ollama'
        WHERE m.project_id=? AND ${confirmedPlanSql}
      ) WHERE ordinal=1`).all(projectId);
      return new Map(rows.map(({digest,...detail})=>[digest,detail]));
    },
    // Use the task's original role and model, even after connections or
    // assignments change. No message, mission title or account goes to the view.
    savedModelTasks(projectId,roles,requestedPage) {
      project(projectId);
      const page=Number(requestedPage??1);
      const size=6;
      const offset=(page-1)*size;
      if (!Number.isSafeInteger(page) || page<1 || !Number.isSafeInteger(offset)) {
        throw new StudioError('Choose a valid page of earlier tasks.');
      }
      const rows=db.prepare(`WITH work AS (
        SELECT m.id AS missionId, t.id AS taskId, m.created_at AS created,m.rowid AS sequence, t.position,
          m.state AS missionState, s.active, r.state AS runState,
          CASE WHEN json_type(t.input,'$.consultation')='object' THEN 'Direct question'
            WHEN json_type(t.input,'$.canvasTeamReview')='object'
              OR json_type(t.input,'$.canvasReplyRequest')='object' THEN 'Canvas comparison'
            WHEN json_type(t.input,'$.canvasQuestion')='object' THEN 'Team question'
            WHEN json_type(t.input,'$.leadReview')='object' THEN 'Lead review'
            ELSE 'Mission assignment' END AS kind,
          coalesce(substr(t.input ->> '$.specialistSkill.id',length('gamebrain-')+1),t.input ->> '$.consultation.roleId',
            t.input ->> '$.specialistWork.roleId',t.input ->> '$.leadReview.roleId') AS roleId,
          t.input ->> '$.specialistModel.id' AS optionId,
          t.input ->> '$.specialistModel.provider' AS provider, t.input ->> '$.specialistModel.model' AS model,
          t.input ->> '$.specialistModel.digest' AS digest
        FROM mission m JOIN mission_task t ON t.mission_id=m.id
        LEFT JOIN mission_run r ON r.task_id=t.id
        LEFT JOIN execution_scope s ON s.id=m.scope_id AND s.project_id=m.project_id
        WHERE m.project_id=? AND t.action='plan' AND json_type(t.input,'$.specialistModel')='object'
          AND (r.task_id IS NULL OR r.state IN ('sending','queued','starting','running','uncertain'))
      )
      SELECT work.*,count(*) OVER () AS total FROM work
      WHERE (? IS NULL OR roleId IN (SELECT value FROM json_each(?)))
      ORDER BY sequence DESC, position LIMIT ? OFFSET ?`).all(projectId,roles?1:null,JSON.stringify(roles??[]),size,offset);
      return {page,opened:requestedPage!=null,total:rows[0]?.total??0,hasMore:offset+rows.length<(rows[0]?.total??0),
        tasks:rows.map(({roleId,missionId,taskId,created,kind,missionState,runState,active,provider,model,optionId,digest},index)=>({
          missionId,taskId,roleId,created,kind,ordinal:offset+index+1,role:findSpecialist(roleId)?.name??'Specialist',
          state:runState??(missionState==='draft'?'draft':!active?'changed':missionState),
          choice:{id:optionId,provider,model,digest}
        }))};
    },
    assignModels(projectId, review, model, stamp) {
      return write(() => {
        project(projectId);
        updateRouting(projectId,db,review.changes.map(r=>r.id),model,{stamp,replace:review.replace});
      });
    },
    changeModel(projectId, roleId, model, stamp) {
      return write(() => {
        project(projectId);
        updateRouting(projectId,db,[roleId],model,{stamp,replace:true});
      });
    },
    changeGuide(projectId, roleId, versionId, operation) {
      if (!findSpecialist(roleId)) throw new StudioError('Specialist not found.', 404);
      if (typeof versionId !== 'string' || !messageId.test(versionId)) throw new StudioError('Choose a Library guide version.');
      return write(() => {
        project(projectId);
        if (operation === 'remove') {
          db.prepare('DELETE FROM specialist_guide WHERE project_id = ? AND role_id = ? AND version_id = ?')
            .run(projectId, roleId, versionId);
          return;
        }
        if (operation !== 'add') throw new StudioError('Choose whether to add or remove the guide.');
        const reference = library.reference(projectId, versionId);
        const current = guides(projectId, roleId);
        if (current.some(guide => guide.id === versionId)) return;
        if (current.length >= guideCountLimit || current.reduce((bytes, guide) => bytes + guide.size, reference.size) > guideBytesLimit) {
          throw new StudioError('A specialist can use up to three guides totaling 4 KiB.');
        }
        db.prepare('INSERT INTO specialist_guide VALUES (?, ?, ?)').run(projectId, roleId, versionId);
      });
    },
    ask(projectId, roleId, { id, message, scopeId, expectedModel, panel='', reviewId, reviewStamp }) {
      const role = findSpecialist(roleId);
      if (!role) throw new StudioError('Specialist not found.', 404);
      if (typeof id !== 'string' || !messageId.test(id)) throw new StudioError('Refresh the conversation before sending a message.');
      const review = reviewId !== undefined || reviewStamp !== undefined;
      if (review && (panel || typeof reviewId !== 'string' || !messageId.test(reviewId) ||
          typeof reviewStamp !== 'string' || !/^[0-9a-f]{64}$/u.test(reviewStamp))) {
        throw new StudioError('Preview the selected reply before asking for a second opinion.');
      }
      const body = required(message, review ? 'Review focus' : 'Message', review ? opinionFocusLimit : specialistMessageLimit);
      const maxWords = !review && requestedWords(body);
      return write(() => {
        const { title, media, description } = project(projectId);
        const existing = db.prepare(`SELECT c.*, t.input ->> '$.consultation.panelRequest' AS panel,
            t.input ->> '$.consultation.opinion.id' AS review_id,
            t.input ->> '$.consultation.opinion.stamp' AS review_stamp
          FROM specialist_message c JOIN mission_task t ON t.mission_id=c.mission_id AND t.position=1 WHERE c.id=?`).get(id);
        if (existing) {
          if (existing.project_id !== projectId || existing.role_id !== roleId || existing.body !== body || (existing.panel ?? '')!==panel ||
              (existing.review_id ?? undefined) !== reviewId || (existing.review_stamp ?? undefined) !== reviewStamp) {
            throw new StudioError('This message was already submitted. Start a new message to ask something different.', 409);
          }
          return { id, missionId: existing.mission_id };
        }
        const current = scope(projectId);
        if (current?.id !== scopeId || !canConsultSpecialists(current)) {
          throw new StudioError('Allow Plan for local specialist conversations in the project scope.', 409);
        }
        const brief = db.prepare('SELECT id, body FROM project_brief WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
          .get(projectId);
        const settings = taskSettings(projectId, roleId);
        if (expectedModel !== undefined && JSON.stringify(settings.specialistModel ?? null) !== JSON.stringify(expectedModel)) {
          throw new StudioError('The specialist model setting changed. Open the conversation before asking again.', 409);
        }
        const decisions = selectedDecisions(projectId, panel);
        const opinion = review ? opinionSource(projectId, roleId, reviewId, current.id, settings, decisions) : undefined;
        if (opinion && opinion.stamp !== reviewStamp) {
          throw new StudioError('The exchange or review settings changed. Open the original reply again.', 409);
        }
        const panelId = !opinion && panelRequest(roleId, body, panel, decisions, maxWords);
        const author = opinion && findSpecialist(opinion.author);
        const missionId = create(projectId, opinion
          ? { title: `Second opinion from ${role.name}`, goal: `Check a reply from ${author.name} against the original question.` }
          : { title: panelId ? 'Board the Film and Play cues' : `Consult ${role.name}`, briefId: brief?.id,
            goal: `Get ${role.name} advice for the project.` });
        insertTask(missionId, 1, { specialist: role.name, agentId: specialistConsultant.id, action: 'plan', instructions: body },
          { workspace: current.workspace, ...settings, ...(decisions.length && { projectDecisions: decisions }),
            consultation: opinion ? { roleId, opinion } : { roleId, project: { title, media, description }, brief: brief?.body, ...(maxWords && {maxWords}),
              ...(panel && {panelRequest:panel}), ...(panelId && {panelId}) } });
        db.prepare('INSERT INTO specialist_message (id, project_id, role_id, body, mission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, projectId, roleId, body, missionId, new Date().toISOString());
        if (current.mode === 'yolo') startReady(missionId, current);
        return { id, missionId };
      });
    },
    thread(projectId, roleId, page, panel) {
      project(projectId);
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid conversation page.');
      const messages = db.prepare(`
        SELECT c.*, m.state, m.scope_id, r.state AS run_state, r.answer, r.last_error, t.input ->> '$.consultation.maxWords' AS max_words,
          t.input ->> '$.specialistModel.provider' AS model_provider, t.input ->> '$.specialistModel.model' AS model_name,
          t.input ->> '$.consultation.panelId' AS panel_id, t.input ->> '$.consultation.opinion' AS opinion,
          CASE WHEN t.input -> '$.consultation.opinion' IS NOT NULL THEN
            (SELECT j.result -> '$.opinionEvidence' FROM local_job j WHERE j.id=r.delivery_id AND j.task_id=t.id
              AND j.provider='ollama' AND j.status='completed' AND j.answer=r.answer AND r.state='completed')
          END AS opinion_evidence,
          (SELECT j.result -> '$.skillInputs' FROM local_job j WHERE j.id=r.delivery_id AND j.task_id=t.id
            AND j.provider='ollama' AND j.status='completed' AND j.answer=r.answer AND r.state='completed') AS skill_inputs
        ${replies} WHERE c.project_id = ? AND c.role_id = ? ORDER BY c.rowid DESC LIMIT ? OFFSET ?
      `).all(projectId, roleId, pageSize + 1, offset);
      const result = { page, messages: messages.slice(0, pageSize).reverse(), hasOlder: messages.length > pageSize };
      if (roleId===scoreComposerId && !offset && !messages.length) {
        result.offerMotif=!db.prepare('SELECT 1 FROM project_brief WHERE project_id=? LIMIT 1').get(projectId)
          && !db.prepare('SELECT 1 FROM specialist_guide WHERE project_id=? AND role_id=? LIMIT 1').get(projectId,roleId)
          && !projectDecisions.context(projectId).length;
      }
      if (roleId===panelArtist) {
        result.panels = selectedDecisions(projectId,panel).filter(pairOfCues);
        if (panel!==undefined) {
          result.selected = result.panels.find(d=>d.id===panel);
          if (!result.selected) throw new StudioError('Choose a current decision with both cues.',409);
        }
      }
      return result;
    },
    recentPanels(projectId) {
      return db.prepare(`SELECT c.id, d.title, c.created_at
        ${replies}
        JOIN project_decision d ON d.id=(t.input ->> '$.consultation.panelId') AND d.project_id=c.project_id
        JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
        WHERE c.project_id=? AND c.role_id=? AND m.project_id=c.project_id AND t.agent_id=? AND t.action='plan'
          AND r.state='completed' AND j.provider='ollama' AND j.status='completed' AND j.answer=r.answer
          AND j.result -> '$.panelPair' IS NOT NULL
        ORDER BY c.rowid DESC LIMIT 12`).all(projectId,panelArtist,specialistConsultant.id);
    },
    motif(projectId,id) {
      const row=db.prepare(`SELECT c.body,r.answer,j.result -> '$.skillInputs' AS pick
        ${replies}
        JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
        WHERE c.project_id=? AND c.role_id=? AND c.id=? AND m.project_id=c.project_id
          AND t.agent_id=? AND t.action='plan' AND t.input ->> '$.consultation.roleId'=c.role_id
          AND r.state='completed' AND j.provider='ollama' AND j.status='completed' AND j.answer=r.answer`)
        .get(projectId,scoreComposerId,id,specialistConsultant.id);
      if(!row?.pick)throw new StudioError('Choose a completed motif in this project.',404);
      const score=motifPlayback(row.body,row.answer,row.pick);
      if(!score)throw new StudioError('Check the original notes and instrument change.',409);
      return score;
    },
    panelPair(projectId, id) {
      const row = db.prepare(`SELECT c.mission_id,t.input,r.answer,j.result -> '$.panelPair' AS pair,
        (SELECT COUNT(*) FROM specialist_message n WHERE n.project_id=c.project_id AND n.role_id=c.role_id
          AND n.rowid>c.rowid) AS newer
        FROM specialist_message c JOIN mission m ON m.id=c.mission_id AND m.project_id=c.project_id
        JOIN mission_task t ON t.mission_id=c.mission_id AND t.position=1
        JOIN mission_run r ON r.task_id=t.id JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
        WHERE c.project_id=? AND c.role_id=? AND c.id=? AND t.agent_id=? AND t.action='plan'
          AND r.state='completed' AND j.provider='ollama' AND j.status='completed' AND j.answer=r.answer`)
        .get(projectId,panelArtist,id,specialistConsultant.id);
      if (!row?.pair) throw new StudioError('Choose a completed pair from the Storyboard Artist.',404);
      const {consultation,projectDecisions:decisions}=JSON.parse(row.input);
      const packet=panelPlan(consultation,decisions);
      const data=JSON.parse(row.pair);
      const {film,play}=data;
      const checked=packet.read(JSON.stringify({film,play}));
      if (checked.answer!==row.answer || !isDeepStrictEqual(data,checked.data.panelPair)) {
        throw new StudioError('Check the two original camera plans.',409);
      }
      const source=decisions.find(d=>d.id===data.source);
      return {id, missionId:row.mission_id, page:Math.floor(row.newer/pageSize)+1, title:source.title,
        cues:pairOfCues(source), shots:{film,play}};
    },
    byMission(missionId) {
      return db.prepare(`SELECT c.id,c.role_id,t.input ->> '$.consultation.panelId' AS panel_id,
        t.input ->> '$.consultation.maxWords' AS max_words, t.input ->> '$.consultation.opinion' AS opinion
        FROM specialist_message c JOIN mission_task t ON t.mission_id=c.mission_id AND t.position=1
        WHERE c.mission_id=?`).get(missionId);
    },
    recentHandoffs(missionId) {
      return db.prepare(`
        SELECT c.role_id, c.body, r.answer ${replies}
        JOIN specialist_message current ON current.project_id = c.project_id AND current.role_id = c.role_id
        WHERE current.mission_id = ? AND c.rowid < current.rowid AND r.state = 'completed' AND r.answer IS NOT NULL
        ORDER BY c.rowid DESC LIMIT 3
      `).all(missionId).reverse().flatMap(({ role_id, body, answer }) => {
        const report = incidentReview(role_id,body);
        if (report) return report.allows(answer) ? [{question:report.summary,reply:answer}] : [];
        return [{question:body.slice(0,800),reply:answer.slice(0,900)}];
      });
    },
    share(projectId, roleId, id) {
      return write(() => {
        const reply = db.prepare(`
          SELECT c.id, c.body, c.shared_at, r.state, r.answer ${replies} WHERE c.project_id = ? AND c.role_id = ? AND c.id = ?
        `).get(projectId, roleId, id);
        if (!reply) throw new StudioError('Message not found in this specialist conversation.', 404);
        if (reply.state !== 'completed' || !reply.answer) throw new StudioError('Wait for a completed reply before sharing it to Canvas.', 409);
        const report = incidentReview(roleId,reply.body);
        if (report && !report.allows(reply.answer)) throw new StudioError('Start a fresh player report before sharing this advice.',409);
        if (reply.shared_at === null) db.prepare('UPDATE specialist_message SET shared_at = ? WHERE id = ?').run(Date.now(), id);
      });
    }
  };
}
