import { randomUUID } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

export const marketingChannels = Object.freeze({ social: 'Social post', store: 'Store copy', press: 'Press and creator outreach', newsletter: 'Newsletter' });
export const marketingCopyLimit = 4000;

export const marketingSchema = `
  CREATE TABLE campaign_brief (
    project_id TEXT PRIMARY KEY REFERENCES project(id),
    audience TEXT NOT NULL,
    positioning TEXT NOT NULL,
    goal TEXT NOT NULL,
    version INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE marketing_asset (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    source_task_id TEXT REFERENCES mission_task(id),
    channel TEXT NOT NULL CHECK (channel IN ('social', 'store', 'press', 'newsletter')),
    title TEXT NOT NULL,
    copy TEXT NOT NULL,
    version INTEGER NOT NULL,
    approved_at TEXT,
    retired_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id)
  ) STRICT;
  CREATE INDEX marketing_project ON marketing_asset(project_id, revision_id, created_at);
  PRAGMA user_version = 6;
`;

const now = () => new Date().toISOString();

function checkVersion(current, submitted, name) {
  if (String(current) !== submitted) throw new StudioError(`The ${name} changed. Reopen it before continuing.`, 409);
}

function assetFields(input) {
  return [choice(input.channel, marketingChannels, 'channel'), required(input.title, 'Copy title', 100),
    required(input.copy, 'Marketing copy', marketingCopyLimit)];
}

export function createMarketingStore(db, write, project, revision) {
  function brief(projectId) {
    return db.prepare('SELECT audience, positioning, goal, version FROM campaign_brief WHERE project_id = ?').get(projectId);
  }

  function source(projectId, taskId) {
    const task = db.prepare(`
      SELECT t.id, t.specialist, m.id AS mission_id, m.title AS mission_title, r.answer FROM mission_task t
      JOIN mission m ON m.id = t.mission_id JOIN mission_run r ON r.task_id = t.id
      WHERE m.project_id = ? AND t.id = ? AND t.action = 'prepare-marketing' AND r.state = 'completed'
    `).get(projectId, taskId);
    if (!task?.answer?.trim()) throw new StudioError('Select a completed marketing handoff from this project.', 404);
    return task;
  }

  function readDraft(projectId, id, version) {
    const draft = db.prepare('SELECT version, approved_at FROM marketing_asset WHERE project_id = ? AND id = ?').get(projectId, id);
    if (!draft) throw new StudioError('Marketing copy not found in this project.', 404);
    if (draft.approved_at) throw new StudioError('This copy is approved. Create a new draft for changes.', 409);
    checkVersion(draft.version, version, 'marketing draft');
  }

  return {
    source,
    details(projectId) {
      return {
        project: project(projectId), brief: brief(projectId),
        revisions: db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId),
        assets: db.prepare(`
          SELECT a.*, v.label AS revision, m.id AS mission_id, t.specialist FROM marketing_asset a
          JOIN revision v ON v.id = a.revision_id LEFT JOIN mission_task t ON t.id = a.source_task_id
          LEFT JOIN mission m ON m.id = t.mission_id WHERE a.project_id = ? ORDER BY a.created_at DESC, a.rowid DESC
        `).all(projectId),
        releases: db.prepare(`
          SELECT r.id, v.label AS revision FROM release r JOIN listing l ON l.project_id = r.project_id
          JOIN revision v ON v.id = r.revision_id WHERE r.project_id = ? AND r.withdrawn_at IS NULL
          AND EXISTS (SELECT 1 FROM marketing_asset a WHERE a.revision_id = r.revision_id AND a.approved_at IS NOT NULL AND a.retired_at IS NULL)
          ORDER BY r.created_at DESC, r.rowid DESC
        `).all(projectId)
      };
    },
    saveBrief(projectId, input) {
      const values = [required(input.audience, 'Audience', 360), required(input.positioning, 'Positioning', 600),
        required(input.goal, 'Campaign goal', 360)];
      return write(() => {
        project(projectId);
        checkVersion(brief(projectId)?.version ?? 0, input.version, 'campaign brief');
        db.prepare(`
          INSERT INTO campaign_brief (project_id, audience, positioning, goal, version) VALUES (?, ?, ?, ?, 1)
          ON CONFLICT(project_id) DO UPDATE SET audience = excluded.audience, positioning = excluded.positioning,
          goal = excluded.goal, version = campaign_brief.version + 1
        `).run(projectId, ...values);
      });
    },
    missionDraft(projectId) {
      const { title } = project(projectId);
      const campaign = brief(projectId);
      if (!campaign) throw new StudioError('Save a campaign brief before drafting its mission.', 409);
      return { title: `Market ${title}`.slice(0, 120), goal: [
        `Audience\n${campaign.audience}`, `Positioning\n${campaign.positioning}`, `Goal\n${campaign.goal}`,
        'Deliver marketing drafts grounded in the project. Prepare the copy for creator review.'
      ].join('\n\n') };
    },
    addCopy(projectId, input) {
      const fields = assetFields(input);
      const revisionId = required(input.revisionId, 'Revision', 36);
      return write(() => {
        revision(projectId, revisionId);
        const task = input.sourceTaskId ? source(projectId, input.sourceTaskId) : null;
        const id = randomUUID();
        db.prepare(`
          INSERT INTO marketing_asset (id, project_id, revision_id, source_task_id, channel, title, copy, version, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        `).run(id, projectId, revisionId, task?.id ?? null, ...fields, now());
        return id;
      });
    },
    saveCopy(projectId, id, input) {
      const fields = assetFields(input);
      return write(() => {
        readDraft(projectId, id, input.version);
        db.prepare('UPDATE marketing_asset SET channel = ?, title = ?, copy = ?, version = version + 1 WHERE id = ?')
          .run(...fields, id);
      });
    },
    approveCopy(projectId, id, version) {
      return write(() => {
        readDraft(projectId, id, version);
        db.prepare('UPDATE marketing_asset SET approved_at = ? WHERE id = ?').run(now(), id);
      });
    },
    retireCopy(projectId, id) {
      if (!db.prepare(`
        UPDATE marketing_asset SET retired_at = COALESCE(retired_at, ?) WHERE project_id = ? AND id = ? AND approved_at IS NOT NULL
      `).run(now(), projectId, id).changes) throw new StudioError('Select approved copy from this project.', 404);
    },
    approvedCopy(projectId, revisionId) {
      return db.prepare(`
        SELECT channel, title, copy FROM marketing_asset WHERE project_id = ? AND revision_id = ? AND approved_at IS NOT NULL AND retired_at IS NULL
        ORDER BY created_at, rowid
      `).all(projectId, revisionId);
    }
  };
}
