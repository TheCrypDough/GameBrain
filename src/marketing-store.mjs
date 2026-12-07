import { randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const marketingChannels = Object.freeze({ social: 'Social post', store: 'Store copy', press: 'Press and creator outreach', newsletter: 'Newsletter' });
export const marketingCopyLimit = 4000;
export const launchTeam = Object.freeze([
  { role: 'Marketing & Audience Lead', instructions: 'Give the channel writers a short positioning direction, a concrete audience promise and the facts each writer can use.' },
  { role: 'Social Media Specialist', channel: 'social', instructions: 'Write one short social post with a specific hook and a call to action appropriate for this release stage.' },
  { role: 'Store Copywriter', channel: 'store', instructions: 'Write a concise store or listing description that explains the experience and uses the confirmed format and delivery facts.' },
  { role: 'Creator Relations Specialist', channel: 'press', instructions: 'Write a short pitch a creator or editor can use to decide whether to cover this release.' },
  { role: 'Community Lead', channel: 'newsletter', instructions: 'Write a short newsletter item with a subject and a clear action for existing supporters.' }
]);

export const launchCopyFormat = {
  type: 'object', additionalProperties: false, required: ['title', 'copy'],
  properties: { title: { type: 'string', minLength: 1, maxLength: 100 }, copy: { type: 'string', minLength: 1, maxLength: 900 } }
};

export function readLaunchCopy(answer) {
  try {
    const fields = JSON.parse(answer);
    return { title: required(fields.title, 'Copy title', 100), copy: required(fields.copy, 'Launch copy', 900) };
  } catch {
    throw new Error('The specialist did not return usable launch copy. Start a new campaign draft to try again.');
  }
}

export const marketingSchema = `
  CREATE TABLE campaign_brief (
    project_id TEXT PRIMARY KEY REFERENCES project(id),
    audience TEXT NOT NULL,
    positioning TEXT NOT NULL,
    goal TEXT NOT NULL,
    version INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE marketing_asset (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    source_task_id TEXT REFERENCES mission_task(id),
    channel TEXT NOT NULL CHECK (channel IN ('social', 'store', 'press', 'newsletter')),
    title TEXT NOT NULL,
    copy TEXT NOT NULL,
    version INTEGER NOT NULL,
    approved_at TEXT,
    retired_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id)
  ) STRICT;
  CREATE INDEX marketing_project ON marketing_asset(project_id, revision_id, created_at);
  PRAGMA user_version = 6;
`;

export const pressMediaSchema = `
  CREATE TABLE release_marketing_media (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    version_id TEXT NOT NULL REFERENCES library_version(id),
    approved_at TEXT,
    retired_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id)
  ) STRICT;
  CREATE UNIQUE INDEX active_release_media ON release_marketing_media(project_id, revision_id, version_id) WHERE retired_at IS NULL;
  PRAGMA user_version = 22;
`;

const availableMedia = `SELECT v.*, a.title, a.kind FROM project_library_version p
  JOIN library_version v ON v.id = p.version_id JOIN library_asset a ON a.id = v.asset_id
  WHERE p.project_id = ? AND a.kind IN ('image', 'audio', 'video', 'document')`;

const kitMedia = `FROM release_marketing_media m JOIN project_library_version p
  ON p.project_id = m.project_id AND p.version_id = m.version_id
  WHERE m.approved_at IS NOT NULL AND m.retired_at IS NULL`;

const kitAvailability = `EXISTS (SELECT 1 FROM marketing_asset a
  WHERE a.revision_id = v.id AND a.approved_at IS NOT NULL AND a.retired_at IS NULL) AS hasCopy,
  EXISTS (SELECT 1 ${kitMedia} AND m.revision_id = v.id) AS hasMedia,
  EXISTS (SELECT 1 FROM revision_cover c WHERE c.revision_id = v.id) AS hasCover`;
const prelaunch = `NOT EXISTS (SELECT 1 FROM release r WHERE r.revision_id = v.id)
  AND ${activeHold('v.id')} IS NULL`;

const now = () => new Date().toISOString();

function checkVersion(current, submitted, name) {
  if (String(current) !== submitted) throw new StudioError(`The ${name} changed. Reopen it before continuing.`, 409);
}

function assetFields(input) {
  return [choice(input.channel, marketingChannels, 'channel'), required(input.title, 'Copy title', 100),
    required(input.copy, 'Marketing copy', marketingCopyLimit)];
}

export function createMarketingStore(db, write, project, revision, browserQa, releaseCovers, launchDestinations) {
  function brief(projectId) {
    return db.prepare('SELECT audience, positioning, goal, version FROM campaign_brief WHERE project_id = ?').get(projectId);
  }

  function source(projectId, taskId) {
    const task = db.prepare(`
      SELECT t.id, t.specialist, m.id AS mission_id, m.title AS mission_title, r.answer FROM mission_task t
      JOIN mission m ON m.id = t.mission_id JOIN mission_run r ON r.task_id = t.id
      WHERE m.project_id = ? AND t.id = ? AND t.action = 'prepare-marketing' AND r.state = 'completed'
    `).get(projectId, taskId);
    if (!task?.answer?.trim()) throw new StudioError('Select a completed marketing handoff from this project.', 404);
    return task;
  }

  function readDraft(projectId, id, version) {
    const draft = db.prepare('SELECT version, approved_at FROM marketing_asset WHERE project_id = ? AND id = ?').get(projectId, id);
    if (!draft) throw new StudioError('Marketing copy not found in this project.', 404);
    if (draft.approved_at) throw new StudioError('This copy is approved. Create a new draft for changes.', 409);
    checkVersion(draft.version, version, 'marketing draft');
  }

  function mediaForApproval(projectId, id) {
    const media = db.prepare(`SELECT v.*, m.approved_at FROM release_marketing_media m
      JOIN library_version v ON v.id = m.version_id JOIN project_library_version p
      ON p.project_id = m.project_id AND p.version_id = m.version_id
      WHERE m.project_id = ? AND m.id = ? AND m.retired_at IS NULL`).get(projectId, id);
    if (!media) throw new StudioError('Choose a press asset still pinned to this project.', 404);
    return media;
  }

  function linkPinnedMedia(projectId, { revisionId, versionId }) {
    revision(projectId, revisionId ?? '');
    if (!db.prepare(`${availableMedia} AND v.id = ?`).get(projectId, versionId ?? '')) {
      throw new StudioError('Choose a media or document version pinned to this project.', 404);
    }
    const existing = db.prepare(`SELECT id FROM release_marketing_media
      WHERE project_id = ? AND revision_id = ? AND version_id = ? AND retired_at IS NULL`).get(projectId, revisionId, versionId);
    if (existing) return existing.id;
    const id = randomUUID();
    db.prepare(`INSERT INTO release_marketing_media (id, project_id, revision_id, version_id, created_at)
      VALUES (?, ?, ?, ?, ?)`).run(id, projectId, revisionId, versionId, now());
    return id;
  }
  function insertCopy(projectId, revisionId, taskId, fields) {
    const id = randomUUID();
    db.prepare(`
      INSERT INTO marketing_asset (id, project_id, revision_id, source_task_id, channel, title, copy, version, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, projectId, revisionId, taskId, ...fields, now());
    return id;
  }

  function approvedCopy(projectId, revisionId) {
    return db.prepare(`SELECT channel, title, copy FROM marketing_asset
      WHERE project_id = ? AND revision_id = ? AND approved_at IS NOT NULL AND retired_at IS NULL
      ORDER BY created_at, rowid`).all(projectId, revisionId);
  }

  function approvedMedia(projectId, revisionId) {
    return db.prepare(`SELECT v.*, a.title, a.kind FROM (
      SELECT m.version_id, m.created_at, m.rowid AS position ${kitMedia}
        AND m.project_id = ? AND m.revision_id = ?
    ) approved JOIN library_version v ON v.id = approved.version_id
    JOIN library_asset a ON a.id = v.asset_id ORDER BY approved.created_at, approved.position`).all(projectId, revisionId);
  }

  function kitVersions(projectId, revisionId, cover) {
    const approved = approvedMedia(projectId, revisionId);
    return cover ? [cover, ...approved.filter(version => version.id !== cover.id)] : approved;
  }

  return {
    source,
    mediaForApproval,
    approvedCopy,
    kitVersions,
    prelaunchKit(projectId, revisionId) {
      const saved = revision(projectId, revisionId);
      const eligible = db.prepare(`SELECT 1 FROM revision v WHERE v.id = ? AND ${prelaunch}`).get(revisionId);
      if (!eligible) throw new StudioError('Choose a private, unreleased revision for a prelaunch kit.', 409);
      const cover = releaseCovers.forPublication(revisionId);
      const copy = approvedCopy(projectId, revisionId);
      const versions = kitVersions(projectId, revisionId, cover);
      if (!copy.length && !versions.length) throw new StudioError('Approve copy, press assets or cover art for this revision before exporting a kit.', 404);
      return { saved, copy, versions, cover };
    },
    details(projectId) {
      return {
        project: project(projectId), brief: brief(projectId),
        revisions: db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId),
        assets: db.prepare(`
          SELECT a.*, v.label AS revision, m.id AS mission_id, t.specialist FROM marketing_asset a
          JOIN revision v ON v.id = a.revision_id LEFT JOIN mission_task t ON t.id = a.source_task_id
          LEFT JOIN mission m ON m.id = t.mission_id WHERE a.project_id = ? ORDER BY a.created_at DESC, a.rowid DESC
        `).all(projectId),
        media: db.prepare(`SELECT m.*, v.asset_id, v.label, v.sha256, v.credit, v.rights, a.title, r.label AS revision,
          EXISTS (SELECT 1 FROM project_library_version p WHERE p.project_id = m.project_id AND p.version_id = m.version_id) AS pinned
          FROM release_marketing_media m JOIN library_version v ON v.id = m.version_id
          JOIN library_asset a ON a.id = v.asset_id JOIN revision r ON r.id = m.revision_id
          WHERE m.project_id = ? ORDER BY m.created_at DESC, m.rowid DESC`).all(projectId),
        availableMedia: db.prepare(`${availableMedia} ORDER BY a.title, v.rowid DESC`).all(projectId),
        prelaunchRevisions: db.prepare(`SELECT id, label FROM (
          SELECT v.id, v.label, v.created_at, v.rowid AS position, ${kitAvailability}
          FROM revision v WHERE v.project_id = ? AND ${prelaunch}
        ) WHERE hasCopy OR hasMedia OR hasCover ORDER BY created_at DESC, position DESC`).all(projectId),
        releases: db.prepare(`
          SELECT id, revision, hasCopy, hasMedia, hasCover FROM (
            SELECT r.id, v.label AS revision, r.created_at, r.rowid AS position, ${kitAvailability}
            FROM release r JOIN listing l ON l.project_id = r.project_id
            JOIN revision v ON v.id = r.revision_id WHERE r.project_id = ? AND r.withdrawn_at IS NULL
              AND ${activeHold('v.id')} IS NULL
          ) WHERE hasCopy OR hasMedia OR hasCover ORDER BY created_at DESC, position DESC
        `).all(projectId)
      };
    },
    saveBrief(projectId, input) {
      const values = [required(input.audience, 'Audience', 360), required(input.positioning, 'Positioning', 600),
        required(input.goal, 'Campaign goal', 360)];
      return write(() => {
        project(projectId);
        checkVersion(brief(projectId)?.version ?? 0, input.version, 'campaign brief');
        db.prepare(`
          INSERT INTO campaign_brief (project_id, audience, positioning, goal, version) VALUES (?, ?, ?, ?, 1)
          ON CONFLICT(project_id) DO UPDATE SET audience = excluded.audience, positioning = excluded.positioning,
          goal = excluded.goal, version = campaign_brief.version + 1
        `).run(projectId, ...values);
      });
    },
    missionDraft(projectId) {
      const { title } = project(projectId);
      const campaign = brief(projectId);
      if (!campaign) throw new StudioError('Save a campaign brief before drafting its mission.', 409);
      return { title: `Market ${title}`.slice(0, 120), goal: [
        `Audience\n${campaign.audience}`, `Positioning\n${campaign.positioning}`, `Goal\n${campaign.goal}`,
        'Deliver marketing drafts grounded in the project. Prepare the copy for creator review.'
      ].join('\n\n') };
    },
    launchSnapshot(projectId, revisionId, version, { publicationId } = {}) {
      const { title, creator, media, description } = project(projectId);
      const campaign = brief(projectId);
      if (!publicationId) {
        if (!campaign) throw new StudioError('Save the campaign brief before convening the launch team.', 409);
        checkVersion(campaign.version, version, 'campaign brief');
      }
      const saved = revision(projectId, revisionId);
      const { decision, captions, playable, available } = db.prepare(`
        SELECT (SELECT decision FROM review WHERE revision_id = v.id) AS decision,
          (SELECT json_extract(track, '$.language') FROM revision_caption WHERE revision_id = v.id) AS captions,
          (SELECT json_extract(build, '$.playableFilm.scenes') FROM revision_web_build WHERE revision_id = v.id) AS playable,
          EXISTS (SELECT 1 FROM release r WHERE r.revision_id = v.id AND r.withdrawn_at IS NULL AND ${activeHold('v.id')} IS NULL) AS available
        FROM revision v WHERE v.id = ?
      `).get(revisionId);
      const native = saved.build_evidence && JSON.parse(saved.build_evidence);
      const destinations = launchDestinations(projectId, revisionId, publicationId);
      const browserChecks = browserQa.list(projectId, revisionId).slice(0, 3).map(({ profile, outcome, passed, total }) =>
        ({ profile, outcome, passed, total }));
      const openingTeasers = playable ? db.prepare(`
        SELECT json_extract(j.result, '$.format') AS format, json_extract(j.result, '$.durationSeconds') AS durationSeconds
        FROM (SELECT m.version_id ${kitMedia} AND m.project_id = ? AND m.revision_id = ?) media
        JOIN library_render lr ON lr.version_id = media.version_id JOIN library_version v ON v.id = media.version_id
        JOIN local_job j ON j.id = lr.render_id AND j.provider = 'ffmpeg' AND j.status = 'completed'
        WHERE json_extract(j.result, '$.playableTeaser.revisionId') = ?
          AND json_extract(j.result, '$.preview.sha256') = v.sha256
        ORDER BY j.rowid DESC LIMIT 6`).all(projectId, revisionId, revisionId) : [];
      return {
        project: { title, creator, media, description }, campaign,
        revision: { id: saved.id, label: saved.label, destination: saved.destination,
          review: decision ?? 'pending', publiclyAvailable: Boolean(available),
          ...(Object.keys(destinations).length && { additionalDestinations: destinations }),
          ...(native?.platform && { nativePlatform: native.platform }), ...(captions && { captionLanguage: captions }),
          ...(playable && { playableFilmScenes: playable }), ...(browserChecks.length && { browserChecks }),
          ...(openingTeasers.length && { openingTeasers }) }
      };
    },
    addCopy(projectId, input) {
      const fields = assetFields(input);
      const revisionId = required(input.revisionId, 'Revision', 36);
      return write(() => {
        revision(projectId, revisionId);
        const task = input.sourceTaskId ? source(projectId, input.sourceTaskId) : null;
        return insertCopy(projectId, revisionId, task?.id ?? null, fields);
      });
    },
    recordLaunchCopy(projectId, revisionId, taskId, input) {
      return insertCopy(projectId, revisionId, taskId, assetFields(input));
    },
    saveCopy(projectId, id, input) {
      const fields = assetFields(input);
      return write(() => {
        readDraft(projectId, id, input.version);
        db.prepare('UPDATE marketing_asset SET channel = ?, title = ?, copy = ?, version = version + 1 WHERE id = ?')
          .run(...fields, id);
      });
    },
    approveCopy(projectId, id, version) {
      return write(() => {
        readDraft(projectId, id, version);
        db.prepare('UPDATE marketing_asset SET approved_at = ? WHERE id = ?').run(now(), id);
      });
    },
    retireCopy(projectId, id) {
      if (!db.prepare(`
        UPDATE marketing_asset SET retired_at = COALESCE(retired_at, ?) WHERE project_id = ? AND id = ? AND approved_at IS NOT NULL
      `).run(now(), projectId, id).changes) throw new StudioError('Select approved copy from this project.', 404);
    },
    linkPinnedMedia,
    draftMedia(projectId, fields) { return write(() => linkPinnedMedia(projectId, fields)); },
    approveMedia(projectId, id) {
      write(() => {
        mediaForApproval(projectId, id);
        db.prepare('UPDATE release_marketing_media SET approved_at = COALESCE(approved_at, ?) WHERE id = ?').run(now(), id);
      });
    },
    retireMedia(projectId, id) {
      if (!db.prepare(`UPDATE release_marketing_media SET retired_at = COALESCE(retired_at, ?)
        WHERE project_id = ? AND id = ?`).run(now(), projectId, id).changes) {
        throw new StudioError('Press asset not found in this project.', 404);
      }
    }
  };
}
