import {performanceTools,releases as bloodshotReleases} from './bloodshot/release.mjs';
import { moonLibrary } from './moon/study.mjs';
import { placeBook } from './places/store.mjs';
import { photoLibrary } from './splats/photo-store.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { rehearsalLibrary } from './cast/rehearsal-library.mjs';
import { streetLibrary } from './street/library.mjs';
import { cameraLibrary } from './moves/store.mjs';
import {voiceExcerpts} from './sound-edit/voice-excerpt.mjs';
import { recordingEdits } from './edits/store.mjs';
import { movieStills } from './frame-notes/stills.mjs';
import {levelScenery} from './levels/scenery-store.mjs';
import {cameraTakes} from './bloodshot/take-store.mjs';
import {playableDetails} from './bloodshot/detail-store.mjs';
import { frameSheets } from './frames/store.mjs';
import { isBrowserAsset } from './browser-assets.mjs';
import { assetKinds, maxReferenceBytes } from './library-files.mjs';
import { liveFittingInputs } from './nedo-live-data.mjs';
import { somaTools } from './soma-motion.mjs';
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

export const cameraSequenceSchema = `
  CREATE TABLE library_camera_sequence (
    revision_id TEXT NOT NULL REFERENCES revision(id),
    fingerprint TEXT NOT NULL,
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    frame TEXT NOT NULL,
    second_start INTEGER NOT NULL,
    third_start INTEGER NOT NULL,
    frames INTEGER NOT NULL,
    PRIMARY KEY(revision_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 78;
`;

export const libraryShotSchema = `
  CREATE TABLE library_shot (
    render_id TEXT PRIMARY KEY REFERENCES local_job(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id)
  ) STRICT;
  PRAGMA user_version = 18;
`;

export const libraryHandoffSchema = `
  CREATE TABLE library_handoff (
    task_id TEXT PRIMARY KEY REFERENCES mission_task(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id)
  ) STRICT;
  PRAGMA user_version = 20;
`;

export const libraryFlowSchema = `
  CREATE TABLE library_flow (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    media_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    metadata_version TEXT UNIQUE REFERENCES library_version(id),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 30;
`;

export const gameplayFootageSchema = `
  CREATE TABLE library_gameplay (
    revision_id TEXT NOT NULL REFERENCES revision(id),
    input_sha256 TEXT NOT NULL,
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    duration REAL NOT NULL CHECK(duration > 0),
    PRIMARY KEY (revision_id, input_sha256)
  ) STRICT;
  PRAGMA user_version = 36;
`;

export const earthCameraSchema = `
  CREATE TABLE library_earth_camera (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    scene_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    source_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    frames INTEGER NOT NULL CHECK(frames > 0),
    rate INTEGER NOT NULL CHECK(rate > 0),
    track_points INTEGER NOT NULL CHECK(track_points >= 0),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 67;
`;

export const geniePlaythroughSchema = `
  CREATE TABLE library_genie_playthrough (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 68;
`;

export const somaMotionSchema = `
  CREATE TABLE library_soma_motion (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    scene_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    source_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    frames INTEGER NOT NULL CHECK(frames > 0),
    joints INTEGER NOT NULL CHECK(joints > 0),
    frame_time REAL NOT NULL CHECK(frame_time > 0),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 69;
`;

export const terrainSchema = `
  CREATE TABLE library_terrain (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    scene_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    kit_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 70;
`;

export const citySchema = `
  CREATE TABLE library_city (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    scene_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    kit_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    terrain_version TEXT NOT NULL REFERENCES library_terrain(scene_version),
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 71;
`;

export const nedoSchema = `
  CREATE TABLE library_nedo (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    scene_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    kit_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 72;
`;

export const nedoRuntimeSchema = `
  CREATE TABLE library_nedo_runtime (
    scene_version TEXT PRIMARY KEY REFERENCES library_nedo(scene_version),
    runtime_version TEXT NOT NULL UNIQUE REFERENCES library_version(id)
  ) STRICT;
  PRAGMA user_version = 75;
`;

export const environmentSchema = `
  CREATE TABLE library_environment (
    project_id TEXT NOT NULL REFERENCES project(id),
    fingerprint TEXT NOT NULL,
    source_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    kit_version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    profile TEXT NOT NULL CHECK(json_valid(profile)),
    PRIMARY KEY (project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version = 73;
`;

export const geographicEnvironmentSchema = `
  ALTER TABLE library_environment ADD COLUMN geography TEXT CHECK(geography IS NULL OR json_valid(geography));
  PRAGMA user_version = 74;
`;

const now = () => new Date().toISOString();
const pageSize = 48;
const referenceVersions = `SELECT v.*, a.title FROM project_library_version p
  JOIN library_version v ON v.id = p.version_id JOIN library_asset a ON a.id = v.asset_id
  WHERE p.project_id = ? AND a.kind = 'document' AND v.size <= ${maxReferenceBytes}
    AND (lower(v.filename) LIKE '%.md' OR lower(v.filename) LIKE '%.txt')`;

const pinnedAssets = `SELECT v.id AS version_id, a.id AS asset_id, a.title, v.label, v.filename, v.size, v.sha256, v.credit, v.rights
  FROM project_library_version p JOIN library_version v ON v.id = p.version_id
  JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ?`;

const flowSources = `SELECT v.*, a.title, m.asset_id AS metadata_asset, m.id AS metadata_version
  FROM library_flow f JOIN library_version v ON v.id = f.media_version
  JOIN library_asset a ON a.id = v.asset_id LEFT JOIN library_version m ON m.id = f.metadata_version
  WHERE f.project_id = ?`;

const earthCameraRows = `SELECT v.*, a.title, s.asset_id AS source_asset, s.id AS source_version, c.frames, c.rate, c.track_points
  FROM library_earth_camera c JOIN library_version v ON v.id = c.scene_version
  JOIN library_asset a ON a.id = v.asset_id JOIN library_version s ON s.id = c.source_version`;
const earthCameras = `${earthCameraRows} WHERE c.project_id = ?`;

const pinnedEarthCameras = `${earthCameraRows}
  JOIN project_library_version scene_pin ON scene_pin.version_id = v.id
  JOIN project_library_version source_pin ON source_pin.project_id = scene_pin.project_id AND source_pin.version_id = s.id
  WHERE scene_pin.project_id = ?`;

const terrainRows = `SELECT v.*, a.title, k.asset_id AS kit_asset, k.id AS kit_version, t.receipt
  FROM library_terrain t JOIN library_version v ON v.id = t.scene_version
  JOIN library_asset a ON a.id = v.asset_id JOIN library_version k ON k.id = t.kit_version`;
const terrains = `${terrainRows} WHERE t.project_id = ?`;
const pinnedTerrains = `${terrainRows}
  JOIN project_library_version scene_pin ON scene_pin.version_id = v.id
  JOIN project_library_version kit_pin ON kit_pin.project_id = scene_pin.project_id AND kit_pin.version_id = k.id
  WHERE scene_pin.project_id = ?`;
const cityRows = `SELECT v.id, v.asset_id, a.title, k.asset_id AS kit_asset, k.id AS kit_version, c.receipt,
    c.terrain_version, ta.title AS terrain_title, t.receipt AS terrain_receipt
  FROM library_city c JOIN library_version v ON v.id = c.scene_version
  JOIN library_asset a ON a.id = v.asset_id JOIN library_version k ON k.id = c.kit_version
  JOIN library_terrain t ON t.scene_version = c.terrain_version
  JOIN library_version tv ON tv.id = t.scene_version JOIN library_asset ta ON ta.id = tv.asset_id`;
const cities = `${cityRows} WHERE c.project_id = ?`;
const pinnedCities = `${cityRows}
  JOIN project_library_version cp ON cp.version_id = c.scene_version
  JOIN project_library_version ck ON ck.version_id = c.kit_version AND ck.project_id = cp.project_id
  JOIN project_library_version tp ON tp.version_id = c.terrain_version AND tp.project_id = cp.project_id
  JOIN project_library_version tk ON tk.version_id = t.kit_version AND tk.project_id = cp.project_id
  WHERE cp.project_id = ? AND NOT EXISTS (
    SELECT 1 FROM json_each(c.receipt, '$.companions') AS neighbor
    WHERE NOT EXISTS (
      SELECT 1 FROM project_library_version np JOIN project_library_version nk ON nk.project_id = np.project_id
      WHERE np.project_id = cp.project_id AND np.version_id = json_extract(neighbor.value, '$.sceneVersion')
        AND nk.version_id = json_extract(neighbor.value, '$.kitVersion')
    )
  )`;

const nedoRuns = `SELECT v.id, v.asset_id, a.title, v.credit, v.rights, v.tool, v.source,
    k.asset_id AS kit_asset, k.id AS kit_version, n.receipt, r.id AS runtime_version, r.asset_id AS runtime_asset,
    rp.version_id IS NOT NULL AS runtime_pinned,
    sp.version_id IS NOT NULL AND kp.version_id IS NOT NULL AS sources_pinned
  FROM library_nedo n JOIN library_version v ON v.id = n.scene_version
  JOIN library_asset a ON a.id = v.asset_id JOIN library_version k ON k.id = n.kit_version
  LEFT JOIN library_nedo_runtime nr ON nr.scene_version = n.scene_version
  LEFT JOIN library_version r ON r.id = nr.runtime_version
  LEFT JOIN project_library_version rp ON rp.project_id = n.project_id AND rp.version_id = r.id
  LEFT JOIN project_library_version sp ON sp.project_id = n.project_id AND sp.version_id = v.id
  LEFT JOIN project_library_version kp ON kp.project_id = n.project_id AND kp.version_id = k.id
  WHERE n.project_id = ?`;

