import { randomUUID } from 'node:crypto';
import { e, layout, projectPath } from './studio-pages.mjs';
import {intercutForm,tryPanel} from './levels/intercut-page.mjs';
import { maxCues } from './game-cinematics.mjs';
import { storyEvent } from './story-game.mjs';
import {linksToSet} from './film-pack/game-page.mjs';
import { cueVerdicts, sceneChange } from './revision-comparison.mjs';
import { returnAnchors, returnSounds } from './transition-cues.mjs';
import { returnGoal, returnMove, returnSummary } from './cinematic-check.mjs';
import { webBuildFingerprint } from './web-build.mjs';

export function gamePinControls(games, render) {
  return `<label>Game and revision<select name="game" required><option value="">Choose a game</option>
          ${games.map(game => `<option value="${game.projectId}/${game.id}">${e(game.title)} · ${e(game.label)}${game.hasScenes ? ' · Has cinematics' : ''}</option>`).join('')}
        </select></label>
        <p>Pin this video${render.captions ? ' and captions' : ''} to the game’s private Library. Your originals stay intact.</p>
        <button class="action">Pin and choose event</button>`;
}

function sourceFields(render) {
  return `<input type="hidden" name="renderId" value="${e(render.id)}">
    <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
    <input type="hidden" name="track" value="${e(render.captions?.sha256 ?? '')}">`;
}

export function cutPreview(base, render, preload = 'none') {
  const video = base + '/content/renders/' + render.id;
  return `<video class="review-video" aria-label="Finished cut" playsinline controls preload="${preload}" src="${video}/preview">
    ${render.captions ? `<track default kind="captions" label="${e(render.captions.label)}" srclang="${e(render.captions.language)}" src="${video}/captions">` : ''}
    </video>`;
}

function projectCuts(project, { current, currentId, cuts, clips, eventReport, retryExit }) {
  if (!cuts?.length) return '';
  const base = projectPath(project.id);
  return `<details class="project-cuts"${clips.length ? '' : ' open'}><summary>Recent cuts in this project</summary>
    <p>Preview a cut and pin it to the private Library for <strong>${e(current.label)}</strong>. Choose an event before saving a new game.</p>
    ${cuts.map(render => `<details>
      <summary>${e(render.title)} · ${render.durationSeconds.toFixed(2)} s${render.captions ? ' · Captions' : ''}
        <small>${e(new Date(render.created_at).toISOString().slice(0, 19).replace('T', ' '))} UTC · ${e(render.id.slice(0, 7))}</small></summary>
      <form method="post" action="${base}/content/cuts/${e(render.cut_id)}/cinematic">
        ${sourceFields(render)}<input type="hidden" name="game" value="${project.id}/${currentId}">
        ${retryField(retryExit)}
        ${eventReport ? `<input type="hidden" name="eventReport" value="${e(eventReport)}">` : ''}
        ${cutPreview(base, render)}
        <div class="row"><button class="action">Pin and choose event</button>
        <a href="${base}/content/cuts/${e(render.cut_id)}">Open timeline</a></div>
      </form></details>`).join('')}</details>`;
}

