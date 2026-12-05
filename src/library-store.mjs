import { randomUUID } from 'node:crypto';
import { assetKinds } from './library-files.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const librarySchema = `
  CREATE TABLE library_asset (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE library_version (
    id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL REFERENCES library_asset(id),
    label TEXT NOT NULL,
    filename TEXT NOT NULL,
    preview TEXT,
    size INTEGER NOT NULL CHECK(size > 0),
    sha256 TEXT NOT NULL,
    credit TEXT NOT NULL,
    rights TEXT NOT NULL,
    tool TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(asset_id, label)
  ) STRICT;
  CREATE TABLE project_library_version (
    project_id TEXT NOT NULL REFERENCES project(id),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    created_at TEXT NOT NULL,
    PRIMARY KEY(project_id, version_id)
  ) STRICT;
  PRAGMA user_version = 12;
`;

export const libraryShotSchema = `
  CREATE TABLE library_shot (
    render_id TEXT PRIMARY KEY REFERENCES local_job(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id)
  ) STRICT;
  PRAGMA user_version = 18;
`;

const now = () => new Date().toISOString();
const pageSize = 48;

function optional(value, label, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? required(text, label, max) : '';
}

function provenance(input) {
  const source = optional(input.source, 'Source URL', 2048);
  const url = source ? URL.parse(source) : null;
  if (source && (url?.protocol !== 'https:' || url.username || url.password)) throw new StudioError('Use an HTTPS source URL without credentials.');
  return [optional(input.credit, 'Credit', 200), optional(input.rights, 'Usage rights', 400),
    optional(input.tool, 'Source tool', 100), url?.href ?? ''];
}

export function createLibraryStore(db, write, project) {
  function asset(id) {
    const value = db.prepare('SELECT * FROM library_asset WHERE id = ?').get(id);
    if (!value) throw new StudioError('Library asset not found.', 404);
    return value;
  }

  function version(assetId, id) {
    const value = db.prepare('SELECT * FROM library_version WHERE asset_id = ? AND id = ?').get(assetId, id);
    if (!value) throw new StudioError('Library asset version not found.', 404);
    return value;
  }

  function saveVersion(assetId, input, snapshot) {
    const label = required(input.label, 'Version label', 80);
    const [credit, rights, tool, source] = provenance(input);
    const kind = choice(snapshot.kind, assetKinds, 'asset type');
    if (assetId) {
      if (asset(assetId).kind !== kind) throw new StudioError('Choose a file of the same asset type for this version.');
      if (db.prepare('SELECT 1 FROM library_version WHERE asset_id = ? AND label = ?').get(assetId, label)) {
        throw new StudioError('That version label already exists for this asset.', 409);
      }
    } else {
      assetId = randomUUID();
      db.prepare('INSERT INTO library_asset VALUES (?, ?, ?, ?)').run(assetId, required(input.title, 'Asset title', 120), kind, now());
    }
    db.prepare('INSERT INTO library_version VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(snapshot.id, assetId, label,
      snapshot.filename, snapshot.preview, snapshot.size, snapshot.sha256, credit, rights, tool, source, now());
    return { assetId, versionId: snapshot.id };
  }

  function pinVersion(projectId, versionId) {
    db.prepare('INSERT INTO project_library_version VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(projectId, versionId, now());
  }

  function savedShot(render) {
    const version = db.prepare(`
      SELECT v.id, v.asset_id, v.sha256 FROM library_shot s
      JOIN library_version v ON v.id = s.version_id WHERE s.render_id = ?
    `).get(render.id);
    if (!version) return null;
    if (version.sha256 !== render.preview.sha256) throw new StudioError('The Library version differs from this render.', 409);
    return { assetId: version.asset_id, versionId: version.id };
  }

  return {
    list({ search = '', kind = '', page = 1 } = {}) {
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid Library page.');
      const matches = db.prepare(`
        SELECT a.*, v.label, v.filename, v.created_at AS updated_at FROM library_asset a
        JOIN library_version v ON v.id = (SELECT id FROM library_version WHERE asset_id = a.id ORDER BY rowid DESC LIMIT 1)
        WHERE (? = '' OR a.kind = ?) AND (? = '' OR instr(lower(a.title || ' ' || v.filename), lower(?)) > 0)
        ORDER BY v.created_at DESC, v.rowid DESC LIMIT ? OFFSET ?
      `).all(kind, kind, search, search, pageSize + 1, offset);
      return { assets: matches.slice(0, pageSize), hasNext: matches.length > pageSize };
    },
    details(id) {
      return { asset: asset(id),
        versions: db.prepare('SELECT * FROM library_version WHERE asset_id = ? ORDER BY rowid DESC').all(id),
        projects: db.prepare(`
          SELECT p.id, p.title, r.version_id FROM project_library_version r
          JOIN library_version v ON v.id = r.version_id JOIN project p ON p.id = r.project_id WHERE v.asset_id = ?
          ORDER BY r.created_at DESC
        `).all(id)
      };
    },
    version,
    save(assetId, input, snapshot) {
      return write(() => saveVersion(assetId, input, snapshot));
    },
    savedShot,
    saveShot(projectId, render, snapshot) {
      return write(() => {
        project(projectId);
        const previous = savedShot(render);
        if (previous) {
          pinVersion(projectId, previous.versionId);
          return previous;
        }
        const saved = saveVersion(null, { title: render.title, label: `Frames ${render.blender.startFrame}–${render.blender.endFrame}`,
          tool: `Blender ${render.blender.version}` }, snapshot);
        db.prepare('INSERT INTO library_shot VALUES (?, ?)').run(render.id, saved.versionId);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    pin(projectId, assetId, versionId) {
      return write(() => {
        project(projectId);
        version(assetId, versionId);
        pinVersion(projectId, versionId);
      });
    },
    unpin(projectId, versionId) {
      db.prepare('DELETE FROM project_library_version WHERE project_id = ? AND version_id = ?').run(projectId, versionId);
    },
    projectAssets(projectId) {
      return db.prepare(`
        SELECT a.id, a.title, a.kind, v.id AS version_id, v.label, v.filename FROM project_library_version p
        JOIN library_version v ON v.id = p.version_id JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ?
        ORDER BY p.created_at DESC, p.rowid DESC
      `).all(projectId);
    }
  };
}