const environments = `SELECT v.id, v.asset_id, a.title, k.asset_id AS kit_asset, k.id AS kit_version, e.profile, e.geography
  FROM library_environment e JOIN library_version v ON v.id = e.source_version
  JOIN library_asset a ON a.id = v.asset_id JOIN library_version k ON k.id = e.kit_version
  WHERE e.project_id = ?`;

const geniePlaythroughs = `SELECT v.*, a.title FROM library_genie_playthrough g
  JOIN library_version v ON v.id = g.version_id JOIN library_asset a ON a.id = v.asset_id WHERE g.project_id = ?`;

function environmentRow(row) {
  return { ...row, profile: JSON.parse(row.profile), geography: row.geography ? JSON.parse(row.geography) : null };
}

const somaMotionRows = `SELECT v.*, a.title, s.asset_id AS source_asset, s.id AS source_version, s.tool AS motion_tool,
  m.frames, m.joints, m.frame_time FROM library_soma_motion m JOIN library_version v ON v.id = m.scene_version
  JOIN library_asset a ON a.id = v.asset_id JOIN library_version s ON s.id = m.source_version`;
const somaMotions = `${somaMotionRows} WHERE m.project_id = ?`;
const pinnedSomaMotions = `${somaMotionRows} WHERE EXISTS (SELECT 1 FROM project_library_version p
  WHERE p.project_id = ? AND p.version_id = m.scene_version)`;
const pinnedSomaBvhs = `SELECT s.id AS version_id, s.asset_id, s.filename, s.size, s.sha256, s.credit, s.rights,
  m.scene_version AS scene_id, a.title, m.frames, m.frame_time AS frameTime
  FROM library_soma_motion m JOIN library_version s ON s.id = m.source_version
  JOIN library_version v ON v.id = m.scene_version JOIN library_asset a ON a.id = v.asset_id
  JOIN project_library_version p ON p.version_id = s.id
  JOIN project_library_version b ON b.version_id = v.id AND b.project_id = p.project_id
  WHERE p.project_id = ? AND m.joints = 78 AND m.frames > 1`;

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

function terrainSceneNotes(elevation, camera, max) {
  const notes = `Elevation: ${elevation} | Camera: ${camera || 'See its original tracking entry.'}`;
  return notes.length <= max ? notes : 'See the terrain kit receipt for the elevation and camera provenance.';
}

function cityComponentNotes(receipt, field, includesCamera, max) {
  const elevation = [...new Set([receipt.terrain, ...(receipt.companions ?? [])].map(tile => tile.source[field]))].join(' · ');
  const parts = [`Footprints: ${receipt.source[field]}`, `Elevation: ${elevation}`];
  if (includesCamera && receipt.terrain.camera) parts.push(`Camera: ${receipt.terrain.camera[field] || 'See its original tracking entry.'}`);
  const notes = parts.join(' | ');
  return notes.length <= max ? notes : 'See the city kit receipt for component provenance.';
}

function landscapeComponentNotes(geography, field, max) {
  const { attribution, landscape } = geography;
  const elevations = [...new Set([attribution.elevation, ...landscape.neighbors.map(tile => tile.attribution)]
    .map(source => source[field]).filter(Boolean))].join(' / ');
  const notes = attribution.footprints ? `Footprints: ${attribution.footprints[field]} | Elevation: ${elevations}` : elevations;
  return notes.length <= max ? notes : 'See geography.json in the environment kit for all component provenance.';
}

