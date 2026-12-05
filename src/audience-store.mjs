import { createHash, randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { currentRelease } from './release-downloads.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const audienceSchema = `
  CREATE TABLE release_campaign (
    id TEXT PRIMARY KEY,
    release_id TEXT NOT NULL REFERENCES release(id),
    label TEXT NOT NULL,
    UNIQUE(release_id, label)
  ) STRICT;
  CREATE TABLE release_activity_seen (
    day TEXT NOT NULL,
    release_id TEXT NOT NULL REFERENCES release(id),
    kind TEXT NOT NULL CHECK(kind IN ('visit', 'open')),
    visitor TEXT NOT NULL,
    PRIMARY KEY(day, release_id, kind, visitor)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE release_activity_daily (
    release_id TEXT NOT NULL REFERENCES release(id),
    day TEXT NOT NULL,
    campaign_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('visit', 'open')),
    total INTEGER NOT NULL CHECK(total > 0),
    PRIMARY KEY(release_id, day, campaign_id, kind)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 23;
`;

const browserId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const totals = `COALESCE(sum(CASE WHEN kind = 'visit' THEN total ELSE 0 END), 0) AS visits,
  COALESCE(sum(CASE WHEN kind = 'open' THEN total ELSE 0 END), 0) AS opens`;

export function createAudienceStore(db, write, project, release) {
  let lastPrunedDay;
  function campaign(releaseId, id) {
    return browserId.test(id ?? '') ? db.prepare('SELECT id FROM release_campaign WHERE release_id = ? AND id = ?').get(releaseId, id)?.id : undefined;
  }
  return {
    campaign,
    createCampaign(projectId, { releaseId, label }) {
      const name = required(label, 'Campaign link name', 80);
      return write(() => {
        if (release(releaseId ?? '').project_id !== projectId) throw new StudioError('Choose a published release from this project.', 404);
        db.prepare('INSERT INTO release_campaign VALUES (?, ?, ?) ON CONFLICT(release_id, label) DO NOTHING')
          .run(randomUUID(), releaseId, name);
        return db.prepare('SELECT id FROM release_campaign WHERE release_id = ? AND label = ?').get(releaseId, name).id;
      });
    },
    record(releaseId, input, date = new Date()) {
      const { kind, browser } = input;
      if (!['visit', 'open'].includes(kind) || !browserId.test(browser ?? '')) throw new StudioError('Invalid release activity.');
      const day = date.toISOString().slice(0, 10);
      const visitor = createHash('sha256').update(JSON.stringify([releaseId, day, browser])).digest('hex');
      write(() => {
        release(releaseId);
        if (lastPrunedDay !== day) db.prepare('DELETE FROM release_activity_seen WHERE day < ?').run(day);
        const result = db.prepare('INSERT INTO release_activity_seen VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
          .run(day, releaseId, kind, visitor);
        if (result.changes) {
          db.prepare(`INSERT INTO release_activity_daily VALUES (?, ?, ?, ?, 1)
            ON CONFLICT DO UPDATE SET total = total + 1`).run(releaseId, day, campaign(releaseId, input.campaign) ?? '', kind);
        }
      });
      lastPrunedDay = day;
    },
    projectReport(projectId) {
      const ownerProject = project(projectId);
      const releases = db.prepare(`SELECT r.id, r.withdrawn_at, v.label,
          ${activeHold('v.id')} IS NOT NULL AS held,
          ${currentRelease} AS current, (SELECT count(*) FROM feedback f WHERE f.release_id = r.id) AS notes,
          a.visits, a.opens
        FROM release r JOIN revision v ON v.id = r.revision_id
        LEFT JOIN listing l ON l.project_id = r.project_id
        LEFT JOIN (SELECT release_id, ${totals} FROM release_activity_daily
          WHERE release_id IN (SELECT id FROM release WHERE project_id = ?) GROUP BY release_id) a ON a.release_id = r.id
        WHERE r.project_id = ? ORDER BY r.created_at DESC, r.rowid DESC`).all(projectId, projectId);
      const links = db.prepare(`SELECT c.id, c.label, c.release_id, ${totals}
        FROM release_campaign c JOIN release r ON r.id = c.release_id
        LEFT JOIN release_activity_daily a ON a.release_id = c.release_id AND a.campaign_id = c.id
        WHERE r.project_id = ? GROUP BY c.id ORDER BY c.label, c.id`).all(projectId);
      return { project: ownerProject, releases, links };
    }
  };
}
