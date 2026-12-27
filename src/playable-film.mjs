import { validPlaces } from './story-lab/place-rules.mjs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { canRunBrowserQa } from './browser-qa-plan.mjs';
import { verifyCaptions, webVtt } from './captions.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { createCreatorChoices, openingId } from './creator-choice.mjs';
import { packRadioFilm } from './radio-film/package.mjs';
import { packCharacterScene } from './cast/package.mjs';

export const playableFilmSchema = `
  CREATE TABLE content_playable_film (
    project_id TEXT PRIMARY KEY REFERENCES project(id),
    version INTEGER NOT NULL CHECK(version > 0),
    graph TEXT NOT NULL CHECK(json_valid(graph))
  ) STRICT;
  PRAGMA user_version = 27;
`;

// The public player and portable files never need the private proposal ID.
// Only a screening's frozen recipe proves a pre-upgrade revision's origin.
export const playableOriginSchema = `
  CREATE TABLE IF NOT EXISTS playable_origin (
    revision_id TEXT PRIMARY KEY REFERENCES revision_web_build(revision_id),
    proposal_id TEXT NOT NULL REFERENCES mission(id),
    draft_version INTEGER NOT NULL CHECK(draft_version > 0)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS playable_by_proposal ON playable_origin(proposal_id);
  INSERT OR IGNORE INTO playable_origin
    SELECT v.id, proposal.id, t.input ->> '$.filmScreening.version'
    FROM revision v JOIN revision_web_build b ON b.revision_id = v.id
    JOIN mission_task t ON t.mission_id = v.mission_id
    JOIN mission proposal ON proposal.id = t.input ->> '$.filmScreening.graph.direction.missionId'
      AND proposal.project_id = v.project_id
    WHERE v.id = t.input ->> '$.filmScreening.revisionId'
      AND b.build ->> '$.playableFilm.screening.draftVersion' = t.input ->> '$.filmScreening.version';
  PRAGMA user_version = 88;
`;

export const filmSceneLimit = 16;
export const filmChoiceLimit = 3;
export const filmWaitLimit = 30;
export const filmAssemblySpecialist = { id: 'gamebrain-film-assembly', name: 'Playable Film Assembly Specialist', actions: ['build'] };
const sceneId = /^s(?:[1-9]|1[0-6])$/u;
const pictureStyle = await readFile(new URL('./story-lab/place-player.css',import.meta.url),'utf8');
export const playedMedia = await readFile(new URL('./played-media.js', import.meta.url));
export const playableFilmPlayer = Buffer.concat([playedMedia, await readFile(new URL('./playable-film-player.js', import.meta.url))]);
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function canScreenFilm(scope) {
  return canRunBrowserQa(scope) && scope.agents.includes(filmAssemblySpecialist.id) && scope.actions.includes('build');
}

export function filmScreeningIdentity({ version, graph, renders, baselineReport }) {
  return { draftVersion: version, sourceSha256: createHash('sha256').update(JSON.stringify({ graph, renders })).digest('hex'),
    ...(baselineReport && { baselineReport }) };
}

function optional(value, label, max) {
  return value?.trim() ? required(value, label, max) : '';
}

function readGraph(fields) {
  const ids = Object.keys(fields).flatMap(key => {
    const id = /^scene-(s\d+)-label$/u.exec(key)?.[1];
    return id ? [id] : [];
  });
  if (!ids.length || ids.length > filmSceneLimit || ids.some(id => !sceneId.test(id))) {
    throw new StudioError('Use between 1 and ' + filmSceneLimit + ' scenes.');
  }
  const target = value => {
    if (value && !ids.includes(value)) throw new StudioError('Each choice must lead to a scene in this film.');
    return value || '';
  };
  return { title: optional(fields.title, 'Film title', 100), opening: target(fields.opening), scenes: ids.map(id => {
    const prefix = 'scene-' + id;
    const choices = Array.from({ length: filmChoiceLimit }, (_, index) => {
      const label = optional(fields[prefix + '-choice-' + index], 'Choice label', 100);
      const next = target(fields[prefix + '-target-' + index]);
      return { label, next };
    });
    const fallback = fields[prefix + '-wait'];
    let timing;
    if (fallback) {
      const choice = choices.find((_, i) => String(i + 1) === fallback);
      const seconds = fields[prefix + '-seconds'];
      if (!choice?.next) throw new StudioError('Choose a destination for the timed choice.');
      if (!/^[1-9]\d?$/u.test(seconds)) throw new StudioError('Use whole seconds for the timed choice.');
      timing = { next: choice.next, mode: fields[prefix + '-timing'], seconds: Number(seconds) };
    }
    const scene = { id, label: optional(fields[prefix + '-label'], 'Scene title', 100), renderId: fields[prefix + '-render'] || '',
      choices: choices.filter(choice => choice.label || choice.next), ...(timing && { timing }) };
    validateTiming(scene);
    return scene;
  }) };
}

