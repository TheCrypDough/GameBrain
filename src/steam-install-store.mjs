import { androidSteamFiles } from './android-apk.mjs';
import { activeHold } from './moderation-store.mjs';
import { StudioError } from './studio-fields.mjs';

export const steamInstallSchema = `
  CREATE TABLE steam_install_check (
    revision_id TEXT NOT NULL REFERENCES revision(id),
    app_id TEXT NOT NULL,
    build_id TEXT NOT NULL,
    depot_id TEXT NOT NULL,
    depot_manifest TEXT NOT NULL,
    branch TEXT NOT NULL,
    platform TEXT NOT NULL,
    files INTEGER NOT NULL CHECK(files > 0),
    checked_at TEXT NOT NULL,
    PRIMARY KEY (revision_id, app_id, build_id, depot_id, depot_manifest, branch)
  ) STRICT;
  PRAGMA user_version = 33;
`;

const available = `SELECT v.id, v.label, v.build_evidence,
    json_extract(v.build_evidence, '$.platform') AS platform
  FROM revision v JOIN review w ON w.revision_id = v.id
  WHERE v.project_id = ? AND w.decision = 'accepted' AND ${activeHold('v.id')} IS NULL
    AND ((json_extract(v.build_evidence, '$.platform') IN ('windows', 'linux', 'macos')
      AND json_array_length(v.build_evidence, '$.artifacts') > 0
      AND ((json_extract(v.build_evidence, '$.kind') IS NULL AND json_extract(v.build_evidence, '$.engine') = 'godot')
        OR (json_extract(v.build_evidence, '$.kind') = 'portable-engine' AND json_extract(v.build_evidence, '$.action') = 'build')))
      OR (json_extract(v.build_evidence, '$.platform') = 'android' AND json_extract(v.build_evidence, '$.kind') = 'android-apk'))`;

const details = ({ build_evidence, ...revision }) => ({ ...revision, evidence: JSON.parse(build_evidence) });

export function createSteamInstallStore(db, write, project) {
  function candidate(projectId, revisionId) {
    const revision = db.prepare(`${available} AND v.id = ?`).get(projectId, revisionId);
      if (!revision) throw new StudioError('Choose an accepted build revision in this project.', 409);
    return details(revision);
  }

  return {
    candidate,
    candidates(projectId) {
      return db.prepare(`${available} ORDER BY v.rowid DESC LIMIT 48`).all(projectId).map(details);
    },
    list(projectId) {
      project(projectId);
      return db.prepare(`
        SELECT c.*, v.label FROM steam_install_check c JOIN revision v ON v.id = c.revision_id
        WHERE v.project_id = ? ORDER BY c.checked_at DESC, c.rowid DESC LIMIT 48
      `).all(projectId);
    },
    save(projectId, revisionId, check) {
      return write(() => {
        const revision = candidate(projectId, revisionId);
        const files = revision.evidence.kind === 'android-apk' ? androidSteamFiles(revision.evidence) : revision.evidence.artifacts;
        if (revision.platform !== check.platform || files.length !== check.files) {
          throw new StudioError('The install check does not match the accepted revision.', 409);
        }
        db.prepare(`INSERT INTO steam_install_check VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(revision_id, app_id, build_id, depot_id, depot_manifest, branch)
          DO UPDATE SET checked_at = excluded.checked_at`).run(revisionId, check.appId, check.buildId, check.depotId,
          check.depotManifest, check.branch, check.platform, check.files, check.checkedAt);
      });
    }
  };
}
