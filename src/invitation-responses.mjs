import { randomUUID } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

// Both sides belong to the same approved comparison. Guest access tokens
// live only in the host's existing short-lived playtest sessions.
export const invitationResponseSchema = `
  CREATE TABLE IF NOT EXISTS invitation_response (
    id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL REFERENCES invitation_draft(asset_id),
    slot TEXT NOT NULL CHECK (slot IN ('a', 'b')),
    medium TEXT NOT NULL CHECK (medium IN ('teaser', 'film', 'game', 'words')),
    expectation TEXT NOT NULL,
    reaction TEXT NOT NULL CHECK (reaction IN ('matched', 'different', 'unsure', 'words')),
    observation TEXT NOT NULL,
    submitted_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS invitation_response_asset ON invitation_response(asset_id, slot, submitted_at);
  PRAGMA user_version = 105;
`;

export const invitationSides = { a: 'A · Original', b: 'B · Approved revision' };
export const invitationMedia = { teaser: 'Approved teaser', film: 'Film preview', game: 'Playable build', words: 'Wording only' };
export const invitationReactions = { matched: 'As expected', different: 'Different from what I expected', unsure: 'Hard to tell' };
export const audienceSubject = (asset, side) => 'invitation:' + asset + ':' + side;

export function createInvitationResponses(db, write, invitations, reviewAsset) {
  function read(projectId, assetId, requireActive = true) {
    const asset = reviewAsset(projectId, assetId);
    if (!asset.invitation_note || !asset.approved_at) throw new StudioError('Choose an approved invitation comparison.', 409);
    const item = invitations.source(projectId, asset.invitation_note);
    const available = !item.held && !item.retired_at;
    if (!available && requireActive) throw new StudioError('This invitation is no longer available.', 410);
    const words = { a: { title: item.title, copy: item.copy }, b: { title: asset.title, copy: asset.copy } };
    return { asset, item, available, words };
  }
  const reports = `SELECT r.id, r.slot, r.medium, r.expectation, r.reaction, r.observation, r.submitted_at, r.asset_id
    FROM invitation_response r JOIN marketing_asset a ON a.id = r.asset_id WHERE a.project_id = ?`;
  function report(projectId, id) {
    const row = db.prepare(reports + ' AND r.id = ?').get(projectId, id ?? '');
    if (!row) throw new StudioError('Choose a private response from this project.', 404);
    return row;
  }
  function side(projectId, assetId, words, slot, id) {
    const row = report(projectId, id);
    if (row.asset_id !== assetId || row.slot !== slot) throw new StudioError('Choose one response to each invitation.', 409);
    const { expectation, reaction, observation, medium } = row;
    return { ...words[slot], expectation, reaction, observation, medium };
  }
  return {
    read, report,
    list(projectId, assetId, slot) {
      return db.prepare(reports + ' AND r.asset_id = ? AND r.slot = ? ORDER BY r.submitted_at DESC, r.rowid DESC LIMIT 30')
        .all(projectId, assetId, slot);
    },
    save(projectId, { assetId, slot, medium }, fields) {
      return write(() => {
        read(projectId, assetId);
        const text = (value, label) => required(value, label, 320).replace(/\s+/gu, ' ');
        const reaction = medium === 'words' ? 'words' : choice(fields.reaction, invitationReactions, 'reaction');
        if (fields.consent !== 'yes') throw new StudioError('Confirm that the creator may share your notes with the local team.');
        db.prepare(`INSERT INTO invitation_response (id, asset_id, slot, medium, expectation, reaction, observation, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), assetId, slot, medium,
          text(fields.expectation, 'First expectation'), reaction, text(fields.observation, 'Your note'), new Date().toISOString());
      });
    },
    snapshot(projectId, assetId, a, b) {
      const { asset, words } = read(projectId, assetId);
      const left = side(projectId, assetId, words, 'a', a);
      const right = side(projectId, assetId, words, 'b', b);
      if (left.medium !== right.medium) throw new StudioError('Choose responses that used the same preview.', 409);
      return { kind: asset.kind, channel: asset.channel, detail: asset.public_detail, a: left, b: right };
    },
    history(projectId, assetId) {
      return db.prepare(`SELECT m.id, t.input ->> '$.invitationReviewRequest.a' AS a, t.input ->> '$.invitationReviewRequest.b' AS b
        FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE m.project_id = ? AND t.input ->> '$.invitationReviewRequest.assetId' = ? ORDER BY m.rowid DESC LIMIT 20`)
        .all(projectId, assetId);
    }
  };
}
