import { createHash } from 'node:crypto';
import { canInspectLibraryImage } from './library-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const coverAltLimit = 300;
export const releaseCoverSchema = `
  CREATE TABLE revision_cover (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    decision_id TEXT NOT NULL REFERENCES art_decision(id),
    alt_text TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version = 53;
`;

const images = `SELECT v.*, a.title, a.kind, d.id AS decision_id FROM project_library_version p
  JOIN library_version v ON v.id = p.version_id JOIN library_asset a ON a.id = v.asset_id
  JOIN art_decision d ON d.id = (SELECT last.id FROM art_decision last WHERE last.project_id = p.project_id
    AND last.version_id = v.id ORDER BY last.rowid DESC LIMIT 1)
  WHERE p.project_id = ? AND a.kind = 'image' AND d.decision = 'approved'`;

export function createReleaseCoverStore(db, write, revision) {
  function approvedImage(projectId, versionId) {
    const image = db.prepare(`${images} AND v.id = ?`).get(projectId, versionId);
    if (!image || !canInspectLibraryImage(image)) {
      throw new StudioError('Choose a pinned PNG, JPEG or WebP up to 4 MiB with approval in this project’s Art Direction.', 409);
    }
    return image;
  }

  function get(revisionId) {
    const cover = db.prepare(`SELECT v.*, a.title, a.kind, d.id AS decision_id, c.alt_text,
      EXISTS(SELECT 1 FROM release WHERE revision_id = c.revision_id) AS published,
      (p.version_id IS NOT NULL AND d.id = (SELECT last.id FROM art_decision last WHERE last.project_id = d.project_id
        AND last.version_id = v.id ORDER BY last.rowid DESC LIMIT 1)) AS currentApproval
      FROM revision_cover c JOIN art_decision d ON d.id = c.decision_id
      JOIN library_version v ON v.id = d.version_id JOIN library_asset a ON a.id = v.asset_id
      LEFT JOIN project_library_version p ON p.project_id = d.project_id AND p.version_id = v.id
      WHERE c.revision_id = ?`).get(revisionId);
    if (!cover) return null;
    const reviewKey = createHash('sha256').update(JSON.stringify([cover.id, cover.sha256, cover.decision_id, cover.alt_text])).digest('hex');
    return { ...cover, reviewKey, ready: Boolean(cover.published || cover.currentApproval) };
  }

  function forPublication(revisionId) {
    const cover = get(revisionId);
    if (cover && !cover.ready) throw new StudioError('The cover’s art approval or pin changed. Choose an approved cover again.', 409);
    return cover;
  }

  return {
    approvedImage,
    get,
    forPublication,
    choices(projectId) {
      return db.prepare(`${images} ORDER BY a.title, v.rowid DESC`).all(projectId).filter(canInspectLibraryImage);
    },
    save(projectId, revisionId, { versionId, alt, checkedDecisionId }) {
      if (typeof versionId !== 'string') throw new StudioError('Choose a cover image or select No cover.');
      write(() => {
        revision(projectId, revisionId);
        if (db.prepare('SELECT 1 FROM release WHERE revision_id = ?').get(revisionId)) {
          throw new StudioError('Cover art is locked after publication. Choose cover art on a new revision.', 409);
        }
        if (!versionId) {
          db.prepare('DELETE FROM revision_cover WHERE revision_id = ?').run(revisionId);
          return;
        }
        const image = approvedImage(projectId, versionId);
        if (image.decision_id !== checkedDecisionId) throw new StudioError('The cover’s art approval changed. Reopen the listing preview.', 409);
        db.prepare(`INSERT INTO revision_cover VALUES (?, ?, ?) ON CONFLICT(revision_id)
          DO UPDATE SET decision_id = excluded.decision_id, alt_text = excluded.alt_text`)
          .run(revisionId, image.decision_id, required(alt, 'Cover image description', coverAltLimit));
      });
    }
  };
}
