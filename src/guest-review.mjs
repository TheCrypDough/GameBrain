import { choice, StudioError } from './studio-fields.mjs';

// Keep the guest's words and playback evidence in the original tables.
// Setting a response aside changes only the private project queue.
export const guestReviewSchema = `
  CREATE TABLE IF NOT EXISTS set_aside_response (
    project_id TEXT NOT NULL REFERENCES project(id),
    source TEXT NOT NULL,
    response_id TEXT NOT NULL,
    PRIMARY KEY(project_id, source, response_id)
  ) STRICT;
  PRAGMA user_version = 101;
`;

// The home page needs counts, never the guest text or invitation keys.
// A project can contain games, films, playable scenes and their trailers.
export const guestIndex = `
  SELECT v.project_id, v.id AS revision_id, v.label, n.*, a.response_id IS NOT NULL AS aside
  FROM (
    SELECT 'screening' AS source, id, revision_id, submitted_at, rowid AS sequence, NULL AS review_id FROM first_screening
    UNION ALL SELECT 'play', id, revision_id, submitted_at, rowid, comparison_id FROM first_play
    UNION ALL SELECT 'return', id, revision_id, submitted_at, rowid, report_id FROM return_response
    UNION ALL SELECT 'choice', id, revision_id, submitted_at, rowid, NULL FROM choice_response
    UNION ALL SELECT 'reading', id, revision_id, submitted_at, rowid, NULL FROM reading_response
    UNION ALL SELECT 'invitation', r.id, a.revision_id, r.submitted_at, r.rowid, r.asset_id
      FROM invitation_response r JOIN marketing_asset a ON a.id = r.asset_id
    UNION ALL SELECT 'teaser', t.id, j.result ->> '$.playableTeaser.revisionId', t.submitted_at, t.rowid, NULL
      FROM teaser_response t JOIN local_job j ON j.id = t.render_id
  ) n JOIN revision v ON v.id = n.revision_id
  LEFT JOIN set_aside_response a ON a.project_id = v.project_id AND a.source = n.source AND a.response_id = n.id`;

export const guestKinds = {
  screening: 'Film screening', play: 'Gameplay cues', return: 'Return to play',
  choice: 'Playable film', reading: 'First reader', teaser: 'Teaser', invitation: 'Launch invitation'
};

const pageSize = 6;
const key = row => row.source + '.' + row.id;

export function createGuestReview(db, write) {
  const select = `WITH guest AS (${guestIndex}) SELECT * FROM guest WHERE project_id = ?`;
  function one(projectId, token) {
    const [source, id] = String(token).split('.');
    const row = id && token === source + '.' + id &&
      db.prepare(select + ' AND source = ? AND id = ?').get(projectId, source, id);
    if (!row) throw new StudioError('Choose a private response from this project.', 404);
    return row;
  }
  return {
    read(projectId, { guest, page = 1, folder } = {}) {
      const selected = guest == null ? null : one(projectId, guest);
      const aside = selected ? selected.aside : folder === 'aside' ? 1 : 0;
      const counts = db.prepare(`WITH guest AS (${guestIndex})
        SELECT count(*) AS total, count(*) FILTER (WHERE aside = 0) AS pending FROM guest WHERE project_id = ?`).get(projectId);
      if (!counts.total) return;
      const count = aside ? counts.total - counts.pending : counts.pending;
      if (!Number.isSafeInteger(Number(page)) || Number(page) < 1) throw new StudioError('Choose a response page.');
      const current = Math.min(Number(page), Math.max(1, Math.ceil(count / pageSize)));
      const list = db.prepare(select + ` AND aside = ? ORDER BY submitted_at DESC, sequence DESC, source, id LIMIT ? OFFSET ?`)
        .all(projectId, aside, pageSize, (current - 1) * pageSize);
      return { ...counts, count, page: current, more: count > current * pageSize, aside,
        list: list.map(row => ({ ...row, key: key(row) })),
        selected: selected && { ...selected, key: key(selected) } };
    },
    setAside(projectId, { guest, action }) {
      const aside = choice(action, { aside: true, reopen: true }, 'response action') === 'aside';
      return write(() => {
        const { source, id } = one(projectId, guest);
        db.prepare(aside ? 'INSERT OR IGNORE INTO set_aside_response VALUES (?, ?, ?)' :
          'DELETE FROM set_aside_response WHERE project_id = ? AND source = ? AND response_id = ?').run(projectId, source, id);
      });
    }
  };
}