// Timers only select existing choices. A viewer can always turn them off
// without losing a destination, including when using an older draft.
function validateTiming({ choices, timing }) {
  if (timing === undefined) return;
  if (!timing || !['after', 'during'].includes(timing.mode) ||
      !Number.isInteger(timing.seconds) || timing.seconds < 2 || timing.seconds > filmWaitLimit) {
    throw new StudioError(`Choose when to show choices and allow 2 to ${filmWaitLimit} whole seconds.`);
  }
  if (!timing.next || choices.filter(c => c.next === timing.next).length !== 1) {
    throw new StudioError('A timed choice needs one matching destination in this scene.');
  }
}

export function validateFilmTiming(scenes) {
  for (const scene of scenes.values()) {
    validateTiming(scene);
    const visited = new Set();
    for (let step = scene; step.timing; step = scenes.get(step.timing.next)) {
      if (visited.has(step.id) || !scenes.has(step.timing.next)) {
        throw new StudioError('Timed choices must reach an ending or wait for the viewer. Break the automatic loop.');
      }
      visited.add(step.id);
    }
  }
}

function reachable(start, neighbors) {
  const found = new Set(start);
  const pending = [...found];
  while (pending.length) {
    for (const next of neighbors(pending.pop())) {
      if (found.has(next)) continue;
      found.add(next);
      pending.push(next);
    }
  }
  return found;
}

export function validateFilm(graph) {
  required(graph.title, 'Film title', 100);
  if (!graph.opening) throw new StudioError('Choose the opening scene.');
  const scenes = new Map(graph.scenes.map(scene => [scene.id, scene]));
  validateFilmTiming(scenes);
  const incoming = new Map(graph.scenes.map(scene => [scene.id, []]));
  for (const scene of graph.scenes) {
    if (Object.hasOwn(scene, 'points') && (scene.id !== graph.opening || scene.choices.length !== 2 ||
        scene.timing?.mode !== 'after' || !validPlaces(scene.points))) {
      throw new StudioError('Place two separate actions on the held opening frame.');
    }
    if (!scene.label || !scene.renderId) throw new StudioError('Give every scene a title and a finished render.');
    const labels = new Set();
    const targets = new Set();
    for (const { label, next } of scene.choices) {
      const key = label.toLowerCase();
      if (!label || !next || labels.has(key) || targets.has(next)) {
        throw new StudioError('Give each choice a distinct label and a different destination from the other choices in its scene.');
      }
      labels.add(key);
      targets.add(next);
      incoming.get(next).push(scene.id);
    }
  }
  if (!graph.scenes.some(scene => scene.choices.length > 1)) {
    throw new StudioError('Give at least one scene two choices so the viewer can change what plays next.');
  }
  const visited = reachable([graph.opening], id => scenes.get(id).choices.map(choice => choice.next));
  if (visited.size !== scenes.size) throw new StudioError('Connect every scene to the film’s opening.');
  const endings = graph.scenes.filter(scene => !scene.choices.length).map(scene => scene.id);
  if (reachable(endings, id => incoming.get(id)).size !== scenes.size) {
    throw new StudioError('Give every scene a path to an ending. Leave the choices empty on ending scenes.');
  }
}

