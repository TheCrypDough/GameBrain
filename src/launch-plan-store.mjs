import { randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const launchPlanSchema = `
  CREATE TABLE launch_placement (
    id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL REFERENCES marketing_asset(id),
    destination TEXT NOT NULL,
    target_day TEXT NOT NULL,
    campaign_id TEXT UNIQUE REFERENCES release_campaign(id),
    receipt TEXT,
    delivered_at TEXT,
    cancelled_at TEXT,
    CHECK ((receipt IS NULL) = (delivered_at IS NULL)),
    CHECK (receipt IS NULL OR (campaign_id IS NOT NULL AND cancelled_at IS NULL))
  ) STRICT;
  CREATE INDEX launch_placement_asset ON launch_placement(asset_id);
  PRAGMA user_version = 47;
`;

export const placementPressSchema = `
  ALTER TABLE launch_placement ADD COLUMN press_versions TEXT
    CHECK (press_versions IS NULL OR json_type(press_versions) = 'array');
  PRAGMA user_version = 64;
`;

// Older handoffs remain unbound. Identical filenames or bytes cannot establish
// which approved pairing the creator saw when preparing a campaign.
export const teaserPlacementSchema = `
  CREATE TABLE IF NOT EXISTS teaser_placement (
    placement_id TEXT PRIMARY KEY REFERENCES launch_placement(id),
    kit_id TEXT NOT NULL REFERENCES teaser_kit(id),
    start_ms INTEGER NOT NULL CHECK (start_ms >= 0),
    end_ms INTEGER NOT NULL CHECK (end_ms > start_ms)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS teaser_placement_kit ON teaser_placement(kit_id);
  PRAGMA user_version = 98;
`;

export const launchPlacementLimits = { destination: 60, receipt: 600 };
const placementId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const availableRelease = `l.project_id IS NOT NULL AND r.withdrawn_at IS NULL AND ${activeHold('r.revision_id')} IS NULL`;
const placementQuery = `SELECT p.*, a.project_id, a.title, a.copy, a.channel, a.revision_id, a.retired_at, v.label AS revision,
  tp.kit_id, tp.start_ms, tp.end_ms,
  CASE WHEN tp.kit_id IS NOT NULL THEN EXISTS (
    SELECT 1 FROM teaser_kit k JOIN release_marketing_media m ON m.id = k.media_id
    JOIN project_library_version pin ON pin.project_id = k.project_id AND pin.version_id = m.version_id
    JOIN library_version lv ON lv.id = m.version_id
    WHERE k.id = tp.kit_id AND k.project_id = a.project_id AND k.revision_id = a.revision_id
      AND k.release_id = c.release_id AND k.copy_id = a.id AND json_array_length(p.press_versions) = 1
      AND m.project_id = k.project_id AND m.revision_id = k.revision_id AND m.approved_at IS NOT NULL AND m.retired_at IS NULL
      AND m.version_id = json_extract(p.press_versions, '$[0].id') AND lv.sha256 = json_extract(p.press_versions, '$[0].sha256')
  ) END AS kit_available,
  json_extract(t.input, '$.specialistWork.launch.followUp.placementId') AS previous_placement_id,
  json_extract(t.input, '$.specialistWork.launch.followUp.releaseId') AS follow_up_release_id,
  c.release_id, COALESCE(${availableRelease} AND r.id IS NOT NULL, 0) AS release_available
  FROM launch_placement p JOIN marketing_asset a ON a.id = p.asset_id JOIN revision v ON v.id = a.revision_id
  LEFT JOIN teaser_placement tp ON tp.placement_id = p.id
  LEFT JOIN mission_task t ON t.id = a.source_task_id
  LEFT JOIN release_campaign c ON c.id = p.campaign_id LEFT JOIN release r ON r.id = c.release_id
  LEFT JOIN listing l ON l.project_id = r.project_id WHERE a.project_id = ?`;

function targetDay(value) {
  const date = /^\d{4}-\d{2}-\d{2}$/u.test(value ?? '') && new Date(value + 'T00:00:00Z');
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value.startsWith('0000')) {
    throw new StudioError('Choose a valid target date.');
  }
  return value;
}