export function gameScenePage(project, cutId, render, games, match, performances = []) {
  const path = projectPath(project.id) + '/content/cuts/' + cutId;
  const source = sourceFields(render);
  return layout('Use in game', `<div class="stage-heading"><a class="back" href="${path}">← ${e(project.title)} · Content Studio</a>
    <h1>Use in game</h1></div>
    <p><a class="quiet" href="${projectPath(project.id)}/content/scenes?render=${e(render.id)}">Create a scene set</a>
      · Name events and export to a browser, Godot, Unity or Unreal without starting a game.</p>
    <div class="detail-grid studio-grid game-cinematics">
      <section><h2>${e(render.title)}</h2>
        ${cutPreview(projectPath(project.id), render, 'metadata')}<p>${render.durationSeconds.toFixed(2)} s · ${render.width} × ${render.height} ·
          ${render.captions ? 'Captions · ' + e(render.captions.label) : 'No separate captions'}</p>
        <p><a class="quiet" href="${path}/cinematic?render=${e(render.id)}&amp;trial=1" target="_blank" rel="noopener">Play this cut in Signal Keeper ↗</a></p>
        <p class="muted">Try the opening in a sample game. Nothing is saved.</p>
        ${render.preview?.type === 'video/mp4' && render.preview.size <= 64 * 1024 * 1024 ?
          `<div class="feedback"><h3>Build a radio game</h3>
          <p>Hide a clue in this scene. Give the player three channels, a radio reply for each and a fleet to bring home.</p>
          <a class="action" href="${path}/radio?render=${e(render.id)}">Make a playable clue</a></div>
          <div class="feedback"><h3>Give the next line to the player</h3>
          <p>Open with this film, then let a character react to two different replies.</p>
          ${performances.length ? `<ul>${performances.map(take =>
            `<li><a href="${projectPath(project.id)}/characters/${e(take.card)}/studio/play?take=${e(take.id)}&amp;cut=${e(cutId)}&amp;render=${e(render.id)}">${e(take.actor)} · ${e(take.design)}</a></li>`).join('')}</ul>` :
            '<p class="muted">Save a conversation first. You can choose this film from the saved design.</p>'}
          <a href="${projectPath(project.id)}/casting">Casting room</a> ·
          <a href="${projectPath(project.id)}/characters">All characters</a></div>` : ''}
      </section>
      <section class="panel">
      ${match ? `<form class="cue-resume" method="post" action="${path}/cinematic">
        <h2>Return to ${e(match.game.title)}</h2>
        <p>You tested an earlier cut at ${e(storyEvent(match.kind, match.event).label)}. Preview this one in <strong>${e(match.game.label)}</strong> with the same hint.</p>
        ${source}
        <input type="hidden" name="game" value="${match.game.projectId}/${match.game.id}">
        <input type="hidden" name="review" value="${match.comparisonId}">
        <button class="action">Pin and preview replacement</button>
        <p class="meta">Pins this cut privately. You can undo the replacement before saving a new game revision.</p>
      </form>` : ''}
      <h2>Choose a saved browser game</h2>
      ${games.length ? `<form method="post" action="${path}/cinematic">
        ${source}
        ${gamePinControls(games, render)}
        </form>` : `<p>Save a browser game without live character bindings first. Keep this page open and refresh it when the game is ready.</p>
        <p><a href="/studio" target="_blank" rel="noopener">Open Studio in a new tab</a></p>`}
      <p class="muted">On the next screen, add an event or replace a scene. Try the next move after both watching and skipping.</p>
      </section></div>`, 'studio');
}

function clipOptions({clips,incoming,scenes},selected){
  function trackFor(id) {
    const track = scenes?.get(id)?.captions;
    return track ? `data-track="?captions=${e(id)}&amp;hash=${track.sha256}" data-language="${e(track.language)}" data-label="${e(track.label)}"` : '';
  }
  return `${clips.map(clip => `<option value="${e(clip.version_id)}" data-src="/studio/library/assets/${e(clip.asset_id)}/versions/${e(clip.version_id)}/preview"
        data-rights="${e([clip.rights, clip.credit].filter(Boolean).join(' · ') || 'No rights or credit recorded')}"
        ${trackFor(clip.version_id)} ${selected === clip.version_id ? 'selected' : ''}>${clip.version_id === incoming ? 'New cut · ' : ''}${e(clip.title)} · ${e(clip.label)} · ${e(clip.version_id.slice(0, 7))}</option>`).join('')}`;
}
const clipPreview=`<div data-preview hidden><video class="review-video" controls playsinline preload="none" aria-label="Preview selected video"></video>
      <p class="meta" data-credit-line></p></div>`;

