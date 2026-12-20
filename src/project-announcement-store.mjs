import { createHash, randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const announcementLimits = { pitch: 1600, window: 90, reviewQuestion: 400 };

export const projectAnnouncementSchema = `
  CREATE TABLE project_announcement (
    project_id TEXT PRIMARY KEY REFERENCES project(id),
    draft TEXT NOT NULL CHECK (json_valid(draft)),
    version INTEGER NOT NULL CHECK (version > 0),
    published TEXT CHECK (json_valid(published)),
    published_at TEXT,
    CHECK ((published IS NULL) = (published_at IS NULL))
  ) STRICT;
  CREATE TABLE project_follow (
    account_id TEXT NOT NULL REFERENCES community_account(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    PRIMARY KEY (account_id, project_id)
  ) WITHOUT ROWID, STRICT;
  CREATE INDEX project_follow_project ON project_follow(project_id);
  PRAGMA user_version = 48;
`;

export const announcementCampaignSchema = `
  CREATE TABLE announcement_campaign (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    label TEXT NOT NULL,
    UNIQUE (project_id, label),
    UNIQUE (project_id, id)
  ) STRICT;
  CREATE TABLE announcement_visit_seen (
    day TEXT NOT NULL,
    project_id TEXT NOT NULL REFERENCES project(id),
    visitor TEXT NOT NULL,
    PRIMARY KEY (day, project_id, visitor)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE announcement_visit_daily (
    campaign_id TEXT NOT NULL REFERENCES announcement_campaign(id),
    day TEXT NOT NULL,
    total INTEGER NOT NULL CHECK (total > 0),
    PRIMARY KEY (campaign_id, day)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE project_follow_origin (
    account_id TEXT NOT NULL REFERENCES community_account(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES project(id),
    campaign_id TEXT,
    PRIMARY KEY (account_id, project_id),
    FOREIGN KEY (project_id, campaign_id) REFERENCES announcement_campaign(project_id, id)
  ) WITHOUT ROWID, STRICT;
  CREATE INDEX project_follow_origin_campaign ON project_follow_origin(campaign_id) WHERE campaign_id IS NOT NULL;
  INSERT INTO project_follow_origin(account_id, project_id) SELECT account_id, project_id FROM project_follow;
  PRAGMA user_version = 62;
`;

export const followingFilter = `(? = '' OR EXISTS (
  SELECT 1 FROM creator_follow f WHERE f.account_id = ? AND f.creator_id = cp.id
) OR EXISTS (SELECT 1 FROM project_follow f WHERE f.account_id = ? AND f.project_id = p.id))`;

const publicEntry = `FROM project_announcement a JOIN project p ON p.id = a.project_id
  JOIN creator_profile cp ON cp.name = p.creator WHERE a.published IS NOT NULL`;
const hasReleased = 'EXISTS (SELECT 1 FROM release r WHERE r.project_id = p.id)';
const liveRelease = `SELECT r.id FROM listing l JOIN release r ON r.id = l.release_id
  WHERE l.project_id = p.id AND r.withdrawn_at IS NULL AND ${activeHold('r.revision_id')} IS NULL`;

const readAnnouncement = row => row && { ...row, draft: JSON.parse(row.draft), published: JSON.parse(row.published) };
const tokenId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function announcementCampaignPath(projectId, campaignId) {
  return `/projects/${encodeURIComponent(projectId)}${campaignId ? '?' + new URLSearchParams({ campaign: campaignId }) : ''}`;
}

export function createProjectAnnouncementStore(db, write, project, library, content) {
  let lastPrunedDay;

  function hasPrelaunchAnnouncement(projectId) {
    return Boolean(db.prepare(`SELECT 1 ${publicEntry} AND p.id = ? AND NOT ${hasReleased}`).get(projectId));
  }

  function campaign(projectId, id) {
    if (tokenId.test(id ?? '') && hasPrelaunchAnnouncement(projectId)) {
      return db.prepare('SELECT id FROM announcement_campaign WHERE project_id = ? AND id = ?').get(projectId, id)?.id;
    }
  }

  function campaignReport(projectId) {
    return {
      active: hasPrelaunchAnnouncement(projectId),
      links: db.prepare(`SELECT a.id, a.label,
        COALESCE((SELECT sum(d.total) FROM announcement_visit_daily d WHERE d.campaign_id = a.id), 0) AS visits,
        (SELECT count(*) FROM project_follow_origin f WHERE f.campaign_id = a.id) AS follows
        FROM announcement_campaign a WHERE a.project_id = ? ORDER BY a.label, a.id`).all(projectId)
    };
  }

  function current(projectId) {
    return readAnnouncement(db.prepare('SELECT * FROM project_announcement WHERE project_id = ?').get(projectId));
  }

  function checkVersion(row, version) {
    if (version !== String(row?.version ?? 0)) {
      throw new StudioError('The announcement changed. Reopen it before continuing.', 409);
    }
  }

  function trailer(projectId, versionId, optional = false) {
    if (!versionId) return null;
    const source = library.videoSource(projectId, versionId, { optional });
    return source ? library.version(source.asset_id, source.version_id) : null;
  }

  function publicationPlan(projectId, version) {
    project(projectId);
    const row = current(projectId);
    checkVersion(row, version);
    if (!row) throw new StudioError('Save an announcement draft first.', 409);
    const media = trailer(projectId, row.draft.trailerId);
    if (row.draft.trailerTrack) verifiedTrack(projectId, media.id, row.draft.trailerTrack);
    return { trailer: media };
  }

  function verifiedTrack(projectId, versionId, expected) {
    const track = content.trailerTrack(projectId, versionId);
    if (!track || !['renderId', 'sha256', 'language', 'label'].every(key => track[key] === expected[key])) {
      throw new StudioError('The trailer captions differ from the reviewed track.', 409);
    }
    return track;
  }

  function publicAnnouncement(projectId) {
    const row = db.prepare(`SELECT p.id, p.title, p.creator, p.media, cp.id AS creator_id, a.published,
      (${liveRelease}) AS release_id, ${hasReleased} AS has_released ${publicEntry} AND p.id = ?`).get(projectId);
    if (!row) throw new StudioError('This project announcement is unavailable.', 404);
    const { pitch, window, trailerId, trailerTrack } = JSON.parse(row.published);
    delete row.published;
    const media = trailer(projectId, trailerId, true);
    if (media && trailerTrack) media.track = trailerTrack;
    return { ...row, pitch, window, trailer: media };
  }

  return {
    details(projectId) {
      const studioProject = project(projectId);
      const row = current(projectId);
      return { project: studioProject, version: row?.version ?? 0, draft: row?.draft, published: row?.published,
        followers: db.prepare('SELECT count(*) AS total FROM project_follow WHERE project_id = ?').get(projectId).total };
    },
    save(projectId, { version, pitch, window, trailerId }) {
      const text = required(pitch, 'Public pitch', announcementLimits.pitch);
      const releaseWindow = typeof window === 'string' && window.trim() ? required(window, 'Release window', announcementLimits.window) : '';
      return write(() => {
        project(projectId);
        checkVersion(current(projectId), version);
        const media = trailer(projectId, trailerId);
        const track = media && content.trailerTrack(projectId, media.id);
        const draft = JSON.stringify({ pitch: text, window: releaseWindow, trailerId: media?.id ?? '',
          ...(track && { trailerTrack: { renderId: track.renderId, sha256: track.sha256, language: track.language, label: track.label,
            ...(track.playtest && { playtest: true }), ...(track.burned && { burned: true }) } }) });
        db.prepare(`INSERT INTO project_announcement (project_id, draft, version) VALUES (?, ?, 1)
          ON CONFLICT(project_id) DO UPDATE SET draft = excluded.draft, version = project_announcement.version + 1`).run(projectId, draft);
      });
    },
    publicationPlan,
    publish(projectId, version) {
      return write(() => {
        publicationPlan(projectId, version);
        db.prepare(`UPDATE project_announcement SET published = draft, published_at = ?, version = version + 1 WHERE project_id = ?`)
          .run(new Date().toISOString(), projectId);
      });
    },
    withdraw(projectId, version) {
      return write(() => {
        const row = current(projectId);
        checkVersion(row, version);
        if (!row?.published) throw new StudioError('This announcement is already private.', 409);
        db.prepare('UPDATE project_announcement SET published = NULL, published_at = NULL, version = version + 1 WHERE project_id = ?')
          .run(projectId);
      });
    },
    publicAnnouncement,
    hasPrelaunchAnnouncement,
    campaign,
    createCampaign(projectId, { label }) {
      const name = required(label, 'Campaign link name', 80);
      return write(() => {
        project(projectId);
        if (!hasPrelaunchAnnouncement(projectId)) throw new StudioError('Publish a prelaunch announcement to create its campaign link.', 409);
        db.prepare('INSERT INTO announcement_campaign VALUES (?, ?, ?) ON CONFLICT(project_id, label) DO NOTHING')
          .run(randomUUID(), projectId, name);
        return db.prepare('SELECT id FROM announcement_campaign WHERE project_id = ? AND label = ?').get(projectId, name).id;
      });
    },
    campaignReport,
    reviewEvidence(projectId, campaignId, comparisonId) {
      const { active, links } = campaignReport(projectId);
      const selected = links.find(link => link.id === campaignId);
      const comparison = comparisonId && links.find(link => link.id === comparisonId);
      if (!selected || (comparisonId && !comparison)) throw new StudioError('Choose announcement campaigns from this project.', 404);
      if (selected.id === comparison?.id) throw new StudioError('Choose a different campaign to compare.', 409);
      return { capturedAt: new Date().toISOString(), active, campaigns: comparison ? [selected, comparison] : [selected] };
    },
    recordVisit(projectId, { browser, campaign: id }, date = new Date()) {
      if (!tokenId.test(browser ?? '')) throw new StudioError('Invalid announcement activity.');
      const day = date.toISOString().slice(0, 10);
      const visitor = createHash('sha256').update(JSON.stringify([projectId, day, browser])).digest('hex');
      write(() => {
        const target = campaign(projectId, id);
        if (!target) throw new StudioError('This announcement campaign is unavailable.', 404);
        if (lastPrunedDay !== day) db.prepare('DELETE FROM announcement_visit_seen WHERE day < ?').run(day);
        const seen = db.prepare('INSERT INTO announcement_visit_seen VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(day, projectId, visitor);
        if (seen.changes) db.prepare(`INSERT INTO announcement_visit_daily VALUES (?, ?, 1)
          ON CONFLICT DO UPDATE SET total = total + 1`).run(target, day);
      });
      lastPrunedDay = day;
    },
    publicTrailer(projectId, versionId) {
      const entry = publicAnnouncement(projectId);
      if (entry.trailer?.id !== versionId) throw new StudioError('This trailer is unavailable.', 404);
      return entry.trailer;
    },
    publicTrailerCaptions(projectId, versionId) {
      const media = publicAnnouncement(projectId).trailer;
      if (media?.id !== versionId || !media.track) throw new StudioError('This trailer has no public captions.', 404);
      return verifiedTrack(projectId, versionId, media.track);
    },
    upcoming({ filter, search, creator, following }) {
      return db.prepare(`SELECT p.id, p.title, p.media, p.creator, cp.id AS creator_id,
        json_extract(a.published, '$.window') AS window ${publicEntry}
        AND NOT ${hasReleased} AND (? = '' OR p.media = ?) AND (? = '' OR p.creator = ?)
        AND ${followingFilter}
        AND (? = '' OR instr(lower(p.title || ' ' || p.creator || ' ' || json_extract(a.published, '$.pitch')), lower(?)) > 0)
        ORDER BY a.published_at DESC, p.id LIMIT 50`).all(filter, filter, creator, creator, following, following, following, search, search);
    },
    isFollowing(projectId, accountId) {
      return Boolean(db.prepare('SELECT 1 FROM project_follow WHERE project_id = ? AND account_id = ?').get(projectId, accountId));
    },
    followed(accountId) {
      return db.prepare(`SELECT p.id, p.title FROM project_follow f JOIN project p ON p.id = f.project_id
        WHERE f.account_id = ? ORDER BY p.title, p.id`).all(accountId);
    },
    follow(projectId, accountId, intent, announcementCampaign) {
      choice(intent, { add: true, remove: true }, 'follow action');
      return write(() => {
        if (intent === 'remove') {
          db.prepare('DELETE FROM project_follow WHERE account_id = ? AND project_id = ?').run(accountId, projectId);
          return;
        }
        if (!db.prepare(`SELECT 1 FROM project p WHERE p.id = ? AND (EXISTS (${liveRelease}) OR EXISTS (
          SELECT 1 FROM project_announcement a WHERE a.project_id = p.id AND a.published IS NOT NULL
        ))`).get(projectId)) throw new StudioError('This project is unavailable to follow.', 404);
        db.prepare('INSERT INTO project_follow VALUES (?, ?) ON CONFLICT DO NOTHING').run(accountId, projectId);
        db.prepare('INSERT INTO project_follow_origin VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
          .run(accountId, projectId, campaign(projectId, announcementCampaign) ?? null);
      });
    }
  };
}
