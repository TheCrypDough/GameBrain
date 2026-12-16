import { activeHold } from './moderation-store.mjs';
import { required, StudioError } from './studio-fields.mjs';

// A note identifies the exchange. The starting words survive every save in
// the copy editor, including when the creator supplied them without a kit.
export const invitationSchema = `
  CREATE TABLE IF NOT EXISTS invitation_draft (
    note_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    asset_id TEXT NOT NULL UNIQUE REFERENCES marketing_asset(id),
    kit_id TEXT REFERENCES teaser_kit(id),
    original_title TEXT NOT NULL,
    original_copy TEXT NOT NULL,
    public_detail TEXT NOT NULL,
    edit TEXT NOT NULL CHECK (edit IN ('promise', 'clarity', 'timing'))
  ) STRICT;
  PRAGMA user_version = 104;
`;

export function sameInvitation(asset, original) {
  const normalize = text => text.replace(/\r\n?/gu, '\n');
  return asset.title === original.title && normalize(asset.copy) === normalize(original.copy);
}

export function createInvitations(db, write, teaserKits, assetFields, insertCopy) {
  function source(projectId, noteId) {
    const row = db.prepare(`SELECT m.id AS missionId, v.id AS revisionId, v.label, n.position_ms AS ms,
        first.input ->> '$.releaseCheckIn.kitId' AS kitId,
        first.input ->> '$.releaseCheckIn.comparisonId' AS comparisonId,
        j.result ->> '$.experiment' AS experiment, ${activeHold('v.id')} AS held,
        d.asset_id AS assetId, d.original_title AS title, d.original_copy AS copy, d.public_detail AS detail,
        asset.channel, asset.version, asset.approved_at, asset.retired_at
      FROM canvas_note n JOIN revision v ON v.id = n.revision_id
      JOIN mission m ON m.project_id = v.project_id AND m.brief_id = n.brief_id
      JOIN mission_task a ON a.mission_id = m.id AND a.position = 1 AND a.specialist = 'Marketing & Audience Lead'
      JOIN mission_task b ON b.mission_id = m.id AND b.position = 2 AND b.specialist = 'Main Studio Agent'
      JOIN mission_run r ON r.task_id = a.id AND r.state = 'completed'
      JOIN mission_run s ON s.task_id = b.id AND s.state = 'completed'
      JOIN local_job j ON j.task_id = b.id AND j.id = s.delivery_id AND j.status = 'completed'
        AND j.provider = 'ollama' AND j.answer = s.answer
      JOIN mission original ON original.id = a.input ->> '$.releaseObservation.missionId' AND original.project_id = m.project_id
      JOIN mission_task first ON first.mission_id = original.id AND first.position = 1
      LEFT JOIN invitation_draft d ON d.note_id = n.brief_id
      LEFT JOIN marketing_asset asset ON asset.id = d.asset_id
      WHERE v.project_id = ? AND n.brief_id = ? AND a.input ->> '$.releaseObservation.briefId' = n.brief_id
        AND first.input ->> '$.releaseCheckIn.revisionId' = v.id AND a.input ->> '$.releaseObservation.revisionId' = v.id
        AND a.input ->> '$.specialistWork.releaseObservation.stage' IN ('copy','placement','audience')
        AND j.result ->> '$.experiment.edit' IN ('promise','clarity','timing')`).get(projectId, noteId);
    if (!row) throw new StudioError('Open a completed Marketing observation for this project.', 404);
    const { revisionId, kitId } = row;
    let kit;
    if (kitId) {
      kit = teaserKits.list(projectId, revisionId, null, kitId)[0];
      if (!kit || kit.id !== kitId) throw new StudioError('Reopen the original teaser kit.', 409);
      const info = teaserKits.saved(projectId, revisionId, kit.render_id, kitId);
      if (!info.available) row.held = true;
      if (!row.assetId) {
        const original = db.prepare(`SELECT coalesce(d.public_detail, t.input ->> '$.specialistWork.launch.revision.publicDetail') AS detail
          FROM marketing_asset a LEFT JOIN invitation_draft d ON d.asset_id = a.id
          LEFT JOIN mission_task t ON t.id = a.source_task_id WHERE a.id = ?`).get(kit.copy_id);
        Object.assign(row, { title: kit.title, copy: kit.copy, channel: kit.channel, detail: original.detail });
      }
    }
    return { ...row, noteId, kit, experiment: JSON.parse(row.experiment) };
  }

  function check(item) {
    if (item.held || item.retired_at) throw new StudioError('Recheck the release and the original approvals before changing the invitation.', 409);
  }

  function save(projectId, noteId, fields) {
    return write(() => {
      const item = source(projectId, noteId);
      check(item);
      const detail = required(fields.publicDetail, 'Confirmed detail', 360);
      const allowed = item.kit ? ['publicDetail'] : ['publicDetail', 'title', 'copy', 'channel'];
      if (Object.keys(fields).some(key => !allowed.includes(key))) throw new StudioError('Use the invitation attached to this observation.', 409);
      const values = assetFields(item.kit || { ...fields, copy: fields.copy?.replaceAll('\r\n', '\n') || detail });
      const [channel, title, copy] = values;
      if (item.assetId) {
        if (item.detail !== detail || !sameInvitation({ title, copy }, item) || item.channel !== channel) {
          throw new StudioError('This observation already has a draft. Reopen the saved invitation.', 409);
        }
        return item.assetId;
      }
      const id = insertCopy(projectId, item.revisionId, null, values);
      db.prepare(`INSERT INTO invitation_draft (note_id, asset_id, kit_id, original_title, original_copy, public_detail, edit)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(noteId, id, item.kitId, title, copy, detail, item.experiment.edit);
      return id;
    });
  }

  function pair(projectId, assetId, version) {
    const draft = db.prepare('SELECT note_id FROM invitation_draft WHERE asset_id = ?').get(assetId);
    if (!draft) throw new StudioError('Choose the revised invitation.', 404);
    const item = source(projectId, draft.note_id);
    check(item);
    if (!item.kit || !item.approved_at) throw new StudioError('Approve the new wording before pairing it with the teaser.', 409);
    const id = teaserKits.save(projectId, item.revisionId, item.kit.render_id,
      { mediaId: item.kit.media_id, copyId: assetId, version, target: item.kit.release_id || 'prelaunch' });
    return { revisionId: item.revisionId, comparisonId: item.comparisonId, id };
  }

  function validate(projectId, asset, change, approving) {
    if (!asset.invitation_note) return;
    const item = source(projectId, asset.invitation_note);
    check(item);
    if (change && change !== asset.channel) throw new StudioError('Keep the channel fixed for this comparison.', 409);
    if (approving && sameInvitation(asset, item)) {
      throw new StudioError('Save a change to the invitation before approving it.', 409);
    }
  }
  return { source, save, pair, validate };
}