function eventRow({ source, clips, incoming, scenes, previous, replace, checkedEvent }, cue, index = 0) {
  const move = source.events.has('move') && cue?.event.match(/^move-(\d+)$/u);
  const when = move ? 'move' : cue?.event;
  const missing = cue && !clips.some(clip => clip.version_id === cue.versionId);
  const swapped = cue && replace === cue.event;
  const selected = swapped ? incoming : cue?.versionId ?? (!previous ? incoming : null);
  return `<fieldset class="environment-keyframes">
    <legend>Event <span data-number>${index + 1}</span></legend>
    ${source.kind === 'custom' ? `<input type="hidden" name="when${index}" data-key="when" value="custom">
      <button type="button" class="quiet" data-find-event hidden>Find an event by playing</button>
      <label>Event name in your game<input name="event${index}" data-key="event" autocapitalize="off" spellcheck="false"
        placeholder="gate.open" maxlength="64" required value="${e(cue?.event ?? (checkedEvent || ''))}"></label>` :
      `<label>When to play<select name="when${index}" data-key="when"${when===''?' required':''}>${when===''?'<option value="">Choose an action</option>':''}${[...source.events].map(([id, title]) =>
        `<option value="${e(id)}"${when === id ? ' selected' : ''}>${e(title)}</option>`).join('')}</select></label>`}
    ${source.events.has('move') ? `<label>Move number<input type="number" name="move${index}" data-key="move"
      value="${move ? move[1] : index + 1}" min="1" max="999999" required></label>` : ''}
    <label>Video version<select name="clip${index}" data-key="clip" required>
      <option value="">${missing ? 'No longer pinned · choose a replacement' : 'Choose a pinned video'}</option>
      ${clipOptions({clips,incoming,scenes},selected)}
    </select></label>
    ${incoming && previous && cue?.versionId !== incoming ? `<button type="button" class="quiet" data-swap="${e(incoming)}"
      ${swapped ? `data-previous="${e(cue.versionId)}"` : ''} hidden>${swapped ? 'Undo replacement' : 'Try new cut here'}</button>` : ''}
    ${clipPreview}
    <button type="button" class="quiet" data-remove hidden>Remove event</button>
  </fieldset>`;
}

function eventFinder() {
  return `<dialog class="event-finder" aria-labelledby="finder-heading">
    <header><h2 id="finder-heading">Find an event</h2><button type="button" class="quiet" data-close>Close</button></header>
    <p>Play without clips. When you reach the moment you want, choose its event below.</p>
    <div data-stage></div>
    <p class="meta" role="status"></p>
    <div data-choices hidden>
      <label>Events in play order<select></select></label>
      <button type="button" class="action" data-use>Use event</button>
    </div>
    <details><summary>Missing an event?</summary>
      <p>Try a different move. The game needs to call GameBrainCinematics.play when the action succeeds.
        Close this window for a code example. You can also type a known name by hand.</p>
    </details>
  </dialog>`;
}

function savedEvent(kind, event, selected) {
  return `<option value="${e(event)}"${selected === event ? ' selected' : ''}>${e(storyEvent(kind, event).label)}</option>`;
}

function team(base, { previous, current, scope, exitCheck, guest }) {
  if (!previous) return '';
  const move = exitCheck && returnMove(exitCheck.action);
  const question = exitCheck
    ? `QA looked for “${returnGoal(exitCheck.expected).slice(0, 100)}” after the move.\n${returnSummary(exitCheck)}\n${
      exitCheck.trials.some(trial => trial.problem)
        ? 'What should I check in the game before changing the cut or sound?'
        : 'How can the cut and sound teach this move to someone playing for the first time?'}`
    : 'How can the cut and sound tell me what to do next? Teach me how to check that skipping works just as well.';
  return `<section class="panel" id="return-to-play" tabindex="-1"><h2>Plan the return to play</h2>
    <p>Discuss a saved event in <strong>${e(current.label)}</strong>. The Cinematics &amp; Editorial Lead hands off to the Editor, Sound Effects Designer and Playability Specialist. The Main Studio Agent compares a visual landmark with a sound cue that also works on mute.</p>
    ${scope ? `<form method="post">
      <input type="hidden" name="intent" value="team"><input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      ${exitCheck ? `<p>Review the test summary below. Your edits go to the crew only when you request a discussion.</p>
        <label class="row"><input type="checkbox" name="exitReportId" value="${e(exitCheck.id)}" checked>Include the Watch and Skip pass or fail results</label>` : ''}
      ${guest ? `<article class="first-response">
        <h3>One player’s response</h3>
        <p>${e(guest.qa)} · Game reported · ${e(guest.exit)}</p>
        <p><strong>${e(guest.reaction)}</strong> · “${e(guest.observation)}”</p>
        <p class="meta">${guest.move ? 'Game reported · ' + e(guest.move) : 'No first move shared'}</p>
        <label class="first-move"><input type="checkbox" autocomplete="off" name="exitReplyId" value="${e(guest.id)}">
          <span>Include this response with the matching QA results in the private team discussion</span></label>
      </article>` : ''}
      <label>Saved event<select name="transition">${previous.cues.map(cue => savedEvent(previous.kind, cue.event, exitCheck?.event)).join('')}</select></label>
      ${previous.kind === 'custom' ? `<label>What should the player do next? (optional)
        <input name="nextAction" maxlength="120" placeholder="Steer toward the next yellow light"${move ? ` value="${e(move.slice(0, 120))}"` : ''}>
      </label><p class="meta">Give the team a goal and a control to work with. The event name alone may mean little outside your game.</p>` : ''}
      <label>Ask the team<textarea name="question" rows="${exitCheck ? 8 : 4}" maxlength="600" required>${e(question)}</textarea></label>
      <details><summary>Keep a clue in both proposals</summary>
        <p>Use the same words on the marker and in the sound caption. Fill in both fields or leave both for the team.</p>
        <label>Words to keep<input name="clueWords" maxlength="60" placeholder="Follow the bells"></label>
        <label>Matching sound<select name="clueSound"><option value="">Let the team choose</option>
          ${Object.entries(returnSounds).map(([key, title]) => `<option value="${key}">${e(title)}</option>`).join('')}</select></label>
      </details>
      <p class="meta">The team gets the saved event and this brief. Describe what you saw or heard. The video and unsaved edits stay here.</p>
      <button class="action">${scope.mode === 'yolo' ? 'Run local team discussion' : 'Draft team discussion'}</button>
    </form>` : `<p><a href="${base}/missions?agents=1#scope">Set up local planning</a> for specialist conversations and the Main Studio Agent.</p>`}
  </section>`;
}

