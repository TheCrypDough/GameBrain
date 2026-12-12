import { createHash, randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { currentRelease, releaseTarget } from './release-targets.mjs';
import { steamMetricEntries } from './steam-campaign.mjs';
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

export const destinationActivitySchema = `
  CREATE TABLE release_destination_seen (
    day TEXT NOT NULL,
    release_id TEXT NOT NULL REFERENCES release(id),
    destination_key TEXT NOT NULL,
    visitor TEXT NOT NULL,
    PRIMARY KEY(day, release_id, destination_key, visitor)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE release_destination_daily (
    release_id TEXT NOT NULL REFERENCES release(id),
    day TEXT NOT NULL,
    campaign_id TEXT NOT NULL,
    destination_key TEXT NOT NULL,
    clicks INTEGER NOT NULL CHECK(clicks > 0),
    PRIMARY KEY(release_id, day, campaign_id, destination_key)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 45;
`;

export const experienceActivitySchema = `
  CREATE TABLE release_experience_seen (
    day TEXT NOT NULL,
    release_id TEXT NOT NULL REFERENCES release(id),
    visitor TEXT NOT NULL,
    campaign_id TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    PRIMARY KEY(day, release_id, visitor)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE release_experience_daily (
    release_id TEXT NOT NULL REFERENCES release(id),
    day TEXT NOT NULL,
    campaign_id TEXT NOT NULL,
    starts INTEGER NOT NULL CHECK (starts > 0),
    completions INTEGER NOT NULL DEFAULT 0 CHECK (completions BETWEEN 0 AND starts),
    PRIMARY KEY(release_id, day, campaign_id)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 65;
`;

const browserId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const totals = `COALESCE(sum(CASE WHEN kind = 'visit' THEN total ELSE 0 END), 0) AS visits,
  COALESCE(sum(CASE WHEN kind = 'open' THEN total ELSE 0 END), 0) AS opens`;
const primaryLabels = { browser: 'Browser play', watch: 'Watch', store: 'Storefront', download: 'Download', external: 'Release website' };
const utcDay = date => date.toISOString().slice(0, 10);
const dailyVisitor = (releaseId, day, browser) => createHash('sha256').update(JSON.stringify([releaseId, day, browser])).digest('hex');

export function campaignReleasePath(releaseId, campaignId) {
  return `/releases/${encodeURIComponent(releaseId)}${campaignId ? '?' + new URLSearchParams({ campaign: campaignId }) : ''}`;
}

function compareClicks(a, b) {
  return b.clicks - a.clicks || a.label.localeCompare(b.label);
}

export function createAudienceStore(db, write, project, release, steamCampaigns) {
  let lastPrunedDay;
  let lastExperiencePrunedDay;
  function campaign(releaseId, id) {
    return browserId.test(id ?? '') ? db.prepare('SELECT id FROM release_campaign WHERE release_id = ? AND id = ?').get(releaseId, id)?.id : undefined;
  }

  function checkDestination(entry, destination) {
    if (destination === 'primary') return;
    if (destination === 'browser-zip' && entry.hasWebBuild && entry.hasWebDownload) return;
    if (destination === 'offline-html' && entry.hasWebBuild && entry.hasWebDownload && entry.offlineHtml) return;
    if (browserId.test(destination) && db.prepare(`SELECT 1 FROM release_target t
      WHERE t.release_id = ? AND t.target_release_id = ?`).get(entry.id, destination)) {
      release(destination);
      return;
    }
    throw new StudioError('Choose a destination available on this release.', 404);
  }

  function destinationActivity(projectId) {
    const byRelease = new Map();
    const byCampaign = new Map();
    const rows = db.prepare(`SELECT d.release_id, d.destination_key, d.campaign_id, sum(d.clicks) AS clicks,
      v.label AS revision, v.destination, v.url, v.build_evidence
      FROM release_destination_daily d JOIN release r ON r.id = d.release_id
      LEFT JOIN release_target child ON child.release_id = r.id AND child.target_release_id = d.destination_key
      LEFT JOIN release alternate ON alternate.id = child.target_release_id
      JOIN revision v ON v.id = coalesce(alternate.revision_id, r.revision_id)
      WHERE r.project_id = ? GROUP BY d.release_id, d.destination_key, d.campaign_id`).all(projectId);
    for (const { release_id, destination_key, campaign_id, clicks, revision, destination, url, build_evidence } of rows) {
      const target = releaseTarget({ evidence: JSON.parse(build_evidence), destination, url });
      const label = destination_key === 'browser-zip' ? 'Browser ZIP' : destination_key === 'offline-html' ? 'Offline HTML'
        : target?.label ?? primaryLabels[destination];
      const row = { key: destination_key, label, revision, clicks };
      if (!byRelease.has(release_id)) byRelease.set(release_id, new Map());
      const destinations = byRelease.get(release_id);
      const existing = destinations.get(destination_key);
      if (existing) existing.clicks += clicks;
      else destinations.set(destination_key, { ...row });
      if (campaign_id) {
        if (!byCampaign.has(campaign_id)) byCampaign.set(campaign_id, []);
        byCampaign.get(campaign_id).push(row);
      }
    }
    return { byRelease, byCampaign };
  }

  function campaignTotals(projectId) {
    return db.prepare(`SELECT c.id, c.label, c.release_id, ${totals},
      COALESCE((SELECT sum(d.clicks) FROM release_destination_daily d
        WHERE d.release_id = c.release_id AND d.campaign_id = c.id), 0) AS clicks,
      COALESCE((SELECT sum(e.starts) FROM release_experience_daily e
        WHERE e.release_id = c.release_id AND e.campaign_id = c.id), 0) AS starts,
      COALESCE((SELECT sum(e.completions) FROM release_experience_daily e
        WHERE e.release_id = c.release_id AND e.campaign_id = c.id), 0) AS completions
      FROM release_campaign c JOIN release r ON r.id = c.release_id
      LEFT JOIN release_activity_daily a ON a.release_id = c.release_id AND a.campaign_id = c.id
      WHERE r.project_id = ? GROUP BY c.id ORDER BY c.label, c.id`).all(projectId);
  }

  function projectReport(projectId) {
    const ownerProject = project(projectId);
    const { byRelease, byCampaign } = destinationActivity(projectId);
    const steam = steamCampaigns.report(projectId);
    const releases = db.prepare(`SELECT r.id, r.withdrawn_at, v.label,
        ${activeHold('v.id')} IS NOT NULL AS held,
        ${currentRelease} AS current, (SELECT count(*) FROM feedback f WHERE f.release_id = r.id) AS notes,
        a.visits, a.opens, COALESCE(e.starts, 0) AS starts, COALESCE(e.completions, 0) AS completions
      FROM release r JOIN revision v ON v.id = r.revision_id
      LEFT JOIN listing l ON l.project_id = r.project_id
      LEFT JOIN (SELECT release_id, ${totals} FROM release_activity_daily
        WHERE release_id IN (SELECT id FROM release WHERE project_id = ?) GROUP BY release_id) a ON a.release_id = r.id
      LEFT JOIN (SELECT release_id, sum(starts) AS starts, sum(completions) AS completions FROM release_experience_daily
        WHERE release_id IN (SELECT id FROM release WHERE project_id = ?) GROUP BY release_id) e ON e.release_id = r.id
      WHERE r.project_id = ? ORDER BY r.created_at DESC, r.rowid DESC`).all(projectId, projectId, projectId)
      .map(row => ({ ...row, destinations: [...(byRelease.get(row.id)?.values() ?? [])].sort(compareClicks) }));
    const links = campaignTotals(projectId).map(row => ({ ...row, destinations: (byCampaign.get(row.id) ?? []).sort(compareClicks),
      steamDestinations: steam.byRelease.get(row.release_id) ?? [], steamReports: steam.byCampaign.get(row.id) ?? [] }));
    return { project: ownerProject, releases, links };
  }
  return {
    campaign,
    campaignTotals,
    campaignLinks(projectId) {
      return db.prepare(`SELECT c.id, c.release_id, c.label FROM release_campaign c JOIN release r ON r.id = c.release_id
        WHERE r.project_id = ? ORDER BY c.label, c.id`).all(projectId);
    },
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
      const { kind, browser, destination: destinationKey = '' } = input;
      if (!['visit', 'open'].includes(kind) || !browserId.test(browser ?? '') || (destinationKey && kind !== 'open')) {
        throw new StudioError('Invalid release activity.');
      }
      const day = utcDay(date);
      const visitor = dailyVisitor(releaseId, day, browser);
      write(() => {
        const entry = release(releaseId);
        if (destinationKey) checkDestination(entry, destinationKey);
        if (lastPrunedDay !== day) {
          db.prepare('DELETE FROM release_activity_seen WHERE day < ?').run(day);
          db.prepare('DELETE FROM release_destination_seen WHERE day < ?').run(day);
        }
        const campaignId = campaign(releaseId, input.campaign) ?? '';
        const result = db.prepare('INSERT INTO release_activity_seen VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
          .run(day, releaseId, kind, visitor);
        if (result.changes) {
          db.prepare(`INSERT INTO release_activity_daily VALUES (?, ?, ?, ?, 1)
            ON CONFLICT DO UPDATE SET total = total + 1`).run(releaseId, day, campaignId, kind);
        }
        if (destinationKey) {
          const destinationVisitor = createHash('sha256').update(JSON.stringify([releaseId, day, browser, destinationKey])).digest('hex');
          const clicked = db.prepare(`INSERT INTO release_destination_seen VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`)
            .run(day, releaseId, destinationKey, destinationVisitor);
          if (clicked.changes) db.prepare(`INSERT INTO release_destination_daily VALUES (?, ?, ?, ?, 1)
            ON CONFLICT DO UPDATE SET clicks = clicks + 1`).run(releaseId, day, campaignId, destinationKey);
        }
      });
      lastPrunedDay = day;
    },
    recordExperience(releaseId, { phase, browser, campaign: submittedCampaign }, date = new Date()) {
      if (!['start', 'complete'].includes(phase) || !browserId.test(browser ?? '')) throw new StudioError('Invalid hosted experience activity.');
      const day = utcDay(date);
      const yesterday = utcDay(new Date(date.getTime() - 86_400_000));
      const visitor = dailyVisitor(releaseId, day, browser);
      write(() => {
        const entry = release(releaseId);
        if (!entry.hasHostedVideo && !entry.hasWebBuild) throw new StudioError('This release has no hosted player.', 404);
        if (lastExperiencePrunedDay !== day) db.prepare('DELETE FROM release_experience_seen WHERE day < ?').run(yesterday);
        if (phase === 'start') {
          const campaignId = campaign(releaseId, submittedCampaign) ?? '';
          const saved = db.prepare(`INSERT INTO release_experience_seen (day, release_id, visitor, campaign_id)
            VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`).run(day, releaseId, visitor, campaignId);
          if (saved.changes) db.prepare(`INSERT INTO release_experience_daily (release_id, day, campaign_id, starts)
            VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET starts = starts + 1`).run(releaseId, day, campaignId);
        } else {
          const session = db.prepare(`SELECT day, visitor, campaign_id FROM release_experience_seen WHERE release_id = ?
            AND ((day = ? AND visitor = ?) OR (day = ? AND visitor = ?)) ORDER BY day DESC LIMIT 1`)
            .get(releaseId, day, visitor, yesterday, dailyVisitor(releaseId, yesterday, browser));
          if (!session) return;
          const completed = db.prepare(`UPDATE release_experience_seen SET completed = 1
            WHERE day = ? AND release_id = ? AND visitor = ? AND completed = 0`).run(session.day, releaseId, session.visitor);
          if (completed.changes) db.prepare(`UPDATE release_experience_daily SET completions = completions + 1
            WHERE release_id = ? AND day = ? AND campaign_id = ?`).run(releaseId, session.day, session.campaign_id);
        }
      });
      lastExperiencePrunedDay = day;
    },
    projectReport,
    analysisDraft(projectId, { releaseId, campaignId }) {
      const report = projectReport(projectId);
      const selected = report.releases.find(item => item.id === releaseId);
      const link = campaignId && report.links.find(item => item.id === campaignId && item.release_id === releaseId);
      if (!selected || (campaignId && !link)) throw new StudioError('Select an audience report from this project.', 404);
      const { visits, opens, starts, completions, destinations } = link || selected;
      const header = [
        `Audience evidence captured ${new Date().toISOString()} for release ${selected.label}.`,
        `Release page: /releases/${selected.id}`,
        link ? `Campaign: ${link.label}.` : 'All campaign and direct traffic.',
        `Recorded totals: ${visits ?? 0} ${visits === 1 ? 'visit' : 'visits'} and ${opens ?? 0} release ${opens === 1 ? 'open' : 'opens'}, deduplicated by browser and UTC day.`,
        ...(starts ? [`Hosted player reports: ${starts} ${starts === 1 ? 'start' : 'starts'} and ${completions} ${completions === 1 ? 'completion' : 'completions'}.`] : []),
        'Destination clicks are counted separately. Use installation and purchase evidence to assess conversion.'
      ].join('\n');
      const lines = [];
      let length = header.length;
      for (const item of destinations) {
        const line = `${item.label} · ${item.revision}: ${item.clicks}`;
        if (length + line.length > 1530) break;
        lines.push(line);
        length += line.length + 1;
      }
      const steamReports = link?.steamReports ?? [];
      const platformLines = [];
      for (const item of steamReports) {
        const line = `Steamworks, manually recorded · App ${item.appId} · ${item.first_day} to ${item.last_day}: ${steamMetricEntries(item)
          .map(([label, value]) => `${label.toLowerCase()} ${value}`).join(', ')}`;
        if (length + line.length > 1490) break;
        platformLines.push(line);
        length += line.length + 1;
      }
      const evidence = lines.length ? lines.join('\n') : 'No attributed destination clicks recorded.';
      const external = platformLines.length ? `\n\n${platformLines.join('\n')}` : '';
      const remainder = lines.length < destinations.length || platformLines.length < steamReports.length ? '\nSee Audience activity for the remaining rows.' : '';
      return { title: `Analyze audience · ${link ? link.label : selected.label}`.slice(0, 120),
        goal: `${header}\n\n${evidence}${external}${remainder}\n\nPropose one measurable follow-up campaign and identify what additional evidence would test it.` };
    }
  };
}
