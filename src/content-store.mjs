import {pictureDuration,screenedMoment,samePicture,cueShots} from './review-copy/moment.mjs';
import {assemblyStore} from './assembly/store.mjs';
import {readShots,fps as landscapeFps} from './landscape/shots.mjs';
import {clipSources,copyClipSource,linkStoryboardClip,screeningPlacements} from './assembly/clip-source.mjs';
import {joinStore,trimLinks} from './joins/store.mjs';
import {screenplaySequence,cutScript} from './screenplay/sequence.mjs';
import {stageTime} from './figure/stage.mjs';
import {speechWindow,frameMarks} from './figure/stage-voice.mjs';
import {filmedDialogue} from './figure/stage-subtitles.mjs';
import { randomUUID } from 'node:crypto';
import { maxBlenderFrames } from './blender-runner.mjs';
import { filmQualities } from './blender-film.mjs';
import { playtestTrack } from './playtest-trailers/store.mjs';
import { captionText, captionTextLimit, parseCaptions, verifyCaptions } from './captions.mjs';
import { captionRows } from './edits/timeline.mjs';
import { cutKey, keptPanels, reviewKey } from './frames/store.mjs';
import { creativeGuides } from './creative-guide.mjs';
import { screeningChoice } from './comparison-coaching.mjs';
import { releaseExperiment } from './release-experiment.mjs';
import { checkFilmTime, cueStudy, filmFinding, filmPreview, timelineKey } from './film-feedback.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const cutFormats = { landscape: 'Landscape 16:9', portrait: 'Portrait 9:16' };
export const blenderFormats = { ...cutFormats, square: 'Square 1:1' };
export const audioCueKinds = { music: 'Music', effect: 'Sound effect' };
export const maxAudioCues = 8;
const maxClips = 32;
const maxDuration = 20 * 60 * 1000;
const maxSourceBytes = 512 * 1024 * 1024;

export const contentSchema = `
  CREATE TABLE content_cut (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    title TEXT NOT NULL,
    format TEXT NOT NULL CHECK(format IN ('landscape', 'portrait')),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE content_clip (
    id TEXT PRIMARY KEY,
    cut_id TEXT NOT NULL REFERENCES content_cut(id),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    position INTEGER NOT NULL,
    start_ms INTEGER NOT NULL CHECK(start_ms >= 0),
    end_ms INTEGER NOT NULL CHECK(end_ms > start_ms),
    UNIQUE(cut_id, position)
  ) STRICT;
  PRAGMA user_version = 13;
`;

export const narrationSchema = `
  CREATE TABLE content_narration (
    cut_id TEXT PRIMARY KEY REFERENCES content_cut(id),
    version_id TEXT NOT NULL REFERENCES library_version(id)
  ) STRICT;
  PRAGMA user_version = 19;
`;

export const captionDeliverySchema = `
  CREATE TABLE content_caption (
    cut_id TEXT PRIMARY KEY REFERENCES content_cut(id),
    track TEXT NOT NULL CHECK(json_valid(track))
  ) STRICT;
  CREATE TABLE revision_caption (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    track TEXT NOT NULL CHECK(json_valid(track))
  ) STRICT;
  ALTER TABLE revision_preview ADD COLUMN hosted INTEGER NOT NULL DEFAULT 0 CHECK(hosted IN (0, 1));
  PRAGMA user_version = 21;
`;

export const audioCueSchema = `
  CREATE TABLE content_audio_cue (
    id TEXT PRIMARY KEY,
    cut_id TEXT NOT NULL REFERENCES content_cut(id),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    kind TEXT NOT NULL CHECK(kind IN ('music', 'effect')),
    at_ms INTEGER NOT NULL CHECK(at_ms >= 0),
    start_ms INTEGER NOT NULL CHECK(start_ms >= 0),
    end_ms INTEGER NOT NULL CHECK(end_ms - start_ms >= 100),
    level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 100),
    fade_in_ms INTEGER NOT NULL CHECK(fade_in_ms >= 0),
    fade_out_ms INTEGER NOT NULL CHECK(fade_out_ms >= 0),
    CHECK(fade_in_ms + fade_out_ms <= end_ms - start_ms)
  ) STRICT;
  CREATE INDEX content_audio_timeline ON content_audio_cue(cut_id, at_ms);
  PRAGMA user_version = 29;
`;

const now = () => new Date().toISOString();

function milliseconds(value) {
  const seconds = typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,4}(?:\.\d{1,3})?$/u.test(seconds) || Number(seconds) > 3600) throw new StudioError('Enter times in seconds, up to 3600.');
  return Math.round(Number(seconds) * 1000);
}

export function clipTimes(input) {
  const start = milliseconds(input.start);
  const end = milliseconds(input.end);
  if (end - start < 100) throw new StudioError('Choose an end time at least 0.1 seconds after the start.');
  return [start, end];
}

const completedTask = `FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'`;
const finishedInProject = `WHERE m.project_id = ? AND j.action = 'render' AND j.status = 'completed'`;
const completedRecording = `
  SELECT j.id, j.created_at, j.result, m.id AS mission_id, p.revision_id ${completedTask}
  LEFT JOIN revision_preview p ON p.id = json_extract(j.result, '$.preview.id')
  ${finishedInProject} AND j.provider IN ('ffmpeg', 'blender') AND json_extract(j.result, '$.preview') IS NOT NULL
`;
// Trial mixes are private comparisons. Never suggest one as the latest
// finished cut or accept it as source footage for another production.
const mainMix = `j.result -> '$.cueTrial' IS NULL`;
const completedRender = `${completedRecording} AND ${mainMix}`;
// A Director or Editor preview belongs to the reserved timeline once the
// creator actually opens it. Reuse those bytes for transcription and review.
const renderedCut = `COALESCE(json_extract(j.input, '$.cutId'),
  (SELECT c.id FROM content_cut c WHERE c.project_id = m.project_id AND c.id = json_extract(j.input, '$.editRender.editId')))`;
const completedVoice = `
  SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  ${finishedInProject} AND j.provider = 'voice' AND json_extract(j.result, '$.audio') IS NOT NULL
`;
const completedSound = `
  SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  ${finishedInProject} AND j.provider = 'earshot' AND json_extract(j.result, '$.audio.type') = 'audio/wav'
`;
const completedMusic = `
  SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  ${finishedInProject} AND j.provider = 'lyria' AND json_extract(j.result, '$.audio') IS NOT NULL
`;
const completedHiggsfield = `
  SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  ${finishedInProject} AND j.provider = 'higgsfield' AND json_extract(j.result, '$.preview') IS NOT NULL
`;
const completedGenie = `SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  ${finishedInProject} AND j.provider = 'genie' AND json_extract(j.result, '$.preview') IS NOT NULL`;
const completedBlenderModel = `SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  WHERE m.project_id = ? AND j.action = 'build' AND j.provider = 'blender-model' AND j.status = 'completed'
    AND json_extract(j.result, '$.snapshot') IS NOT NULL`;
const completedSomaMotion = `SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  WHERE m.project_id = ? AND j.action = 'build' AND j.provider = ? AND j.status = 'completed'
    AND json_extract(j.result, '$.blend') IS NOT NULL AND json_extract(j.result, '$.bvh') IS NOT NULL`;
const completedNedo = `SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  WHERE m.project_id = ? AND j.action = 'build' AND j.provider = 'nedo' AND j.status = 'completed'
    AND json_extract(j.result, '$.blend') IS NOT NULL AND json_extract(j.result, '$.cache') IS NOT NULL`;
const completedTripo = `SELECT j.id, j.created_at, j.result, m.id AS mission_id ${completedTask}
  WHERE m.project_id = ? AND j.action = 'build' AND j.provider = 'tripo' AND j.status = 'completed'
    AND json_extract(j.result, '$.snapshot') IS NOT NULL`;
const completedImage = `SELECT j.id, j.created_at, j.result, j.provider, m.id AS mission_id ${completedTask}
  WHERE m.project_id = ? AND j.action = 'build' AND j.provider IN ('sorceress', 'google-image') AND j.status = 'completed'
    AND json_extract(j.result, '$.snapshot') IS NOT NULL`;

function renderRecord({ result, ...row }) {
  return { ...row, ...JSON.parse(result) };
}

function frameNumber(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,3}$/u.test(value)) throw new StudioError('Enter frame numbers from 1 to 9999.');
  return Number(value);
}

function optionalName(value, label) {
  if (typeof value !== 'string' || !value.trim()) return '';
  if (value.length > 128 || /[\r\n\0]/u.test(value)) throw new StudioError(`${label} can be up to 128 characters on one line.`);
  return value;
}

function retargetMotion(projectId, input, library) {
  const armature = optionalName(input.targetArmature, 'Target armature');
  const sourceRoot = optionalName(input.sourceRoot, 'Source travel bone');
  const targetRoot = optionalName(input.targetRoot, 'Target root bone');
  const map = typeof input.boneMap === 'string' ? input.boneMap.trim() : '';
  const scaleText = typeof input.travelScale === 'string' ? input.travelScale.trim() : '';
  if (!input.motionVersionId) {
    if (armature || sourceRoot || targetRoot || map || scaleText) throw new StudioError('Choose a pinned SOMA motion clip for retargeting.');
    return undefined;
  }
  const source = library.pinnedSomaMotion(projectId, input.motionVersionId);
  const entries = required(map, 'Bone map', 16_000).split(/\r?\n/u).map(line => {
    const names = line.split('=').map(name => name.trim());
    if (names.length !== 2 || !names.every(name => name && name.length <= 63 && !/[\u0000-\u001f\u007f]/u.test(name))) {
      throw new StudioError('Enter each bone mapping as SourceBone = TargetBone, one pair per line.');
    }
    return names;
  });
  if (entries.length > 160 || source.frames * entries.length > 160_000) {
    throw new StudioError('Retarget up to 160 mapped bones and 160,000 mapped bone frames in one export.');
  }
  if (new Set(entries.map(([name]) => name)).size !== entries.length || new Set(entries.map(([, name]) => name)).size !== entries.length) {
    throw new StudioError('Map each source and target bone at most once.');
  }
  const travelScale = scaleText ? Number(scaleText) : 1;
  if ((scaleText && !/^\d(?:\.\d{1,3})?$/u.test(scaleText)) || travelScale < 0 || travelScale > 4) {
    throw new StudioError('Enter a root travel scale from 0 to 4. Use 0 for in-place motion.');
  }
  if (travelScale && (!sourceRoot || !targetRoot)) throw new StudioError('Choose source and target root bones, or use a travel scale of 0.');
  if (!travelScale && (sourceRoot || targetRoot)) throw new StudioError('Clear the travel bones for an in-place export.');
  if (source.frames < 2) throw new StudioError('Choose a motion clip with at least two frames.');
  return { source, armature: required(armature, 'Target armature', 128), mapping: entries,
    ...(travelScale ? { travel: { sourceRoot, targetRoot, scale: travelScale } } : {}) };
}