function coaching(kind) {
  if (kind === 'level') return `<h2>Cut from play to film</h2>
    <p>Choose a moment from Level Studio and a pinned clip. The game applies the action before the cut and waits for the scene to finish. Skipping keeps the same outcome.</p>
    <p>Try the moment twice. Watch once, then skip. Compare the next move, score and any change in the world. If you switched windows, resume the game when you return.</p>`;
  if (kind === 'courier') return `<h2>Fly the same gate twice</h2>
    <p>Pick a gate for your scene. The score and shields update before the cut, even if you miss the ring.
      Delivery or losing both shields plays the ending instead.</p>
    <p>Watch once, then restart and skip. Check the next gold ring, score and shields.
      Even in Race, the next leg waits for you to steer. Gates without a scene keep their usual pace.</p>`;
  if (kind === 'custom') return `<h2>Connect a browser export</h2>
    <p>If the game already calls GameBrain, play to find a moment or enter its exact name. Rehearsal names stay in this tab until you choose one and save.</p>
    <p>To connect a new moment, pause gameplay and sound in the game’s async event handler, then call</p>
    <p><code>await window.GameBrainCinematics?.play('gate.open')</code></p>
    <p>Resume after the promise settles, including a skip or playback error. Check the export allows local scripts, styling and video. A name alone cannot trigger a clip.</p>
    <details><summary>Show the first move in a private comparison</summary>
      <p>When the game accepts a move, report its name and result before playing another scene. Use brief labels, up to 60 characters each. Keep raw keys, coordinates and personal data out of both.</p>
      <p><code>window.GameBrainCinematics?.reportMove?.('Enter gate', 'Reached the pier')</code></p>
      <p>Replay the same event after Skip and full playback. Check the suggested move before keeping it.</p>
    </details>`;
  return `<h2>Try the handoff twice</h2>
    <p>${kind === 'three' ? 'Count accepted inputs. If a move ends the game, the win or loss event takes priority.' :
      kind === 'godot-story' ? 'Godot calls these events for you. Try a short scene between decisions 1 and 2. The last correct choice wins. Losing the final chance ends the game.' :
      kind === 'story' ? 'A correct decision moves the story forward. The last decision triggers a win. Losing the final chance triggers a loss.' :
      'Count each press of the action button starting at one. Restart resets the count.'}</p>
    <p>Let the scene finish. What tells you where to look or what to press? Restart, skip the same scene and try that action again. Both paths should land on the same game state.</p>`;
}

const retryField = retry => retry ? `<input type="hidden" name="retryExit" value="${e(retry.id)}">` : '';