export function createPlayableFilmStore(db, write, getProject, content, studioIdea) {
  const read = db.prepare('SELECT version, graph FROM content_playable_film WHERE project_id = ?');
  function current(projectId) {
    getProject(projectId);
    return read.get(projectId);
  }
  function sameVersion(projectId, version) {
    const stored = current(projectId);
    if (String(stored?.version ?? 0) !== String(version)) {
      throw new StudioError('The playable film draft changed. Open the latest draft before continuing.', 409);
    }
    return stored;
  }
  function resolveRenders(projectId, graph) {
    const ids = new Set(graph.scenes.map(scene => scene.renderId).filter(Boolean));
    return new Map([...ids].map(id => [id, content.render(projectId, id)]));
  }
  function savedFilm(projectId, version) {
    const saved = sameVersion(projectId, version);
    if (!saved) throw new StudioError('Save a playable film draft before screening.', 409);
    const graph = JSON.parse(saved.graph);
    validateFilm(graph);
    return { graph, version: saved.version, renders: resolveRenders(projectId, graph) };
  }
  return {
    choices: createCreatorChoices(db, write, studioIdea),
    // Called inside the transaction that saves the assembled web build.
    attachPlan(revisionId, { graph, version }) {
      if (graph.direction?.choiceId) db.prepare('INSERT INTO creator_choice_origin VALUES (?, ?, ?)')
        .run(revisionId, graph.direction.choiceId, version);
      else if (graph.direction) db.prepare('INSERT INTO playable_origin VALUES (?, ?, ?)')
        .run(revisionId, graph.direction.missionId, version);
    },
    origin(projectId, revisionId) {
      const direct = db.prepare(`SELECT c.id, o.draft_version AS version, c.opening ->> '$.opening' AS title
        FROM creator_choice_origin o JOIN revision v ON v.id = o.revision_id
        JOIN creator_choice c ON c.id = o.choice_id AND c.project_id = v.project_id
        WHERE v.project_id = ? AND v.id = ?`).get(projectId, revisionId);
      if (direct) return { ...direct, fromIdea: true, creatorChoice: true };
      return db.prepare(`SELECT o.proposal_id AS id, o.draft_version AS version, m.title, t.specialist,
          CASE WHEN lead.mission_id IN (i.plan_mission, p.plan_mission) THEN 1 ELSE 0 END AS fromIdea
        FROM playable_origin o JOIN revision v ON v.id = o.revision_id
        JOIN mission m ON m.id = o.proposal_id AND m.project_id = v.project_id
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        JOIN mission_proposal_draft d ON d.mission_id = m.id
        JOIN mission_task lead ON lead.id = d.source_task_id
        LEFT JOIN studio_idea i ON i.project_id = v.project_id
        LEFT JOIN paired_idea p ON p.project_id = v.project_id
        WHERE v.project_id = ? AND v.id = ?`).get(projectId, revisionId);
    },
    progress(projectId, proposalId) {
      const draft = this.draft(projectId);
      const versions = db.prepare(`SELECT v.id, v.label, o.draft_version AS version, v.mission_id AS screening FROM (
          SELECT revision_id, proposal_id, draft_version FROM playable_origin UNION ALL
          SELECT revision_id, choice_id, draft_version FROM creator_choice_origin
        ) o JOIN revision v ON v.id = o.revision_id
        WHERE v.project_id = ? AND o.proposal_id = ? ORDER BY v.rowid DESC LIMIT 6`).all(projectId, proposalId);
      if (openingId(draft?.direction) !== proposalId) return { versions, otherDraft: Boolean(draft) };
      let ready = true;
      try { validateFilm(draft); } catch (err) {
        if (!(err instanceof StudioError)) throw err;
        ready = false;
      }
      return { versions, draft: draft.version, ready, missing: draft.scenes.filter(s => !s.renderId).length };
    },
    draft(projectId) {
      const saved = current(projectId);
      return saved ? { version: saved.version, ...JSON.parse(saved.graph) } : null;
    },
    pathSource(projectId, version) {
      const saved = sameVersion(projectId, version);
      if (!saved) throw new StudioError('Save the film scenes before asking the film team.', 409);
      const graph = JSON.parse(saved.graph);
      if (!graph.title || !graph.opening || graph.scenes.length < 3 || graph.scenes.some(scene => !scene.label || !scene.renderId)) {
        throw new StudioError('Save a title, an opening and at least three named scenes with finished renders. Choices can be empty.', 409);
      }
      const renders = resolveRenders(projectId, graph);
      const scenes = graph.scenes.map(({ id, label, renderId, choices, timing }) => {
        const { title, preview, captions } = renders.get(renderId);
        if (captions) verifyCaptions(captions);
        const text = captions?.cues.map(cue => cue.text).join(' ');
        return { id, label, choices, ...(timing && { timing }), render: title, sha256: preview.sha256,
          ...(text && { excerpt: [...text].slice(0, 180).join(''), captionSha256: captions.sha256 }) };
      });
      const { sourceSha256 } = filmScreeningIdentity({ graph, renders: scenes, version });
      return { graph, sourceSha256, scenes };
    },
    rehearse(projectId, version, links) {
      if (links) {
        const { graph } = this.pathSource(projectId, version);
        const rehearsal = { ...graph, scenes: graph.scenes.map(s => ({ ...s, choices: links[s.id] })) };
        validateFilm(rehearsal);
        return privatePlayback(projectId, rehearsal, resolveRenders(projectId, rehearsal));
      }
      const { graph, renders } = savedFilm(projectId, version);
      return privatePlayback(projectId, graph, renders);
    },
    freezeScreening(projectId, version) {
      const saved = savedFilm(projectId, version);
      const renders = [...saved.renders.values()].map(({ id, title, preview, captions }) => ({ id, title, preview, ...(captions && { captions }) }));
      return { graph: saved.graph, version: saved.version, renders };
    },
    save(projectId, fields, forReview, direction) {
      const graph = readGraph(fields);
      if (forReview) validateFilm(graph);
      return write(() => {
        const previous = sameVersion(projectId, fields.version);
        // A creator can try several openings before editing. An old rehearsal
        // must never relabel the draft that they chose to keep.
        const prior = previous && JSON.parse(previous.graph).direction;
        if (direction?.choiceId && previous && prior?.choiceId !== direction.choiceId) {
          throw new StudioError('A different draft is open. Reopen the film editor.', 409);
        }
        if (direction) graph.direction = direction;
        else if (prior && fields.detachPlan !== 'yes') graph.direction = prior;
        const renders = resolveRenders(projectId, graph);
        const data = JSON.stringify(graph);
        if (previous?.graph === data) return { graph, renders, version: previous.version };
        const version = (previous?.version ?? 0) + 1;
        db.prepare(`INSERT INTO content_playable_film VALUES (?, ?, ?)
          ON CONFLICT(project_id) DO UPDATE SET version = excluded.version, graph = excluded.graph`).run(projectId, version, data);
        return { graph, renders, version };
      });
    },
    confirm: sameVersion
  };
}

