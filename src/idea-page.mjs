import { randomUUID } from 'node:crypto';
import { voiceDraft } from './voice-draft.mjs';
import { e, layout, projectPath, storyClipField } from './studio-pages.mjs';
import { storySounds, storyThemes } from './story-game.mjs';
import { isThreeGame } from './three-game.mjs';
import { threeStarters } from './three-starters.mjs';
import { editTargets, storyPart } from './prototype-edit.mjs';
import { courierOf, courierPart, courierSkies, courierTargets, courierWorlds } from './sky-courier.mjs';

const starters = {
  ...Object.fromEntries(Object.entries(threeStarters).map(([key, { game, brief }]) => [key, [game.title, brief]])),
  sky: ['Ember Post', 'Build a 3D air courier game called Ember Post. Fly a tiny sun through polar night over a frozen city to light the last greenhouse. Choose the city world and polar sky. Six gates in this order, left, center, right, left, right, center. End with the first crocus opening under the glass.'],
  tide: ['Moon Ferry', 'Use the harbor theme. Ferry three fireflies across a midnight bay. Each safe crossing adds a star. Use exactly three decisions. First, white foam marks a reef on your left, so steer right. Next, a gust rattles your lantern, so shield its flame. Finally, the harbor answers with two bells and the echo only rings once, so follow the double chime. Describe the clues and offer concrete choices. End with “Harbor lit”.'],
  garden: ['Under glass', 'Grow a miniature terrarium under a cracked glass dome. Water adds two drops, sunlight consumes one. Grow three leaves without flooding the roots at five drops. Show the changing plant and water line.'],
  signal: ['Last frequency', 'Find a lost radio station on a mountain ridge. Tune up or down one step at a time. Make the signal bars glow as you approach the hidden frequency. Rescue the caller in six moves.']
};

export function storyEditorPage(project, revisionId, label, build, story) {
  const picker = (name, caption, selected) => `<div class="row sound-picker" data-sound-picker>
    <label>${caption}<select name="${name}">${Object.entries(storySounds).map(([id, sound]) =>
      `<option value="${id}"${id === (selected || 'none') ? ' selected' : ''}>${sound}</option>`).join('')}</select></label>
    <button type="button" class="quiet" hidden>Listen</button></div>`;
  const base = projectPath(project.id);
  const field = (name, caption, value, limit) => `<label>${caption}
    <input name="${name}" maxlength="${limit}" value="${e(value)}" required></label>`;
  const area = (name, caption, value, limit) => `<label>${caption}
    <textarea rows="3" name="${name}" maxlength="${limit}" required>${e(value)}</textarea></label>`;
  return layout('Edit decisions', `<section class="idea">
    <a class="back" href="${base}/canvas?revision=${revisionId}">← ${e(project.title)} · ${e(label)}</a>
    <h1>Edit decisions</h1>
    <p class="muted">Players can turn on sound or replay each cue. Keep the clue in the text for players who play silently.</p>
    <p class="muted">Save a separate private revision. The original game and its test results stay intact.</p>
    <form method="post" class="idea-form" action="${base}/revisions/${revisionId}/story">
      <input type="hidden" name="sha256" value="${e(build.files[0].sha256)}">
      <div>${story.turns.map((turn, i) => `<section class="panel" id="decision-${i + 1}">
        <h2>Decision ${i + 1}</h2>
        ${area('scene' + i, 'Scene and clue', turn.scene, 280)}
        ${picker('sound' + i, 'Sound for decision ' + (i + 1), turn.sound)}
        ${field('advance' + i, 'Move that advances', turn.advance, 70)}
        ${field('mistake' + i, 'Move that costs a chance', turn.mistake, 70)}
        ${area('setback' + i, 'Consequence', turn.setback, 220)}
      </section>`).join('')}</div>
      <div><section class="panel"><h2>Game</h2>
        ${field('title', 'In-game title', story.title, 72)}
        <label>Illustration<select name="theme">${Object.entries(storyThemes).map(([id, title]) =>
          `<option value="${id}"${id === story.theme ? ' selected' : ''}>${title}</option>`).join('')}</select></label>
        ${area('objective', 'Objective', story.objective, 180)}
        ${area('ending', 'Ending', story.ending, 240)}
        ${picker('endingSound', 'Ending sound', story.endingSound)}
        ${field('label', 'New revision name', 'Story edit · ' + randomUUID().slice(0, 8), 80)}
        <button class="action">Save and play revision</button></section></div>
    </form></section><script type="module" src="/story-sound-editor.js"></script>`, 'studio');
}

