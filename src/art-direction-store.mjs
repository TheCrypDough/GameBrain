import { randomUUID } from 'node:crypto';
import { specialistTeams } from './specialist-roster.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const artDirectionSchema = `
  CREATE TABLE art_decision (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    decision TEXT NOT NULL CHECK(decision IN ('approved', 'changes')),
    note TEXT NOT NULL,
    created_at TEXT NOT NULL,
    mission_id TEXT UNIQUE REFERENCES mission(id)
  ) STRICT;
  CREATE INDEX art_decision_history ON art_decision(project_id, version_id);
  PRAGMA user_version = 51;
`;

export const artDecisions = { approved: 'Approved', changes: 'Changes requested' };
export const artNoteLimit = 1000;
export const artQuestionLimit = 800;
const artTeam = specialistTeams.find(team => team.name === 'Art & Assets');
export const artReviewSpecialists = [artTeam.lead, ...artTeam.specialists];
const pageSize = 25;

const artwork = `SELECT v.*, a.title, p.version_id IS NOT NULL AS pinned, d.id AS decision_id, d.decision,
    d.note, d.mission_id, d.created_at AS decided_at
  FROM library_version v JOIN library_asset a ON a.id = v.asset_id
  LEFT JOIN project_library_version p ON p.project_id = :projectId AND p.version_id = v.id
  LEFT JOIN art_decision d ON d.id = (SELECT id FROM art_decision
    WHERE project_id = :projectId AND version_id = v.id ORDER BY rowid DESC LIMIT 1)
  WHERE a.kind = 'image' AND v.preview LIKE 'image/%' AND (p.version_id IS NOT NULL OR d.id IS NOT NULL)`;

function offset(page) {
  const start = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(start)) {
    throw new StudioError('Choose a valid Art Direction page.');
  }
  return start;
}

function pageOf(rows, page) {
  return { rows: rows.slice(0, pageSize), page, hasNext: rows.length > pageSize };
}

export function createArtDirectionStore(db, write, project) {
  function image(projectId, versionId) {
    const found = db.prepare(`${artwork} AND v.id = :versionId`).get({ projectId, versionId });
    if (!found) throw new StudioError('Pin the image version to this project first.', 404);
    return found;
  }

  function pinnedImage(projectId, versionId) {
    const found = image(projectId, versionId);
    if (!found.pinned) throw new StudioError('Pin the image version again before adding a decision or drafting a mission.', 409);
    return found;
  }

  return {
    list(projectId, page) {
      project(projectId);
      return pageOf(db.prepare(`${artwork} AND v.id IN (
          SELECT version_id FROM project_library_version WHERE project_id = :projectId
          UNION SELECT version_id FROM art_decision WHERE project_id = :projectId
        ) ORDER BY COALESCE(p.created_at, d.created_at) DESC, v.rowid DESC
        LIMIT :limit OFFSET :offset`).all({ projectId, limit: pageSize + 1, offset: offset(page) }), page);
    },
    details(projectId, versionId, page) {
      const asset = image(projectId, versionId);
      const history = db.prepare(`SELECT id, decision, note, created_at, mission_id FROM art_decision
        WHERE project_id = ? AND version_id = ? ORDER BY rowid DESC LIMIT ? OFFSET ?`)
        .all(projectId, versionId, pageSize + 1, offset(page));
      return { asset, history: pageOf(history, page) };
    },
    pinnedImage,
    decide(projectId, versionId, fields) {
      const decision = choice(fields.decision, artDecisions, 'art decision');
      const note = required(fields.note, 'Review note', artNoteLimit);
      return write(() => {
        const current = pinnedImage(projectId, versionId);
        if (current.decision === decision && current.note === note) return current.decision_id;
        if ((current.decision_id ?? '') !== (fields.previous ?? '')) {
          throw new StudioError('This image was reviewed again. Open its latest decision before saving yours.', 409);
        }
        const id = randomUUID();
        db.prepare('INSERT INTO art_decision (id, project_id, version_id, decision, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, projectId, versionId, decision, note, new Date().toISOString());
        return id;
      });
    },
    revisionRequest(projectId, versionId, decisionId) {
      const current = pinnedImage(projectId, versionId);
      if (current.decision !== 'changes' || current.decision_id !== decisionId) {
        throw new StudioError('Draft a mission from the current request for changes.', 409);
      }
      return current;
    },
    linkMission(decisionId, missionId) {
      db.prepare('UPDATE art_decision SET mission_id = ? WHERE id = ?').run(missionId, decisionId);
    },
    fromMission(projectId, missionId) {
      return db.prepare(`SELECT id, version_id FROM art_decision WHERE project_id = ? AND mission_id = ?`).get(projectId, missionId);
    }
  };
}