function setNote(base,{fromSet:scene,currentId}){
  if(!scene)return '';
  const {take,shot,number,title,version,label,position,replace,same,full,level}=scene;
  const action=full?'All event slots are in use. Choose an existing event below and try the new cut there.':
    !label?`This build predates location films. Choose an action in event ${position} below, or <a href="${base}/levels/${e(level)}">make a new version of the level</a> for arrival scenes.`:
    replace?`Event ${position} already has a film. Preview the change or undo the replacement below. Saving keeps the previous version intact.`:
    same?`This film already plays at event ${position}. No new event was added.`:
    `Your film is selected for event ${position}. Review it before you save a new private version.`;
  return `<div data-from-set>
    <a href="${base}/actors/${e(take)}/stage/${e(shot)}">← Film stage · Scene ${number}</a>
    <p><strong>${e(title)} · v${version}</strong>${label?`<br>${e(label)}`:''}</p>
    <p>${action} <a href="${base}/revisions/${e(currentId)}/cinematics">Open unchanged</a></p>
  </div>`;
}

export function cinematicPage(project, settings) {
  const { currentId, current, previous, revisionId, source, clips, label } = settings;
  const scene = settings.scenes?.get(settings.incoming);
  const base = projectPath(project.id);
  return layout('Game cinematics', `<div class="${scene ? 'stage-heading' : 'hero'}">
    <a class="back" href="${base}/canvas?revision=${currentId}">← ${e(project.title)} · ${e(current.label)}</a>
    <h1>Game cinematics</h1>${scene ? '' : '<p>Play a scene when something changes in the game. Save a new revision and try it on Canvas.</p>'}
    </div><div class="detail-grid studio-grid game-cinematics">
    <section class="panel"><h2>Choose the moment</h2>
      ${settings.retryExit ? `<p><strong>Retest ${e(settings.retryExit.event)}</strong> · Replace just this video or its captions. Keep the other events and gameplay cues as they are.</p>` : ''}
      ${linksToSet(settings.sceneOrigins)}
      ${setNote(base,settings)}
      ${tryPanel(base,settings,e)}
      ${intercutForm(settings,e,clipOptions,clipPreview)}
      ${projectCuts(project, settings)}
      ${scene ? `<p><strong>New cut · ${e(clips.find(clip => clip.version_id === settings.incoming).title)}</strong>
        · ${scene.durationSeconds.toFixed(2)} s${scene.captions ? ' · With captions' : ''}</p>
        <p>${settings.replace ? 'Preview the replacement at the reviewed event. Save it to repeat the earlier test with both cues.' : previous ? 'Try a replacement below or add an event.' :
          'Your cut is selected. Pick when it should play.'} Save a private revision when ready.</p>` : ''}
      ${settings.checkedEvent ? `<p><strong>Event found · ${e(settings.checkedEvent)}</strong><br>The browser check recorded this call without a clip. Save a scene and test both watching and skipping.</p>` : ''}
      ${source.kind === 'custom' ? `<p><a href="${base}/workbench/source-review?cinematic=${e(revisionId)}" target="_blank" rel="noopener">Ask the source specialist to connect a missing event ↗</a></p>` : ''}
      ${clips.length && source.kind === 'custom' ? eventFinder() : ''}
      ${clips.length ? `<form method="post" data-cinematics data-limit="${maxCues}">
        <input type="hidden" name="fingerprint" value="${source.fingerprint}">
        ${retryField(settings.retryExit)}
        <div data-events>${(settings.trial?.rows ?? settings.fromSet?.rows ?? previous?.cues ?? [null]).map((cue, index) => eventRow(settings, cue, index)).join('')}</div>
        <template>${eventRow({ ...settings, checkedEvent: null })}</template>
        <button type="button" class="quiet" data-add hidden>Add event</button>
        ${previous?.cues.some(cue => cue.returnCue) ? `<p>Keeping an event keeps its gameplay cue, even with a different video.</p>
          <label class="row"><input name="clearCues" value="yes" type="checkbox">Remove gameplay cues in this revision</label>` : ''}
        <label>New revision name<input name="label" maxlength="80" required placeholder="First crossing · cut 1"></label>
        <p>The video travels with the game in downloads and releases. Check your rights and credits before sharing.</p>
        <button class="action"${settings.retryExit ? '' : ' formaction="#lc-preview"'}>${settings.retryExit ? 'Save for comparison' : 'Save and play'}</button>
      </form>` : settings.cuts?.length ? '' : `<p>Pin an MP4 or WebM to this game to choose your first event.</p>`}
      <p>Game source · <a href="${base}/canvas?revision=${revisionId}">${e(label)}</a></p>
      ${settings.carry ? `<p><a href="${base}/revisions/${currentId}/play/export?format=html" download>Download game and film</a> · One HTML file with the saved scenes. Open it offline in a browser. Save any new edits first.</p>` : ''}
      ${previous?`<details class="panel">
        <summary>Use these scenes in another game</summary>
        <p>Keep the saved clips, captions, cues and event names. Try watching, skipping and returning to play in an offline preview.</p>
        <form method="post" action="${base}/revisions/${currentId}/play/export?format=film-pack">
          <button class="action">Download scene pack</button>
          <p class="meta">ZIP with a browser player, Three.js instructions and events.json for other engines. Original videos can contain metadata. The source game and team notes stay here.</p>
        </form>
        ${settings.scenePlayer?`<form method="post" action="${base}/revisions/${currentId}/play/export?format=godot-scenes">
          <button class="quiet">Download Godot scene player</button>
          <p class="meta">Try the demo or copy GameBrainFilm into an existing Godot 4 project.</p>
        </form>
        <form method="post" action="${base}/revisions/${currentId}/play/export?format=unity-scenes">
          <button class="quiet">Download Unity scene player</button>
          <p class="meta">Open the desktop demo or copy Assets/GameBrainFilm into a Unity 6 project. Check playback in your Editor before you ship.</p>
          </form>
        <form method="post" action="${base}/revisions/${currentId}/play/export?format=unreal-scenes">
          <button class="quiet">Download Unreal scene player</button>
          <p class="meta">Build the desktop demo or copy Plugins/GameBrainFilm into your game. Use a C++ toolchain and the Blueprint controls.</p>
          <p class="meta">All three engine players use local FFmpeg and ffprobe. Choose up to five minutes of distinct footage.</p>
        </form>`:''}
      </details>`:''}
      ${settings.carry && settings.nativeFilm ? `<form method="post" action="${base}/revisions/${currentId}/play/export?format=godot-film">
        <button class="action">Download game and film for Godot</button>
        <p class="meta">Editable Godot 4 project and the offline browser game. Studio converts the saved clips locally using FFmpeg and ffprobe. Allow time for up to five minutes of footage.</p>
      </form>` : ''}
      ${previous ? `<p><a href="${base}/revisions/${currentId}/cinematics/returns">Compare two cues in the saved game</a></p>` : ''}
      <p><a href="${base}/content">Open Content Studio</a> to make a cut or <a href="/studio/library">Open Library</a> to pin a finished clip, including a render exported from Director.</p>
    </section><div>${team(base, settings)}<section class="panel">${coaching(source.kind)}
      ${source.events.has('arrive-tower')?`<p>For an RPG, choose an arrival to play the scene after the walk. Early visits to the relic, decision, home or exit wait for the conditions in the menu. Leaving and returning can play those scenes again.</p>
        <p>A film before the decision takes the place of the map opening. Skipping still returns the clue from a linked story. The player chooses what happens next.</p>`:''}</section></div>
    </div><script src="/cinematic-editor.js" defer></script>`, 'studio');
}