export function createLibraryStore(db, write, project, revision, artDirection) {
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
    return db.prepare('INSERT INTO project_library_version VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(projectId, versionId, now()).changes > 0;
  }

  function cameraSequenceVersion(projectId, revisionId, fingerprint) {
    revision(projectId, revisionId);
    return db.prepare(`SELECT v.* FROM library_camera_sequence s JOIN library_version v ON v.id = s.version_id
      WHERE s.revision_id = ? AND s.fingerprint = ?`).get(revisionId, fingerprint);
  }

  function nedoRuntimeSource(projectId, sceneVersion) {
    const run = db.prepare(`${nedoRuns} AND v.id = ?`).get(projectId, sceneVersion);
    if (!run) throw new StudioError('This deformation run is unavailable in the project.', 404);
    if (!run.sources_pinned) throw new StudioError('Pin the Blender scene and deformation kit to this project before reusing its animation.', 409);
    const runtime = JSON.parse(run.receipt).runtime;
    if (runtime?.status !== 'ready' || runtime.file !== 'deformation.glb' || !/^[a-f0-9]{64}$/u.test(runtime.sha256)) {
      throw new StudioError('This deformation kit has no verified animated glTF.', 409);
    }
    const existing = run.runtime_version ? version(run.runtime_asset, run.runtime_version) : null;
    if (existing && existing.sha256 !== runtime.sha256) throw new StudioError('The saved animation differs from the kit receipt.', 409);
    return { run, runtime, existing, kit: version(run.kit_asset, run.kit_version) };
  }

  function nedoLiveSource(projectId, sceneVersion) {
    const run = db.prepare(`${nedoRuns} AND v.id = ?`).get(projectId, sceneVersion);
    if (!run) throw new StudioError('This deformation run is unavailable in the project.', 404);
    const generation = JSON.parse(run.receipt).generation;
    const files = liveFittingInputs(generation);
    if (!run.sources_pinned || !files) {
      throw new StudioError('Pin a Studio-generated fit with attached cloth and a browser-sized body proxy before creating a live fitting.', 409);
    }
    return { run, generation, files, kit: version(run.kit_asset, run.kit_version) };
  }

  function savedRender(renderId, media) {
    const version = db.prepare(`
      SELECT v.id, v.asset_id, v.sha256 FROM library_render s
      JOIN library_version v ON v.id = s.version_id WHERE s.render_id = ?
    `).get(renderId);
    if (!version) return null;
    if (version.sha256 !== media.sha256) throw new StudioError('The Library version differs from this render.', 409);
    return { assetId: version.asset_id, versionId: version.id };
  }

  function savedHandoff(taskId) {
    return db.prepare(`SELECT v.id AS versionId, v.asset_id AS assetId FROM library_handoff h
      JOIN library_version v ON v.id = h.version_id WHERE h.task_id = ?`).get(taskId);
  }

  function handoffDocuments(projectId) {
    return db.prepare(`SELECT DISTINCT a.id, a.title FROM library_asset a
      JOIN library_version v ON v.asset_id = a.id JOIN library_handoff h ON h.version_id = v.id
      JOIN mission_task t ON t.id = h.task_id JOIN mission m ON m.id = t.mission_id
      WHERE m.project_id = ? ORDER BY a.title, a.id`).all(projectId);
  }

  function reference(projectId, versionId) {
    const value = db.prepare(`${referenceVersions} AND v.id = ?`).get(projectId, versionId);
    if (!value) throw new StudioError('Pin a Markdown or text reference to this project first.', 404);
    return value;
  }
  return {
    rehearsals: rehearsalLibrary(db, write, saveVersion, pinVersion),
    street:streetLibrary(db,write,saveVersion,pinVersion),
    moves: cameraLibrary(db,write,project,saveVersion,pinVersion),
    playable:playableDetails(db,write,project,saveVersion,pinVersion,version),
    reframes:cameraTakes(db,write,project,saveVersion,pinVersion,version),
    pinReviewedMovie(p,info,file,check){
      return write(()=>{
        project(p);
        check();
        const prior=db.prepare(`SELECT a.id AS assetId,v.id AS versionId FROM project_library_version pin
          JOIN library_version v ON v.id=pin.version_id JOIN library_asset a ON a.id=v.asset_id
          WHERE pin.project_id=? AND v.sha256=? AND v.filename=? AND v.credit=? AND v.tool=? AND
            v.label=? AND v.rights=? AND a.title=? LIMIT 1`)
          .get(p,file.sha256,file.filename,info.credit,info.tool,info.label,info.rights,info.title);
        if(prior)return prior;
        const entry=saveVersion(null,info,file);
        pinVersion(p,entry.versionId);
        return entry;
      });
    },
    edits: recordingEdits(db,write,project,saveVersion,pinVersion),
    voiceExcerpts:voiceExcerpts(db,write,saveVersion,pinVersion),
    stills: movieStills(db,write,saveVersion,pinVersion),
    levelSets: levelScenery(db,write,saveVersion,pinVersion),
    sheets: frameSheets(db,write,project,saveVersion,pinVersion),
    pinForScenes(projectId,{render,version:media,snapshot}){
      if(!db.isTransaction)throw new Error('Save the selected scenes and their game together.');
      if(snapshot){
        if(!render||snapshot.id!==media.id||snapshot.kind!=='video'||savedRender(render,media))
          throw new StudioError('Another edit pinned this render. Reopen the game and try again.',409);
        const saved=saveVersion(null,{title:'Scene · '+render.slice(0,8),label:'Finished scene',
          tool:'GameBrain · Content Studio',rights:'Check source footage, performance and soundtrack rights before release.'},snapshot);
        db.prepare('INSERT INTO library_render VALUES (?, ?)').run(render,saved.versionId);
      }else{
        const original=version(media.asset_id,media.id);
        if(original.sha256!==media.sha256||(render&&savedRender(render,media)?.versionId!==media.id))
          throw new StudioError('Review the original scene in the Library.',409);
      }
      pinVersion(projectId,media.id);
    },
    savePlaytestTrailer(projectId, plan, file) {
      if (!db.isTransaction) throw new Error('Save the trailer and its cut list together.');
      if (file.kind !== 'video' || file.preview !== 'video/mp4') throw new StudioError('Check the rendered video.', 409);
      const pin = saveVersion(null, { title: plan.title + ' · Trailer', label: plan.format + ' · ' + plan.cards.hook,
        tool: 'GameBrain · Playtest trailer', rights: 'Private edit. Check claims, credits, footage, voice and music rights before release.' }, file);
      pinVersion(projectId, pin.versionId);
      return pin;
    },
    saveMethod(projectId,title,file){
      if(!db.isTransaction)throw new Error('Keep the guide and its two trials together.');
      if(file.kind!=='document'||file.filename!=='studio-method.txt')throw new StudioError('Check the guide.',409);
      const saved=saveVersion(null,{title,label:'Method · Two trials',tool:'GameBrain · Revision rounds',
        rights:'Private Studio use. Check the content and model settings before assigning this guide.'},file);
      pinVersion(projectId,saved.versionId);
      return saved;
    },
    saveMotionFilm(projectId,title,version,part,file){
      if(!db.isTransaction)throw new Error('Save the launch film and its receipt together.');
      if(file.kind!=='video'||file.preview!=='video/mp4')throw new StudioError('Check the launch render.',409);
      const pin=saveVersion(null,{title:title+' · '+part,label:'Launch clip · v'+version,
        tool:'GameBrain · Launch clip',rights:'Private motion design. Confirm claims, artwork and license terms before release.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    moon:moonLibrary(db,write,saveVersion,pinVersion),
    places:placeBook(db,write,project,saveVersion,pinVersion),
    photos:photoLibrary(db,write,project,saveVersion,pinVersion),
    keepCapture(projectId,info,file){
      if(file.kind!=='model'||!/^capture[.](?:splat|ply|spz)$/u.test(file.filename))throw new StudioError('Choose a Gaussian capture.');
      return write(()=>{
        project(projectId);
        const known=db.prepare(`SELECT v.* FROM project_library_version p JOIN library_version v ON v.id=p.version_id
          JOIN library_asset a ON a.id=v.asset_id WHERE p.project_id=? AND v.sha256=? AND v.filename=? AND
          v.credit=? AND v.rights=? AND a.title=? LIMIT 1`).get(projectId,file.sha256,file.filename,info.credit,info.rights,info.title);
        if(known)return {assetId:known.asset_id,versionId:known.id};
        const pin=saveVersion(null,{...info,label:'Original capture',tool:'GameBrain · Splat camera'},file);
        pinVersion(projectId,pin.versionId);
        return pin;
      });
    },
    saveTitleMovie(projectId,title,label,file){
      if(!db.isTransaction)throw new Error('Save the movie with its title picture.');
      const pin=saveVersion(null,{title,label,tool:'GameBrain · Title Studio',credit:'Silent title movie',
        rights:'Review the title artwork, type and source rights before distribution.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveOpeningTitle(projectId,n,title,file){
      if(!db.isTransaction||file.kind!=='image'||file.preview!=='image/png'||file.filename!=='title-card.png'||file.size>4194304)
        throw new StudioError('Check the title picture.',409);
      const item=saveVersion(null,{title,label:'Opening '+n+' · 1280 × 720',tool:'GameBrain · Title studio',
        credit:'Private title artwork',rights:'Check image, type and design permissions before distribution.'},file);
      pinVersion(projectId,item.versionId);
      return item;
    },
    keepDeviceFrame(projectId,{title,label},file){
      const tool='GameBrain · Device capture';
      if(file.kind!=='image'||file.preview!=='image/png'||file.filename!=='studio-frame.png'||file.size>4194304)
        throw new StudioError('Check the preview picture.',409);
      return write(()=>{
        project(projectId);
        const known=db.prepare(`${pinnedAssets} AND v.tool=? AND v.filename=? AND v.sha256=?
          AND v.label=? AND a.title=? LIMIT 1`).get(projectId,tool,file.filename,file.sha256,label,title);
        if(known)return {assetId:known.asset_id,versionId:known.version_id};
        const pin=saveVersion(null,{title,label,tool,credit:'Private preview from your device',
          rights:'Check permission for the depicted people, designs, places and source material before sharing.'},file);
        pinVersion(projectId,pin.versionId);
        return pin;
      });
    },
    keepScanView(projectId,take,source,frame,file){
      const panorama=file.filename==='scan-panorama.jpg';
      if(file.kind!=='image'||file.preview!=='image/jpeg'||(!panorama&&file.filename!=='scan-still.jpg')||
        file.size>4194304||projectId!==take.p||!Number.isSafeInteger(frame)||frame<0||frame>=take.report.frames)
        throw new StudioError('Check the scan background.',409);
      return write(()=>{
        project(projectId);
        const title=take.plan.name+' · '+(panorama?'Panorama':'Still');
        const label='Splat camera · v'+take.version+' · Frame '+frame;
        const tool='GameBrain · Scan background';
        const credit=source?(source.credit||'Check the capture credit'):'The Orrery · GameBrain';
        const rights=source?(source.rights||'Check permission for this capture.'):'Original GameBrain practice scene.';
        const known=db.prepare(`${pinnedAssets} AND v.tool=? AND v.filename=? AND v.sha256=? AND v.label=?
          AND a.title=? AND v.credit=? AND v.rights=? LIMIT 1`)
          .get(projectId,tool,file.filename,file.sha256,label,title,credit,rights);
        if(known)return {assetId:known.asset_id,versionId:known.version_id};
        const pin=saveVersion(null,{title,label,tool,credit,rights},file);
        pinVersion(projectId,pin.versionId);
        return pin;
      });
    },
    saveSplatFilm(projectId,take,source,file){
      if(!db.isTransaction)throw new Error('Keep the recording with the checked mix.');
      const pin=saveVersion(null,{title:take.plan.name+' · Camera film',label:'Splat camera · v'+take.version,
        tool:'GameBrain · Splat camera',credit:source?.credit||'See the camera pass for credits',
        rights:'Private recording. Check the source terms in Splat camera before sharing. Local synthesized mix.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveScoutMovie(projectId,take,credits,file){
      if(!db.isTransaction)throw new Error('Keep the film with its location.');
      const where='Location scout · v'+take.version;
      const authors=credits.map(c=>c.credit).filter(Boolean).join(' · ');
      const pin=saveVersion(null,{title:take.plan.name+' · Camera study',label:where,
        tool:'GameBrain · Local location render',credit:authors&&authors.length<=200?authors:'Full source credits in '+where,
        rights:'Private study only. Check all source terms and credit requirements in '+where+' before sharing. Original GameBrain score.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveLocationMovie(projectId,layout,route,sound,file){
      if(!db.isTransaction)throw new Error('Keep the film and its exact route together.');
      const title='Location v'+layout+' · Route '+route+' · '+(sound==='silent'?'Silent':'Footsteps');
      const pin=saveVersion(null,{title,label:'Connect floors',tool:'GameBrain · Local camera render',
        credit:'GameBrain · Direct a route',rights:'Private study. Check the set and location before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveRoomMovie(projectId,layout,version,style,file){
      if(!db.isTransaction)throw new Error('Keep the movie and layout together.');
      const pin=saveVersion(null,{title:'Walkthrough · layout '+layout+' · film '+version,label:'Layout and walk',
        tool:'GameBrain · Local camera render',
        credit:style.credit?'See both picture and sound credits in Layout and walk.':'GameBrain · Layout and walk',
        rights:'Private study. Check the location and source terms before sharing.'+(style.sound==='silent'?'':' Original GameBrain sound.')},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveBlockMovie(projectId,layout,version,score,file){
      if(!db.isTransaction)throw new Error('Keep the shot and its private take together.');
      const pin=saveVersion(null,{title:'Block orbit · layout '+layout+' · take '+version,label:'Block workshop',
        tool:'GameBrain · Local block render',credit:'GameBrain · Block workshop',
        rights:'Private rehearsal. Check the layout before sharing.'+(score?' Original GameBrain score.':'')},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveStreetMovie(projectId,title,version,file){
      if(!db.isTransaction)throw new Error('Keep the movie with its street.');
      const pin=saveVersion(null,{title:title+' · Street film',label:'Street set · v'+version,
        tool:'GameBrain · Local street render',credit:'GameBrain · Street set',
        rights:'Original street scenery, camera moves and score.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    savePlaythroughMovie(projectId,movie,file){
      if(!db.isTransaction)throw new Error('Keep the film with the exact playthrough.');
      const label=`Playthrough v${movie.version} · ${movie.plan.frames} frames · 24 fps`;
      const pin=saveVersion(null,{title:movie.settings.title,label,tool:'GameBrain · Systems lab',
        credit:'GameBrain · Playthrough film',rights:'Private playback. Check text and presentation rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveLandscapeMovie(projectId,record,file){
      if(!db.isTransaction)throw new Error('Keep the movie with its saved landscape.');
      const label=`Landscape v${record.version} · ${record.data.shots.length} shots · ${record.frames} frames · ${record.fps} fps`;
      const pin=saveVersion(null,{title:record.title,label,tool:'GameBrain · Landscape',
        credit:'Landscape · In-world camera',rights:'Private landscape movie. Review before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveStageMovie(projectId,record,file){
      if(!db.isTransaction)throw new Error('Keep the movie with the saved scene.');
      const label=`Scene ${record.number} · ${record.shots.length} shots · ${record.frames} frames · 24 fps`;
      const pin=saveVersion(null,{title:record.plan.title??record.cast[0].data.name,label,tool:'GameBrain · Film stage',
        credit:'Film stage · Character animation',rights:record.plan.cues?
          'Private scene. Review recording, music, voice, character and costume rights before sharing.':record.plan.sound?
          'Private scene. Check permission for voices, characters and costumes before sharing.':
          'Private scene. Review both character and costume rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveHighlight(projectId,record,file){
      if(!db.isTransaction)throw new Error('Keep the highlight with the original replay.');
      const label=`Run ${record.no} · Clip ${record.number} · ${record.frames} frames · ${record.fps} fps`;
      const pin=saveVersion(null,{title:'Highlight · '+record.config.creature,label,tool:'GameBrain · Encounter Studio',
        credit:'Encounter Studio · Playtest',rights:'Private playtest. Check the performance and footage before release.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveActorMovie(projectId,record,file){
      if(!db.isTransaction)throw new Error('Keep the movie with the saved shot.');
      const label=`Take v${record.version} · Shot ${record.number} · ${record.frames} frames · 24 fps`;
      const pin=saveVersion(null,{title:record.figure.name,label,tool:'GameBrain · Performance Studio',
        credit:'Performance Studio · Character animation',rights:'Private performance. Check character and costume rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveDesignPictures(name,file) {
      if(!db.isTransaction)throw new Error('Keep the pictures with the design sheet.');
      return saveVersion(null,{title:'Design sources · '+name,label:'Pictures and ink · layout in Design sheets',
        tool:'GameBrain · Design sheets',rights:'Private study. Verify image rights before sharing.'},file);
    },
    saveMotionPictures(name,count,file) {
      if(!db.isTransaction)throw new Error('Keep the pictures with the shot.');
      return saveVersion(null,{title:'Motion drawings · '+name,label:`${count} source pictures · placement and timing in Motion`,
        tool:'GameBrain · Motion',rights:'Private prepared pictures. Verify rights before sharing.'},file);
    },
    saveLightPictures(projectId,name,count,file) {
      if(!db.isTransaction)throw new Error('Keep the pictures with the take.');
      return saveVersion(null,{title:'Light table sources · '+name,label:`${count} source pictures · timing in Light table`,
        tool:'GameBrain · Light table',rights:'Private prepared pictures. Verify image rights before sharing.'},file);
    },
    saveLightMovie(projectId,record,file) {
      if(!db.isTransaction)throw new Error('Keep the movie with the take.');
      const saved=saveVersion(null,{title:record.name,label:`Take v${record.edition} · ${record.frames} frames · ${record.fps} fps`,
        tool:'GameBrain · Light table',rights:'Private animation. Verify image rights before sharing.'},file);
      pinVersion(projectId,saved.versionId);
      return saved;
    },
    saveCelMovie(projectId,record,file){
      if(!db.isTransaction)throw new Error('Keep the movie with its drawing version.');
      const label=`Action v${record.version} · ${record.frames} frames · ${record.fps} fps`;
      const pin=saveVersion(null,{title:record.name,label,tool:'GameBrain · Cel Studio',
        credit:'Cel Studio · Hand-drawn action',rights:'Private animation. Check drawing and reference rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    savePlanesMovie(projectId,record,file){
      if(!db.isTransaction)throw new Error('Keep the movie with its saved shot.');
      const label=`Take ${record.version} · ${record.frames} frames · ${record.fps} fps`;
      const pin=saveVersion(null,{title:record.name,label,tool:'GameBrain · Multiplane Studio',
        credit:'Multiplane Studio · Camera move',rights:'Private animation. Check drawing and reference rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveChapterCamera(projectId,{title,version,range,plan},file){
      if(!db.isTransaction)throw new Error('Keep the shot with its camera receipt.');
      const label='Take '+version+' · F'+range.start+'–'+(range.end-1)+' · Silent';
      const pin=saveVersion(null,{title,label,tool:'GameBrain · Game camera',
        credit:'Story lab · Film route '+(plan.branch==='left'?'A':'B'),
        rights:'Private scene. Check the set and picture rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return {...pin,title,label};
    },
    saveChapterMedia(projectId,name,file,{frames,audio}){
      return write(()=>{
        project(projectId);
        const video=file.kind==='video'&&file.preview==='video/mp4'&&file.filename==='camera.mp4';
        const image=file.kind==='image'&&file.preview==='image/png'&&file.filename==='camera.png';
        if((!video&&!image)||!Number.isSafeInteger(frames)||frames<1||frames>4320||typeof audio!=='boolean'||
          (image&&(frames!==1||audio)))throw new StudioError('Check the prepared shot.',409);
        const tool='GameBrain · Chapter import';
        const prior=db.prepare(`${pinnedAssets} AND v.tool=? AND v.sha256=? AND v.preview=? LIMIT 1`)
          .get(projectId,tool,file.sha256,file.preview);
        if(prior)return {assetId:prior.asset_id,versionId:prior.version_id,title:prior.title,label:prior.label,reused:true};
        const n=db.prepare('SELECT count(*) AS n FROM library_version WHERE tool=?').get(tool).n+1;
        const label=video?'Take '+n+' · '+frames+' frames':'Still '+n;
        const title=name||(video?'Camera':'Picture');
        const pin=saveVersion(null,{title,label,tool,
          rights:'Private working copy. Check permission for the pictures and any recorded sound before sharing.'},file);
        pinVersion(projectId,pin.versionId);
        return {...pin,title,label,reused:false};
      });
    },
    saveChapterReel(projectId,title,file,sound=false,effects=false,quality='720p'){
      if(!db.isTransaction)throw new Error('Record the private reel with its storyboard.');
      const pin=saveVersion(null,{title:title+' · Rehearsal',label:'Storyboard · v1 · '+quality,tool:'GameBrain · Local film render',
        rights:(effects?'Private rehearsal with pinned sound.':sound?'Private rehearsal with clip sound.':'Private silent rehearsal.')+
          ' Check text, image, footage and sound rights before sharing.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
    saveStoryFilm(projectId,title,version,file){
      if(!db.isTransaction)throw new Error('Record the film and its approval together.');
      if(file.kind!=='video'||file.preview!=='video/mp4')throw new StudioError('Check the private scene render.',409);
      const pin=saveVersion(null,{title:title+' · Film',label:'Story lab · Take '+version,tool:'GameBrain · Local film render',
        rights:'Private scene. Confirm text, artwork and music rights before release.'},file);
      pinVersion(projectId,pin.versionId);
      return pin;
    },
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
        versions: db.prepare(`SELECT v.*, t.id AS task_id, m.id AS mission_id, m.project_id,
          CASE WHEN h.task_id IS NOT NULL THEN 'handoff' ELSE j.provider END AS source_kind,
          json_extract(j.input, '$.blenderModel.source.asset_id') AS blender_source_asset,
          json_extract(j.input, '$.blenderModel.source.version_id') AS blender_source_version,
          json_extract(j.input, '$.blenderModel.source.title') AS blender_source_title,
          json_extract(j.input, '$.blenderModel.source.label') AS blender_source_label,
          json_extract(j.input, '$.blenderModel.motion.source.asset_id') AS blender_motion_asset,
          json_extract(j.input, '$.blenderModel.motion.source.version_id') AS blender_motion_version,
          json_extract(j.input, '$.blenderModel.motion.source.title') AS blender_motion_title,
          json_extract(j.input, '$.blenderModel.motion.source.rights') AS blender_motion_rights,
          take.project_id AS rehearsal_project, take.camera_message, take.score_mission,
          take.scene_version, take.mix_version, scene.asset_id AS scene_asset, mix.asset_id AS mix_asset,
          gameplay.revision_id AS gameplay_revision_id, gameplay_source.project_id AS gameplay_project_id,
          gameplay_source.label AS gameplay_revision_label, gameplay.duration AS gameplay_duration,
          art_source.project_id AS art_project_id,
          flow_metadata.asset_id AS flow_metadata_asset, flow_metadata.id AS flow_metadata_version,
          earth_source.asset_id AS earth_source_asset, earth_source.id AS earth_source_version,
          motion_source.asset_id AS motion_source_asset, motion_source.id AS motion_source_version,
          nedo_kit.asset_id AS nedo_kit_asset, nedo_kit.id AS nedo_kit_version
          FROM library_version v
          LEFT JOIN library_rehearsal take ON take.scene_version = v.id OR take.mix_version = v.id
          LEFT JOIN library_version scene ON scene.id = take.scene_version
          LEFT JOIN library_version mix ON mix.id = take.mix_version
          LEFT JOIN library_handoff h ON h.version_id = v.id
          LEFT JOIN library_render r ON r.version_id = v.id LEFT JOIN local_job j ON j.id = r.render_id
          LEFT JOIN mission_task t ON t.id = COALESCE(h.task_id, j.task_id) LEFT JOIN mission m ON m.id = t.mission_id
          LEFT JOIN library_flow f ON f.media_version = v.id LEFT JOIN library_version flow_metadata ON flow_metadata.id = f.metadata_version
          LEFT JOIN library_earth_camera earth ON earth.scene_version = v.id
          LEFT JOIN library_version earth_source ON earth_source.id = earth.source_version
          LEFT JOIN library_soma_motion motion ON motion.scene_version = v.id
          LEFT JOIN library_version motion_source ON motion_source.id = motion.source_version
          LEFT JOIN library_nedo_runtime nedo_runtime ON nedo_runtime.runtime_version = v.id
          LEFT JOIN library_nedo nedo_run ON nedo_run.scene_version = nedo_runtime.scene_version
          LEFT JOIN library_version nedo_kit ON nedo_kit.id = nedo_run.kit_version
          LEFT JOIN library_gameplay gameplay ON gameplay.version_id = v.id
          LEFT JOIN revision gameplay_source ON gameplay_source.id = gameplay.revision_id
          LEFT JOIN art_replacement replacement ON replacement.version_id = v.id
          LEFT JOIN art_decision art_source ON art_source.id = replacement.decision_id
          WHERE v.asset_id = ? ORDER BY v.rowid DESC`).all(id),
        projects: db.prepare(`
          SELECT p.id, p.title, r.version_id FROM project_library_version r
          JOIN library_version v ON v.id = r.version_id JOIN project p ON p.id = r.project_id WHERE v.asset_id = ?
          ORDER BY r.created_at DESC
        `).all(id)
      };
    },
    version,
    cameraSequences(projectId, revisionId) {
      revision(projectId, revisionId);
      return db.prepare(`SELECT s.*, v.asset_id, v.label FROM library_camera_sequence s
        JOIN library_version v ON v.id = s.version_id JOIN project_library_version p ON p.version_id = v.id
        WHERE p.project_id = ? AND s.revision_id = ? ORDER BY v.rowid DESC LIMIT 20`).all(projectId, revisionId);
    },
    cameraSequencePreview(projectId, versionId) {
      const scene = db.prepare(`SELECT s.*, v.asset_id FROM library_camera_sequence s
        JOIN library_version v ON v.id = s.version_id JOIN project_library_version p ON p.version_id = v.id
        JOIN revision r ON r.id = s.revision_id AND r.project_id = p.project_id
        WHERE p.project_id = ? AND s.version_id = ?`).get(projectId, versionId);
      if (!scene) throw new StudioError('Pin the sequence to this project before previewing it.', 409);
      return scene;
    },
    cameraSequenceVersion,
    saveCharacterVersions(projectId, plan, { model, scene, blenderVersion }) {
      // The design and both version pins must commit in the same transaction.
      if (!db.isTransaction) throw new Error('Save this pair with the character design.');
      project(projectId);
      const title = plan.actor.name + ' · v' + plan.actor.version;
      const info = { label: plan.name, credit: 'GameBrain',
        rights: 'Original studio character study. Check your design rights before sharing.' };
      const glb = saveVersion(null, { ...info, title: title + ' · Character model', tool: 'GameBrain · Character studio' }, model);
      const source = scene && saveVersion(null, { ...info, title: title + ' · Screen test',
        tool: 'GameBrain · Blender ' + blenderVersion }, scene);
      pinVersion(projectId, glb.versionId);
      if (source) pinVersion(projectId, source.versionId);
      return { versionId: glb.versionId, sceneId: source?.versionId };
    },
    pinCharacterVersions(projectId, model, scene) {
      if (!db.isTransaction) throw new Error('Restore these pins with the character design.');
      pinVersion(projectId, model);
      if (scene) pinVersion(projectId, scene);
    },
    saveCameraLesson(projectId, version, snapshot, createMission) {
      return write(() => {
        project(projectId);
        const saved = saveVersion(null, { title: 'Last Train · Station', label: 'Practice scene · 72 frames',
          tool: 'GameBrain · Blender ' + version, credit: 'GameBrain', rights: 'Original GameBrain practice scene.' }, snapshot);
        pinVersion(projectId, saved.versionId);
        return { ...saved, missionId: createMission(saved.versionId) };
      });
    },
    pinCameraSequence(projectId, revisionId, { fingerprint, version, frame, cuts, frames, credit, rights }, snapshot) {
      return write(() => {
        const { label } = revision(projectId, revisionId);
        const previous = cameraSequenceVersion(projectId, revisionId, fingerprint);
        if (!previous && !snapshot) throw new StudioError('Reopen the sequence before pinning it.', 409);
        const saved = previous ? { assetId: previous.asset_id, versionId: previous.id } : saveVersion(null, { title: label.slice(0, 92) + ' · Camera sequence',
          label: `${frames} frames · ${frame} · ${fingerprint.slice(0, 8)}`, credit, rights,
          tool: `GameBrain · Blender ${version}` }, snapshot);
        if (!previous) db.prepare('INSERT INTO library_camera_sequence VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(revisionId, fingerprint, saved.versionId, frame, cuts[1], cuts[2], frames);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    gameplayFootage(projectId, revisionId) {
      revision(projectId, revisionId);
      return db.prepare(`SELECT a.id AS asset_id, a.title, v.id AS version_id, g.duration FROM library_gameplay g
        JOIN library_version v ON v.id = g.version_id JOIN library_asset a ON a.id = v.asset_id
        WHERE g.revision_id = ? ORDER BY v.created_at DESC, v.rowid DESC LIMIT 30`).all(revisionId);
    },
    saveRecording(projectId, { title, duration }, snapshot, select) {
      return write(() => {
        project(projectId);
        const tool = 'GameBrain voice recorder';
        const previous = db.prepare(`${pinnedAssets} AND v.tool = ? AND v.sha256 = ? AND a.title = ?`)
          .get(projectId, tool, snapshot.sha256, title);
        const saved = previous ? { assetId: previous.asset_id, versionId: previous.version_id } :
          saveVersion(null, { title, label: `Voice take · ${duration.toFixed(2)} s`, tool }, snapshot);
        pinVersion(projectId, saved.versionId);
        select?.(saved.versionId);
        return saved;
      });
    },
    saveGameplayFootage(projectId, revisionId, snapshot, { inputSha256, durationSeconds, exactCopy = false }) {
      return write(() => {
        const savedRevision = revision(projectId, revisionId);
        const previous = db.prepare(`SELECT v.asset_id AS assetId, v.id AS versionId, v.sha256
          FROM library_gameplay g JOIN library_version v ON v.id = g.version_id
          WHERE g.revision_id = ? AND g.input_sha256 = ?`).get(revisionId, inputSha256);
        if (previous) {
          if (exactCopy && previous.sha256 !== snapshot.sha256) throw new StudioError('The saved clip differs from this playtest.', 409);
          pinVersion(projectId, previous.versionId);
          return { assetId: previous.assetId, versionId: previous.versionId };
        }
        const saved = saveVersion(null, { title: 'Gameplay · ' + savedRevision.label, label: exactCopy ? 'Playtest recording' : 'Studio footage',
          tool: 'GameBrain gameplay footage · FFmpeg' }, snapshot);
        db.prepare('INSERT INTO library_gameplay VALUES (?, ?, ?, ?)').run(revisionId, inputSha256, saved.versionId, durationSeconds);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    skySources(projectId) {
      return db.prepare(`${pinnedAssets} AND lower(v.filename) LIKE '%.hdr' ORDER BY a.title, v.rowid DESC`).all(projectId);
    },
    skySource(projectId, versionId) {
      return db.prepare(`${pinnedAssets} AND lower(v.filename) LIKE '%.hdr' AND v.id = ?`).get(projectId, versionId ?? '');
    },
    videoSources(projectId) {
      return db.prepare(`${pinnedAssets} AND v.preview IN ('video/mp4', 'video/webm') ORDER BY a.title, v.rowid DESC`).all(projectId);
    },
    videoSource(projectId, versionId, { optional = false } = {}) {
      const asset = db.prepare(`${pinnedAssets} AND v.preview IN ('video/mp4', 'video/webm') AND v.id = ?`).get(projectId, versionId ?? '');
      if (!asset && !optional) throw new StudioError('Choose a video version pinned to this project.', 409);
      return asset;
    },
    browserAssets(projectId) {
      return db.prepare(`${pinnedAssets} ORDER BY a.title, p.rowid DESC`).all(projectId).filter(asset => asset.size && isBrowserAsset(asset.filename));
    },
    browserAsset(projectId, versionId) {
      const asset = db.prepare(`${pinnedAssets} AND v.id = ?`).get(projectId, versionId);
      if (!asset || !isBrowserAsset(asset.filename) || !asset.size) {
        throw new StudioError('Pin a supported browser asset version to this project first.', 409);
      }
      return asset;
    },
    save(assetId, input, snapshot) {
      return write(() => saveVersion(assetId, input, snapshot));
    },
    materialMaps(projectId, { focus = null, companions = false } = {}) {
      // The recent shelf is bounded. A build must consider every matching
      // version, including older pins that could make a choice ambiguous.
      const filter = companions
        ? 'AND v.source = (SELECT source FROM library_version WHERE id = ?)'
        : 'ORDER BY (v.id = ?) DESC, p.created_at DESC, p.rowid DESC LIMIT 48';
      return db.prepare(`SELECT v.*, a.title FROM project_library_version p
        JOIN library_version v ON v.id = p.version_id JOIN library_asset a ON a.id = v.asset_id
        WHERE p.project_id = ? AND v.tool = 'Poly Haven' AND v.preview = 'image/png'
        ${filter}`).all(projectId, focus);
    },
    findMaterialMap(asset, map) {
      return db.prepare(`SELECT * FROM library_version WHERE source = ? AND filename = ? AND sha256 = ?
        AND credit = ? AND rights = ? AND tool = 'Poly Haven' AND preview = 'image/png' LIMIT 1`)
        .get(asset.source, map.filename, map.sha256, asset.credit, 'CC0 1.0 · https://polyhaven.com/license');
    },
    saveMaterialMaps(projectId, { asset, files }, snapshots, verified) {
      return write(() => {
        project(projectId);
        return snapshots.map((snapshot, i) => {
          const map = files[i];
          const existing = this.findMaterialMap(asset, snapshot);
          if (existing && !verified.has(existing.id)) {
            throw new StudioError('This map was imported in another window. Reopen the material.', 409);
          }
          const saved = existing ? { assetId: existing.asset_id, versionId: existing.id }
            : saveVersion(null, { title: `${asset.name} · ${map.title}`.slice(0, 120),
              label: `${map.title} · 1K · ${map.space}`, source: asset.source, credit: asset.credit,
              tool: 'Poly Haven', rights: 'CC0 1.0 · https://polyhaven.com/license' }, snapshot);
          pinVersion(projectId, saved.versionId);
          return saved;
        });
      });
    },
    soundEditCatalog(projectId){
      return db.prepare(`${pinnedAssets} AND v.preview='audio/wav' AND v.tool=? ORDER BY p.rowid DESC`)
        .all(projectId,'GameBrain · Sound edit');
    },
    soundEditSource(projectId,versionId){
      const asset=db.prepare(`${pinnedAssets} AND v.id=? AND v.preview='audio/wav' AND v.tool=?`)
        .get(projectId,versionId,'GameBrain · Sound edit');
      if(!asset)throw new StudioError('Pin this sound edit to the same project as the movie.',409);
      return asset;
    },
    saveSoundMovie(projectId,{movie,mix,frames,fps},snapshot){
      return write(()=>{
        project(projectId);
        const tool='GameBrain · Sound movie',label=`${frames} frames · ${fps} fps · Stereo`;
        const title=mix.title+' · Movie';
        const rights=`Private print. Check rights and credit before sharing. Picture version ${movie.version_id}. Sound version ${mix.version_id}.`;
        const prior=db.prepare(`${pinnedAssets} AND v.tool=? AND v.sha256=? AND v.preview='video/mp4'
          AND a.title=? AND v.label=? AND v.rights=? LIMIT 1`).get(projectId,tool,snapshot.sha256,title,label,rights);
        if(prior)return {assetId:prior.asset_id,versionId:prior.version_id};
        const saved=saveVersion(null,{title,label,tool,rights},snapshot);
        pinVersion(projectId,saved.versionId);
        return saved;
      });
    },
    saveSoundEdit(projectId,{title,duration},snapshot){
      return write(()=>{
        project(projectId);
        const tool='GameBrain · Sound edit';
        const prior=db.prepare(`${pinnedAssets} AND v.tool=? AND v.sha256=? AND v.preview='audio/wav'
          AND a.title=? LIMIT 1`).get(projectId,tool,snapshot.sha256,title);
        if(prior)return {assetId:prior.asset_id,versionId:prior.version_id};
        const label=`Stereo mix · 48 kHz · ${duration.toFixed(3)} s`;
        const saved=saveVersion(null,{title,label,tool,
          rights:'Private sound edit. Verify permission and credit for recordings, voices and music before sharing.'},snapshot);
        pinVersion(projectId,saved.versionId);
        return saved;
      });
    },
    keepPerformance(projectId,{title,frames,fps,style,sample,release},snapshot){
      return write(()=>{
        project(projectId);
        const tool=performanceTools[bloodshotReleases.indexOf(release)];
        if(!tool)throw new StudioError('Check the Bloodshot renderer version.',409);
        const label=style+' · '+frames+' poses at '+fps+' fps';
        const credit=sample?'GameBrain · Practice wave':'Local movement study';
        const previous=db.prepare(`${pinnedAssets} AND v.tool=? AND v.sha256=? AND v.filename='performance.glb'
          AND v.label=? AND a.title=? AND v.credit=? LIMIT 1`).get(projectId,tool,snapshot.sha256,label,title,credit);
        if(previous)return {assetId:previous.asset_id,versionId:previous.version_id};
        const saved=saveVersion(null,{title,label,tool,credit},snapshot);
        pinVersion(projectId,saved.versionId);
        return saved;
      });
    },
    keepGesture(projectId,take,source,frames,snapshot){
      return write(()=>{
        project(projectId);
        const tool='GameBrain · Gesture transfer';
        const title=take.name+(snapshot.filename==='gesture-player.glb'?' · Playable gesture':' · Gesture');
        const label=(take.id==='practice'?'':'v'+take.version+' · ')+frames+'f · 24 fps';
        const credit='Motion from '+source.title+' · '+(source.credit==='GameBrain · Practice wave'?'Practice wave':'Local study');
        const previous=db.prepare(`${pinnedAssets} AND v.tool=? AND v.filename=?
          AND v.sha256=? AND v.label=? AND a.title=? AND v.credit=? LIMIT 1`).get(projectId,tool,snapshot.filename,snapshot.sha256,label,title,credit);
        if(previous)return {assetId:previous.asset_id,versionId:previous.version_id};
        const saved=saveVersion(null,{title,label,tool,credit,
          rights:'Review consent for the performance and the character design before distributing.'},snapshot);
        pinVersion(projectId,saved.versionId);
        return saved;
      });
    },
    gestureModel(projectId,id){
      const item=db.prepare(`${pinnedAssets} AND v.tool='GameBrain · Gesture transfer'
        AND v.filename IN ('gesture.glb','gesture-player.glb') AND v.id=?`).get(projectId,id);
      if(!item)throw new StudioError('Open a game gesture pinned to this project.',409);
      return item;
    },
    performances(projectId){
      return db.prepare(`${pinnedAssets} AND v.tool IN (${performanceTools.map(()=>'?')}) AND v.filename='performance.glb'
        ORDER BY p.created_at DESC,p.rowid DESC LIMIT 40`).all(projectId,...performanceTools);
    },
    performanceModel(projectId,id){
      const item=db.prepare(`${pinnedAssets} AND v.tool IN (${performanceTools.map(()=>'?')})
        AND v.filename='performance.glb' AND v.id=?`).get(projectId,...performanceTools,id);
      if(!item)throw new StudioError('Open a performance pinned to this project.',409);
      return item;
    },
    saveScore(projectId, {title,label}, snapshot) {
      return write(()=>{
        project(projectId);
        const tool='GameBrain · Score Composer';
        const pinned=db.prepare(`${pinnedAssets} AND v.tool=? AND v.sha256=? AND v.preview='audio/wav'
          AND v.label=? AND a.title=? LIMIT 1`).get(projectId,tool,snapshot.sha256,label,title);
        if(pinned) return {assetId:pinned.asset_id,versionId:pinned.version_id};
        const saved=saveVersion(null,{title,label,tool,credit:'GameBrain · synthesized sketch'},snapshot);
        pinVersion(projectId,saved.versionId);
        return saved;
      });
    },
    saveIcon(projectId, { title, label }, snapshot) {
      return write(() => {
        project(projectId);
        const tool = 'GameBrain · Icon Artist';
        const existing = db.prepare(`${pinnedAssets} AND v.tool = ? AND v.sha256 = ? AND v.filename = ?
          AND v.preview = 'image/png' AND v.label = ? AND a.title = ? LIMIT 1`)
          .get(projectId, tool, snapshot.sha256, snapshot.filename, label, title);
        if (existing) return { assetId: existing.asset_id, versionId: existing.version_id };
        const saved = saveVersion(null, { title, label, tool, credit: 'GameBrain icon workshop' }, snapshot);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    saveArtReplacement(projectId, sourceId, fields, snapshot) {
      return write(() => {
        const source = artDirection.revisionRequest(projectId, sourceId, fields.decisionId);
        const label = required(fields.label, 'Version label', 80);
        const [credit, rights, tool, url] = provenance(fields);
        const duplicate = db.prepare(`SELECT v.id FROM library_version v JOIN art_replacement r ON r.version_id = v.id
          WHERE r.decision_id = ? AND v.asset_id = ? AND v.label = ? AND v.sha256 = ? AND v.filename = ?
            AND v.credit = ? AND v.rights = ? AND v.tool = ? AND v.source = ?`)
          .get(source.decision_id, source.asset_id, label, snapshot.sha256, snapshot.filename, credit, rights, tool, url);
        if (duplicate) return { assetId: source.asset_id, versionId: duplicate.id };
        const saved = saveVersion(source.asset_id, { ...fields, label }, snapshot);
        db.prepare('INSERT INTO art_replacement VALUES (?, ?)').run(saved.versionId, source.decision_id);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    flowImports(projectId) {
      return db.prepare(`${flowSources} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    saveFlowImport(projectId, input, media, metadata) {
      return write(() => {
        project(projectId);
        const title = required(input.title, 'Asset title', 120);
        const fields = { title, credit: input.credit, rights: input.rights, tool: 'Google Flow' };
        const fingerprint = createHash('sha256').update(JSON.stringify([
          title, ...provenance(fields), media.filename, media.sha256, metadata?.sha256 ?? null
        ])).digest('hex');
        const previous = db.prepare(`${flowSources} AND f.fingerprint = ?`).get(projectId, fingerprint);
        if (previous) {
          pinVersion(projectId, previous.id);
          if (previous.metadata_version) pinVersion(projectId, previous.metadata_version);
          return { assetId: previous.asset_id, versionId: previous.id };
        }
        const saved = saveVersion(null, { ...fields, label: 'Flow media' }, media);
        const paired = metadata ? saveVersion(null, { title: title.slice(0, 105) + ' metadata', label: 'Flow metadata', tool: fields.tool }, metadata) : null;
        pinVersion(projectId, saved.versionId);
        if (paired) pinVersion(projectId, paired.versionId);
        db.prepare('INSERT INTO library_flow VALUES (?, ?, ?, ?)').run(projectId, fingerprint, saved.versionId, paired?.versionId ?? null);
        return saved;
      });
    },
    earthCameras(projectId) {
      return db.prepare(`${earthCameras} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedEarthCameras(projectId) {
      return db.prepare(`${pinnedEarthCameras} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedEarthCamera(projectId, id) {
      const scene = db.prepare(`${pinnedEarthCameras} AND v.id = ?`).get(projectId, id);
      if (!scene) throw new StudioError('Pin the selected Earth Studio camera and its original tracking JSON to this project.', 409);
      return { scene, source: version(scene.source_asset, scene.source_version) };
    },
    saveEarthCamera(projectId, input, scene, source, receipt) {
      return write(() => {
        project(projectId);
        const fields = { ...input, tool: `Google Earth Studio · Blender ${receipt.version}` };
        const fingerprint = createHash('sha256').update(JSON.stringify([
          input.title, ...provenance(fields), source.filename, source.sha256
        ])).digest('hex');
        const previous = db.prepare(`${earthCameras} AND c.fingerprint = ?`).get(projectId, fingerprint);
        if (previous) {
          pinVersion(projectId, previous.id);
          pinVersion(projectId, previous.source_version);
          return { assetId: previous.asset_id, versionId: previous.id };
        }
        const saved = saveVersion(null, { ...fields, label: 'Blender camera' }, scene);
        const tracking = saveVersion(null, { ...input, title: input.title + ' tracking', label: 'Earth Studio tracking JSON',
          tool: 'Google Earth Studio' }, source);
        pinVersion(projectId, saved.versionId);
        pinVersion(projectId, tracking.versionId);
        db.prepare('INSERT INTO library_earth_camera VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(projectId, fingerprint, saved.versionId, tracking.versionId, receipt.frames, receipt.rate, receipt.points);
        return saved;
      });
    },
    terrains(projectId) {
      return db.prepare(`${terrains} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize)
        .map(row => ({ ...row, receipt: JSON.parse(row.receipt) }));
    },
    pinnedTerrains(projectId) {
      return db.prepare(`${pinnedTerrains} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedTerrain(projectId, id) {
      const row = db.prepare(`${pinnedTerrains} AND v.id = ?`).get(projectId, id);
      if (!row) throw new StudioError('Pin the terrain scene and its kit to this project before using this terrain.', 409);
      return { ...row, receipt: JSON.parse(row.receipt) };
    },
    saveTerrainRegion(projectId, tiles) {
      return write(() => {
        project(projectId);
        const camera = tiles[0].receipt.camera;
        if (camera) {
          const origin = db.prepare(`${pinnedEarthCameras} AND v.id = ?`).get(projectId, camera.sceneVersion);
          if (!origin || origin.sha256 !== camera.sceneSha256 || origin.source_version !== camera.sourceVersion ||
              version(origin.source_asset, origin.source_version).sha256 !== camera.sourceSha256) {
            throw new StudioError('The exact Earth Studio camera and tracking JSON must still be pinned to save the terrain.', 409);
          }
        }
        return tiles.map(({ input, scene, kit, receipt }) => {
          const fields = { title: input.title, credit: input.credit, rights: input.rights, source: input.sourceUrl,
            tool: `${input.generator ? 'GameBrain terrain generator' : 'Rasterio'} · Blender ${receipt.blender}` };
          const data = JSON.stringify(receipt);
          const fingerprint = createHash('sha256').update(data).digest('hex');
          const previous = db.prepare(`${terrains} AND t.fingerprint = ?`).get(projectId, fingerprint);
          if (previous) {
            pinVersion(projectId, previous.id);
            pinVersion(projectId, previous.kit_version);
            return { assetId: previous.asset_id, versionId: previous.id };
          }
          const saved = saveVersion(null, { ...fields, label: 'Editable terrain', ...(camera && {
            credit: terrainSceneNotes(fields.credit, camera.credit, 200),
            rights: terrainSceneNotes(fields.rights, camera.rights, 400)
          }) }, scene);
          const packaged = saveVersion(null, { ...fields, title: input.title + ' terrain kit', label: 'Terrain kit' }, kit);
          pinVersion(projectId, saved.versionId);
          pinVersion(projectId, packaged.versionId);
          db.prepare('INSERT INTO library_terrain VALUES (?, ?, ?, ?, ?)').run(projectId, fingerprint, saved.versionId, packaged.versionId, data);
          return saved;
        });
      });
    },
    cities(projectId) {
      return db.prepare(`${cities} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize)
        .map(row => ({ ...row, receipt: JSON.parse(row.receipt) }));
    },
    pinnedCities(projectId) {
      return db.prepare(`${pinnedCities} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedCity(projectId, id) {
      const row = db.prepare(`${pinnedCities} AND v.id = ?`).get(projectId, id);
      if (!row) throw new StudioError('Pin the city scene, city kit, and every source terrain scene and kit to this project.', 409);
      return { ...row, receipt: JSON.parse(row.receipt) };
    },
    saveCity(projectId, input, scene, kit, receipt) {
      return write(() => {
        project(projectId);
        const pinnedTile = db.prepare(`${pinnedTerrains} AND v.id = ?`);
        for (const reference of [receipt.terrain, ...(receipt.companions ?? [])]) {
          const source = pinnedTile.get(projectId, reference.sceneVersion);
          if (!source || source.sha256 !== reference.sceneSha256 || source.kit_version !== reference.kitVersion ||
              source.asset_id !== reference.sceneAsset || source.kit_asset !== reference.kitAsset) {
            throw new StudioError('Every source terrain scene and kit must still be pinned when the city is saved.', 409);
          }
        }
        const fields = { title: input.title, source: input.sourceUrl, tool: `Shapely · Blender ${receipt.blender}` };
        const data = JSON.stringify(receipt);
        const fingerprint = createHash('sha256').update(data).digest('hex');
        const previous = db.prepare(`${cities} AND c.fingerprint = ?`).get(projectId, fingerprint);
        if (previous) {
          pinVersion(projectId, previous.id);
          pinVersion(projectId, previous.kit_version);
          return { assetId: previous.asset_id, versionId: previous.id };
        }
        const componentNotes = includesCamera => ({ credit: cityComponentNotes(receipt, 'credit', includesCamera, 200),
          rights: cityComponentNotes(receipt, 'rights', includesCamera, 400) });
        const saved = saveVersion(null, { ...fields, ...componentNotes(true), label: 'Editable city district' }, scene);
        const packaged = saveVersion(null, { ...fields, ...componentNotes(false), title: input.title + ' city kit', label: 'City kit' }, kit);
        pinVersion(projectId, saved.versionId);
        pinVersion(projectId, packaged.versionId);
        db.prepare('INSERT INTO library_city VALUES (?, ?, ?, ?, ?, ?)').run(projectId, fingerprint, saved.versionId,
          packaged.versionId, receipt.terrain.sceneVersion, data);
        return saved;
      });
    },
    nedoRuns(projectId) {
      return db.prepare(`${nedoRuns} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize)
        .map(row => ({ ...row, receipt: JSON.parse(row.receipt) }));
    },
    nedoRuntimeSource,
    nedoLiveSource,
    pinNedoRuntime(projectId, sceneVersion, { kit, runtime }, snapshot) {
      return write(() => {
        const current = nedoRuntimeSource(projectId, sceneVersion);
        if (current.kit.id !== kit.id || current.kit.sha256 !== kit.sha256 || current.runtime.sha256 !== runtime.sha256) {
          throw new StudioError('The deformation kit changed while the animation was being imported.', 409);
        }
        if (current.existing) {
          pinVersion(projectId, current.existing.id);
          return { assetId: current.existing.asset_id, versionId: current.existing.id };
        }
        if (snapshot?.filename !== current.runtime.file || snapshot.sha256 !== runtime.sha256) {
          throw new StudioError('The animated glTF does not match the deformation kit receipt.', 409);
        }
        const { title, credit, rights, source, tool } = current.run;
        const saved = saveVersion(null, { title: title + ' animation', label: 'Animated glTF', credit, rights, source, tool }, snapshot);
        pinVersion(projectId, saved.versionId);
        db.prepare('INSERT INTO library_nedo_runtime VALUES (?, ?)').run(sceneVersion, saved.versionId);
        return saved;
      });
    },
    saveNedo(projectId, input, scene, kit, receipt) {
      return write(() => {
        project(projectId);
        const data = JSON.stringify(receipt);
        const fingerprint = createHash('sha256').update(JSON.stringify([input.title, input.credit, input.rights, receipt])).digest('hex');
        const previous = db.prepare(`${nedoRuns} AND n.fingerprint = ?`).get(projectId, fingerprint);
        if (previous) {
          pinVersion(projectId, previous.id);
          pinVersion(projectId, previous.kit_version);
          return { assetId: previous.asset_id, versionId: previous.id };
        }
        const fields = { ...input, source: 'https://github.com/zhojyu/nedo', tool: `NeDO · Blender ${receipt.blender}` };
        const saved = saveVersion(null, { ...fields, label: 'Editable deformation scene' }, scene);
        const packaged = saveVersion(null, { ...fields, title: input.title + ' cache', label: 'Alembic deformation kit' }, kit);
        pinVersion(projectId, saved.versionId);
        pinVersion(projectId, packaged.versionId);
        db.prepare('INSERT INTO library_nedo VALUES (?, ?, ?, ?, ?)').run(projectId, fingerprint, saved.versionId, packaged.versionId, data);
        return saved;
      });
    },
    environments(projectId) {
      return db.prepare(`${environments} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize)
        .map(environmentRow);
    },
    environment(projectId, versionId) {
      const row = db.prepare(`${environments} AND v.id = ?`).get(projectId, versionId);
      if (!row) throw new StudioError('Environment timeline not found for this project.', 404);
      return environmentRow(row);
    },
    pinnedEnvironment(projectId, versionId) {
      const row = db.prepare(`${environments} AND v.id = ?`).get(projectId, versionId);
      if (!row) throw new StudioError('Environment timeline not found for this project.', 404);
      const pinned = db.prepare(`${pinnedAssets} AND v.id = ?`);
      const profile = pinned.get(projectId, row.id);
      const kit = pinned.get(projectId, row.kit_version);
      if (!profile || !kit) throw new StudioError('Pin the environment timeline and its kit to this project first.', 409);
      return { timeline: environmentRow(row), profile: { ...profile, id: profile.version_id }, kit: { ...kit, id: kit.version_id } };
    },
    saveEnvironment(projectId, input, profile, kit, receipt) {
      return write(() => {
        project(projectId);
        if (profile.sha256 !== receipt.profileSha256) throw new StudioError('The saved environment profile does not match the kit.', 409);
        if (input.profile.garment) {
          const reference = input.profile.garment;
          const savedFit = nedoLiveSource(projectId, reference.sceneVersion);
          if (savedFit.kit.id !== reference.kitVersion || savedFit.kit.sha256 !== reference.kitSha256) {
            throw new StudioError('The exact fitting must still be pinned when the environment is saved.', 409);
          }
        }
        const geography = receipt.geography;
        if (geography) {
          const { terrain } = geography;
          const pinnedTile = db.prepare(`${pinnedTerrains} AND v.id = ?`);
          for (const reference of [terrain, ...(geography.landscape?.neighbors ?? [])]) {
            const source = pinnedTile.get(projectId, reference.sceneVersion);
            if (!source || source.kit_version !== reference.kitVersion || version(source.kit_asset, source.kit_version).sha256 !== reference.kitSha256) {
              throw new StudioError('Every source terrain scene and kit must still be pinned when the environment is saved.', 409);
            }
          }
          if (geography.city) {
            const city = geography.city;
            const row = db.prepare(`${pinnedCities} AND v.id = ?`).get(projectId, city.sceneVersion);
            if (!row || row.terrain_version !== terrain.sceneVersion || row.kit_version !== city.kitVersion ||
                version(row.kit_asset, row.kit_version).sha256 !== city.kitSha256) {
              throw new StudioError('The exact city and source terrain must still be pinned when the environment is saved.', 409);
            }
          }
        }
        const fingerprint = createHash('sha256').update(JSON.stringify([input.title, receipt])).digest('hex');
        const previous = db.prepare(`${environments} AND e.fingerprint = ?`).get(projectId, fingerprint);
        if (previous) {
          pinVersion(projectId, previous.id);
          pinVersion(projectId, previous.kit_version);
          return { assetId: previous.asset_id, versionId: previous.id };
        }
        const saved = saveVersion(null, { title: input.title, tool: 'GameBrain', label: 'Environment timeline' }, profile);
        const notes = geography?.city ? { source: { credit: receipt.footprintCredit, rights: receipt.footprintRights },
          terrain: { source: { credit: receipt.elevationCredit, rights: receipt.elevationRights } } } : null;
        const provenanceNotes = (field, max, fallback) => geography?.landscape ? landscapeComponentNotes(geography, field, max)
          : notes ? cityComponentNotes(notes, field, false, max) : fallback;
        const packaged = saveVersion(null, { title: input.title + ' Godot kit', tool: 'GameBrain', label: 'Playable environment project',
          credit: provenanceNotes('credit', 200, receipt.elevationCredit),
          rights: provenanceNotes('rights', 400, receipt.elevationRights) }, kit);
        pinVersion(projectId, saved.versionId);
        pinVersion(projectId, packaged.versionId);
        db.prepare('INSERT INTO library_environment VALUES (?, ?, ?, ?, ?, ?)').run(projectId, fingerprint, saved.versionId,
          packaged.versionId, JSON.stringify(input.profile), geography ? JSON.stringify(geography) : null);
        return saved;
      });
    },
    geniePlaythroughs(projectId) {
      return db.prepare(`${geniePlaythroughs} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    saveGeniePlaythrough(projectId, input, snapshot) {
      return write(() => {
        project(projectId);
        const fields = { ...input, title: required(input.title, 'Playthrough title', 120),
          label: 'Project Genie playthrough', tool: 'Google Project Genie' };
        const fingerprint = createHash('sha256').update(JSON.stringify([
          fields.title, ...provenance(fields), snapshot.filename, snapshot.sha256
        ])).digest('hex');
        const previous = db.prepare(`${geniePlaythroughs} AND g.fingerprint = ?`).get(projectId, fingerprint);
        const saved = previous ? { assetId: previous.asset_id, versionId: previous.id } : saveVersion(null, fields, snapshot);
        if (!previous) db.prepare('INSERT INTO library_genie_playthrough VALUES (?, ?, ?)').run(projectId, fingerprint, saved.versionId);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    somaMotions(projectId) {
      return db.prepare(`${somaMotions} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedSomaMotions(projectId) {
      return db.prepare(`${pinnedSomaMotions} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedSomaMotion(projectId, id) {
      const motion = db.prepare(`${pinnedSomaMotions} AND v.id = ?`).get(projectId, id ?? '');
      if (!motion) throw new StudioError('Choose an imported SOMA motion version pinned to this project.', 409);
      return { version_id: motion.id, asset_id: motion.asset_id, title: motion.title, label: motion.label,
        filename: motion.filename, size: motion.size, sha256: motion.sha256, credit: motion.credit, rights: motion.rights,
        provider: motion.motion_tool, frames: motion.frames, frameTime: motion.frame_time };
    },
    pinnedSomaBvhs(projectId) {
      return db.prepare(`${pinnedSomaBvhs} ORDER BY v.rowid DESC LIMIT ?`).all(projectId, pageSize);
    },
    pinnedSomaBvh(projectId, id) {
      const source = db.prepare(`${pinnedSomaBvhs} AND m.scene_version = ?`).get(projectId, id ?? '');
      if (!source) throw new StudioError('Choose a full SOMA motion and its BVH source pinned to this project.', 409);
      return source;
    },
    saveSomaMotion(projectId, input, scene, source, receipt, generationId) {
      return write(() => {
        project(projectId);
        const provider = somaTools[choice(input.tool, somaTools, 'motion source')];
        const fields = { ...input, tool: `${provider} · Blender ${receipt.version}` };
        const fingerprint = createHash('sha256').update(JSON.stringify([
          input.title, ...provenance(fields), source.filename, source.sha256, ...(generationId ? [generationId] : [])
        ])).digest('hex');
        const previous = db.prepare(`${somaMotions} AND m.fingerprint = ?`).get(projectId, fingerprint);
        if (previous) {
          pinVersion(projectId, previous.id);
          pinVersion(projectId, previous.source_version);
          return { assetId: previous.asset_id, versionId: previous.id };
        }
        const saved = saveVersion(null, { ...fields, label: 'Blender motion' }, scene);
        const clip = saveVersion(null, { ...input, title: input.title + ' source', label: 'SOMA BVH', tool: provider }, source);
        pinVersion(projectId, saved.versionId);
        pinVersion(projectId, clip.versionId);
        db.prepare('INSERT INTO library_soma_motion VALUES (?, ?, ?, ?, ?, ?, ?)').run(projectId, fingerprint, saved.versionId,
          clip.versionId, receipt.frames, receipt.joints, receipt.seconds);
        if (generationId) db.prepare('INSERT INTO library_render VALUES (?, ?)').run(generationId, saved.versionId);
        return saved;
      });
    },
    savedRender,
    savedHandoff,
    handoffDocuments,
    saveHandoff(projectId, handoff, fields, snapshot) {
      return write(() => {
        project(projectId);
        const previous = savedHandoff(handoff.id);
        if (previous) {
          pinVersion(projectId, previous.versionId);
          return previous;
        }
        const assetId = fields.assetId || null;
        if (assetId && !handoffDocuments(projectId).some(document => document.id === assetId)) {
          throw new StudioError('Choose a handoff document created in this project.', 404);
        }
        const saved = saveVersion(assetId, { title: fields.title, label: fields.label,
          credit: handoff.specialist, tool: 'GameBrain local specialist' }, snapshot);
        db.prepare('INSERT INTO library_handoff VALUES (?, ?)').run(handoff.id, saved.versionId);
        pinVersion(projectId, saved.versionId);
        return saved;
      });
    },
    references(projectId) {
      return db.prepare(`${referenceVersions} ORDER BY p.created_at DESC, p.rowid DESC`).all(projectId);
    },
    reference,
    referenceIdentity(projectId, versionId) {
      const version = reference(projectId, versionId);
      return { projectId, id: version.id, assetId: version.asset_id, title: version.title, label: version.label, sha256: version.sha256 };
    },
    saveRender(projectId, renderId, media, provenance, snapshot, usePinned = saved => saved) {
      return write(() => {
        project(projectId);
        const previous = savedRender(renderId, media);
        if (previous) {
          const restored = pinVersion(projectId, previous.versionId);
          return usePinned(previous, restored);
        }
        const saved = saveVersion(null, provenance, snapshot);
        db.prepare('INSERT INTO library_render VALUES (?, ?)').run(renderId, saved.versionId);
        pinVersion(projectId, saved.versionId);
        return usePinned(saved);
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
        SELECT a.id, a.title, a.kind, v.id AS version_id, v.label, v.filename, v.size, v.tool FROM project_library_version p
        JOIN library_version v ON v.id = p.version_id JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ?
        ORDER BY p.created_at DESC, p.rowid DESC
      `).all(projectId);
    }
  };
}
