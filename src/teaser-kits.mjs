import { randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { currentRelease } from './release-targets.mjs';
import { StudioError } from './studio-fields.mjs';

// Approved copy and Library versions are immutable. Keep the approval IDs as
// well, so retiring and re-adding the same bytes cannot revive a saved kit.
export const teaserKitSchema = `
  CREATE TABLE IF NOT EXISTS teaser_kit (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    render_id TEXT NOT NULL REFERENCES local_job(id),
    media_id TEXT NOT NULL REFERENCES release_marketing_media(id),
    copy_id TEXT NOT NULL REFERENCES marketing_asset(id),
    release_id TEXT REFERENCES release(id),
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS teaser_kit_pair ON teaser_kit(render_id, media_id, copy_id, COALESCE(release_id, ''));
  CREATE INDEX IF NOT EXISTS teaser_kit_project ON teaser_kit(project_id, revision_id);
  PRAGMA user_version = 95;
`;

export function createTeaserKits(db, write, content) {
  function stage(projectId, revisionId) {
    const row = db.prepare(`SELECT
        EXISTS(SELECT 1 FROM release r WHERE r.revision_id = v.id) AS previously_released,
        (SELECT r.id FROM release r JOIN listing l ON l.project_id = r.project_id
          WHERE r.revision_id = v.id AND r.withdrawn_at IS NULL
          ORDER BY ${currentRelease} DESC, r.rowid DESC LIMIT 1) AS release_id
      FROM revision v WHERE v.project_id = ? AND v.id = ? AND ${activeHold('v.id')} IS NULL`).get(projectId, revisionId);
    if (!row || (row.previously_released && !row.release_id)) return null;
    return row.release_id || 'prelaunch';
  }

  function desk(projectId, revisionId, renderId) {
    const render = content.render(projectId, renderId);
    const plan = render.playableTeaser;
    if (plan?.revisionId !== revisionId || !plan.source.moment) throw new StudioError('Choose a teaser from this revision.', 409);
    const media = db.prepare(`SELECT m.id, m.approved_at, v.sha256, v.label, v.credit, v.rights, v.source, a.title, v.id AS version_id,
        EXISTS(SELECT 1 FROM project_library_version p WHERE p.project_id = m.project_id AND p.version_id = m.version_id) AS pinned
      FROM library_render lr JOIN library_version v ON v.id = lr.version_id JOIN library_asset a ON a.id = v.asset_id
      JOIN release_marketing_media m ON m.version_id = v.id
      WHERE lr.render_id = ? AND m.project_id = ? AND m.revision_id = ? AND m.retired_at IS NULL`)
      .get(renderId, projectId, revisionId);
    if (media && media.sha256 !== render.preview.sha256) throw new StudioError('Restore the Library version of this teaser.', 409);
    const copy = db.prepare(`SELECT a.id, a.version, a.title, a.channel, a.copy, a.approved_at, writer.mission_id
      FROM marketing_asset a JOIN mission_task writer ON writer.id = a.source_task_id
      JOIN mission m ON m.id = writer.mission_id AND m.project_id = a.project_id
      JOIN mission_task lead ON lead.mission_id = m.id AND lead.position = 1
      WHERE a.project_id = ? AND a.revision_id = ? AND a.retired_at IS NULL
        AND lead.input ->> '$.specialistWork.launch.revision.id' = a.revision_id
        AND lead.input ->> '$.launchRequest.teaser.id' = ?
        AND lead.input ->> '$.launchRequest.teaser.moment' = ?
      ORDER BY m.rowid DESC, writer.position, a.rowid DESC`).all(projectId, revisionId, renderId, plan.source.moment);
    const target = stage(projectId, revisionId);
    // A revised invitation can only travel with the exact original clip, media
    // approval and release. An already saved pair has its own copy approval.
    if (media && target) copy.push(...db.prepare(`SELECT a.id, a.version, a.title, a.channel, a.copy, a.approved_at, m.id AS mission_id
      FROM invitation_draft d JOIN marketing_asset a ON a.id = d.asset_id
      JOIN teaser_kit k ON k.id = d.kit_id JOIN marketing_asset original ON original.id = k.copy_id
      JOIN mission m ON m.brief_id = d.note_id AND m.project_id = a.project_id
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1 AND t.input ->> '$.releaseObservation.briefId' = d.note_id
      WHERE a.project_id = ? AND a.revision_id = ? AND a.retired_at IS NULL AND a.approved_at IS NOT NULL
        AND a.channel = original.channel AND k.project_id = a.project_id AND k.revision_id = a.revision_id
        AND k.render_id = ? AND k.media_id = ? AND coalesce(k.release_id, 'prelaunch') = ?
        AND (original.retired_at IS NULL OR EXISTS (SELECT 1 FROM teaser_kit saved WHERE saved.copy_id = a.id))`)
      .all(projectId, revisionId, renderId, media.id, target));
    return { render, media, copy, stage: target };
  }

  function list(projectId, revisionId = null, renderId = null, id = null) {
    return db.prepare(`SELECT k.*, a.title, a.channel, CASE WHEN ? IS NOT NULL THEN a.copy END AS copy,
        v.label AS revision, asset.title AS clip,
        t.input ->> '$.playableTeaser.source.moment' AS moment
      FROM teaser_kit k JOIN marketing_asset a ON a.id = k.copy_id
      JOIN release_marketing_media p ON p.id = k.media_id JOIN library_version lv ON lv.id = p.version_id
      JOIN library_asset asset ON asset.id = lv.asset_id JOIN revision v ON v.id = k.revision_id
      JOIN local_job j ON j.id = k.render_id JOIN mission_task t ON t.id = j.task_id
      WHERE k.project_id = ? AND (? IS NULL OR k.revision_id = ?) AND (? IS NULL OR k.render_id = ?)
        AND (? IS NULL OR k.id = ?)
      ORDER BY k.rowid DESC`).all(id, projectId, revisionId, revisionId, renderId, renderId, id, id);
  }

  function ready(info, mediaId, copyId, target) {
    return Boolean(info.stage && info.stage === target && info.media && info.media.id === mediaId &&
      info.media.pinned && info.media.approved_at && info.copy.some(item => item.id === copyId && item.approved_at));
  }

  return {
    desk, list,
    conversation(projectId, revisionId, id) {
      const kit = list(projectId, revisionId, null, id)[0];
      if (!kit || kit.id !== id) throw new StudioError('Open a saved kit on this revision.', 409);
      const info = desk(projectId, revisionId, kit.render_id);
      if (!ready(info, kit.media_id, kit.copy_id, kit.release_id || 'prelaunch')) {
        throw new StudioError('Reopen the saved kit to check its release and approvals.', 409);
      }
      const { source, startMs, endMs } = info.render.playableTeaser;
      return { renderId: kit.render_id, moment: source.moment, copyId: kit.copy_id,
        facts: { scene: source.scene, startMs, endMs, phase: kit.release_id ? 'released' : 'prelaunch',
          title: kit.title, channel: kit.channel, copy: kit.copy } };
    },
    discussions(projectId, id) {
      return db.prepare(`SELECT m.id, t.input ->> '$.specialistWork.releaseBriefing.why' AS why,
          count(*) AS assignments, count(*) FILTER (WHERE r.state = 'completed') AS handoffs
        FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        JOIN mission_task seat ON seat.mission_id = m.id LEFT JOIN mission_run r ON r.task_id = seat.id
        WHERE m.project_id = ? AND t.input ->> '$.releaseCheckIn.kitId' = ?
        GROUP BY m.id ORDER BY m.rowid DESC`).all(projectId, id);
    },
    save(projectId, revisionId, renderId, { mediaId, copyId, target, version }) {
      return write(() => {
        const info = desk(projectId, revisionId, renderId);
        if (!ready(info, mediaId, copyId, target) || !info.copy.some(item => item.id === copyId && String(item.version) === version)) {
          throw new StudioError('Review the current release, clip and approved wording together.', 409);
        }
        const release = target === 'prelaunch' ? null : target;
        const saved = db.prepare(`SELECT id FROM teaser_kit WHERE render_id = ? AND media_id = ? AND copy_id = ? AND release_id IS ?`)
          .get(renderId, mediaId, copyId, release);
        if (saved) return saved.id;
        const id = randomUUID();
        db.prepare(`INSERT INTO teaser_kit (id, project_id, revision_id, render_id, media_id, copy_id, release_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, projectId, revisionId, renderId, mediaId, copyId, release, new Date().toISOString());
        return id;
      });
    },
    saved(projectId, revisionId, renderId, id) {
      const kit = id && list(projectId, revisionId, renderId, id)[0];
      if (!kit) throw new StudioError('Choose a saved kit for this clip.', 404);
      const info = desk(projectId, revisionId, renderId);
      return { ...kit, available: ready(info, kit.media_id, kit.copy_id, kit.release_id || 'prelaunch') };
    },
    export(projectId, revisionId, renderId, id) {
      const kit = this.saved(projectId, revisionId, renderId, id);
      if (!kit.available) throw new StudioError('This saved kit is no longer available for export. Check the release and both approvals.', 409);
      const version = db.prepare(`SELECT v.*, a.title, a.kind FROM release_marketing_media m
        JOIN library_version v ON v.id = m.version_id JOIN library_asset a ON a.id = v.asset_id WHERE m.id = ?`).get(kit.media_id);
      const { channel, title, copy } = kit;
      return { id, created_at: kit.created_at, releaseId: kit.release_id, copy: [{ channel, title, copy }], versions: [version] };
    }
  };
}