export function createLaunchPlanStore(db, write, project, release, pressVersions, audience) {
  function placement(projectId, id) {
    const row = db.prepare(`${placementQuery} AND p.id = ?`).get(projectId, id);
    if (!row) throw new StudioError('Launch placement not found in this project.', 404);
    return row;
  }

  function openPlacement(row) {
    if (row.delivered_at || row.cancelled_at) throw new StudioError('This launch placement is closed.', 409);
  }

  function assertShareable(row) {
    if (row.kit_id && !row.kit_available) throw new StudioError('The original teaser approval or Library pin is unavailable.', 409);
    if (row.cancelled_at || row.retired_at || !row.release_available) {
      throw new StudioError('This placement needs active approved copy and its published release.', 409);
    }
  }

  function bindCampaign(id, destination, releaseId, snapshot) {
    const campaign = randomUUID();
    const label = `${destination} · ${campaign.slice(0, 12)}`;
    db.prepare('INSERT INTO release_campaign (id, release_id, label) VALUES (?, ?, ?)').run(campaign, releaseId, label);
    db.prepare('UPDATE launch_placement SET campaign_id = ?, press_versions = ? WHERE id = ?').run(campaign, JSON.stringify(snapshot), id);
  }

  function selectedVersions(snapshot, available) {
    const byId = new Map(available.map(version => [version.id, version]));
    return snapshot.map(saved => {
      const version = byId.get(saved.id);
      return version?.sha256 === saved.sha256 ? version : null;
    });
  }

  function showFollowUps(projectId, placements) {
    const pending = new Map(placements.filter(item => item.delivered_at).map(item => [item.id, item]));
    if (!pending.size) return;
    // Only show the newest request for each delivery. An earlier writer's
    // draft must never be attributed to the latest lead's recommendation.
    const history = db.prepare(`SELECT m.id, m.state,
        first.input ->> '$.specialistWork.launch.followUp.placementId' AS placement,
        first.input ->> '$.specialistWork.launch.followUp.capturedAt' AS captured,
        first.input ->> '$.specialistWork.launch.followUp.visits' AS visits,
        first.input ->> '$.specialistWork.launch.followUp.clicks' AS clicks,
        lead.specialist, CASE WHEN report.state = 'completed' THEN report.answer END AS advice,
        writer.specialist AS writer, a.id AS copy_id, a.approved_at
      FROM mission m JOIN mission_task first ON first.mission_id = m.id AND first.position = 1
      JOIN mission_task lead ON lead.mission_id = m.id AND lead.position = 2
      JOIN mission_task writer ON writer.mission_id = m.id AND writer.position = 3
      LEFT JOIN mission_run report ON report.task_id = lead.id
      LEFT JOIN marketing_asset a ON a.project_id = m.project_id AND a.source_task_id = writer.id AND a.retired_at IS NULL
      WHERE m.project_id = ? AND first.input ->> '$.specialistWork.launch.followUp.placementId' IS NOT NULL
      ORDER BY m.rowid DESC`);
    for (const row of history.iterate(projectId)) {
      const item = pending.get(row.placement);
      if (!item) continue;
      item.followUp = row;
      pending.delete(row.placement);
      if (!pending.size) break;
    }
  }

  return {
    followUpEvidence(projectId, id) {
      const row = placement(projectId, id);
      if (!row.delivered_at || !row.release_available) {
        throw new StudioError('Choose a delivered placement with a release that is still available.', 409);
      }
      const link = audience.projectReport(projectId).links.find(item => item.id === row.campaign_id);
      const steamReports = link.steamReports.slice(0, 8);
      return { placementId: id, releaseId: row.release_id, revisionId: row.revision_id, channel: row.channel,
        ...(row.kit_id && { teaser: { startMs: row.start_ms, endMs: row.end_ms } }),
        sentCopy: { title: row.title, copy: row.copy }, deliveredAt: row.delivered_at, capturedAt: new Date().toISOString(),
        visits: link.visits, opens: link.opens, clicks: link.clicks, starts: link.starts, completions: link.completions,
        destinations: link.destinations.map(({ label, clicks }) => ({ label, clicks })),
        ...(steamReports.length && { steamReports, steamReportsOmitted: link.steamReports.length - steamReports.length }) };
    },
    details(projectId, copyId = null, kitId = null) {
      const placements = db.prepare(`${placementQuery} AND (? IS NULL OR p.asset_id = ?)
        AND (? IS NULL OR tp.kit_id = ?)
        ORDER BY p.cancelled_at IS NOT NULL OR p.delivered_at IS NOT NULL,
        p.target_day, p.rowid DESC`).all(projectId, copyId, copyId, kitId, kitId);
      showFollowUps(projectId, placements);
      const availableByRevision = new Map();
      for (const item of placements) {
        if (item.cancelled_at || item.retired_at || (item.campaign_id && item.press_versions === null)) continue;
        if (!availableByRevision.has(item.revision_id)) {
          availableByRevision.set(item.revision_id, pressVersions(projectId, item.revision_id));
        }
        const available = availableByRevision.get(item.revision_id);
        if (item.campaign_id) {
          const snapshot = JSON.parse(item.press_versions);
          item.pressReady = selectedVersions(snapshot, available).every(Boolean);
          item.pressCount = snapshot.length;
        } else item.availablePress = available;
      }
      return {
        project: project(projectId), copyId,
        placements,
        approvedCopy: db.prepare(`SELECT a.id, a.title, a.channel, v.label AS revision, v.id AS revision_id,
            CASE WHEN a.id = ? THEN a.copy END AS copy FROM marketing_asset a
          JOIN revision v ON v.id = a.revision_id WHERE a.project_id = ? AND a.approved_at IS NOT NULL AND a.retired_at IS NULL
          AND (? IS NULL OR a.id = ?) ORDER BY a.rowid DESC`).all(copyId, projectId, copyId, copyId),
        releases: db.prepare(`SELECT r.id, r.revision_id, r.created_at, v.label AS revision FROM release r
          JOIN listing l ON l.project_id = r.project_id JOIN revision v ON v.id = r.revision_id
          WHERE r.project_id = ? AND ${availableRelease} ORDER BY r.rowid DESC`).all(projectId)
      };
    },
    add(projectId, { requestId, assetId, destination, day }, readTeaser) {
      if (!placementId.test(requestId ?? '')) throw new StudioError('Reopen the launch plan before adding a placement.', 409);
      const target = required(destination, 'Channel or destination', launchPlacementLimits.destination);
      if (/[\u0000-\u001f\u007f]/u.test(target)) throw new StudioError('Enter a single line for the channel or destination.');
      const date = targetDay(day);
      return write(() => {
        // Revalidate after the asynchronous file check, inside the same write
        // as the placement, tracking link and frozen selection.
        const teaser = readTeaser?.();
        if (teaser && teaser.kit.copy_id !== assetId) throw new StudioError('Review the original teaser message.', 409);
        const previous = db.prepare(`${placementQuery} AND p.id = ?`).get(projectId, requestId);
        if (previous) {
          if (previous.asset_id !== assetId || previous.destination !== target || previous.target_day !== date ||
              previous.kit_id !== (teaser?.kit.id ?? null)) {
            throw new StudioError('Reopen the launch plan to add a different placement.', 409);
          }
          return previous.id;
        }
        const approved = db.prepare(`SELECT 1 FROM marketing_asset
          WHERE project_id = ? AND id = ? AND approved_at IS NOT NULL AND retired_at IS NULL`).get(projectId, assetId ?? '');
        if (!approved) throw new StudioError('Choose active approved copy from this project.', 404);
        const inserted = db.prepare(`INSERT INTO launch_placement (id, asset_id, destination, target_day) VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO NOTHING`).run(requestId, assetId, target, date);
        if (!inserted.changes) throw new StudioError('Reopen the launch plan before adding this placement.', 409);
        if (teaser) {
          const { kit, clip, startMs, endMs } = teaser;
          bindCampaign(requestId, target, kit.release_id, [{ id: clip.id, sha256: clip.sha256 }]);
          db.prepare('INSERT INTO teaser_placement (placement_id, kit_id, start_ms, end_ms) VALUES (?, ?, ?, ?)')
            .run(requestId, kit.id, startMs, endMs);
          assertShareable(placement(projectId, requestId));
        }
        return requestId;
      });
    },
    reschedule(projectId, id, { day, expectedDay }) {
      const date = targetDay(day);
      return write(() => {
        const row = placement(projectId, id);
        openPlacement(row);
        if (row.target_day === date) return;
        if (row.target_day !== expectedDay) throw new StudioError('The target date changed. Reopen this placement to reschedule it.', 409);
        db.prepare('UPDATE launch_placement SET target_day = ? WHERE id = ?').run(date, id);
      });
    },
    prepare(projectId, id, { releaseId, versionIds = [] }) {
      if (!Array.isArray(versionIds) || new Set(versionIds).size !== versionIds.length || versionIds.some(version => !placementId.test(version))) {
        throw new StudioError('Choose distinct approved press assets from the placement’s revision.');
      }
      return write(() => {
        const row = placement(projectId, id);
        openPlacement(row);
        if (row.retired_at) throw new StudioError('Choose a placement with active approved copy.', 409);
        const selected = release(releaseId ?? '');
        if (selected.project_id !== projectId || selected.revision_id !== row.revision_id) {
          throw new StudioError('Choose a published release of the same revision as the approved copy.', 404);
        }
        if (row.follow_up_release_id && row.follow_up_release_id !== selected.id) {
          throw new StudioError('Choose the original publication for this follow-up.', 409);
        }
        if (row.campaign_id) {
          if (row.release_id !== selected.id) throw new StudioError('This placement is already linked to its original release.', 409);
          const prepared = JSON.parse(row.press_versions ?? '[]').map(version => version.id).sort();
          if (JSON.stringify(prepared) !== JSON.stringify([...versionIds].sort())) {
            throw new StudioError('Create another placement to use a different press selection.', 409);
          }
          return;
        }
        const chosen = new Set(versionIds);
        const snapshot = pressVersions(projectId, row.revision_id).filter(version => chosen.has(version.id))
          .map(({ id, sha256 }) => ({ id, sha256 }));
        if (snapshot.length !== chosen.size) throw new StudioError('Choose approved press assets from the same revision.', 409);
        bindCampaign(id, row.destination, selected.id, snapshot);
      });
    },
    handoff(projectId, id) {
      const row = placement(projectId, id);
      assertShareable(row);
      return row;
    },
    pressHandoff(projectId, id) {
      const row = placement(projectId, id);
      assertShareable(row);
      const versions = selectedVersions(JSON.parse(row.press_versions ?? '[]'), pressVersions(projectId, row.revision_id));
      if (versions.some(version => !version)) {
        throw new StudioError('A selected press asset is no longer approved and available for this release.', 409);
      }
      return { ...row, versions };
    },
    recordDelivery(projectId, id, { receipt }) {
      const evidence = required(receipt, 'Posting URL or delivery reference', launchPlacementLimits.receipt);
      return write(() => {
        const row = placement(projectId, id);
        if (row.receipt === evidence) return;
        openPlacement(row);
        if (!row.campaign_id) throw new StudioError('Prepare the release handoff before recording delivery.', 409);
        db.prepare('UPDATE launch_placement SET receipt = ?, delivered_at = ? WHERE id = ?')
          .run(evidence, new Date().toISOString(), id);
      });
    },
    cancel(projectId, id) {
      return write(() => {
        const row = placement(projectId, id);
        if (row.cancelled_at) return;
        openPlacement(row);
        db.prepare('UPDATE launch_placement SET cancelled_at = ? WHERE id = ?').run(new Date().toISOString(), id);
      });
    }
  };
}