function repeatSetup(base, revisionId, build, label, earlier) {
  const { saved, event, visual, audio, soundName } = earlier;
  const name = label.slice(0, 60).toWellFormed();
  return `<section class="panel cue-retest" id="retest" aria-label="Repeat the earlier test">
    <h2>Retest the same cues</h2>
    <p class="cue-change">${e(sceneChange(build.cinematic.recut))}</p>
    <p>After ${e(storyEvent(build.cinematic.kind, event).label)}, can the player still tell what to do? Try the same two hints after Skip and full playback.</p>
    <div class="cue-settings">
      <p><strong>Marker · ${e(visual.anchor.replace('-', ' '))}</strong><br>${e(visual.label)}</p>
      <p><strong>Sound · ${e(soundName)}</strong><br>${e(audio.label)}</p>
    </div>
    <p><a href="${base}/comparisons/${earlier.id}">${e(saved.baseline_label.replace(/ · Marker$/u, ''))}</a> · ${e(cueVerdicts[saved.verdict])}</p>
    <form method="post" action="${base}/revisions/${revisionId}/cinematics/returns">
      <input type="hidden" name="id" value="${randomUUID()}">
      <input type="hidden" name="retestOf" value="${earlier.id}">
      <input type="hidden" name="fingerprint" value="${webBuildFingerprint(build)}">
      <label>New test name<input name="name" value="${e(name)}" maxlength="60" required></label>
      <p class="meta">Two private game copies · about ${Math.max(0.1, 2 * build.bytes / 1048576).toFixed(1)} MiB. Your earlier notes and verdict stay with the earlier cut.</p>
      <div class="row"><button class="action">Retest both cues</button><a href="#choose-cues">Choose different cues</a></div>
    </form>
  </section>`;
}

