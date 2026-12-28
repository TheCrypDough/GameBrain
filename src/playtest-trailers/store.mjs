import { createHash, randomUUID } from 'node:crypto';
import { verifyCaptions } from '../captions.mjs';
import { StudioError } from '../studio-fields.mjs';
import { cutList } from './plan.mjs';

export const trailerSchema = `
  CREATE TABLE IF NOT EXISTS playtest_trailer (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    source_id TEXT NOT NULL REFERENCES library_gameplay(version_id),
    body TEXT NOT NULL CHECK(json_valid(body)), digest TEXT NOT NULL, created TEXT NOT NULL,
    output TEXT UNIQUE REFERENCES library_version(id), output_digest TEXT,
    UNIQUE(project_id, source_id, digest)
  ) STRICT;
  PRAGMA user_version=131;`;
const stamp = body => createHash('sha256').update(body).digest('hex');
const stale = () => new StudioError('Reopen the reviewed trailer plan.', 409);
const pin = ({ version_id, asset_id, title, label, filename, size, sha256 }) =>
  ({ version_id, asset_id, title, label, filename, size, sha256 });

function unpack(row) {
  if (stamp(row.body) !== row.digest) throw stale();
  const value = JSON.parse(row.body);
  if (value.plan.source.version_id !== row.source_id) throw stale();
  if (value.plan.captions) verifyCaptions(value.plan.captions);
  return value;
}

// Public delivery is still mediated by the published announcement and
// its stored caption digest. Only this video's timed track crosses over.
export function playtestTrack(db, projectId, versionId) {
  const row = db.prepare(`SELECT t.* FROM playtest_trailer t
    JOIN project_library_version p ON p.project_id=t.project_id AND p.version_id=t.output
    JOIN library_version v ON v.id=t.output AND v.sha256=t.output_digest
    WHERE t.project_id=? AND t.output=?`).get(projectId, versionId);
  const captions = row && unpack(row).plan.captions;
  return captions ? { ...captions, renderId: row.id, playtest: true } : null;
}

export function playtestTrailers(db, write, { project, content, library }) {
  function input(p, v) {
    const revision = db.prepare(`SELECT r.id AS revision, r.label AS revisionLabel, g.duration
      FROM library_gameplay g JOIN revision r ON r.id=g.revision_id WHERE r.project_id=? AND g.version_id=?`).get(p, v);
    const videos = library.videoSources(p).map(pin);
    const main = videos.find(media => media.version_id === v);
    if (!main || !revision) throw new StudioError('Choose a gameplay recording pinned to its own project.', 409);
    return { source: { ...main, ...revision }, extras: videos.filter(item => item !== main), voices: content.filmScores(p).map(pin) };
  }

  function open(p, id) {
    const row = db.prepare('SELECT * FROM playtest_trailer WHERE id=? AND project_id=?').get(id, p);
    if (!row) throw new StudioError('This trailer draft is unavailable.', 404);
    const result = row.output && library.videoSources(p).find(v => v.version_id === row.output && v.sha256 === row.output_digest);
    if (row.output && !result) throw new StudioError('Pin the original trailer output again before opening it.', 409);
    return { id, digest: row.digest, created: row.created, result, ...unpack(row) };
  }

  function review(p, id, digest) {
    const take = open(p, id);
    if (digest !== take.digest) throw stale();
    if (!take.result) {
      const media = input(p, take.plan.source.version_id);
      if (stamp(JSON.stringify(cutList(media, take.fields))) !== digest) throw stale();
    }
    return take;
  }

  return {
    input, open, review,
    recentFootage(p) {
      project(p);
      return db.prepare(`SELECT g.version_id, a.title, g.duration FROM library_gameplay g
        JOIN revision r ON r.id=g.revision_id
        JOIN library_version v ON v.id=g.version_id
        JOIN library_asset a ON a.id=v.asset_id
        JOIN project_library_version pin ON pin.project_id=r.project_id AND pin.version_id=v.id
        WHERE r.project_id=? AND v.preview IN ('video/mp4','video/webm')
        ORDER BY v.rowid DESC LIMIT 6`).all(p);
    },
    list(p, v) {
      project(p);
      return db.prepare(`SELECT id, created, output, json_extract(body, '$.plan.cards.hook') AS hook,
        json_extract(body, '$.plan.format') AS format FROM playtest_trailer
        WHERE project_id=? AND source_id=? ORDER BY rowid DESC LIMIT 30`).all(p, v);
    },
    save(p, v, fields) {
      return write(() => {
        const body = JSON.stringify(cutList(input(p, v), fields)), digest = stamp(body);
        const old = db.prepare('SELECT id FROM playtest_trailer WHERE project_id=? AND source_id=? AND digest=?').get(p, v, digest);
        if (old) return old.id;
        const id = randomUUID();
        db.prepare(`INSERT INTO playtest_trailer (id, project_id, source_id, body, digest, created)
          VALUES (?, ?, ?, ?, ?, ?)`).run(id, p, v, body, digest, new Date().toISOString());
        return id;
      });
    },
    finish(p, id, digest, file) {
      return write(() => {
        const { plan, result } = review(p, id, digest);
        if (result) return { assetId: result.asset_id, versionId: result.version_id };
        const saved = library.savePlaytestTrailer(p, plan, file);
        db.prepare('UPDATE playtest_trailer SET output=?, output_digest=? WHERE id=?').run(saved.versionId, file.sha256, id);
        return saved;
      });
    }
  };
}