export function createContentStore(db, write, project, storyboards, library, canvas, screenplays, roomMovies) {
  const blenderVersions = `
    SELECT v.id AS version_id, v.filename, v.size, v.sha256, v.asset_id, v.label, a.title, v.credit, v.rights, v.source
    FROM project_library_version p JOIN library_version v ON v.id = p.version_id
    JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ? AND lower(v.filename) LIKE '%.blend'
  `;
  function voiceTiming(projectId, selection) {
    const {take,start,count} = library.voiceExcerpts.window(projectId,selection);
    const row = db.prepare(`${completedVoice} AND j.id IN (SELECT render_id FROM library_render WHERE version_id = ?)
      AND j.result ->> '$.voice.provider' = 'kokoro' AND j.result ->> '$.audio.sha256' = ?`)
      .get(projectId, take.version_id, take.sha256);
    if (!row) return;
    const { articulation } = JSON.parse(row.result);
    if (articulation !== undefined && (typeof articulation !== 'string' || !/^[.pfuosaen]{1,288}$/u.test(articulation))) {
      throw new StudioError('Reopen the selected voice take and check its timing.', 409);
    }
    const window=speechWindow(articulation,start,count);
    return window && {...window,count};
  }
  function blenderSource(projectId, versionId) {
    const source = db.prepare(`${blenderVersions} AND v.id = ?`).get(projectId, versionId ?? '');
    if (!source) throw new StudioError('Pin the .blend file version to this project before using it.', 409);
    return source;
  }
  function cut(projectId, id) {
    const row = db.prepare('SELECT * FROM content_cut WHERE project_id = ? AND id = ?').get(projectId, id);
    if (!row) throw new StudioError('Cut not found in this project.', 404);
    return row;
  }

  // Start a revision from the exact movie that prompted the note. The
  // creator may have changed or re-rendered its editable timeline since.
  function sourceFrameRate(projectId, id) {
    // A saved trim, reordered cut or returned project records its own edit clock.
    const returned=db.prepare("SELECT settings ->> '$.rate' AS rate FROM cut_trim WHERE cut=?").get(id);
    if(returned&&[24,30].includes(returned.rate))return returned.rate;
    const origin = db.prepare(`SELECT w.revision_id FROM film_feedback_edit f
      JOIN workbench_finding w ON w.id = f.finding_id WHERE f.cut_id = ?
      UNION ALL SELECT n.revision_id FROM screening_copy s JOIN canvas_note n ON n.brief_id = s.brief_id
      WHERE s.cut_id = ? AND n.source = 'preview'`).get(id, id);
    if (origin) {
      const { render } = filmPreview(db, projectId, origin.revision_id);
      const saved = render && db.prepare("SELECT result ->> '$.frameRate' AS rate FROM local_job WHERE id = ?").get(render.id);
      return saved?.rate === 24 ? 24 : 30;
    }
    // Fresh cuts can inherit a rate from pinned Studio renders. Leave
    // mixed or unmeasured sources at the standard preview setting.
    const rates = db.prepare(`SELECT DISTINCT COALESCE(j.result ->> '$.frameRate', j.result ->> '$.blender.fps',
        j.result ->> '$.shotPreview.rate', p.receipt ->> '$.fps', s.settings ->> '$.plan.fps', m.report ->> '$.fps', g.report ->> '$.fps', a.report ->> '$.fps', h.report ->> '$.fps', fs.report ->> '$.fps', lm.report ->> '$.fps', tm.report ->> '$.fps', mp.report ->> '$.fps',
        cr.report ->> '$.fps', sr.report ->> '$.fps', rm.report ->> '$.fps') AS rate
      FROM content_clip c LEFT JOIN library_render r ON r.version_id = c.version_id
      LEFT JOIN recording_print p ON p.version_id = c.version_id
      LEFT JOIN frame_output o ON o.version_id = c.version_id
      LEFT JOIN frame_sheet s ON s.id = o.sheet_id
      LEFT JOIN room_movie rm ON rm.pin = c.version_id
      LEFT JOIN cel_movie m ON m.version_id = c.version_id
      LEFT JOIN plane_movie mp ON mp.version_id = c.version_id
      LEFT JOIN system_movie g ON g.version_id = c.version_id
      LEFT JOIN figure_shot a ON a.version_id = c.version_id
      LEFT JOIN performance_scene fs ON fs.version_id = c.version_id
      LEFT JOIN chapter_reel cr ON cr.version_id = c.version_id
      LEFT JOIN short_reel sr ON sr.version_id = c.version_id
      LEFT JOIN title_movie tm ON tm.version_id = c.version_id
      LEFT JOIN landscape_movie lm ON lm.version_id = c.version_id
      LEFT JOIN encounter_clip h ON h.version_id = c.version_id
      LEFT JOIN local_job j ON j.id = r.render_id AND j.status = 'completed'
      WHERE c.cut_id = ?`).all(id);
    if (rates.length === 1 && [24, 30].includes(rates[0].rate)) return rates[0].rate;
  }

  function create(projectId, input, id = randomUUID()) {
    project(projectId);
    db.prepare('INSERT INTO content_cut VALUES (?, ?, ?, ?, ?)').run(id, projectId,
      required(input.title, 'Cut title', 100), choice(input.format, cutFormats, 'cut format'), now());
    return id;
  }

  const footage = `SELECT v.id, v.sha256, v.size FROM project_library_version p JOIN library_version v ON v.id = p.version_id
    WHERE p.project_id = ? AND v.id = ? AND v.preview IN ('video/mp4', 'video/webm')`;

  // The screening and the actual save check the same exact board version.
  function storyboardDraft(projectId, boardId, version) {
    const storyboard = storyboards.get(projectId, boardId, version);
    const existing = db.prepare('SELECT cut_id FROM storyboard_cut WHERE storyboard_id = ? AND version = ?').get(boardId, version);
    if (existing) return {cutId:existing.cut_id};
    const shots = storyboard.shots.map(shot => shot.video);
    if (!shots.length || shots.some(shot => !shot)) throw new StudioError('Choose pinned footage for every shot before creating a rough cut.', 409);
    if (shots.reduce((sum, shot) => sum + shot.end - shot.start, 0) > maxDuration) {
      throw new StudioError('Keep a local cut to 20 minutes or less.');
    }
    const bytes = new Map();
    for (const shot of shots) {
      const pinned = db.prepare(footage).get(projectId, shot.id);
      if (pinned?.sha256 !== shot.sha256) throw new StudioError('Pin each exact footage version to this project before creating the rough cut.', 409);
      bytes.set(shot.id, pinned.size);
    }
    if ([...bytes.values()].reduce((sum, size) => sum + size, 0) > maxSourceBytes) {
      throw new StudioError('The selected source versions exceed 512 MiB.');
    }
    return { storyboard, shots };
  }

  function releasedTimeline(projectId, original) {
    const job = original.render && db.prepare("SELECT input FROM local_job WHERE id = ? AND provider = 'ffmpeg'")
      .get(original.render.id);
    if (!job) return;
    const recipe = JSON.parse(job.input);
    // Render-only effects and generated narration cannot be reconstructed
    // with ordinary timeline tracks. Keep the original available for review.
    if (recipe.cutId && recipe.clips?.length && !recipe.narratedCut && !recipe.editRender && !recipe.promo &&
        !recipe.comparisonVideo && !recipe.playableTeaser) {
      cut(projectId, recipe.cutId);
      return recipe;
    }
  }

  // A reviewed edit has its own frozen clips and fitted audio. Do not use the
  // current rough cut or a mutable copy. Keep release-feedback rules separate.
  function screeningTimeline(projectId, revisionId, preview) {
    const original = releasedTimeline(projectId, preview);
    if (original) return original;
    const choice = screeningChoice(db, projectId, revisionId);
    if (!choice || choice.renderId !== preview.render?.id || choice.sha256 !== preview.sha256) return;
    const row = db.prepare('SELECT input FROM local_job WHERE id = ?').get(choice.renderId);
    const { title, format, audioCues, narration, captions } = JSON.parse(row.input);
    cut(projectId, choice.cutId);
    return { cutId: choice.cutId, clips: choice.selected, title, format, audioCues, narration, captions };
  }

  function insertClip(id, versionId, position, start, end) {
    const clip = randomUUID();
    db.prepare('INSERT INTO content_clip VALUES (?, ?, ?, ?, ?, ?)').run(clip, id, versionId, position, start, end);
    return clip;
  }

  function verifyEditVoice(projectId, voice) {
    if (voice && db.prepare(`${audioSources} AND v.id = ?`).get(projectId, voice.version_id)?.sha256 !== voice.sha256) {
      throw new StudioError('Pin the original voice take before using this edit.', 409);
    }
  }

  function copyTimeline(projectId, recipe, track, move, title) {
    // Copy the approved inputs of the actual render. The live cut may
    // have changed since the viewer saw it, even its order and mix.
    const id = create(projectId, { title: title ?? ('Review · ' + recipe.title).slice(0, 100), format: recipe.format });
    recipe.clips.forEach((shot, index) => {
      if (db.prepare(footage).get(projectId, shot.version_id)?.sha256 !== shot.sha256) {
        throw new StudioError('Pin the original footage before copying this edit.', 409);
      }
      const clip = insertClip(id, shot.version_id, index + 1, shot.start_ms, shot.end_ms);
      copyClipSource(db,projectId,id,clip,shot);
    });
    if (recipe.narration) {
      verifyEditVoice(projectId, recipe.narration);
      db.prepare('INSERT INTO content_narration VALUES (?, ?)').run(id, recipe.narration.version_id);
    }
    if (track) db.prepare('INSERT INTO content_caption VALUES (?, ?)').run(id, track);
    for (const cue of recipe.audioCues ?? []) {
      if (db.prepare(`${audioSources} AND v.id = ?`).get(projectId, cue.version_id)?.sha256 !== cue.sha256) {
        throw new StudioError('Pin the original music and effects before copying this edit.', 409);
      }
      db.prepare('INSERT INTO content_audio_cue VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), id,
        cue.version_id, cue.kind, move?.cueId === cue.id ? move.to : cue.at_ms,
        cue.start_ms, cue.end_ms, cue.level, cue.fade_in_ms, cue.fade_out_ms);
    }
    return id;
  }

  function singleRecording(projectId, versionId, sha256, title, seconds, format, prefix='Gameplay') {
    const pinned = db.prepare(footage).get(projectId, versionId ?? '');
    if (!pinned || pinned.sha256 !== sha256) throw new StudioError('Pin this exact recording first.', 409);
    const end = Math.round(seconds * 1000);
    const existing = db.prepare(`SELECT c.id FROM content_cut c JOIN content_clip x ON x.cut_id = c.id
      WHERE c.project_id = ? AND c.format = ? AND x.version_id = ? AND x.start_ms = 0 AND x.end_ms = ?
      AND (SELECT count(*) FROM content_clip WHERE cut_id = c.id) = 1 ORDER BY c.rowid DESC LIMIT 1`)
      .get(projectId, format, pinned.id, end);
    if (existing) return existing.id;
    const id = create(projectId, { title: (prefix + ' · ' + title).slice(0, 100), format });
    insertClip(id, pinned.id, 1, 0, end);
    return id;
  }

  function cutStoryboard(id) {
    return db.prepare('SELECT storyboard_id AS id, version FROM storyboard_cut WHERE cut_id = ?').get(id);
  }

  const audioSources = `
    SELECT v.id AS version_id, v.asset_id, v.filename, v.size, v.sha256, v.label, a.title
    FROM project_library_version p JOIN library_version v ON v.id = p.version_id
    JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ? AND v.preview IN ('audio/mpeg', 'audio/wav')`;

  function narration(id) {
    return db.prepare(`
      SELECT v.id AS version_id, v.asset_id, v.filename, v.size, v.sha256, v.label, a.title
      FROM content_narration n JOIN library_version v ON v.id = n.version_id
      JOIN library_asset a ON a.id = v.asset_id WHERE n.cut_id = ?
    `).get(id) ?? null;
  }

  function audioCues(id) {
    return db.prepare(`
      SELECT c.id, c.kind, c.at_ms, c.start_ms, c.end_ms, c.level, c.fade_in_ms, c.fade_out_ms,
        v.id AS version_id, v.filename, v.size, v.sha256, v.asset_id, v.label, a.title
      FROM content_audio_cue c JOIN library_version v ON v.id = c.version_id JOIN library_asset a ON a.id = v.asset_id
      WHERE c.cut_id = ? ORDER BY c.at_ms, c.rowid
    `).all(id);
  }

  function clips(id) {
    return db.prepare(`
      SELECT c.id, c.position, c.start_ms, c.end_ms, v.id AS version_id, v.filename, v.size, v.sha256, v.label, a.title,
        v.asset_id
      FROM content_clip c JOIN library_version v ON v.id = c.version_id JOIN library_asset a ON a.id = v.asset_id
      WHERE c.cut_id = ? ORDER BY c.position
    `).all(id);
  }

  function selectNarration(projectId, id, versionId) {
    cut(projectId, id);
    if (versionId === '') {
      db.prepare('DELETE FROM content_narration WHERE cut_id = ?').run(id);
      return;
    }
    if (narration(id)?.version_id === versionId) return;
    const pinned = db.prepare(`${audioSources} AND v.id = ?`).get(projectId, versionId ?? '');
    if (!pinned) throw new StudioError('Pin an MP3 or WAV version to this project first.', 409);
    db.prepare(`INSERT INTO content_narration VALUES (?, ?) ON CONFLICT(cut_id)
      DO UPDATE SET version_id = excluded.version_id`).run(id, pinned.version_id);
  }

  function captions(id) {
    const track = db.prepare('SELECT track FROM content_caption WHERE cut_id = ?').get(id);
    return track ? JSON.parse(track.track) : null;
  }

  function cueReview(projectId, id, experiment, timeline) {
    if (!experiment?.direction || !(experiment.path || (experiment.source === 'preview' && experiment.ms != null))) return;
    const snapshot = timelineKey(timeline);
    const latest = db.prepare(`SELECT m.id, t.input ->> '$.canvasQuestion.cueEdit' AS proposal
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.canvasQuestion.cueEdit.cutId' = ?
      ORDER BY m.rowid DESC LIMIT 1`).get(projectId, id);
    if (!latest) return { snapshot };
    const proposal = JSON.parse(latest.proposal);
    const replies = db.prepare(`SELECT t.specialist, t.input ->> '$.specialistWork.roleId' AS role, j.answer
      FROM mission_task t LEFT JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
      LEFT JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.provider = 'ollama' AND j.status = 'completed' AND j.answer = r.answer
      WHERE t.mission_id = ? ORDER BY t.position`).all(latest.id);
    const roles = [creativeGuides.film.lead, ...creativeGuides.film.team.map(([role]) => role)];
    const complete = roles.length === replies.length && replies.every((r, i) => r.role === roles[i] && r.answer);
    const sameSource = experiment.noteId === proposal.noteId && experiment.revisionId === proposal.revisionId;
    return { snapshot, missionId: latest.id, proposal, replies, complete,
      matches: sameSource && snapshot === proposal.result, current: sameSource && snapshot === proposal.snapshot };
  }

  function viewerNote(projectId, noteId) {
    return Boolean(db.prepare(`SELECT 1 FROM first_screening s
      JOIN canvas_note n ON n.brief_id = s.id AND n.revision_id = s.revision_id
        AND n.position_ms = s.position_ms AND n.source = 'preview'
      JOIN revision v ON v.id = s.revision_id
      WHERE v.project_id = ? AND s.id = ?`).get(projectId, noteId));
  }

  function checkedTimeline(projectId, id) {
    const selected = cut(projectId, id);
    const copy = db.prepare('SELECT brief_id FROM screening_copy WHERE cut_id = ?').get(id);
    const experiment = copy && releaseExperiment(db, projectId, copy.brief_id);
    const timeline = { format: selected.format, clips: clips(id), narration: narration(id), captions: captions(id), audioCues: audioCues(id) };
    const review = cueReview(projectId, id, experiment, timeline);
    if (!review) throw new StudioError('Open an editable copy from a saved film direction.', 409);
    verifyEditVoice(projectId, timeline.narration);
    const video = db.prepare(footage);
    const audio = db.prepare(`${audioSources} AND v.id = ?`);
    if (timeline.clips.some(c => video.get(projectId, c.version_id)?.sha256 !== c.sha256) ||
        timeline.audioCues.some(c => audio.get(projectId, c.version_id)?.sha256 !== c.sha256)) {
      throw new StudioError('Pin the exact picture and audio versions before reviewing this mix.', 409);
    }
    return { experiment, timeline, review };
  }

  return {
    voiceTiming,
    blenderSources(projectId) {
      return db.prepare(`${blenderVersions} ORDER BY a.title, v.created_at DESC`).all(projectId);
    },
    blenderSource,
    filmScores(projectId) {
      return db.prepare(`${audioSources} ORDER BY a.title, v.created_at DESC`).all(projectId);
    },
    blenderFilm(projectId, fields) {
      const sequence = library.cameraSequencePreview(projectId, fields.versionId ?? '');
      const source = blenderSource(projectId, sequence.version_id);
      const quality = choice(fields.quality, filmQualities, 'render quality');
      const film = { quality, requestId: fields.requestId, scopeId: fields.scopeId, fingerprint: sequence.fingerprint,
        revisionId: sequence.revision_id, starts: [1, sequence.second_start, sequence.third_start] };
      if (fields.scoreId) {
        const music = db.prepare(`${audioSources} AND v.id = ?`).get(projectId, fields.scoreId);
        if (!music) throw new StudioError('Pin the selected score in this project first.', 409);
        if (!/^(?:[1-9]\d?|100)$/u.test(fields.level ?? '')) throw new StudioError('Choose a music level from 1 to 100%.');
        const { credit, rights } = library.version(music.asset_id, music.version_id);
        film.score = { ...music, credit, rights, offsetMs: milliseconds(fields.offset), level: Number(fields.level) };
      }
      const format = { wide: 'landscape', tall: 'portrait', square: 'square' }[sequence.frame];
      return { source: { ...source }, title: required(fields.title, 'Film title', 100), format, scene: '', camera: '', timelineCameras: true,
        startFrame: 1, endFrame: sequence.frames, film };
    },
    blenderShot(projectId, input) {
      const source = blenderSource(projectId, input.versionId);
      const startFrame = frameNumber(input.startFrame);
      const endFrame = frameNumber(input.endFrame);
      if (endFrame < startFrame || endFrame - startFrame + 1 > maxBlenderFrames) {
        throw new StudioError(`Choose an ordered range of up to ${maxBlenderFrames} frames.`);
      }
      const camera = optionalName(input.camera, 'Camera name');
      const timelineCameras = input.timelineCameras === 'yes';
      if (timelineCameras && camera) throw new StudioError('Choose either timeline cuts or a named camera.');
      return {
        title: required(input.title, 'Shot title', 100), format: choice(input.format, blenderFormats, 'frame format'),
        startFrame, endFrame, source: { ...source }, scene: optionalName(input.scene, 'Scene name'), camera,
        ...(timelineCameras && { timelineCameras })
      };
    },
    blenderRenders(projectId) {
      return db.prepare(`${completedRender} AND j.provider = 'blender' ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId).map(renderRecord);
    },
    blenderModelRequest(projectId, input) {
      const source = blenderSource(projectId, input.versionId);
      const motion = retargetMotion(projectId, input, library);
      if (motion?.source.version_id === source.version_id) throw new StudioError('Choose the project character rig as a separate Blender version.');
      return {
        projectId, source, title: required(input.title, 'Model title', 100),
        scene: optionalName(input.scene, 'Scene name'),
        collection: required(optionalName(input.collection, 'Collection name'), 'Collection name', 128),
        animations: Boolean(motion || input.animations === 'yes'), ...(motion && { motion })
      };
    },
    blenderModels(projectId) {
      return db.prepare(`${completedBlenderModel} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId).map(renderRecord);
    },
    blenderModel(projectId, jobId) {
      const row = db.prepare(`${completedBlenderModel} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('This Blender model export is unavailable in this project.', 404);
      return renderRecord(row);
    },
    kimodoMotions(projectId) {
      return db.prepare(`${completedSomaMotion} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId, 'kimodo').map(renderRecord);
    },
    motionbricksMotions(projectId) {
      return db.prepare(`${completedSomaMotion} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId, 'motionbricks').map(renderRecord);
    },
    generatedSomaMotion(projectId, provider, id) {
      const row = db.prepare(`${completedSomaMotion} AND j.id = ?`).get(projectId, provider, id);
      if (!row) throw new StudioError('This generated motion is unavailable in this project.', 404);
      return renderRecord(row);
    },
    nedoSimulations(projectId) {
      return db.prepare(`${completedNedo} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    nedoSimulation(projectId, id) {
      const row = db.prepare(`${completedNedo} AND j.id = ?`).get(projectId, id);
      if (!row) throw new StudioError('This NeDO simulation is unavailable in this project.', 404);
      return renderRecord(row);
    },
    tripoModels(projectId) {
      return db.prepare(`${completedTripo} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    tripoModel(projectId, jobId) {
      const row = db.prepare(`${completedTripo} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('This generated model is unavailable in this project.', 404);
      return renderRecord(row);
    },
    generatedArt(projectId) {
      return db.prepare(`${completedImage} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    generatedImage(projectId, jobId) {
      const row = db.prepare(`${completedImage} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('This generated image is unavailable in this project.', 404);
      return renderRecord(row);
    },
    voiceTakes(projectId) {
      return db.prepare(`${completedVoice} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    voiceTake(projectId, jobId) {
      const row = db.prepare(`${completedVoice} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('Voice take not found in this project.', 404);
      return renderRecord(row);
    },
    // Check speech against its own completed job in this project.
    // Never match another take by name or script.
    // Uploaded audio has no trusted transcript and needs the creator's
    // ear. For an exact pin of a Studio render, verify the original text.
    verifyVoiceLine(projectId, take, line) {
      const row = db.prepare(`SELECT j.input ->> '$.voiceTake.script' AS script ${completedTask}
        ${finishedInProject} AND j.provider = 'voice'
        AND j.id IN (SELECT render_id FROM library_render WHERE version_id = ?)
        AND j.result ->> '$.audio.sha256' = ?`).get(projectId, take.version_id, take.sha256);
      if (row && row.script !== line) throw new StudioError('This voice take was made for different words. Check the line or choose a new recording.', 409);
    },
    voiceArticulation(projectId,take) {
      const timing=voiceTiming(projectId,take);
      return frameMarks(timing,0,timing?.count);
    },
    soundTakes(projectId) {
      return db.prepare(`${completedSound} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    soundTake(projectId, jobId) {
      const row = db.prepare(`${completedSound} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('Sound effect not found in this project.', 404);
      return renderRecord(row);
    },
    musicCues(projectId) {
      return db.prepare(`${completedMusic} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    musicCue(projectId, jobId) {
      const row = db.prepare(`${completedMusic} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('Generated music not found in this project.', 404);
      return renderRecord(row);
    },
    higgsfieldShots(projectId) {
      return db.prepare(`${completedHiggsfield} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    higgsfieldShot(projectId, jobId) {
      const row = db.prepare(`${completedHiggsfield} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('This Higgsfield shot is unavailable in this project.', 404);
      return renderRecord(row);
    },
    geniePreviews(projectId) {
      return db.prepare(`${completedGenie} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 48`).all(projectId).map(renderRecord);
    },
    geniePreview(projectId, jobId) {
      const row = db.prepare(`${completedGenie} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('This Genie preview is unavailable in this project.', 404);
      return renderRecord(row);
    },
    list(projectId) {
      project(projectId);
      return db.prepare('SELECT * FROM content_cut WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId);
    },
    assembly:assemblyStore(db,write,{project,library,create,clips,insertClip,formats:cutFormats,
      limits:{maxClips,maxDuration,maxSourceBytes}}),
    shelf(projectId,selection=null){
      project(projectId);
      const cuts=db.prepare(`SELECT c.id,c.title,c.format,COUNT(s.id) AS total,COALESCE(SUM(s.end_ms-s.start_ms),0) AS duration,
          COUNT(s.id)-COUNT(p.version_id) AS missing
        FROM content_cut c LEFT JOIN content_clip s ON s.cut_id=c.id
        LEFT JOIN project_library_version p ON p.version_id=s.version_id AND p.project_id=c.project_id
        WHERE c.project_id=? GROUP BY c.id ORDER BY c.created_at DESC,c.rowid DESC`).all(projectId);
      const active=selection===null?cuts.find(row=>row.total&&!row.missing)??cuts[0]:cuts.find(row=>row.id===selection);
      if(!active&&selection!==null)throw new StudioError('Choose a cut in this project.',404);
      // Keep the picture pass on exact, pinned versions. An absent shot
      // needs attention in the cut editor, never an automatic substitute.
      if(!active?.total||active.missing)return {cuts,active,shots:[]};
      const rows=clips(active.id);
      const stamp=timelineKey({format:active.format,clips:rows,narration:narration(active.id),captions:captions(active.id),audioCues:audioCues(active.id)});
      const shots=rows.map(({asset_id,version_id,title,start_ms,end_ms})=>
        ({asset_id,version_id,title,start_ms,end_ms}));
      return {cuts,active,shots,stamp};
    },
    renderableCuts(projectId) {
      return db.prepare(`SELECT c.id, c.title FROM content_cut c
        WHERE c.project_id = ? AND EXISTS (SELECT 1 FROM content_clip s WHERE s.cut_id = c.id)
        ORDER BY c.created_at DESC, c.rowid DESC`).all(projectId);
    },
    create,
    joins:joinStore(db,write,{cut,clips,captions,audioCues,narration,copyTimeline,sourceFrameRate,footage,maxSourceBytes,maxDuration}),
    sequence:screenplaySequence(db,write,screenplays,{create,insertClip,limits:{maxClips,maxDuration,maxSourceBytes}}),
    fromPlaythrough(projectId, film) {
      return write(() => {
        const movie = db.prepare(`SELECT m.version_id, m.cut_id, m.report,
          r.settings ->> '$.title' AS title, r.settings ->> '$.format' AS format
          FROM system_movie m JOIN system_reel r ON r.id=m.film JOIN system_version s ON s.id=r.source
          JOIN project_library_version p ON p.version_id=m.version_id AND p.project_id=s.project_id
          WHERE s.project_id=? AND m.film=?`).get(projectId, film);
        if (!movie) throw new StudioError('Pin this exact playthrough movie first.', 409);
        if (movie.cut_id) return movie.cut_id;
        const { boundaries, fps } = JSON.parse(movie.report);
        const ms = boundaries.map(frame => Math.round(frame * 1000 / fps));
        const id = create(projectId, { title: movie.title, format: movie.format });
        for (let i = 1; i < ms.length; i++) insertClip(id, movie.version_id, i, ms[i-1], ms[i]);
        db.prepare('UPDATE system_movie SET cut_id=? WHERE film=?').run(id, film);
        return id;
      });
    },
    fromTitle(projectId,version,film=null){
      return write(()=>{
        const row=db.prepare(`SELECT m.seconds,m.cut_id,m.lead_id,t.design
          FROM title_movie m JOIN opening_title t ON t.id=m.title_id
          JOIN project_library_version p ON p.version_id=m.version_id AND p.project_id=t.project_id
          WHERE t.project_id=? AND m.version_id=?`).get(projectId,version);
        if(!row)throw new StudioError('Pin this exact title movie first.',409);
        const design=JSON.parse(row.design);
        if(film){
          const source=db.prepare(footage).get(projectId,film.id);
          if(!source||design.kind!=='film'||design.target!==film.id||source.sha256!==film.sha256)
            throw new StudioError('Pin the original film to place it after the title.',409);
          if(!Number.isSafeInteger(film.end)||film.end<100||film.end+row.seconds*1000>maxDuration)
            throw new StudioError('Make a title-only cut and trim the film. A cut allows 20 minutes and each clip needs at least 0.1 second.',409);
        }
        const prior=film?row.lead_id:row.cut_id;
        if(prior)return prior;
        const id=create(projectId,{title:design.title+(film?' · Title and film':' · Opening'),format:'landscape'});
        insertClip(id,version,1,0,row.seconds*1000);
        if(film)insertClip(id,film.id,2,0,film.end);
        db.prepare(film?'UPDATE title_movie SET lead_id=? WHERE version_id=?':
          'UPDATE title_movie SET cut_id=? WHERE version_id=?').run(id,version);
        return id;
      });
    },
    fromLandscape(projectId,take){
      return write(()=>{
        const row=db.prepare(`SELECT m.version_id,m.cut_id,t.title,t.settings
          FROM landscape_movie m JOIN landscape_take t ON t.id=m.take
          JOIN project_library_version p ON p.version_id=m.version_id AND p.project_id=t.project_id
          WHERE t.project_id=? AND t.id=?`).get(projectId,take);
        if(!row)throw new StudioError('Pin the landscape movie first.',409);
        if(row.cut_id)return row.cut_id;
        const id=create(projectId,{title:row.title,format:'landscape'});
        let frame=0,start=0;
        for(const [index,shot] of readShots(JSON.parse(row.settings)).entries()){
          frame+=shot.frames;
          const end=Math.round(frame*1000/landscapeFps);
          insertClip(id,row.version_id,index+1,start,end);
          start=end;
        }
        db.prepare('UPDATE landscape_movie SET cut_id=? WHERE take=?').run(id,take);
        return id;
      });
    },
    fromStage(projectId, scene) {
      return write(() => {
        const movie=db.prepare(`SELECT s.version_id,s.cut_id,s.number,s.settings
          FROM performance_scene s JOIN figure_take t ON t.id=s.take
          JOIN project_library_version p ON p.version_id=s.version_id AND p.project_id=t.project_id
          WHERE t.project_id=? AND s.id=?`).get(projectId,scene);
        if(!movie)throw new StudioError('Pin the saved scene first.',409);
        if(movie.cut_id)return movie.cut_id;
        const plan=JSON.parse(movie.settings);
        const id=create(projectId,{title:'Scene '+movie.number,format:plan.format==='tall'?'portrait':'landscape'});
        for(const shot of stageTime(plan).shots)insertClip(id,movie.version_id,shot.index+1,shot.inMs,shot.outMs);
        db.prepare('UPDATE performance_scene SET cut_id=? WHERE id=?').run(id,scene);
        return id;
      });
    },
    fromHighlight(projectId, clip) {
      return write(() => {
        const movie=db.prepare(`SELECT c.version_id,c.cut_id,c.report->>'$.frames' AS frames,c.number,
          c.report->>'$.fps' AS fps,c.settings->>'$.format' AS format
          FROM encounter_clip c JOIN encounter_replay r ON r.id=c.replay JOIN encounter_take t ON t.id=r.take
          JOIN project_library_version p ON p.version_id=c.version_id AND p.project_id=t.project_id
          WHERE t.project_id=? AND c.id=?`).get(projectId,clip);
        if(!movie)throw new StudioError('Pin the saved highlight movie first.',409);
        if(movie.cut_id)return movie.cut_id;
        const id=create(projectId,{title:'Highlight '+movie.number,format:movie.format==='portrait'?'portrait':'landscape'});
        insertClip(id,movie.version_id,1,0,Math.round(movie.frames*1000/movie.fps));
        db.prepare('UPDATE encounter_clip SET cut_id=? WHERE id=?').run(id,clip);
        return id;
      });
    },
    fromActor(projectId, shot) {
      return write(() => {
        const movie=db.prepare(`SELECT f.version_id,f.cut_id,t.name,f.report->>'$.frames' AS frames,
          f.report->>'$.fps' AS fps,f.settings->>'$.frame' AS frame
          FROM figure_shot f JOIN figure_take t ON t.id=f.take
          JOIN project_library_version p ON p.version_id=f.version_id AND p.project_id=t.project_id
          WHERE t.project_id=? AND f.id=?`).get(projectId,shot);
        if(!movie)throw new StudioError('Pin the saved performance movie first.',409);
        if(movie.cut_id)return movie.cut_id;
        const id=create(projectId,{title:movie.name,format:movie.frame==='tall'?'portrait':'landscape'});
        insertClip(id,movie.version_id,1,0,Math.round(movie.frames*1000/movie.fps));
        db.prepare('UPDATE figure_shot SET cut_id=? WHERE id=?').run(id,shot);
        return id;
      });
    },
    fromLightTable(projectId, source) {
      return write(() => {
        const movie = db.prepare(`SELECT m.version_id,m.cut_id,t.name,t.frames,t.fps,
          m.report ->> '$.height' AS height,m.report ->> '$.width' AS width
          FROM light_movie m JOIN light_take t ON t.id=m.source
          JOIN project_library_version p ON p.version_id=m.version_id AND p.project_id=t.project_id
          WHERE t.project_id=? AND t.id=?`).get(projectId,source);
        if(!movie)throw new StudioError('Pin the exact Light table movie first.',409);
        if(movie.cut_id)return movie.cut_id;
        if(movie.frames*10<movie.fps)throw new StudioError('Use a take of at least a tenth of a second in a rough cut.',409);
        const id=create(projectId,{title:movie.name,format:movie.height>movie.width?'portrait':'landscape'});
        insertClip(id,movie.version_id,1,0,Math.round(movie.frames*1000/movie.fps));
        db.prepare('UPDATE light_movie SET cut_id=? WHERE source=?').run(id,source);
        return id;
      });
    },
    fromCel(projectId, source) {
      return write(() => {
        const movie = db.prepare(`SELECT m.version_id, m.cut_id, s.name, s.frames, s.fps,
          m.report ->> '$.width' AS width, m.report ->> '$.height' AS height
          FROM cel_movie m JOIN cel_version s ON s.id=m.source
          JOIN project_library_version p ON p.version_id=m.version_id AND s.project_id=p.project_id
          WHERE s.project_id=? AND s.id=?`).get(projectId, source);
        if (!movie) throw new StudioError('Pin the exact Cel Studio movie first.', 409);
        if (movie.cut_id) return movie.cut_id;
        if (movie.frames * 10 < movie.fps || movie.frames > 1200 * movie.fps)
          throw new StudioError('Keep a local cut between a tenth of a second and 20 minutes.', 409);
        const id = create(projectId, { title: movie.name, format: movie.height > movie.width ? 'portrait' : 'landscape' });
        insertClip(id, movie.version_id, 1, 0, Math.round(movie.frames * 1000 / movie.fps));
        db.prepare('UPDATE cel_movie SET cut_id=? WHERE source=?').run(id, source);
        return id;
      });
    },
    fromPlanes(projectId, source) {
      return write(() => {
        const movie = db.prepare(`SELECT m.version_id, m.cut_id, s.name, s.frames, s.fps,
          m.report ->> '$.width' AS width, m.report ->> '$.height' AS height
          FROM plane_movie m JOIN plane_take s ON s.id=m.source
          JOIN project_library_version p ON p.version_id=m.version_id AND s.project_id=p.project_id
          WHERE s.project_id=? AND s.id=?`).get(projectId, source);
        if (!movie) throw new StudioError('Pin the exact Multiplane Studio movie first.', 409);
        if (movie.cut_id) return movie.cut_id;
        if (movie.frames * 10 < movie.fps || movie.frames > 1200 * movie.fps)
          throw new StudioError('Keep a local cut between a tenth of a second and 20 minutes.', 409);
        const id = create(projectId, { title: movie.name, format: movie.height > movie.width ? 'portrait' : 'landscape' });
        insertClip(id, movie.version_id, 1, 0, Math.round(movie.frames * 1000 / movie.fps));
        db.prepare('UPDATE plane_movie SET cut_id=? WHERE source=?').run(id, source);
        return id;
      });
    },
    fromFrameSheet(projectId, sheetId, stamp, selection, audio) {
      return write(() => {
        const saved = library.sheets.ready(projectId, sheetId, stamp);
        if (reviewKey(saved) !== selection) throw new StudioError('Reopen the sheet after changing your review.', 409);
        const panels = keptPanels(saved);
        if (!panels.length || !panels.every(p => p.file?.pinned)) {
          throw new StudioError('Pin and keep at least one finished video panel.', 409);
        }
        if (panels.some(p => p.end < 100)) throw new StudioError('Keep at least a tenth of a second per shot.');
        const existing = library.sheets.linkedCut(projectId, saved);
        if (existing) return existing;
        const { w, h } = panels[0].rect;
        const id = create(projectId, { title: saved.title, format: h > w ? 'portrait' : 'landscape' });
        panels.forEach(({ file, end }, i) => insertClip(id, file.id, i + 1, 0, end));
        if (audio !== undefined) {
          const stems = library.sheets.soundtrack(projectId, saved);
          if (!stems.length || stems.map(f => f.id).join(',') !== audio) {
            throw new StudioError('Reopen the four-shot example with its two sound files pinned.', 409);
          }
          for (const f of stems) {
            db.prepare('INSERT INTO content_audio_cue VALUES (?, ?, ?, ?, 0, 0, 12000, 90, 0, 0)')
              .run(randomUUID(), id, f.id, f.cue);
          }
        }
        db.prepare('INSERT INTO frame_cut VALUES (?, ?, ?)').run(sheetId, cutKey(saved), id);
        return id;
      });
    },
    fromRoomMovie(projectId, key, movieId, at) {
      return write(() => {
        const movie=roomMovies.open(projectId,movieId,key);
        const {pin,frames,layout,version}=movie;
        if(!Number.isInteger(at)||at<0||at>=frames)
          throw new StudioError('Pick a frame in this saved movie.');
        if(Math.round(frames*1000/24)<100)
          throw new StudioError('Use a camera move at least a tenth of a second long.');
        return singleRecording(projectId,pin.id,pin.sha256,'Layout '+layout+' · Film '+version,
          frames/24,'landscape','Walkthrough');
      });
    },
    fromRecordingEdit(projectId, editId, stamp) {
      return write(() => {
        const saved = library.edits.ready(projectId, editId, stamp);
        if (saved.cut_id) return saved.cut_id;
        if (!saved.output?.pinned) throw new StudioError('Render and pin the selected recording edit first.', 409);
        const { plan, length } = saved.edit;
        const end = Math.round(length * 1000 / plan.fps);
        if (end < 100) throw new StudioError('Keep at least a tenth of a second to start a film cut.');
        const id = create(projectId, { title: saved.title, format: plan.format });
        insertClip(id, saved.output.id, 1, 0, end);
        const cues = captionText(captionRows(saved.edit));
        if (cues && cues.length <= captionTextLimit) {
          const track = parseCaptions({ language: 'und', label: 'Review transcript', cues });
          verifyCaptions(track, end);
          db.prepare('INSERT INTO content_caption VALUES (?, ?)').run(id, JSON.stringify(track));
        }
        db.prepare('INSERT INTO recording_cut VALUES (?, ?)').run(editId, id);
        return id;
      });
    },
    fromPlaytest(projectId, report) {
      return write(() => singleRecording(projectId, report.clip_version, report.clip.media.sha256, report.title,
        report.clip.durationSeconds, report.profile === 'phone' ? 'portrait' : 'landscape'));
    },
    fromGameplay(projectId, revisionId, version, format) {
      return write(() => {
        const clip = db.prepare(`SELECT g.duration, r.label FROM library_gameplay g JOIN revision r ON r.id = g.revision_id
          WHERE r.project_id = ? AND r.id = ? AND g.version_id = ?`).get(projectId, revisionId, version.version_id);
        if (!clip) throw new StudioError('Choose a clip from this revision.', 409);
        return singleRecording(projectId, version.version_id, version.sha256, clip.label, clip.duration,
          choice(format, cutFormats, 'cut format'));
      });
    },
    screeningPlacements(projectId,id) {
      return screeningPlacements(db,projectId,id);
    },
    clipSources(projectId, id) {
      cut(projectId,id);
      return clipSources(db,projectId,id);
    },
    storyboardEdit(projectId, boardId, version) {
      try {
        const {cutId} = storyboardDraft(projectId, boardId, version);
        return {cutId};
      } catch(error) {
        if (!(error instanceof StudioError) || error.status===404) throw error;
        return {reason:error.message};
      }
    },
    fromStoryboard(projectId, boardId, version) {
      return write(() => {
        const { storyboard, shots, cutId } = storyboardDraft(projectId, boardId, version);
        if (cutId) return cutId;
        const id = create(projectId, storyboard);
        for (const [index, shot] of shots.entries()) {
          const clip = insertClip(id, shot.id, index + 1, shot.start, shot.end);
          linkStoryboardClip(db,projectId,id,clip,storyboard,storyboard.shots[index]);
        }
        db.prepare('INSERT INTO storyboard_cut VALUES (?, ?, ?)').run(id, boardId, version);
        return id;
      });
    },
    momentReview(projectId, findingId) {
      const note = filmFinding(db, projectId, findingId);
      const original = filmPreview(db, projectId, note.revision_id);
      const candidates = db.prepare(`SELECT v.id, v.label FROM revision v JOIN revision_preview p ON p.revision_id = v.id
        WHERE v.project_id = ? AND v.rowid > ? ORDER BY v.rowid DESC`).all(projectId, original.ordinal);
      const advice = db.prepare(`SELECT t.mission_id, t.specialist, r.answer, source.goal,
          json_extract(t.input, '$.canvasQuestion.study') AS study FROM mission_task t
        JOIN mission source ON source.id = t.mission_id
        JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
        WHERE t.mission_id = (SELECT m.id FROM mission m JOIN workbench_mission w ON w.mission_id = m.id
          JOIN mission_task first ON first.mission_id = m.id AND first.position = 1
          WHERE w.finding_id = ? AND m.project_id = ? AND json_extract(first.input, '$.canvasQuestion.delegate') = 'film'
          AND EXISTS (SELECT 1 FROM mission_run reply WHERE reply.task_id = first.id AND reply.state = 'completed')
          ORDER BY m.rowid DESC LIMIT 1) ORDER BY t.position`).all(note.id, projectId);
      const recipe = releasedTimeline(projectId, original);
      const proposal = advice.length === creativeGuides.film.team.length + 1 && advice[0].study && JSON.parse(advice[0].study);
      return { note, advice, candidates, proposal, cues: recipe?.audioCues ?? [], canEdit: Boolean(note.cut_id || recipe) };
    },
    studyCue(projectId, findingId, fields) {
      const note = filmFinding(db, projectId, findingId);
      const recipe = releasedTimeline(projectId, filmPreview(db, projectId, note.revision_id));
      return cueStudy(recipe, note.frame_ms, fields.cue, fields.start);
    },
    comparisonPreview(projectId, id) {
      return filmPreview(db, projectId, id);
    },
    // The chat refresh needs only the eligible picture span, once per
    // screening. Resolve the full note and storyboard when opened.
    recutDuration(projectId, revisionId) {
      try {
        const preview = filmPreview(db, projectId, revisionId);
        const recipe = screeningTimeline(projectId, revisionId, preview);
        if (!recipe) return 0;
        checkFilmTime(preview, '0');
        return Math.min(Math.ceil(preview.render.duration * 1000),pictureDuration(recipe));
      } catch (error) { if (error instanceof StudioError) return 0; throw error; }
    },
    // A private viewing note points at the inputs of a completed screening.
    // A subsequent change to the editable timeline must not move the mark.
    screeningEdit(projectId, noteId, musicId) {
      const note = canvas.note(projectId, noteId);
      if (note?.source !== 'preview' || note.position_ms === null) throw new StudioError('Select a timed preview note.', 404);
      const preview = filmPreview(db, projectId, note.revision_id);
      const recipe = screeningTimeline(projectId, note.revision_id, preview);
      if (!recipe) throw new StudioError('This preview has no saved clip timeline to re-edit.', 409);
      const ms = checkFilmTime(preview, String(note.position_ms));
      const { cutId, clips, title, format, audioCues = [], narration, captions, storyboard } = recipe;
      const review = { noteId, revisionId: note.revision_id, renderId: preview.render.id, sha256: preview.sha256,
        label: preview.label, positionMs: ms, text: note.body.slice(note.body.indexOf('\n') + 1) };
      const point=screenedMoment(recipe,ms);
      if(!point)throw new StudioError('Mark a time inside the cut’s picture track.',409);
      review.moment={clip:point.clip,sourceMs:point.sourceMs};
      if(storyboard){
        const board=storyboards.get(projectId,storyboard.id,storyboard.version);
        const shot=cueShots(board,clips,screeningPlacements(db,projectId,cutId))[point.clip-1];
        if(shot){
          review.board={...storyboard,intent:board.intent,title:shot.title,picture:shot.picture,notes:shot.notes};
        }
      }
      const music = audioCues.find(cue => cue.id === musicId && cue.kind === 'music');
      if (musicId && !music) throw new StudioError('Select music from the screened version.', 409);
      const viewer = viewerNote(projectId, noteId);
      return { cut: { id: cutId, title, format }, clips, music, audioCues, narration, captions, review, ...(point.focus&&{focus:point.focus}), ...(viewer && { viewer: true }) };
    },
    // Only the established guest and release exercises create a candidate
    // automatically. An ordinary Canvas note keeps the save decision manual.
    screeningExercise(projectId,noteId){
      return viewerNote(projectId,noteId)||Boolean(releaseExperiment(db,projectId,noteId));
    },
    screeningMark(projectId,id,timeline){
      const row=db.prepare(`SELECT x.brief_id FROM screening_copy x JOIN content_cut c ON c.id=x.cut_id
        WHERE c.id=? AND c.project_id=?`).get(id,projectId);
      if(!row)return;
      const {review,clips,focus}=this.screeningEdit(projectId,row.brief_id);
      const mark={id:row.brief_id,label:review.label,ms:review.positionMs,clip:review.moment.clip};
      if(!focus||!samePicture(clips,timeline.clips))return mark;
      const pins=new Set(timeline.sources.map(s=>s.id));
      if(!clips.every(c=>pins.has(c.version_id)))return mark;
      const stamp=timelineKey({...timeline,format:timeline.cut.format});
      return {...mark,focus,stamp};
    },
    screeningCopy(projectId, noteId) {
      return db.prepare(`SELECT c.id FROM screening_copy x JOIN content_cut c ON c.id = x.cut_id
        WHERE c.project_id = ? AND x.brief_id = ?`).get(projectId, noteId)?.id;
    },
    copyScreening(projectId, noteId, outcome) {
      return write(() => {
        const experiment = releaseExperiment(db, projectId, noteId);
        const note=canvas.note(projectId,noteId);
        if(!note||Boolean(experiment?.path)!==Boolean(outcome)||
            !outcome&&(note.source!=='preview'||note.position_ms===null)){
          throw new StudioError('Choose the matching screening or outcome.',409);
        }
        const existing = this.screeningCopy(projectId, noteId);
        if (existing) return existing;
        let recipe, track;
        if (outcome) {
          const { to, sourceRenders } = outcome;
          const source = this.outcomeCut(projectId, to, sourceRenders);
          if (!source?.canCopy || to.sha256 !== note.filmOutcome.sha256) {
            throw new StudioError('This outcome has no editable source render.', 409);
          }
          recipe = releasedTimeline(projectId, { render: { id: source.renderId } });
          if (Boolean(to.captions) !== Boolean(recipe.captions) ||
              (to.captions && to.captions.path !== 'media/' + recipe.captions.sha256 + '.vtt')) {
            throw new StudioError('Restore the caption track used in this outcome before copying it.', 409);
          }
          if (to.captions) track = JSON.stringify(recipe.captions);
        } else {
          const screening = this.screeningEdit(projectId, noteId);
          recipe = { ...screening, ...screening.cut };
          track = db.prepare('SELECT track FROM revision_caption WHERE revision_id = ?').get(screening.review.revisionId)?.track;
        }
        const id = copyTimeline(projectId, recipe, track);
        db.prepare('INSERT INTO screening_copy VALUES (?, ?)').run(noteId, id);
        return id;
      });
    },
    copyForFeedback(projectId, findingId, missionId) {
      return write(() => {
        const note = filmFinding(db, projectId, findingId);
        if (note.cut_id) {
          if (missionId && missionId !== note.mission_id) throw new StudioError('Another edit is already in progress. Reopen the copy.', 409);
          return cut(projectId, note.cut_id).id;
        }
        const recipe = releasedTimeline(projectId, filmPreview(db, projectId, note.revision_id));
        if (!recipe) throw new StudioError('This film has no timeline that can be copied here.', 409);
        let move;
        if (missionId) {
          const { advice, proposal } = this.momentReview(projectId, findingId);
          if (!proposal || advice[0].mission_id !== missionId) throw new StudioError('Reopen the completed team review before using this timing.', 409);
          move = cueStudy(recipe, note.frame_ms, proposal.cueId, (proposal.to / 1000).toFixed(3));
          if (move.timing !== proposal.timing) throw new StudioError('This timeline differs from the timing reviewed by the team.', 409);
        }
        const track = db.prepare('SELECT track FROM revision_caption WHERE revision_id = ?').get(note.revision_id);
        const id = copyTimeline(projectId, recipe, track?.track, move);
        db.prepare('INSERT INTO film_feedback_edit VALUES (?, ?, ?)').run(note.id, id, missionId || null);
        return id;
      });
    },
    // The editor and shelf must offer the same movie. Compare its saved
    // recipe, not just the cut ID or the last time somebody opened the page.
    screening(projectId,id,stamp,latest=undefined){
      if(latest===undefined){
        const row=db.prepare(`${completedRender} AND ${renderedCut} = ?
          ORDER BY j.created_at DESC, j.rowid DESC LIMIT 1`).get(projectId,id);
        latest=row&&renderRecord(row);
      }
      if(!latest)return {state:'first'};
      if(!stamp||!this.matchesTimeline(latest.id,stamp))return {state:'changed'};
      const {revision_id:revisionId,preview}=latest;
      if(!revisionId)return {state:'ready',render:latest,stamp};
      // A different attachment with the same bytes can have different
      // captions, notes and decisions. Only link this preview's own edition.
      const version=db.prepare(`SELECT v.label,c.track FROM revision_preview p
        JOIN revision v ON v.id=p.revision_id LEFT JOIN revision_caption c ON c.revision_id=v.id
        WHERE v.project_id=? AND v.id=? AND p.id=? AND p.type=? AND p.sha256=? AND p.size=?`)
        .get(projectId,revisionId,preview.id,preview.type,preview.sha256,preview.size);
      if(!version||version.track!==(latest.captions?JSON.stringify(latest.captions):null))
        return {state:'changed'};
      return {state:'saved',revisionId,label:version.label};
    },
    screeningSource(projectId,id,fields){
      const selected=cut(projectId,id);
      const stamp=timelineKey({format:selected.format,clips:clips(id),narration:narration(id),captions:captions(id),audioCues:audioCues(id)});
      const {render}=this.screening(projectId,id,stamp);
      if(!render||render.id!==fields.render||stamp!==fields.stamp||render.preview.id!==fields.preview||
        render.preview.sha256!==fields.sha256)
        throw new StudioError('This cut, render or review changed. Reopen the cut to check the latest version.',409);
      return render;
    },
    matchesTimeline(renderId, snapshot) {
      const row = db.prepare("SELECT input FROM local_job WHERE id = ? AND provider = 'ffmpeg'").get(renderId);
      if (!row) return false;
      const recipe = JSON.parse(row.input);
      return !recipe.narratedCut && timelineKey(recipe) === snapshot;
    },
    trialMix(projectId, cutId, { renderId, sha256, cue, start }) {
      const original = this.cutRender(projectId, cutId, renderId ?? '');
      const recipe = this.recipe(projectId, cutId);
      const before = timelineKey(recipe);
      if (!original.pictureSha256 || original.preview.sha256 !== sha256 || !this.matchesTimeline(renderId, before)) {
        throw new StudioError('The timeline has changed. Render this version first, then compare a cue.', 409);
      }
      const sound = recipe.audioCues?.find(item => item.id === cue);
      if (!sound) throw new StudioError('Choose a sound from this mix.', 409);
      const { to } = cueStudy(recipe, sound.at_ms, cue, start);
      const from = sound.at_ms;
      sound.at_ms = to;
      delete recipe.timingMissionId;
      return { ...recipe, frameRate: original.frameRate, cueTrial: { renderId, sha256, picture: original.pictureSha256,
        before, after: timelineKey(recipe), cueId: cue, from, to } };
    },
    listeningPair(projectId, cutId, candidateId) {
      const b = this.cutRender(projectId, cutId, candidateId ?? '', { includeTrial: true });
      const trial = b.cueTrial;
      if (!trial?.picture) throw new StudioError('Choose a completed cue comparison.', 409);
      const a = this.cutRender(projectId, cutId, trial.renderId);
      const cue = a.audioCues?.find(item => item.id === trial.cueId);
      const changed = b.audioCues?.find(item => item.id === trial.cueId);
      if (a.preview.sha256 !== trial.sha256 || a.pictureSha256 !== trial.picture || b.pictureSha256 !== trial.picture ||
          a.frameRate !== b.frameRate || a.frameCount !== b.frameCount || cue?.at_ms !== trial.from || changed?.at_ms !== trial.to ||
          !this.matchesTimeline(a.id, trial.before) || !this.matchesTimeline(b.id, trial.after)) {
        throw new StudioError('Reopen a verified pair from this cut.', 409);
      }
      const snapshot = timelineKey({ format: cut(projectId, cutId).format, clips: clips(cutId), narration: narration(cutId),
        captions: captions(cutId), audioCues: audioCues(cutId) });
      return { a, b, cue, trial, active: snapshot === trial.before ? 'A' : snapshot === trial.after ? 'B' : null };
    },
    useMix(projectId, cutId, { candidateId, active, take, sha256 }) {
      return write(() => {
        const pair = this.listeningPair(projectId, cutId, candidateId);
        if (!pair.active || pair.b.preview.sha256 !== sha256 || !['A', 'B'].includes(take)) {
          throw new StudioError('Reopen the comparison. Your current timeline has been kept.', 409);
        }
        if (pair.active === take) return;
        if (pair.active !== active) throw new StudioError('Review the current timing before changing it.', 409);
        const { from, to, cueId } = pair.trial;
        if (!db.prepare('UPDATE content_audio_cue SET at_ms = ? WHERE cut_id = ? AND id = ? AND at_ms = ?')
          .run(take === 'A' ? from : to, cutId, cueId, active === 'A' ? from : to).changes) {
          throw new StudioError('Reopen the comparison before changing the cue.', 409);
        }
      });
    },
    proposeCue(projectId, id, { snapshot, cue, start }) {
      const { experiment, timeline, review } = checkedTimeline(projectId, id);
      const sound = timeline.audioCues.find(item => item.id === cue);
      if (!sound || snapshot !== review.snapshot) throw new StudioError('The copy changed. Review the current mix first.', 409);
      const study = cueStudy(timeline, experiment.ms ?? sound.at_ms, cue, start);
      const from = sound.at_ms;
      sound.at_ms = study.to;
      return { cutId: id, revisionId: experiment.revisionId, noteId: experiment.noteId, snapshot,
        result: timelineKey(timeline), from, ...study };
    },
    applyCue(projectId, id, missionId) {
      return write(() => {
        const { review } = checkedTimeline(projectId, id);
        if (!review.complete || missionId !== review.missionId || !(review.current || review.matches)) {
          throw new StudioError('Reopen the latest completed timing review for this exact copy.', 409);
        }
        if (review.matches) return;
        const { to, cueId, from } = review.proposal;
        const change = db.prepare('UPDATE content_audio_cue SET at_ms = ? WHERE cut_id = ? AND id = ? AND at_ms = ?')
          .run(to, id, cueId, from);
        if (change.changes !== 1) throw new StudioError('Review the current mix first.', 409);
      });
    },
    details(projectId, id) {
      const selected = cut(projectId, id);
      const sources = db.prepare(`
        SELECT v.id, a.title, v.label FROM project_library_version p JOIN library_version v ON v.id = p.version_id
        JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ? AND v.preview IN ('video/mp4', 'video/webm')
        ORDER BY a.title, v.created_at DESC
      `).all(projectId);
      const feedback = db.prepare(`SELECT e.finding_id, w.frame_ms FROM film_feedback_edit e
        JOIN workbench_finding w ON w.id = e.finding_id WHERE e.cut_id = ?`).get(id);
      const copy = db.prepare('SELECT brief_id FROM screening_copy WHERE cut_id = ?').get(id);
      const experiment = copy && releaseExperiment(db, projectId, copy.brief_id);
      const timeline = { clips: clips(id), narration: narration(id), captions: captions(id), audioCues: audioCues(id) };
      const opening=db.prepare(`SELECT t.id,t.number,m.move,m.seconds FROM title_movie m
        JOIN opening_title t ON t.id=m.title_id
        WHERE (m.cut_id=? OR m.lead_id=?) AND t.project_id=?`).get(id,id,projectId);
      const landscape = db.prepare(`SELECT l.id,l.version FROM landscape_movie m JOIN landscape_take l ON l.id=m.take
        WHERE m.cut_id=? AND l.project_id=?`).get(id,projectId);
      const scene = db.prepare(`SELECT s.id,s.number,s.take FROM performance_scene s JOIN figure_take t ON t.id=s.take
        WHERE s.cut_id=? AND t.project_id=?`).get(id,projectId);
      const highlight = db.prepare(`SELECT h.id, h.number, r.id AS run, t.id AS take FROM encounter_clip h
        JOIN encounter_replay r ON r.id=h.replay JOIN encounter_take t ON t.id=r.take
        WHERE h.cut_id=? AND t.project_id=?`).get(id, projectId);
      const script=cutScript(db,projectId,id),trims=trimLinks(db,projectId,id);
      return { cut: selected, ...(trims&&{trims}), ...(script&&{script}), sourceFrameRate: sourceFrameRate(projectId, id), ...(opening && { opening }), ...(landscape && { landscape }), ...(scene && { scene }), ...(highlight && { highlight }), ...(feedback && { feedback }), ...(experiment && { experiment,
        cueReview: cueReview(projectId, id, experiment, { format: selected.format, ...timeline }) }),
        storyboard: cutStoryboard(id), sources, ...timeline,
        audioSources: db.prepare(`${audioSources} ORDER BY a.title, v.created_at DESC`).all(projectId) };
    },
    captionTrack(projectId,id) {
      cut(projectId,id);
      return captions(id);
    },
    stageCaptions(projectId,id) {
      cut(projectId,id);
      return filmedDialogue(db,projectId,clips(id),captions(id));
    },
    setCaptions(projectId, id, fields) {
      write(() => {
        cut(projectId, id);
        if (fields.clear === 'yes') {
          db.prepare('DELETE FROM content_caption WHERE cut_id = ?').run(id);
          return;
        }
        if(fields.fromStage){
          const draft=filmedDialogue(db,projectId,clips(id),captions(id));
          if(!draft?.text||draft.key!==fields.fromStage)
            throw new StudioError('The cut, dialogue approval or saved captions changed. Reopen the cut and check the lines again.',409);
        }
        const track = parseCaptions(fields);
        db.prepare(`INSERT INTO content_caption VALUES (?, ?) ON CONFLICT(cut_id)
          DO UPDATE SET track = excluded.track`).run(id, JSON.stringify(track));
      });
    },
    setNarration(projectId, id, input) {
      write(() => selectNarration(projectId, id, input.versionId));
    },
    saveRecording(projectId, recording, snapshot, target) {
      return library.saveRecording(projectId, recording, snapshot, target && (versionId => {
        if (narration(target.id)?.version_id !== versionId && !target.current()) {
          throw new StudioError('This cut changed. Save to Library, then reopen the cut to select the take.', 409);
        }
        selectNarration(projectId, target.id, versionId);
      }));
    },
    saveAudioCue(projectId, id, cueId, input) {
      return write(() => {
        cut(projectId, id);
        const kind = choice(input.kind, audioCueKinds, 'audio cue type');
        const at = milliseconds(input.at);
        const [start, end] = clipTimes(input);
        const fadeIn = milliseconds(input.fadeIn);
        const fadeOut = milliseconds(input.fadeOut);
        if (fadeIn + fadeOut > end - start) throw new StudioError('Keep both fades within the source excerpt.');
        if (!/^(?:[1-9]\d?|100)$/u.test(input.level ?? '')) throw new StudioError('Enter an audio level from 1 to 100 percent.');
        const pinned = db.prepare(`${audioSources} AND v.id = ?`).get(projectId, input.versionId ?? '');
        if (!pinned) throw new StudioError('Pin an MP3 or WAV version to this project first.', 409);
        const values = [pinned.version_id, kind, at, start, end, Number(input.level), fadeIn, fadeOut];
        if (cueId) {
          const result = db.prepare(`UPDATE content_audio_cue
            SET version_id = ?, kind = ?, at_ms = ?, start_ms = ?, end_ms = ?, level = ?, fade_in_ms = ?, fade_out_ms = ?
            WHERE cut_id = ? AND id = ?`).run(...values, id, cueId);
          if (!result.changes) throw new StudioError('Audio cue not found in this cut.', 404);
          return;
        }
        const { total } = db.prepare('SELECT count(*) AS total FROM content_audio_cue WHERE cut_id = ?').get(id);
        if (total >= maxAudioCues) throw new StudioError(`A cut can hold up to ${maxAudioCues} audio cues.`);
        db.prepare('INSERT INTO content_audio_cue VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), id, ...values);
      });
    },
    removeAudioCue(projectId, id, cueId) {
      cut(projectId, id);
      if (!db.prepare('DELETE FROM content_audio_cue WHERE cut_id = ? AND id = ?').run(id, cueId).changes) {
        throw new StudioError('Audio cue not found in this cut.', 404);
      }
    },
    addClip(projectId, id, input) {
      const [start, end] = clipTimes(input);
      return write(() => {
        cut(projectId, id);
        const pinned = db.prepare(footage).get(projectId, input.versionId ?? '');
        if (!pinned) throw new StudioError('Pin an MP4 or WebM version to this project first.', 409);
        const { total, position } = db.prepare(`SELECT count(*) AS total, COALESCE(max(position),0) AS position
          FROM content_clip WHERE cut_id = ?`).get(id);
        if (total >= maxClips) throw new StudioError(`A cut can hold up to ${maxClips} clips.`);
        insertClip(id, pinned.id, position + 1, start, end);
      });
    },
    trimClip(projectId, id, clipId, input) {
      cut(projectId, id);
      const result = db.prepare('UPDATE content_clip SET start_ms = ?, end_ms = ? WHERE cut_id = ? AND id = ?')
        .run(...clipTimes(input), id, clipId);
      if (!result.changes) throw new StudioError('Clip not found in this cut.', 404);
    },
    moveClip(projectId, id, clipId, direction) {
      return write(() => {
        cut(projectId, id);
        const ordered = clips(id);
        const index = ordered.findIndex(clip => clip.id === clipId);
        if (index < 0) throw new StudioError('Clip not found in this cut.', 404);
        const clip = ordered[index];
        const other = ordered[index + (direction === 'up' ? -1 : 1)];
        if (!other) return;
        const update = db.prepare('UPDATE content_clip SET position = ? WHERE id = ? AND cut_id = ?');
        update.run(0, clip.id, id);
        update.run(clip.position, other.id, id);
        update.run(other.position, clip.id, id);
      });
    },
    removeClip(projectId, id, clipId) {
      cut(projectId, id);
      if (!db.prepare('DELETE FROM content_clip WHERE cut_id = ? AND id = ?').run(id, clipId).changes) {
        throw new StudioError('Clip not found in this cut.', 404);
      }
    },
    verifyEditMusic(projectId, music) {
      if (music && db.prepare(`${audioSources} AND v.id = ?`).get(projectId, music.version_id)?.sha256 !== music.sha256) {
        throw new StudioError('Pin the original music before using this edit.', 409);
      }
    },
    verifyEditVoice,
    openEdit(projectId, { editId, title, format, clips: timeline, audioCues: music, narration: voice, captions: track }) {
      return write(() => {
        for (const cue of music) this.verifyEditMusic(projectId, cue);
        this.verifyEditVoice(projectId, voice);
        if (track) verifyCaptions(track, timeline.reduce((sum, c) => sum + c.end_ms - c.start_ms, 0));
        for (const clip of timeline) {
          if (db.prepare(footage).get(projectId, clip.version_id)?.sha256 !== clip.sha256) {
            throw new StudioError('Pin the original footage before opening this edit.', 409);
          }
        }
        // Each render task reserves one ID. A retry reopens any subsequent manual changes.
        if (db.prepare('SELECT id FROM content_cut WHERE project_id = ? AND id = ?').get(projectId, editId)) return editId;
        create(projectId, { title, format }, editId);
        timeline.forEach((clip, i) => insertClip(editId, clip.version_id, i + 1, clip.start_ms, clip.end_ms));
        if (voice) db.prepare('INSERT INTO content_narration VALUES (?, ?)').run(editId, voice.version_id);
        if (track) db.prepare('INSERT INTO content_caption VALUES (?, ?)').run(editId, JSON.stringify(track));
        for (const cue of music) {
          db.prepare('INSERT INTO content_audio_cue VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), editId,
            cue.version_id, cue.kind === 'effect' ? 'effect' : 'music', 0, cue.start_ms, cue.end_ms, cue.level, cue.fade_in_ms, cue.fade_out_ms);
        }
        return editId;
      });
    },
    sourceFrameRate,
    recipe(projectId, id, { includeNarration = true, pictureOnly = false, musicId } = {}) {
      const selected = cut(projectId, id);
      const shots = clips(id);
      if (!shots.length) throw new StudioError('Add a clip before drafting a render.', 409);
      const duration = shots.reduce((sum, shot) => sum + shot.end_ms - shot.start_ms, 0);
      if (duration > maxDuration) {
        throw new StudioError('Keep a local cut to 20 minutes or less.');
      }
      const bytes = new Map(shots.map(shot => [shot.version_id, shot.size]));
      const voice = includeNarration ? narration(id) : null;
      if (voice && !pictureOnly) bytes.set(voice.version_id, voice.size);
      const savedCues = audioCues(id);
      const cues = pictureOnly ? savedCues.filter(cue => cue.kind === 'music' && cue.id === musicId) : savedCues;
      if (pictureOnly && musicId && !cues.length) throw new StudioError('Select a music cue from this cut.', 409);
      const pinnedAudio = db.prepare(`${audioSources} AND v.id = ?`);
      for (const cue of cues) {
        if (!pictureOnly && cue.at_ms + cue.end_ms - cue.start_ms > duration) {
          throw new StudioError(`Move or trim ${cue.title} so its audio cue ends within the cut.`, 409);
        }
        if (!pinnedAudio.get(projectId, cue.version_id)) throw new StudioError(`Pin the selected version of ${cue.title} before drafting this render.`, 409);
        bytes.set(cue.version_id, cue.size);
      }
      if ([...bytes.values()].reduce((sum, size) => sum + size, 0) > maxSourceBytes) throw new StudioError('The selected source versions exceed 512 MiB.');
      if (pictureOnly) return { cut: selected, clips: shots, audioCues: savedCues, music: cues[0], narration: voice, captions: captions(id) };
      const track = captions(id);
      if (track) verifyCaptions(track, duration);
      const storyboard = cutStoryboard(id);
      const recipe = { cutId: selected.id, title: selected.title, format: selected.format, clips: shots, ...(storyboard && { storyboard }),
        ...(voice && { narration: voice }), ...(cues.length && { audioCues: cues }), ...(track && { captions: track }) };
      // Pin the discussion at render time. Later proposals on the same copy
      // must never replace the listening test on this saved version.
      const copy = includeNarration && cues.length && db.prepare('SELECT brief_id FROM screening_copy WHERE cut_id = ?').get(id);
      const review = copy && cueReview(projectId, id, releaseExperiment(db, projectId, copy.brief_id), recipe);
      if (review?.complete && review.matches) recipe.timingMissionId = review.missionId;
      return recipe;
    },
    renders(projectId, cutId) {
      if (cutId) return db.prepare(`${completedRender} AND ${renderedCut} = ?
        ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId, cutId).map(renderRecord);
      return db.prepare(`${completedRender} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId).map(renderRecord);
    },
    cueTrials(projectId, cutId) {
      return db.prepare(`${completedRecording} AND NOT (${mainMix}) AND ${renderedCut} = ?
        ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId, cutId).map(renderRecord);
    },
    recentGameCuts(projectId) {
      // Match cutRender, including opened Director timelines. Teasers and
      // single shots have different sources and do not belong in this list.
      return db.prepare(`SELECT j.id, j.created_at, j.result, ${renderedCut} AS cut_id ${completedTask}
        ${finishedInProject} AND j.provider = 'ffmpeg' AND json_extract(j.result, '$.preview') IS NOT NULL
        AND ${mainMix} AND ${renderedCut} IS NOT NULL ORDER BY j.created_at DESC, j.rowid DESC LIMIT 6`).all(projectId).map(renderRecord);
    },
    cutRender(projectId, cutId, renderId, { includeTrial = false } = {}) {
      const row = db.prepare(`${includeTrial ? completedRecording : completedRender} AND j.provider = 'ffmpeg' AND j.id = ?
        AND ${renderedCut} = ?`).get(projectId, renderId, cutId);
      if (!row) throw new StudioError('Choose a finished render from this cut.', 404);
      return renderRecord(row);
    },
    promotions(projectId, cutId, renderId) {
      return db.prepare(`${completedRender} AND j.provider = 'ffmpeg' AND json_extract(j.input, '$.promo.cutId') = ?
        AND json_extract(j.input, '$.promo.renderId') = ? ORDER BY j.created_at DESC, j.rowid DESC`)
        .all(projectId, cutId, renderId).map(renderRecord);
    },
    trailerRender(projectId, cutId, renderId) {
      const row = db.prepare(`${completedRender} AND j.provider = 'ffmpeg' AND j.id = ?
        AND COALESCE(${renderedCut}, json_extract(j.input, '$.promo.cutId')) = ?`).get(projectId, renderId, cutId);
      if (!row) throw new StudioError('Choose a finished trailer from this cut.', 404);
      return renderRecord(row);
    },
    // The owner can pin a cut from another film project to this game.
    // Suggest only a preferred game revision still using a pinned, earlier
    // render of this cut. Keep observations and conversations in the game.
    reviewedGameScenes(projectId, cutId, render) {
      return db.prepare(`SELECT c.id AS comparisonId, b.revision_id AS revisionId,
          json_extract(b.build, '$.cinematic.pair.event') AS event,
          json_extract(b.build, '$.cinematic.kind') AS kind
        FROM revision_comparison c JOIN revision_web_build b ON b.revision_id =
          CASE c.verdict WHEN 'baseline' THEN c.baseline_id WHEN 'candidate' THEN c.candidate_id END
        JOIN json_each(b.build, '$.cinematic.cues') cue
        JOIN project_library_version p ON p.project_id = c.project_id AND p.version_id = json_extract(cue.value, '$.versionId')
        WHERE json_extract(b.build, '$.cinematic.pair.id') = c.id
          AND json_extract(cue.value, '$.event') = json_extract(b.build, '$.cinematic.pair.event')
          AND json_type(cue.value, '$.scene') = 'object'
          AND p.version_id IN (SELECT s.version_id ${completedTask} JOIN library_render s ON s.render_id = j.id
            ${finishedInProject} AND j.provider = 'ffmpeg' AND ${renderedCut} = ?
            AND j.rowid < (SELECT rowid FROM local_job WHERE id = ?))
          AND (json_extract(cue.value, '$.sha256') <> ? OR COALESCE(json_extract(cue.value, '$.scene.captions.sha256'), '') <> ?)
        ORDER BY c.reviewed_at DESC, c.rowid DESC`)
        .all(projectId, cutId, render.id, render.preview.sha256, render.captions?.sha256 ?? '');
    },
    // This reference stays on the host. Opening a borrowed scene must recheck
    // the game's active pin, even when the packaged video still plays.
    gameSoundSource(projectId, cue) {
      return db.prepare(`SELECT v.asset_id AS assetId, v.id AS versionId,
          CASE WHEN p.version_id IS NOT NULL THEN m.project_id END AS projectId,
          CASE WHEN p.version_id IS NOT NULL THEN j.id END AS renderId ${completedTask}
        JOIN library_render s ON s.render_id = j.id JOIN library_version v ON v.id = s.version_id
        LEFT JOIN project_library_version p ON p.version_id = v.id AND p.project_id = ?
        WHERE v.id = ? AND v.sha256 = ?
          AND j.action = 'render' AND j.status = 'completed' AND j.provider = 'ffmpeg'
          AND t.input ->> '$.planStage.intent' = 'sound'
          AND v.sha256 = j.result ->> '$.preview.sha256'`).get(projectId, cue.versionId, cue.sha256);
    },
    // Resolve only the exact pinned video. Keep the source project and its notes private.
    gameScene(projectId, versionId) {
      const row = db.prepare(`SELECT json_extract(j.result, '$.durationSeconds') AS durationSeconds,
          json_extract(j.result, '$.captions') AS track ${completedTask}
        JOIN library_render s ON s.render_id = j.id JOIN library_version v ON v.id = s.version_id
        JOIN project_library_version p ON p.version_id = v.id
        WHERE p.project_id = ? AND v.id = ? AND j.action = 'render' AND j.status = 'completed'
          AND ((j.provider IN ('ffmpeg','blender') AND ${mainMix} AND EXISTS(
            SELECT 1 FROM film_scene_binding b JOIN revision r ON r.id=b.revision
            JOIN film_scene_set f ON f.id=b.scene_set WHERE b.version=v.id AND b.render=j.id
              AND r.project_id=p.project_id AND f.project=m.project_id))
          OR (j.provider = 'ffmpeg' AND (${renderedCut} IS NOT NULL OR (
            t.input ->> '$.planStage.intent' IN ('scenes', 'sound')
            AND json_array_length(j.result, '$.stageShots') = 1
            AND j.result ->> '$.stageShots[0].sound' IN ('clock', 'bell', 'train')
            AND j.result -> '$.stageShots' = j.input -> '$.stageShots'
            AND CASE WHEN t.input -> '$.retakeTasks' IS NULL THEN j.input -> '$.stageShots' = t.input -> '$.stageShots'
              ELSE j.input ->> '$.planStage.renderId' = t.input ->> '$.soundReview.renderId'
                AND EXISTS (SELECT 1 FROM json_each(t.input, '$.soundReview.revision.frames') f
                  WHERE j.input -> '$.stageShots' = json_set(t.input -> '$.stageShots', '$[0].cue', 'frame-' || f.value))
              END))
          )) AND v.sha256 = json_extract(j.result, '$.preview.sha256')`).get(projectId, versionId);
      if (!row) throw new StudioError('Reopen the finished cut and pin it to this game.', 409);
      const captions = row.track && JSON.parse(row.track);
      if (captions) verifyCaptions(captions, Math.round(row.durationSeconds * 1000));
      return { durationSeconds: row.durationSeconds, captions };
    },
    // Only the original, pinned render in this project can supply a public caption track.
    trailerTrack(projectId, versionId) {
      const source = db.prepare(`SELECT j.id, json_extract(j.result, '$.captions') AS track ${completedTask}
        JOIN library_render s ON s.render_id = j.id JOIN library_version v ON v.id = s.version_id
        JOIN project_library_version p ON p.version_id = v.id AND p.project_id = m.project_id
        ${finishedInProject} AND j.provider = 'ffmpeg' AND COALESCE(${renderedCut}, json_extract(j.input, '$.promo.cutId')) IS NOT NULL
          AND v.id = ? AND v.sha256 = json_extract(j.result, '$.preview.sha256')`).get(projectId, versionId);
      if (!source?.track) return playtestTrack(db, projectId, versionId);
      const track = JSON.parse(source.track);
      verifyCaptions(track);
      return { ...track, renderId: source.id };
    },
    comparisonRenders(projectId, comparisonId) {
      return db.prepare(`${completedRender} AND json_extract(j.input, '$.comparisonVideo.id') = ?
        ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId, comparisonId).map(renderRecord);
    },
    playableTeasers(projectId, revisionId) {
      return db.prepare(`${completedRender} AND json_extract(j.result, '$.playableTeaser.revisionId') = ?
        ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId, revisionId).map(renderRecord);
    },
    outcomeCut(projectId, { clip, sha256 }, sourceRenders) {
      // A title or a matching image alone cannot establish which timeline
      // the creator used. Require both the exact preview and its render job.
      const row = db.prepare(`SELECT ${renderedCut} AS id, j.id AS renderId ${completedTask}
        ${finishedInProject} AND j.provider = 'ffmpeg'
        AND 'media/' || json_extract(j.result, '$.preview.id') || '.mp4' = ?
        AND json_extract(j.result, '$.preview.sha256') = ?`).get(projectId, clip, sha256);
      if (!row?.id || !sourceRenders?.includes(row.renderId)) return;
      const source = db.prepare('SELECT id, title FROM content_cut WHERE project_id = ? AND id = ?').get(projectId, row.id);
      if (source) return { ...source, renderId: row.renderId,
        canCopy: Boolean(releasedTimeline(projectId, { render: { id: row.renderId } })) };
    },
    animatics(projectId, { id, version }) {
      return db.prepare(`${completedRender} AND j.result ->> '$.animatic.id' = ? AND j.result ->> '$.animatic.version' = ?
        ORDER BY j.rowid DESC LIMIT 8`).all(projectId, id, version).map(renderRecord);
    },
    render(projectId, jobId, { includeTrial = false } = {}) {
      const row = db.prepare(`${includeTrial ? completedRecording : completedRender} AND j.id = ?`).get(projectId, jobId);
      if (!row) throw new StudioError('Finished render not found in this project.', 404);
      return renderRecord(row);
    }
  };
}
