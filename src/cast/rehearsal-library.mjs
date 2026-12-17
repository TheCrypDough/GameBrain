import { StudioError } from '../studio-fields.mjs';

export const rehearsalLibrarySchema = `
  CREATE TABLE IF NOT EXISTS library_rehearsal (
    project_id TEXT NOT NULL REFERENCES project(id),
    stamp TEXT NOT NULL CHECK(length(stamp) = 64),
    side TEXT NOT NULL CHECK(side IN ('A', 'B', 'off')),
    camera_message TEXT NOT NULL REFERENCES specialist_message(id),
    score_mission TEXT REFERENCES mission(id),
    blender TEXT NOT NULL,
    scene_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    mix_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    CHECK((side = 'off') = (score_mission IS NULL)),
    CHECK(scene_version <> mix_version),
    PRIMARY KEY(project_id, stamp, side)
  ) STRICT;
  PRAGMA user_version = 110;
`;

const pairs = `SELECT r.*, s.asset_id AS scene_asset, m.asset_id AS mix_asset,
    sp.version_id IS NOT NULL AS scene_pinned, mp.version_id IS NOT NULL AS mix_pinned
  FROM library_rehearsal r
  JOIN library_version s ON s.id = r.scene_version JOIN library_version m ON m.id = r.mix_version
  LEFT JOIN project_library_version sp ON sp.project_id = r.project_id AND sp.version_id = s.id
  LEFT JOIN project_library_version mp ON mp.project_id = r.project_id AND mp.version_id = m.id
  WHERE r.project_id = ?`;

export function rehearsalLibrary(db, write, saveVersion, pinVersion) {
  function forCamera(projectId, stamp) {
    return db.prepare(pairs + ' AND r.stamp = ? ORDER BY r.side').all(projectId, stamp);
  }
  return {
    forCamera,
    preview(projectId, sceneId) {
      const take = db.prepare(pairs + ' AND r.scene_version = ?').get(projectId, sceneId);
      if (!take?.scene_pinned) throw new StudioError('Pin this camera rehearsal in the project before rendering it.', 409);
      return take;
    },
    pin(projectId, { stamp, camera, score, side, blender }, snapshots) {
      return write(() => {
        const prior = forCamera(projectId, stamp).find(row => row.side === side);
        let saved;
        if (prior) {
          if (prior.camera_message !== camera || prior.score_mission !== score || snapshots) {
            throw new StudioError('The saved take changed. Reopen the camera rehearsal.', 409);
          }
          saved = [{ assetId: prior.scene_asset, versionId: prior.scene_version },
            { assetId: prior.mix_asset, versionId: prior.mix_version }];
        } else {
          if (snapshots?.length !== 2 ||
              !db.prepare("SELECT 1 FROM specialist_message WHERE id=? AND project_id=? AND role_id='storyboard-artist'").get(camera, projectId) ||
              (score !== null && !db.prepare('SELECT 1 FROM mission WHERE id=? AND project_id=?').get(score, projectId))) {
            throw new StudioError('Reopen both sources in this project before saving.', 409);
          }
          const label = side === 'off' ? 'Without music' : 'Score ' + side;
          const common = { label: label + ' · ' + stamp.slice(0, 8),
            credit: 'GameBrain · The Second Bell', rights: 'Original Studio practice scene and synthesized audio.' };
          saved = [
            saveVersion(null, { ...common, title: 'The Second Bell · Two cameras', tool: 'GameBrain · Blender ' + blender }, snapshots[0]),
            saveVersion(null, { ...common, title: 'The Second Bell · Film mix', tool: 'GameBrain · 48 kHz' }, snapshots[1])
          ];
          db.prepare('INSERT INTO library_rehearsal VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(projectId, stamp, side, camera, score, blender, saved[0].versionId, saved[1].versionId);
        }
        for (const row of saved) pinVersion(projectId, row.versionId);
        return saved;
      });
    }
  };
}

// Reuse an earlier take only after both private files pass the Library's
// size and digest checks. A fresh take is written as one transaction.
export async function keepRehearsal({ library, files, projectId, selection, produce, check }) {
  const { stamp, side } = selection;
  const store = library.rehearsals;
  const prior = store.forCamera(projectId, stamp).find(row => row.side === side);
  if (prior) {
    for (const type of ['scene', 'mix']) {
      const record = library.version(prior[type + '_asset'], prior[type + '_version']);
      try { await files.verify(record); }
      catch { throw new StudioError('A saved scene or mix is missing or changed. Restore both from your Studio backup.', 409); }
    }
    check();
    return store.pin(projectId, selection);
  }
  const { scene, mix, blender } = await produce();
  const stem = 'the-second-bell-' + (side === 'off' ? 'cameras' : 'score-' + side);
  check();
  return files.retainGeneratedSet([
    { filename: stem + '.blend', bytes: scene },
    { filename: stem + '.wav', bytes: mix }
  ], snapshots => {
    check();
    return store.pin(projectId, { ...selection, blender }, snapshots);
  });
}