function currentPart(story, id) {
  if (id === 'theme') return e(storyThemes[story.theme]);
  if (!id.startsWith('turn')) return e(story[id]);
  const turn = storyPart(story, id);
  return `${e(turn.scene)}<p><strong>Advance</strong> · ${e(turn.advance)}</p>
    <p><strong>Misstep</strong> · ${e(turn.mistake)}</p>
    <p class="muted">${e(turn.setback)}</p>`;
}

function revisionFields(source) {
  const { story, build, revisionId } = source;
  const courier = courierOf(build);
  return `<input type="hidden" name="sourceId" value="${e(revisionId)}">
    <input type="hidden" name="sourceSha256" value="${e(build.files[0].sha256)}">
    <input type="hidden" name="style" value="${isThreeGame(build) ? 'three' : courier ? 'courier' : story ? 'story' : 'custom'}">
    ${story || courier ? `<fieldset class="edit-targets"><legend>What should change?</legend>
      <p class="muted">Choose one part to see it here. The rest of the game stays as written.</p>
      <div>${Object.entries(courier ? courierTargets : editTargets(story)).map(([id, label]) => `
        <label><input type="radio" name="target" value="${id}" aria-describedby="part-${id}" required>${label}</label>
        <div class="edit-before" id="part-${id}"><h3>Current ${label.toLowerCase()}</h3>${courier ? e(courierPart(courier, id)) : currentPart(story, id)}</div>`).join('')}</div>
    </fieldset>` :
      `<input type="hidden" name="target" value="code">
      <p>The developer reads ${isThreeGame(build) ? 'the 3D scene and game rules' : 'this game’s HTML'} and replaces one matching passage. Review the code change before sharing.</p>`}`;
}