function privatePlayback(projectId, graph, renders) {
  return filmPlayback(graph, renderId => {
    const { captions } = renders.get(renderId);
    const path = `/studio/projects/${projectId}/content/renders/${renderId}`;
    return { clip: path + '/preview', ...(captions && { captions: captionSource(captions, path + '/captions') }) };
  });
}

function captionSource(captions, path) {
  const { language, label } = captions;
  return { path, language, label };
}

function filmPlayback({ title, opening, scenes }, sceneMedia) {
  return { title, opening, scenes: scenes.map(({ id, label, renderId, choices, timing, pictureText, points }) =>
    ({ id, label, choices, ...(points && {points}), ...(timing && { timing }), ...(pictureText && { pictureText }), ...sceneMedia(renderId) })) };
}

export function filmPlayerBody(film, script, place = false) {
  const video = '<video class="review-video" controls playsinline preload="metadata"></video>';
  const surface = place || film.scenes.some(s=>s.points) ? `<div class="film-surface">${video}<div data-picture-actions hidden></div></div>` : video;
  const placement = place ? `<div data-place-actions hidden>
    <button type="button" hidden>Place choices on the picture</button><small></small>
  </div>` : '';
  return `${film.scenes.some(scene => scene.timing) ? `<p class="play-settings"><label class="check"><input type="checkbox" id="untimed"> Give me unlimited time to choose</label></p>` : ''}
<button type="button" id="start-film" class="action" disabled>Start film</button>
<section id="screen" hidden><h2 id="scene-title" tabindex="-1"></h2>${surface}
${film.scenes.some(scene=>scene.pictureText)?`<div id="picture-text" aria-live="polite" aria-atomic="true" hidden><p></p><strong></strong></div>
<button type="button" id="skip-opening" hidden>Skip to choice</button>`:''}
<p id="playback-status" role="status"></p></section>
<section id="decision" hidden aria-labelledby="decision-title"><h2 id="decision-title" tabindex="-1"></h2>
<p id="choice-timer" hidden></p><div class="actions row"></div>${placement}</section>
<noscript>Enable JavaScript to make choices in this film.</noscript>
<script type="application/json" id="film">${JSON.stringify(film).replaceAll('<', '\\u003c')}</script>
<script src="${script}" defer></script>`;
}

