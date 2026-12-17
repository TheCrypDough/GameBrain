import { maxInspectionImageBytes } from './raster-image.mjs';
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

export const artReplacementSchema = `
  CREATE TABLE art_replacement (
    version_id TEXT PRIMARY KEY REFERENCES library_version(id),
    decision_id TEXT NOT NULL REFERENCES art_decision(id)
  ) STRICT;
  CREATE INDEX art_replacement_decision ON art_replacement(decision_id);
  PRAGMA user_version = 52;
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
  WHERE a.kind = 'image' AND v.preview LIKE 'image/%' AND (p.version_id IS NOT NULL OR d.id IS NOT NULL OR EXISTS (
    SELECT 1 FROM art_replacement r JOIN art_decision source ON source.id = r.decision_id
    WHERE r.version_id = v.id AND source.project_id = :projectId))`;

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
    framingImages(projectId,page) {
      project(projectId);
      return pageOf(db.prepare(`SELECT a.title,v.id,v.label,v.preview,v.size
        FROM project_library_version p JOIN library_version v ON v.id=p.version_id
        JOIN library_asset a ON a.id=v.asset_id WHERE p.project_id=? AND a.kind='image'
        AND v.preview IN ('image/png','image/jpeg','image/webp') AND v.size BETWEEN 16 AND ?
        ORDER BY p.rowid DESC LIMIT ? OFFSET ?`).all(projectId,maxInspectionImageBytes,pageSize+1,offset(page)),page);
    },
    list(projectId, page) {
      project(projectId);
      return pageOf(db.prepare(`${artwork} AND v.id IN (
          SELECT version_id FROM project_library_version WHERE project_id = :projectId
          UNION SELECT version_id FROM art_decision WHERE project_id = :projectId
          UNION SELECT r.version_id FROM art_replacement r JOIN art_decision d ON d.id = r.decision_id WHERE d.project_id = :projectId
        ) ORDER BY COALESCE(p.created_at, d.created_at) DESC, v.rowid DESC
        LIMIT :limit OFFSET :offset`).all({ projectId, limit: pageSize + 1, offset: offset(page) }), page);
    },
    details(projectId, versionId, page) {
      const asset = image(projectId, versionId);
      const history = db.prepare(`SELECT id, decision, note, created_at, mission_id FROM art_decision
        WHERE project_id = ? AND version_id = ? ORDER BY rowid DESC LIMIT ? OFFSET ?`)
        .all(projectId, versionId, pageSize + 1, offset(page));
      const original = db.prepare(`SELECT v.id, v.asset_id, v.label, v.preview, d.id AS decision_id, d.note, d.mission_id
        FROM art_replacement r JOIN art_decision d ON d.id = r.decision_id
        JOIN library_version v ON v.id = d.version_id WHERE d.project_id = ? AND r.version_id = ?`).get(projectId, versionId);
      const replacements = db.prepare(`SELECT v.id, v.label FROM art_decision d JOIN art_replacement r ON r.decision_id = d.id
        JOIN library_version v ON v.id = r.version_id WHERE d.project_id = ? AND d.version_id = ?
        ORDER BY v.rowid DESC LIMIT 10`).all(projectId, versionId);
      return { asset, history: pageOf(history, page), original, replacements };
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
        throw new StudioError('Open the current request for changes before starting follow-up work.', 409);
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