export function ideaPage({ project, brief, source, scope, models, permitted, team, phone, canRecord, starter, missionDispatch, voice }) {
  const scenery = (key, label, choices, preset) => `<label>${label}<select name="${key}">
    <option value="">Team chooses</option>${Object.entries(choices).map(([id, name]) =>
      `<option value="${id}"${starter === 'sky' && id === preset ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`;
  const [title, prompt] = Object.hasOwn(starters, starter) ? starters[starter] : ['Untitled game', ''];
  const route = !project && Object.hasOwn(threeStarters, starter) ? threeStarters[starter].route : '';
  const base = project ? projectPath(project.id) : '/studio';
  const path = project ? base + '/prototype/' + brief.id : '/studio/idea';
  const build = models.length > 0 && permitted;
  return layout('Game prototype', `
    <section class="idea">
      <a class="back" href="${base}">← ${project ? e(project.title) : 'Studio'}</a>
      <h1>${source ? 'Revise this game' : project ? 'Build a prototype' : 'Start from an idea'}</h1>
      <p class="muted">${source ? 'Apply your note to the game you played. Studio saves a private copy and keeps the original.' :
        project ? 'Make a fresh browser revision from this brief. Earlier builds stay intact.' :
        'Describe one thing the player does, how the world responds and what it takes to win.'}</p>
      <form class="idea-form" method="post" action="${path}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${e(scope?.id ?? '')}">
        <section class="idea-brief">
          ${source ? `<h2>Your Canvas note</h2><p class="prose">${e(source.note)}</p>
            ${source.clip ? `<p class="muted">Gameplay clip${source.position === null ? '' : ' · ' + (source.position / 1000).toFixed(3) + ' s'}. The team uses your note and the game. It does not watch the clip.</p>` : ''}
            <p><a class="open" href="${base}/canvas?note=${e(brief.id)}">Reopen ${e(source.label)}</a></p>
            ${revisionFields(source)}
            <details class="edit-hash"><summary>Source file · SHA-256</summary><code class="preview-hash">${e(source.build.files[0].sha256)}</code></details>` :
          brief ? `<h2>Private Canvas brief</h2><p class="prose">${e(brief.body)}</p>
            <p><a href="${base}/canvas#lc-chat">Write another brief on Canvas</a></p>` : `
            <div class="row"><span class="muted">Try a starter</span>
              ${Object.entries(starters).map(([key, [name]]) => `<a class="quiet" href="?starter=${key}"${starter === key ? ' aria-current="page"' : ''}>${name}</a>`).join('')}
            </div>
            ${route ? `<p><a class="open" href="/studio/idea/example/${starter}" target="_blank" rel="noopener">Play ${e(title)} example ↗</a></p>
              <p class="muted">Try the Studio example in a new tab. No model needed. Keep its name in your 3D brief to give the developer the working example as a starting point.</p>` : ''}
            <label>Private Canvas brief<textarea name="brief" rows="6" maxlength="1800" required
              placeholder="A lighthouse keeper sends coded flashes to guide ships through a storm…">${e(prompt)}</textarea></label>
            ${voice ? voiceDraft('brief') : `<details class="voice-help"><summary>Set up voice drafts</summary>
              <p>Configure local Whisper on the Studio host with <code>GAMEBRAIN_WHISPER_PYTHON</code> and <code>GAMEBRAIN_WHISPER_MODEL</code>. Restart Studio and open it on localhost or private HTTPS to use the microphone.</p></details>`}
            <p class="muted">Your brief stays in Studio. Review the generated game before sharing it.</p>
            <div class="idea-credit">
              <label>Game title<input name="title" value="${e(title)}" maxlength="120" required></label>
              <label>Creator credit<input name="creator" value="Studio" maxlength="100" required></label>
            </div>
            <label>Public description<textarea name="description" rows="2" maxlength="1600" required>An original browser game in development.</textarea></label>
            <p class="muted">Title, credit and description can appear on a future listing. This project starts private.</p>`}
        </section>
        <section class="panel">
          <h2>${source ? 'Edit settings' : 'Browser prototype'}</h2>
          ${!missionDispatch ? '<p class="notice">Mission dispatch is held on this host.</p>' : ''}
          ${!models.length ? `<p>To build, start Studio with an installed local text model. Use <code>GAMEBRAIN_OLLAMA_MODEL</code>, <code>GAMEBRAIN_OMARCHY_MODEL</code> or <code>GAMEBRAIN_LM_STUDIO_MODEL</code>.</p>
            <p>Choose <strong>${source ? 'Revise this game' : 'Build prototype'}</strong> beside your message when ready.</p>` :
            !permitted ? `<p>Allow Build for Local model prototype trial in the <a href="${base}/missions">project scope</a>.</p>` : `
            ${source ? '' : `<label>Game style<select name="style"><option value="story">Illustrated choices</option>
              <option value="courier"${starter === 'sky' ? ' selected' : ''}>3D sky courier · Three.js</option>
              <option value="three"${['rain', 'wind'].includes(starter) ? ' selected' : ''}>Custom 3D · Three.js</option>
              <option value="custom">Custom code · experimental</option></select></label>
            <p class="idea-story muted">Play through 3–6 illustrated decisions. Describe sounds you want the developer to match to the clues. You can audition and change them in Edit decisions.</p>
            <div class="idea-courier">
              <p class="muted">Fly through six rings with touch or keyboard. Requires WebGL 2. These choices override the brief for this build.</p>
              <div class="idea-credit">${scenery('courierWorld', 'Landscape', courierWorlds, 'city')}${scenery('courierSky', 'Sky', courierSkies, 'polar')}</div>
            </div>
            <p class="idea-code muted">Let the model write the game and controls from scratch.</p>`}
            <p class="idea-three muted">The developer codes your scene and rules. Studio supplies three buttons, keyboard controls, score and restart. Requires WebGL 2. Review experimental code before opening it outside Studio.</p>
            <label>Build model<select name="model">${models.map(({ id, label }) => `<option value="${e(id)}">${e(label)}</option>`).join('')}</select></label>
            <label>Creative team<select name="crew">
              ${team ? '<option value="team">Studio team</option>' : ''}
              <option value="solo">Solo developer</option></select></label>
            <p class="muted">${team ? 'Studio team adds a Gameplay Designer and Playability Specialist. Both send their plans to the developer. Solo goes straight to the build.' :
              'Solo builds directly from your idea. Team mode needs a running local text model and permission for specialist planning.'}</p>
            ${phone ? `<label class="idea-check"><input type="checkbox" name="phone" value="yes" checked>Playtest on an emulated phone</label>
              <p class="idea-story muted">Test both endings, restart and recovery from each mistake.</p>
              <p class="idea-courier muted">Check two misses and a restart, then fly all six gates for a perfect delivery.</p>
              ${canRecord ? `<div class="idea-record"><label class="idea-check"><input type="checkbox" name="record" value="yes">Save a clip of the passing playtest</label>
                ${storyClipField}
                <p class="muted">Private, silent MP4 of the game only. Studio pauses briefly before each input for the camera. Up to 25 seconds.</p></div>` : ''}
              <div class="idea-repair">
                <p>Test one move and restart. Studio checks that the buttons fit on screen, measure at least 44 × 44 pixels and receive touch at the center.</p>
                <label>If the check fails<select name="repairAttempts"><option value="">Record a finding only</option>
                  <option value="1">Try one repair</option><option value="2">Try up to two repairs</option>
                  <option value="3">Try up to three repairs</option></select></label>
                <p class="muted">Each repair uses the same model to patch a private copy and replay the same checks. If a change breaks earlier steps, Studio retries from the version that got further. Repairs can start for 15 minutes after the mission is queued.</p>
                ${route ? '<p class="idea-three">This starter includes a winning route, scene and score checks. Edit the steps below if you change the rules.</p>' : ''}
                <details><summary>Extra gameplay checks</summary>
                  <p class="idea-code">After reset, try a sequence from your brief. Use up to 9 more steps, one per line.</p>
                  <div class="idea-three"><p>After reset, use up to 8 more steps, one per line. Tap <code>#left</code>, <code>#action</code> or <code>#right</code>. Check <code>#score</code>, <code>#scene</code>, <code>#status</code> or <code>#result</code> (Won or Lost).</p>
                    <label>3D gameplay steps<textarea name="threeChecks" rows="${route ? 8 : 4}" maxlength="2000"
                      placeholder="tap #left&#10;tap #action&#10;expect text #result | Won">${route && e(route + '\nexpect text #score | 2\nexpect text #result | Won')}</textarea></label></div>
                  <label class="idea-code">Additional steps<textarea name="checks" rows="4" maxlength="2000"
                    placeholder="tap #action&#10;tap #action&#10;expect text #moves | 2"></textarea></label>
                </details>
              </div>` :
              '<p class="muted">Phone checks need a configured Chromium browser and Test permission. Play manually on Canvas.</p>'}
            <p>${scope ? `Uses the <a href="${base}/missions">current project scope</a>.` :
              'Creates a local project scope for Build plus any selected Plan and Test work.'} No publishing or source edits.</p>`}
          <div class="idea-actions">
          ${build && scope?.mode !== 'yolo' ? '<button class="action" name="action" value="mission">Review mission</button>' : ''}
          ${!project ? `<button class="${build ? 'quiet' : 'action'}" name="action" value="save">Save idea only</button>` : ''}
          ${build && scope?.mode !== 'mission' ? `<details${scope ? ' open' : ''}><summary>Scoped YOLO</summary>
            <p>Queue this build immediately. Future missions within the project scope can also run automatically.</p>
            <button class="quiet" name="action" value="yolo">Run with Scoped YOLO</button></details>` : ''}
          </div>
        </section>
      </form>
    </section>`, 'studio');
}