function playerHtml(film) {
  const timed = film.scenes.some(scene => scene.timing);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(film.title)}</title><style>${film.scenes.some(s=>s.points)?pictureStyle:''}
:root{color-scheme:dark;background:#111816;color:#f1eee4;font:16px/1.5 system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0}main{max-width:66rem;margin:auto;padding:clamp(1rem,3vw,2rem)}
h1,h2{margin:.3rem 0 1rem;line-height:1.15;overflow-wrap:anywhere}
h1{font-family:Georgia,serif;font-size:clamp(1.85rem,5vw,3rem);font-weight:normal}h2{font-size:1.12rem}
video{width:100%;max-height:60vh;background:#080d0b;display:block;border-radius:.55rem;object-fit:contain}
section{margin:1rem 0}p{margin:.4rem 0}
.actions{display:flex;flex-wrap:wrap;gap:.6rem}button{min-height:44px;max-width:100%;overflow-wrap:anywhere;text-align:left;
padding:.55rem .9rem;border:1px solid #bce0c8;border-radius:.4rem;background:#193c2e;color:#fff;font:inherit;cursor:pointer}
:focus-visible{outline:3px solid #ebd88d;outline-offset:4px}
button[aria-pressed="true"]{background:#bce0c8;color:#111816}#choice-timer{overflow-wrap:anywhere}
${timed ? `
body{background:#101316;color:#f6f3ec;min-height:100vh}main{padding:clamp(.85rem,2.1vw,1.6rem);display:grid;
grid-template-columns:1fr auto;align-items:center;gap:.8rem;max-width:min(68rem,105vh + 3rem)}
h1{margin:0;min-width:0;font-size:clamp(1.8rem,4vw,2.6rem);letter-spacing:-.025em}
.play-settings{font-size:.92rem;color:#ced4d8}.play-settings label{cursor:pointer;display:flex;align-items:center;gap:.45rem;min-height:2rem}
.play-settings input{margin:0;width:1rem;height:1rem;accent-color:#e8bc7d}
section{grid-column:1/-1;min-width:0;margin:0}#screen{grid-row:2}
#scene-title{margin:0 0 .65rem;color:#e8bc7d;font-size:.86rem;font-weight:500}
#scene-title:empty,#playback-status:empty{display:none}
video{aspect-ratio:auto 16/9;border-radius:.35rem;background:#090b0e}
button{background:#20262c;color:#f6f3ec;border:1px solid #616970;
padding:.65rem 1.15rem;text-align:center;font-weight:550}
button:hover{border-color:#f3c47b}button[aria-pressed=true],#start-film{background:#f3c47b;color:#14171a;border-color:#f3c47b}
#start-film{grid-column:1/-1;grid-row:2;z-index:1;justify-self:center;box-shadow:0 .3rem 2rem #000a;padding:.8rem 2rem}
#start-film:not([hidden]) + #screen video{filter:brightness(.69)}
#decision:not([hidden]){border-top:1px solid #343b40;padding-top:.8rem;display:grid;grid-template-columns:1fr auto;gap:.45rem 1rem;align-items:center}
#decision-title{margin:0;font-size:1rem}#choice-timer{margin:0;color:#f3c47b;font-size:.94rem;font-variant-numeric:tabular-nums}
.actions{grid-column:2;grid-row:1/3;justify-content:flex-end;max-width:36rem}
#picture-text{margin:1rem 0 0;padding:0 0 0 .9rem;border-left:2px solid #f3c47b;overflow-wrap:anywhere}
#picture-text p{font-size:clamp(1.04rem,2vw,1.19rem);line-height:1.45}
#picture-text strong{display:block;color:#f3d4a0;font-weight:500}
#picture-text strong:empty{display:none}
#skip-opening{display:block;margin:.85rem 0 0;font-size:.94rem;padding:.46rem 1rem}
#skip-opening[hidden]{display:none}
@media(max-width:760px){main,#decision:not([hidden]){display:block}main{max-width:100%}#screen{position:relative}
#screen:has(+ #decision:not([hidden])) video{max-height:clamp(10rem,100svh - 23rem,42svh)}
#start-film:not([hidden]){display:block;margin:.75rem auto;width:100%}#start-film:not([hidden]) + #screen video{filter:none}
.play-settings{margin:.35rem 0 .55rem}#decision{margin-top:1rem}#choice-timer{margin-top:.45rem}
.actions{margin-top:.8rem;max-width:none}.actions button{flex:1 1 8rem;padding:.65rem .55rem}}
` : ''}
</style></head>
<body${timed ? ' data-timed-film' : ''}><main><h1>${escape(film.title)}</h1>${filmPlayerBody(film, 'player.js')}</main></body></html>`;
}

export async function assemblePlayableFilm(draft, { webBuilds, reviewMedia }, save) {
  const { graph, renders } = draft;
  const mediaEntries = new Map();
  const film = filmPlayback(graph, renderId => {
    const render = renders.get(renderId);
    const clip = 'media/' + render.preview.id + '.mp4';
    if (!mediaEntries.has(clip)) {
      mediaEntries.set(clip, { path: clip, source: render.preview, openVerified: reviewMedia.withVerified });
    }
    let captions;
    if (render.captions) {
      verifyCaptions(render.captions);
      const path = 'media/' + render.captions.sha256 + '.vtt';
      mediaEntries.set(path, { path, content: Buffer.from(webVtt(render.captions)) });
      captions = captionSource(render.captions, path);
    }
    return { clip, ...(captions && { captions }) };
  });
  const files = [{ path: 'index.html', content: Buffer.from(playerHtml(film)) }, { path: 'player.js', content: playableFilmPlayer }, ...mediaEntries.values()];
  return webBuilds.assemble(files, build => save({ ...build, playableFilm: { title: film.title, scenes: film.scenes.length,
    sourceRenders: [...renders.keys()] } }));
}

export function createFilmAssemblyRunner({ jobs, webBuilds, reviewMedia, dialogueWave }) {
  const worker = createLocalWorker({ jobs, async perform(job) {
    if (job.input.characterScene) {
      const browserBuild = await packCharacterScene(job.input.characterScene, { webBuilds, reviewMedia, dialogueWave });
      return { status: 'completed', data: { browserBuild },
        answer: 'Built a private offline conversation with the saved performance and both responses.' };
    }
    if (job.input.radioFilm) {
      const browserBuild = await packRadioFilm(job.input.radioFilm, { webBuilds, reviewMedia });
      return { status: 'completed', data: { browserBuild },
        answer: 'Built a private, offline Weather Signal game with this transmission, three channels and a text alternative.' };
    }
    const source = job.input.filmScreening;
    const { graph, renders } = source;
    validateFilm(graph);
    const draft = { graph, renders: new Map(renders.map(render => [render.id, render])) };
    const screening = filmScreeningIdentity(source);
    const browserBuild = await assemblePlayableFilm(draft, { webBuilds, reviewMedia }, build =>
      ({ ...build, playableFilm: { ...build.playableFilm, screening } }));
    return { status: 'completed', data: { browserBuild },
      answer: `Assembled ${graph.title} from draft ${source.version}. The private build contains ${graph.scenes.length} checked scenes.` };
  } });
  return { ...worker, canSpeak: Boolean(dialogueWave) };
}