export function returnSetupPage(project, revisionId, { build, label }, proposal, earlier) {
  const base = projectPath(project.id);
  const events = build.cinematic.cues.filter(cue => !proposal || cue.event === proposal.event);
  const marker = proposal?.options[0].returnCue;
  const audio = proposal?.options[1].returnCue;
  const suggestion = i => proposal ? `<p class="prose">${e(proposal.options[i].goal)}</p>` : '';
  return layout('Compare gameplay cues', `<header class="cue-heading">
    <a class="back" href="${base}/canvas?revision=${revisionId}">← ${e(project.title)} · ${e(label)}</a>
    <h1>Compare gameplay cues</h1>
    ${earlier ? '' : '<p>When the movie ends or a player skips it, what tells them where to go? Try the same action with two different hints.</p>'}
    ${proposal ? `<p><a href="${base}/missions/${e(proposal.fromMission)}">Read the team’s proposals</a>. ${marker && audio
      ? 'These are their suggested settings. Edit any cue before saving.' : 'Choose the exact marker and sound to try below.'}</p>` : ''}
  </header>
  ${earlier ? repeatSetup(base, revisionId, build, label, earlier) : ''}
  <form class="cue-setup" id="choose-cues" method="post" action="${base}/revisions/${revisionId}/cinematics/returns">
    ${earlier ? '<h2>Start a different comparison</h2>' : ''}
    <input type="hidden" name="id" value="${randomUUID()}"><input type="hidden" name="fingerprint" value="${webBuildFingerprint(build)}">
    ${proposal ? `<input type="hidden" name="fromMission" value="${e(proposal.fromMission)}">
      <input type="hidden" name="fromTask" value="${e(proposal.fromTask)}">` : ''}
    <div class="detail-grid comparison-grid">
      <label>Comparison name<input name="name" placeholder="Finding the pier" maxlength="60" required></label>
      <label>Saved event<select name="event">${events.map(cue => savedEvent(build.cinematic.kind, cue.event)).join('')}</select></label>
    </div>
    <div class="detail-grid comparison-grid">
      <section class="panel"><h2>1 · Visual marker</h2>${suggestion(0)}
        <p>Point to a place in the game window. Keep the hint clear of the controls.</p>
        <label>Marker text<input name="landmark" value="${e(marker?.label)}" placeholder="Follow the pier lights" maxlength="60" required></label>
        <fieldset><legend>Marker position</legend><div class="cue-anchors">
          ${returnAnchors.map(anchor => `<label><input type="radio" name="anchor" value="${anchor}"
            aria-label="${anchor.replace('-', ' ')}" ${anchor === (marker?.anchor ?? 'top-center') ? 'checked' : ''}>
            <span aria-hidden="true">◆</span></label>`).join('')}
        </div></fieldset>
      </section>
      <section class="panel"><h2>2 · Sound and caption</h2>${suggestion(1)}
        <p>Listen to the exact sound the player will hear. Each preset has a fixed length and volume. The caption also appears on mute.</p>
        <label>Sound<select name="sound">${Object.entries(returnSounds).map(([key, title]) =>
          `<option value="${key}"${key === audio?.sound ? ' selected' : ''}>${e(title)}</option>`).join('')}</select></label>
        <button class="quiet" type="button" data-listen hidden>Listen</button><span role="status" data-listening></span>
        <label>Caption<input name="caption" value="${e(audio?.label)}" maxlength="60" placeholder="A bell rings from the pier" required></label>
      </section>
    </div>
    <p>Save two private game revisions with their own media copies (about ${Math.max(0.1, 2 * build.bytes / 1048576).toFixed(1)} MiB total).
      The game and video travel with each hint. Your notes stay private and the original stays on Canvas.</p>
    <button class="action">Create playable comparison</button>
  </form><script type="module" src="/cue-comparison.js"></script>`, 'studio');
}
