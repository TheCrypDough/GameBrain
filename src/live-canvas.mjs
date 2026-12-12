import { StudioError } from './studio-fields.mjs';

// The brief remains readable by every existing specialist. Only this relation can
// make a link back to a specific player, clip or time in the private project.
export const canvasNoteSchema = `
  CREATE TABLE canvas_note (
    brief_id TEXT PRIMARY KEY REFERENCES project_brief(id),
    revision_id TEXT NOT NULL REFERENCES revision(id),
    source TEXT NOT NULL CHECK(source IN ('web', 'preview', 'clip', 'revision')),
    clip_id TEXT REFERENCES library_gameplay(version_id),
    position_ms INTEGER CHECK(position_ms BETWEEN 0 AND 86399999),
    CHECK((source = 'clip') = (clip_id IS NOT NULL)),
    CHECK(position_ms IS NULL OR source IN ('preview', 'clip'))
  ) STRICT;
  CREATE TABLE gameplay_finding (
    finding_id TEXT PRIMARY KEY REFERENCES workbench_finding(id),
    clip_id TEXT NOT NULL REFERENCES library_gameplay(version_id)
  ) STRICT;
  PRAGMA user_version = 76;
`;

export const noteLimit = 1500;

export function createCanvasReader(db, revision) {
  function note(projectId, briefId) {
    return db.prepare(`SELECT n.*, b.body FROM canvas_note n
      JOIN project_brief b ON b.id = n.brief_id JOIN revision v ON v.id = n.revision_id
      WHERE b.project_id = ? AND v.project_id = ? AND b.id = ?`).get(projectId, projectId, briefId);
  }

  function sources(projectId, revisionId, clipId) {
    const selected = revision(projectId, revisionId);
    const { web, preview } = db.prepare(`SELECT EXISTS(SELECT 1 FROM revision_web_build WHERE revision_id = ?) web,
      EXISTS(SELECT 1 FROM revision_preview WHERE revision_id = ?) preview`).get(revisionId, revisionId);
    const clips = db.prepare(`SELECT g.version_id, v.asset_id, g.duration, a.title
      FROM library_gameplay g JOIN library_version v ON v.id = g.version_id JOIN library_asset a ON a.id = v.asset_id
      WHERE g.revision_id = ? ORDER BY g.version_id = ? DESC, v.created_at DESC, v.rowid DESC LIMIT 30`)
      .all(revisionId, clipId ?? '');
    return { selected, web, preview, clips };
  }

  function bind(projectId, { revisionId, source, clipId, positionMs }) {
    const { selected, web, preview, clips } = sources(projectId, revisionId, clipId);
    const clip = source === 'clip' && clips.find(item => item.version_id === clipId);
    if (!(source === 'web' && web || source === 'preview' && preview || clip || source === 'revision') ||
        (clipId && !clip)) throw new StudioError('Choose a saved source on this revision.', 409);
    let ms = null;
    if (positionMs !== undefined && positionMs !== '') {
      if (!(source === 'preview' || clip) || !/^\d{1,8}$/u.test(positionMs) || Number(positionMs) >= 86400000 ||
          (clip && Number(positionMs) > Math.ceil(clip.duration * 1000))) {
        throw new StudioError('Choose a time in the selected footage.');
      }
      ms = Number(positionMs);
    }
    const label = selected.label.replace(/\s+/gu, ' ');
    const view = clip ? 'Gameplay clip ' + clip.version_id : { web: 'Player', preview: 'Preview', revision: 'Revision' }[source];
    const time = ms === null ? '' : ' at ' + (ms / 1000).toFixed(3) + ' s';
    return { revisionId, source, clipId: clip ? clip.version_id : null, ms,
      prefix: `${label} (${revisionId}) · ${view}${time}\n` };
  }

  function attach(projectId, id, binding, created) {
    if (created && binding) {
      db.prepare('INSERT INTO canvas_note VALUES (?, ?, ?, ?, ?)')
        .run(id, binding.revisionId, binding.source, binding.clipId, binding.ms);
    } else if (!created) {
      const old = note(projectId, id);
      if (old?.revision_id !== binding?.revisionId || old?.source !== binding?.source ||
          old?.clip_id !== binding?.clipId || old?.position_ms !== binding?.ms) {
        throw new StudioError('That post belongs to another view. Reopen the Canvas.', 409);
      }
    }
  }

  return { note, sources, bind, attach };
}
