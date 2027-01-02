import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { stageRecipe } from './animatic.mjs';
import { clipTimes, cutFormats } from './content-store.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const storyboardSchema = `
  CREATE TABLE storyboard (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id)
  ) STRICT;
  CREATE TABLE storyboard_version (
    storyboard_id TEXT NOT NULL REFERENCES storyboard(id),
    version INTEGER NOT NULL CHECK(version > 0),
    content TEXT NOT NULL CHECK(json_valid(content)),
    saved_at TEXT NOT NULL,
    PRIMARY KEY(storyboard_id, version)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE storyboard_cut (
    cut_id TEXT PRIMARY KEY REFERENCES content_cut(id),
    storyboard_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    FOREIGN KEY(storyboard_id, version) REFERENCES storyboard_version(storyboard_id, version),
    UNIQUE(storyboard_id, version)
  ) STRICT;
  PRAGMA user_version = 55;
`;

export const maxStoryboardShots = 12;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const images = "('image/png', 'image/jpeg', 'image/webp')";
const videos = "('video/mp4', 'video/webm')";

function sequence(fields) {
  return { title: required(fields.title, 'Sequence title', 100), format: choice(fields.format, cutFormats, 'frame format'),
    intent: required(fields.intent, 'Sequence intent', 1400) };
}

function shotText(fields) {
  return { title: required(fields.title, 'Shot name', 80), picture: required(fields.picture, 'Framing and action', 380),
    notes: fields.notes?.trim() ? required(fields.notes, 'Sound or transition notes', 240) : '' };
}

function setStandIns(content, fields) {
  const { shots } = stageRecipe(content, fields);
  for (const { id, ...standIn } of shots) content.shots.find(shot => shot.id === id).standIn = standIn;
}

function boardRecord({ content, storyboard_id: id, ...row }) {
  return { id, ...row, ...JSON.parse(content) };
}

function boardContent({ id, version, saved_at, ...content }) {
  return content;
}

export function createStoryboardStore(db, write, project, projectBrief, rehearsalSaves) {
  const media = `SELECT v.id, v.asset_id, v.label, v.sha256, a.title
    FROM project_library_version p JOIN library_version v ON v.id = p.version_id
    JOIN library_asset a ON a.id = v.asset_id WHERE p.project_id = ?`;

  function get(projectId, id, version) {
    const row = db.prepare(`SELECT v.* FROM storyboard b JOIN storyboard_version v ON v.storyboard_id = b.id
      WHERE b.project_id = ? AND b.id = ? AND v.version = COALESCE(?, (
        SELECT max(version) FROM storyboard_version WHERE storyboard_id = b.id))`).get(projectId, id, version ?? null);
    if (!row) throw new StudioError('Storyboard version not found in this project.', 404);
    return boardRecord(row);
  }

  function save(id, version, content) {
    db.prepare('INSERT INTO storyboard_version VALUES (?, ?, ?, ?)').run(id, version, JSON.stringify(content), new Date().toISOString());
    return version;
  }

  function mediaVersion(projectId, versionId, allowed, label) {
    if (!versionId) return null;
    const pinned = db.prepare(`${media} AND v.preview IN ${allowed} AND v.id = ?`).get(projectId, versionId);
    if (!pinned) throw new StudioError(`Pin the selected ${label} version to this project first.`, 409);
    return pinned;
  }

  function shot(projectId, id, version, shotId) {
    const board = get(projectId, id, version);
    const selected = board.shots.find(item => item.id === shotId);
    if (!selected) throw new StudioError('Shot not found in this storyboard version.', 404);
    return { board, shot: selected };
  }

  // Resolve each placement independently. Two appearances of one asset
  // can use different trims and a later edit must not change either one.
  function takeSelection(projectId, id, version, fields) {
    const board = get(projectId, id, version);
    return board.shots.map(({ video }, index) => {
      const selected = fields['take' + index];
      if (!selected && !video) return null;
      const pinned = mediaVersion(projectId, selected, videos, 'footage');
      if (!pinned) throw new StudioError('Choose a pinned video for each existing shot.', 409);
      const [start, end] = clipTimes({ start: fields['in' + index], end: fields['out' + index] });
      return { ...pinned, start, end };
    });
  }

  function renderTarget(projectId, origin, versionId) {
    const source = shot(projectId, origin.id, origin.version, origin.shotId);
    const board = get(projectId, origin.id);
    const currentShot = board.shots.find(item => item.id === origin.shotId);
    return { source, board, currentShot,
      attached: Boolean(versionId && currentShot?.video?.id === versionId),
      unchanged: source.board.format === board.format && isDeepStrictEqual(source.shot, currentShot) };
  }

  function stageTarget(projectId, { animatic, durationSeconds }, versionId) {
    const source = get(projectId, animatic.id, animatic.version);
    const board = get(projectId, source.id);
    const gaps = source.shots.filter(shot => !shot.video);
    let end = 0;
    const trims = animatic.shots.map(({ id, seconds }, index) => {
      if (id !== gaps[index]?.id || !Number.isInteger(seconds) || seconds < 2 || seconds > 7) {
        throw new StudioError('The stand-ins do not match the missing shots.', 409);
      }
      const start = end;
      end += seconds * 1000;
      return { id, start, end, title: gaps[index].title };
    });
    if (!trims.length || trims.length !== gaps.length || end !== durationSeconds * 1000) {
      throw new StudioError('The animatic does not cover the missing shots.', 409);
    }
    const attached = Boolean(versionId && trims.every(({ id, start, end }) => {
      const video = board.shots.find(shot => shot.id === id)?.video;
      return video?.id === versionId && video.start === start && video.end === end;
    }));
    return { source, board, trims, attached, unchanged: board.version === source.version };
  }

  function placeFilm(projectId,id,versionId,trims,count){
    if(!db.isTransaction)throw new Error('Attach the film with its take.');
    const board=get(projectId,id);
    const video=mediaVersion(projectId,versionId,videos,'film');
    if(!video||board.version!==1||board.shots.length!==count||trims.length!==count||board.shots.some(s=>s.video))
      throw new StudioError('Keep the current board edits. Use the new film in the recording editor.',409);
    for(const [i,{start,end}] of trims.entries()){
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end-start<100||start!==(trims[i-1]?.end??0))
        throw new StudioError('A shot needs at least 0.1 seconds for the editor.',409);
      if(count===3&&trims[i].still)board.shots[i].still=mediaVersion(projectId,trims[i].still,images,'picture');
      board.shots[i].video={...video,start,end};
    }
    const {version,saved_at,id:boardId,...content}=board;
    return save(boardId,version+1,content);
  }

  // Each accepted placement is written in the transaction with its review.
  // A screening fills gaps only. The single-take editor can replace footage.
  function placeRows(p,id,expected,rows,emptyOnly){
    if(!db.isTransaction)throw new Error('Place the take with its review.');
    const board=get(p,id);
    if(board.version!==expected||!rows.length||new Set(rows.map(r=>r.shot)).size!==rows.length)
      throw new StudioError('Reopen the current storyboard first.',409);
    let changed=false;
    for(const {shot:shotId,file,start_ms:start,end_ms:end} of rows){
      const shot=board.shots.find(s=>s.id===shotId),source=mediaVersion(p,file,videos,'footage');
      if(!source||!shot||emptyOnly&&shot.video)throw new StudioError('Reopen the current storyboard first.',409);
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>3600000||end-start<100)
        throw new StudioError('Check the trim on this take.');
      if(shot.video?.id===source.id&&shot.video.start===start&&shot.video.end===end)continue;
      shot.video={...source,start,end};
      changed=true;
    }
    return changed?save(id,expected+1,boardContent(board)):board.version;
  }

  function fromSource(projectId,id,fields,shots){
    if(!db.isTransaction)throw new Error('Save the sequence and its origin together.');
    project(projectId);
    db.prepare('INSERT INTO storyboard VALUES (?, ?)').run(id,projectId);
    const content={...sequence(fields),shots:shots.map(shot=>({id:randomUUID(),...shotText(shot)}))};
    save(id,1,content);
    return id;
  }

  return {
    get,
    shot,
    fromPassage(projectId,id,board){
      if(board.shots.length!==3)throw new StudioError('Choose three film shots.');
      return fromSource(projectId,id,board,board.shots);
    },
    // Copy approved staging directions into a fresh sequence. The take
    // keeps these exact version-one placements even if the editor revises it.
    fromBeat(projectId,fields,shots){
      if(shots.length!==4)throw new StudioError('Choose an approved four-shot scene.');
      return fromSource(projectId,randomUUID(),fields,shots);
    },
    // Preserve the exact placement, still, cues and every other take.
    placeTake(p,id,expected,shot,file,start_ms,end_ms){
      return placeRows(p,id,expected,[{shot,file,start_ms,end_ms}],false);
    },
    placeKeepers(p,id,expected,rows){
      return placeRows(p,id,expected,rows,true);
    },
    placeStoryFilm(projectId,id,versionId,trims){return placeFilm(projectId,id,versionId,trims,4)},
    fromStoryRoute(projectId,fields,shots,versionId,trims){
      if(!db.isTransaction||![4,8].includes(shots.length))throw new StudioError('Choose one or two approved scenes.');
      const id=fromSource(projectId,randomUUID(),fields,shots);
      placeFilm(projectId,id,versionId,trims,shots.length);
      return id;
    },
    placeChapterReel(projectId,id,versionId,trims){return placeFilm(projectId,id,versionId,trims,3)},
    // Called from the transaction that also records the private origin.
    // Edit only the chosen placement. Preserve its pinned media and timing.
    changePicture(projectId,id,expected,shotId,text) {
      if (!db.isTransaction) throw new Error('Save the shot and its origin together.');
      const board=get(projectId,id);
      const target=board.shots.find(s=>s.id===shotId);
      if (board.version!==expected || !target) throw new StudioError('Check the current shot before saving.',409);
      target.picture=required(text,'Framing and action',380);
      return save(id,expected+1,boardContent(board));
    },
    takeSelection,
    saveTakes(projectId, id, version, fields, verified) {
      return write(() => {
        const takes = takeSelection(projectId, id, version, fields);
        if (!isDeepStrictEqual(takes, verified)) throw new StudioError('Reopen the rehearsal to check the selected footage.', 409);
        const latest = get(projectId, id);
        const content = boardContent(get(projectId, id, version));
        content.shots.forEach((shot, i) => { if (takes[i]) shot.video = takes[i]; });
        // Accept a no-op or an exact retry of the immediately preceding save.
        if (latest.version <= version + 1 && isDeepStrictEqual(content, boardContent(latest))) return latest.version;
        if (latest.version !== version) throw new StudioError('The storyboard changed. Open the current version before saving footage.', 409);
        return save(id, version + 1, content);
      });
    },
    renderTarget,
    stageTarget,
    // One Library transaction and one storyboard version for the whole pass.
    attachStage(projectId, render, expected, versionId) {
      const { board, trims, attached, unchanged } = stageTarget(projectId, render, versionId);
      if (attached) return board.version;
      if (!unchanged || expected !== String(board.version)) throw new StudioError('Rehearse the latest storyboard first.', 409);
      const video = mediaVersion(projectId, versionId, videos, 'animatic');
      if (!video) throw new StudioError('Pin the animatic before attaching it.', 409);
      for (const { id, start, end } of trims) {
        board.shots.find(shot => shot.id === id).video = { ...video, start, end };
      }
      const { id, version, saved_at, ...content } = board;
      return save(id, version + 1, content);
    },
    // Called inside the Library transaction that pins this exact render.
    attachRender(projectId, origin, expected, versionId, duration) {
      const { board, currentShot, attached, unchanged } = renderTarget(projectId, origin, versionId);
      if (attached) return board.version;
      if (expected !== String(board.version) || !unchanged) {
        throw new StudioError('The storyboard changed. Reopen the render or select it from Library for the updated shot.', 409);
      }
      const video = mediaVersion(projectId, versionId, videos, 'footage');
      const end = Math.floor(duration * 1000);
      if (!video || !Number.isSafeInteger(end) || end < 100 || end > 3_600_000) {
        throw new StudioError('Use a finished shot at least 0.1 seconds long.', 409);
      }
      currentShot.video = { ...video, start: 0, end };
      const { id, version, saved_at, ...content } = board;
      return save(id, version + 1, content);
    },
    list(projectId) {
      project(projectId);
      return db.prepare(`SELECT v.* FROM storyboard b JOIN storyboard_version v ON v.storyboard_id = b.id
        WHERE b.project_id = ? AND v.version = (SELECT max(version) FROM storyboard_version WHERE storyboard_id = b.id)
        ORDER BY v.saved_at DESC, b.rowid DESC`).all(projectId).map(boardRecord);
    },
    page(projectId, id, version) {
      const selected = get(projectId, id, version);
      const versions = db.prepare('SELECT version, saved_at FROM storyboard_version WHERE storyboard_id = ? ORDER BY version DESC').all(id);
      const cut = db.prepare('SELECT cut_id FROM storyboard_cut WHERE storyboard_id = ? AND version = ?').get(id, selected.version);
      const sourceBrief = selected.sourceBriefId && projectBrief(projectId, selected.sourceBriefId);
      return { selected, versions, cut, sourceBrief, stills: db.prepare(`${media} AND v.preview IN ${images} ORDER BY a.title, v.created_at DESC`).all(projectId),
        footage: db.prepare(`${media} AND v.preview IN ${videos} ORDER BY a.title, v.created_at DESC`).all(projectId) };
    },
    saveTiming(projectId, id, version, fields) {
      return write(() => {
        const content = boardContent(get(projectId, id, version));
        const latest = get(projectId, id);
        setStandIns(content, fields);
        const source = { kind: 'film', id, version };
        if (fields.intent === 'from-trial') {
          if (!rehearsalSaves.canContinue(projectId, source, fields, boardContent(get(projectId, id, version)), content)) {
            throw new StudioError('Reopen the comparison and try just one crew change on the original timing.', 409);
          }
        } else {
          if (latest.version <= version + 1 && isDeepStrictEqual(content, boardContent(latest))) return latest.version;
          if (latest.version !== version) throw new StudioError('Open the latest storyboard to save your timing.', 409);
        }
        const saved = save(id, latest.version + 1, content);
        rehearsalSaves.record(projectId, source, fields, saved, content);
        return saved;
      });
    },
    create(projectId, fields, plan, rehearsal = false, firstShot = null) {
      if (!uuid.test(fields.requestId ?? '')) throw new StudioError('Refresh the storyboard list before creating a sequence.');
      const content = { ...sequence(fields), shots: [] };
      return write(() => {
        project(projectId);
        const { requestId: id } = fields;
        if (fields.sourceBriefId !== undefined) content.sourceBriefId = projectBrief(projectId, fields.sourceBriefId).id;
        if (plan) {
          if (plan.handoff.kind !== 'film' || plan.briefId !== content.sourceBriefId || plan.digest !== fields.planDigest) {
            throw new StudioError('Reopen the chosen film plan before creating the sequence.', 409);
          }
          content.sourcePlanId = plan.id;
        } else if (fields.planDigest !== undefined) throw new StudioError('Reopen the chosen film plan.', 409);
        if (firstShot) {
          if (plan || rehearsal) throw new StudioError('Choose one way to start this storyboard.');
          content.shots = [{ id: randomUUID(), ...shotText(firstShot) }];
        }
        if (plan || rehearsal) {
          content.shots = Array.from({ length: plan ? plan.handoff.shots.length : 2 }, (_, i) => ({ id: randomUUID(),
            ...shotText({ title: fields['title' + i], picture: fields['picture' + i], notes: fields['notes' + i] }) }));
          if (rehearsal) {
            content.rehearsal = true;
            setStandIns(content, fields);
          }
        }
        const existing = db.prepare('SELECT project_id FROM storyboard WHERE id = ?').get(id);
        if (existing) {
          if (existing.project_id !== projectId) throw new StudioError('Refresh the storyboard list.', 409);
          const first = get(projectId, id, 1);
          const withoutIds = shots => shots.map(({ id, ...shot }) => shot);
          if (first.title !== content.title || first.intent !== content.intent || first.format !== content.format ||
              first.sourceBriefId !== content.sourceBriefId || first.sourcePlanId !== content.sourcePlanId ||
              !isDeepStrictEqual(withoutIds(first.shots), withoutIds(content.shots))) {
            throw new StudioError('This sequence was already created. Open it to make changes.', 409);
          }
        } else {
          db.prepare('INSERT INTO storyboard VALUES (?, ?)').run(id, projectId);
          save(id, 1, content);
        }
        return id;
      });
    },
    update(projectId, id, operation, shotId, fields) {
      return write(() => {
        const { id: boardId, version, saved_at, ...content } = get(projectId, id);
        if (fields.expected !== String(version)) throw new StudioError('The storyboard changed. Open its latest version before editing.', 409);
        const { title, format, intent, shots } = content;
        if (operation === 'sequence') {
          const changes = sequence(fields);
          if (title === changes.title && format === changes.format && intent === changes.intent) return version;
          Object.assign(content, changes);
        } else {
          const index = shots.findIndex(shot => shot.id === shotId);
          if (operation !== 'add' && index < 0) throw new StudioError('Shot not found in this storyboard.', 404);
          if (operation === 'remove') shots.splice(index, 1);
          if (operation === 'up' || operation === 'down') {
            const target = index + (operation === 'up' ? -1 : 1);
            if (!shots[target]) return version;
            [shots[index], shots[target]] = [shots[target], shots[index]];
          }
          if (operation === 'add' || operation === 'save') {
            if (operation === 'add' && shots.length >= maxStoryboardShots) {
              throw new StudioError(`A sequence can hold up to ${maxStoryboardShots} shots. Create another sequence for the next section.`);
            }
            const still = mediaVersion(projectId, fields.stillId, images, 'still image');
            const video = mediaVersion(projectId, fields.videoId, videos, 'footage');
            const [start, end] = video ? clipTimes(fields) : [];
            const shot = { id: shotId, ...shotText(fields), still, video: video && { ...video, start, end } };
            if (operation === 'save' && shots[index].standIn) shot.standIn = shots[index].standIn;
            if (operation === 'add') shots.push(shot);
            else if (JSON.stringify(shots[index]) === JSON.stringify(shot)) return version;
            else shots[index] = shot;
          }
        }
        return save(id, version + 1, content);
      });
    }
  };
}
