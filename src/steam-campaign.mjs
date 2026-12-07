import { randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { releaseTarget, steamAppId } from './release-targets.mjs';
import { StudioError } from './studio-fields.mjs';

export const steamCampaignSchema = `
  CREATE TABLE steam_campaign_report (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES release_campaign(id),
    target_id TEXT NOT NULL REFERENCES release(id),
    first_day TEXT NOT NULL,
    last_day TEXT NOT NULL CHECK(first_day <= last_day),
    visits INTEGER CHECK(visits >= 0),
    trusted INTEGER CHECK(trusted >= 0),
    tracked INTEGER CHECK(tracked >= 0),
    wishlists INTEGER CHECK(wishlists >= 0),
    purchases INTEGER CHECK(purchases >= 0),
    activations INTEGER CHECK(activations >= 0),
    recorded_at TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version > 0),
    UNIQUE(campaign_id, target_id, first_day, last_day)
  ) STRICT;
  PRAGMA user_version = 66;
`;

export const steamMetrics = Object.freeze({ visits: 'Total visits', trusted: 'Trusted visits', tracked: 'Tracked visits',
  wishlists: 'Wishlist additions', purchases: 'Purchases', activations: 'Activations' });

export function steamCampaignTag(campaignId) {
  return `gamebrain-${campaignId}`;
}

export function steamCampaignUrl(url, campaignId) {
  if (!campaignId || !steamAppId(url)) return url;
  const address = new URL(url);
  for (const key of [...address.searchParams.keys()]) {
    if (['source', 'medium', 'campaign', 'content', 'term'].some(parameter => key.toLowerCase() === `utm_${parameter}`)) {
      address.searchParams.delete(key);
    }
  }
  address.searchParams.set('utm_source', 'gamebrain');
  address.searchParams.set('utm_medium', 'release');
  address.searchParams.set('utm_campaign', steamCampaignTag(campaignId));
  return address.href;
}

const steamDestinations = `WITH published_targets AS (
  SELECT id AS release_id, id AS target_id, revision_id, withdrawn_at FROM release WHERE project_id = ?
  UNION ALL
  SELECT t.release_id, r.id, r.revision_id, r.withdrawn_at FROM release_target t JOIN release r ON r.id = t.target_release_id WHERE r.project_id = ?
)
SELECT t.release_id, t.target_id, v.url, v.build_evidence,
  t.withdrawn_at IS NULL AND ${activeHold('v.id')} IS NULL AS available FROM published_targets t
JOIN revision v ON v.id = t.revision_id WHERE v.destination = 'store'`;

function reportDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) throw new StudioError('Enter both report dates.');
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value.startsWith('0000')) {
    throw new StudioError('Choose valid report dates.');
  }
  return value;
}

function reportCount(value, label) {
  if (value === '' || value === undefined) return null;
  if (!/^\d{1,16}$/u.test(value) || !Number.isSafeInteger(Number(value))) throw new StudioError(`${label} must be a nonnegative whole number.`);
  return Number(value);
}

export function steamMetricEntries(report) {
  return Object.entries(steamMetrics).filter(([key]) => report[key] != null).map(([key, label]) => [label, report[key]]);
}

export function createSteamCampaignStore(db, write) {
  function destinations(projectId) {
    const byRelease = new Map();
    const byTarget = new Map();
    for (const row of db.prepare(steamDestinations).all(projectId, projectId)) {
      const target = releaseTarget({ evidence: JSON.parse(row.build_evidence), destination: 'store', url: row.url });
      if (target?.platform !== 'steam') continue;
      const item = { targetId: row.target_id, appId: steamAppId(row.url), url: row.url, available: Boolean(row.available) };
      if (!byRelease.has(row.release_id)) byRelease.set(row.release_id, []);
      byRelease.get(row.release_id).push(item);
      byTarget.set(row.target_id, item);
    }
    return { byRelease, byTarget };
  }

  return {
    report(projectId) {
      const { byRelease, byTarget } = destinations(projectId);
      const byCampaign = new Map();
      for (const row of db.prepare(`SELECT s.* FROM steam_campaign_report s JOIN release_campaign c ON c.id = s.campaign_id
        JOIN release r ON r.id = c.release_id WHERE r.project_id = ? ORDER BY s.last_day DESC, s.first_day DESC, s.id`).all(projectId)) {
        if (!byCampaign.has(row.campaign_id)) byCampaign.set(row.campaign_id, []);
        byCampaign.get(row.campaign_id).push({ ...row, appId: byTarget.get(row.target_id).appId });
      }
      return { byRelease, byCampaign };
    },
    record(projectId, fields) {
      const { campaignId, targetId, reportId = '', version } = fields;
      const first = reportDay(fields.firstDay);
      const last = reportDay(fields.lastDay);
      if (last < first) throw new StudioError('The last report date must follow the first.');
      const keys = Object.keys(steamMetrics);
      const metrics = keys.map(key => reportCount(fields[key], steamMetrics[key]));
      const [visits, trusted, tracked] = metrics;
      if (metrics.every(value => value === null)) throw new StudioError('Enter at least one reported Steamworks count.');
      if (visits !== null && (trusted > visits || tracked > visits)) throw new StudioError('Trusted and tracked visits cannot exceed total visits.');
      return write(() => {
        const campaign = db.prepare(`SELECT c.release_id FROM release_campaign c JOIN release r ON r.id = c.release_id
          WHERE c.id = ? AND r.project_id = ?`).get(campaignId ?? '', projectId);
        if (!campaign || !destinations(projectId).byRelease.get(campaign.release_id)?.some(item => item.targetId === targetId)) {
          throw new StudioError('Choose a Steam storefront from this campaign’s publication.', 404);
        }
        const saved = reportId
          ? db.prepare('SELECT * FROM steam_campaign_report WHERE campaign_id = ? AND target_id = ? AND id = ?')
            .get(campaignId, targetId, reportId)
          : db.prepare(`SELECT * FROM steam_campaign_report WHERE campaign_id = ? AND target_id = ?
            AND first_day = ? AND last_day = ?`).get(campaignId, targetId, first, last);
        if (reportId && !saved) throw new StudioError('Select the existing Steamworks report to update it.', 404);
        if (saved?.first_day === first && saved.last_day === last && keys.every((key, index) => saved[key] === metrics[index])) return saved.id;
        if (saved && (!reportId || String(saved.version) !== version)) {
          throw new StudioError('Reopen the saved report to make a correction.', 409);
        }
        if (db.prepare(`SELECT 1 FROM steam_campaign_report WHERE campaign_id = ? AND target_id = ?
          AND first_day <= ? AND last_day >= ? AND id <> ?`).get(campaignId, targetId, last, first, saved?.id ?? '')) {
          throw new StudioError('Choose a date range that does not overlap a saved report.', 409);
        }
        const recorded = new Date().toISOString();
        if (saved) {
          db.prepare(`UPDATE steam_campaign_report SET first_day = ?, last_day = ?, visits = ?, trusted = ?, tracked = ?,
            wishlists = ?, purchases = ?, activations = ?, recorded_at = ?, version = version + 1 WHERE id = ?`)
            .run(first, last, ...metrics, recorded, saved.id);
          return saved.id;
        }
        const id = randomUUID();
        db.prepare(`INSERT INTO steam_campaign_report (id, campaign_id, target_id, first_day, last_day,
          visits, trusted, tracked, wishlists, purchases, activations, recorded_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`).run(id, campaignId, targetId, first, last, ...metrics, recorded);
        return id;
      });
    }
  };
}
