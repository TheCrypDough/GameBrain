import { canConsultSpecialists, findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { required, StudioError } from './studio-fields.mjs';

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
const pageSize = 20;
const messageId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

const replies = `
  FROM specialist_message c JOIN mission m ON m.id = c.mission_id
  JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
  LEFT JOIN mission_run r ON r.task_id = t.id
`;

export function createSpecialistConversations(db, write, { project, scope, create, insertTask, startReady }) {
  return {
    ask(projectId, roleId, { id, message, scopeId }) {
      const role = findSpecialist(roleId);
      if (!role) throw new StudioError('Specialist not found.', 404);
      if (typeof id !== 'string' || !messageId.test(id)) throw new StudioError('Refresh the conversation before sending a message.');
      const body = required(message, 'Message', specialistMessageLimit);
      return write(() => {
        const { title, media, description } = project(projectId);
        const existing = db.prepare('SELECT * FROM specialist_message WHERE id = ?').get(id);
        if (existing) {
          if (existing.project_id !== projectId || existing.role_id !== roleId || existing.body !== body) {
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
        const missionId = create(projectId, { title: `Consult ${role.name}`, briefId: brief?.id,
          goal: `Get ${role.name} advice for the project.` });
        insertTask(missionId, 1, { specialist: role.name, agentId: specialistConsultant.id, action: 'plan', instructions: body },
          { workspace: current.workspace, consultation: { roleId, project: { title, media, description }, brief: brief?.body } });
        db.prepare('INSERT INTO specialist_message (id, project_id, role_id, body, mission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, projectId, roleId, body, missionId, new Date().toISOString());
        if (current.mode === 'yolo') startReady(missionId, current);
        return { id, missionId };
      });
    },
    thread(projectId, roleId, page) {
      project(projectId);
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid conversation page.');
      const messages = db.prepare(`
        SELECT c.*, m.state, m.scope_id, r.state AS run_state, r.answer, r.last_error
        ${replies} WHERE c.project_id = ? AND c.role_id = ? ORDER BY c.rowid DESC LIMIT ? OFFSET ?
      `).all(projectId, roleId, pageSize + 1, offset);
      return { page, messages: messages.slice(0, pageSize).reverse(), hasOlder: messages.length > pageSize };
    },
    byMission(missionId) {
      return db.prepare('SELECT id, role_id FROM specialist_message WHERE mission_id = ?').get(missionId);
    },
    recentHandoffs(missionId) {
      return db.prepare(`
        SELECT c.body, r.answer ${replies}
        JOIN specialist_message current ON current.project_id = c.project_id AND current.role_id = c.role_id
        WHERE current.mission_id = ? AND c.rowid < current.rowid AND r.state = 'completed' AND r.answer IS NOT NULL
        ORDER BY c.rowid DESC LIMIT 3
      `).all(missionId).reverse().map(({ body, answer }) => ({ question: body.slice(0, 800), reply: answer.slice(0, 900) }));
    },
    share(projectId, roleId, id) {
      return write(() => {
        const reply = db.prepare(`
          SELECT c.id, c.shared_at, r.state, r.answer ${replies} WHERE c.project_id = ? AND c.role_id = ? AND c.id = ?
        `).get(projectId, roleId, id);
        if (!reply) throw new StudioError('Message not found in this specialist conversation.', 404);
        if (reply.state !== 'completed' || !reply.answer) throw new StudioError('Wait for a completed reply before sharing it to Canvas.', 409);
        if (reply.shared_at === null) db.prepare('UPDATE specialist_message SET shared_at = ? WHERE id = ?').run(Date.now(), id);
      });
    }
  };
}
