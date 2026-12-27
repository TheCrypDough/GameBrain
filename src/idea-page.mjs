import { ferryBrief, firstStory } from './idea-rehearsal.mjs';
import { originNote } from './story-edit-page.mjs';
import { randomUUID } from 'node:crypto';
import { voiceDraft } from './voice-draft.mjs';
import { e, layout, originalCheck, productionPermissions, projectPath, storyClipField } from './studio-pages.mjs';
import { storySounds, storyThemes } from './story-game.mjs';
import { sceneRoles } from './scene-team.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { clueLabels } from './clue-review.mjs';
import { isThreeGame } from './three-game.mjs';
import { threeStarters } from './three-starters.mjs';
import { editTargets, storyPart } from './prototype-edit.mjs';
import { courierOf, courierPart, courierSkies, courierTargets, courierWorlds } from './sky-courier.mjs';

const starters = {
  ...Object.fromEntries(Object.entries(threeStarters).map(([key, { game, brief }]) => [key, [game.title, brief]])),
  sky: ['Ember Post', 'Build a 3D air courier game called Ember Post. Fly a tiny sun through polar night over a frozen city to light the last greenhouse. Choose the city world and polar sky. Six gates in this order, left, center, right, left, right, center. End with the first crocus opening under the glass.'],
  tide: ['Moon Ferry', ferryBrief],
  garden: ['Under glass', 'Grow a miniature terrarium under a cracked glass dome. Water adds two drops, sunlight consumes one. Grow three leaves without flooding the roots at five drops. Show the changing plant and water line.'],
  signal: ['Last frequency', 'Find a lost radio station on a mountain ridge. Tune up or down one step at a time. Make the signal bars glow as you approach the hidden frequency. Rescue the caller in six moves.']
};

export function clueSummary(base, revisionId, build, report, scope, canReview) {
  return `<section id="clues" aria-label="Clue review">
    <div class="clue-header"><div>
      <p class="type">Playability Specialist${report ? ' · ' + e(report.model) : ''}</p>
      <h2>${report ? report.count ? report.count + (report.count === 1 ? ' spot to review' : ' spots to review')
        : 'No disagreements flagged' : 'Check the clues'}</h2></div>
      ${canReview ? `<form method="post" action="${base}/revisions/${revisionId}/story">
        <input type="hidden" name="intent" value="clues">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="manifestSha256" value="${webBuildFingerprint(build)}">
        <button class="quiet">${scope.mode === 'yolo' ? 'Run clue review · YOLO' : 'Draft clue review'}</button>
        <p hidden role="status">Save your changes to review the new revision.</p>
      </form>` : `<a href="${base}/missions#scope">Set up local text and specialist planning</a>`}
    </div>
    <p class="muted">The reader gets the saved clues without the answer key, then tries both button orders.
      It compares sound labels by text. Listen and play to judge the result.</p>
    ${report ? `<nav aria-label="Review findings">${report.decisions.map((_, i) =>
      `<a href="#decision-${i + 1}"${report.flagged.includes(i + 1) ? ' class="flagged"' : ''}>Decision ${i + 1}${report.flagged.includes(i + 1) ? ' · check' : ''}</a>`).join('')}
      ${report.ending.checkCue ? '<a href="#ending" class="flagged">Ending · check sound</a>' : ''}
      <a href="${base}/missions/${e(report.missionId)}">Review mission ↗</a></nav>` : ''}
  </section>`;
}

const cueNote = item => item?.checkCue ? `<p class="clue-warning">Reader inferred · ${storySounds[item.expected]}<br>
  Saved sound · ${storySounds[item.cue]}. Listen and compare.</p>` : '';

function clueDetails(item) {
  if (!item) return '';
  const check = item.finding !== 'match' || item.shorthand || item.checkCue;
  return `<details class="clue-detail"${check ? ' open' : ''}>
    <summary>${clueLabels[item.finding]}</summary>
    ${item.finding === 'conflict' ? '<p>Check the winning move. If the outcomes are reversed, swap them and revise the consequence.</p>'
      : item.finding !== 'match' ? '<p>Does either button name the action the clue calls for? Try each move in the draft.</p>' : ''}
    <p>Before seeing the buttons, the reader suggested <strong>${e(item.action)}</strong>.</p>
    ${item.shorthand ? '<p class="clue-warning">Check whether players will understand the abbreviated button labels.</p>' : ''}
    ${cueNote(item)}
    ${item.readings.map(({ A, B, pick, reason }, i) => `<div><small>${i ? 'Reversed' : 'First reading'} · A “${e(A)}” · B “${e(B)}”</small>
      <p><strong>${pick ? e(pick) : 'Undecided'}</strong> · ${e(reason)}</p></div>`).join('')}
  </details>`;
}

export function writingSummary(base, revisionId, build, report, scope, canReview) {
  const fields = new Set(report ? [...report.repeats, ...report.settings, ...report.suggestions].map(item => item.field) : []);
  const label = field => field === 'objective' ? 'Objective' : field === 'ending' ? 'Ending' :
    'Decision ' + (Number(field.match(/\d+$/u)[0]) + 1) + (field.startsWith('scene') ? ' · clue' : ' · consequence');
  return `<section id="writing" aria-label="Writing review">
    <div class="clue-header"><div>
      <p class="type">Narrative Continuity Specialist${report ? ' · ' + e(report.model) : ''}</p>
      <h2>${report ? fields.size ? fields.size + (fields.size === 1 ? ' passage to check' : ' passages to check')
        : 'No writing concerns flagged' : 'Check the writing'}</h2>
    </div></div>
    <p class="muted">Studio checks for repeated answers and unexpected settings. The editor reads the full saved game, including the winning moves, and suggests wording you can try below.</p>
    ${report ? `<nav aria-label="Writing findings">${[...fields].map(field => `<a href="#wording-${e(field)}">${label(field)}</a>`).join('')}
      <a href="${base}/missions/${e(report.missionId)}">Writing mission ↗</a></nav>` : ''}
    ${canReview ? `<form method="post" action="${base}/revisions/${revisionId}/story">
      <input type="hidden" name="intent" value="writing">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="manifestSha256" value="${webBuildFingerprint(build)}">
      <label>Story direction (optional)<textarea name="direction" rows="2" maxlength="1800"
        placeholder="What must stay true about the world, characters or goal?"></textarea></label>
      <button class="quiet">${scope.mode === 'yolo' ? 'Run writing review · YOLO' : 'Draft writing review'}</button>
      <p hidden role="status">Save your changes to review the new revision.</p></form>` : ''}
  </section>`;
}

function writingNotes(report, field) {
  if (!report) return '';
  const repeats = report.repeats.filter(item => item.field === field);
  const settings = report.settings.filter(item => item.field === field);
  const change = report.suggestions.find(item => item.field === field);
  if (!change && !settings.length && !repeats.length) return '';
  return `<aside class="story-suggestion" id="wording-${field}">
    ${repeats.length ? `<p class="clue-warning">Does this give away the answer?</p>
      ${repeats.map(item => `<p>Decision ${item.decision} · Shares words with “${e(item.advance)}”</p>`).join('')}` : ''}
    ${settings.map(item => `<p class="clue-warning">Does “${e(item.word)}” belong here? It names a different illustration and appears only in this passage.</p>`).join('')}
    ${change ? `<p><strong>Editor’s note</strong> · “${e(change.quote)}”</p><p>${e(change.reason)}</p>
      ${change.evidence ? `<p>Compare with “${e(change.evidence)}”</p>` : ''}
      <p data-wording>${e(change.replacement)}</p>
      <button type="button" class="quiet" data-rewrite="${field}" hidden>Try wording</button>
      <p role="status" hidden>Your draft differs from the reviewed text. Your changes are preserved.</p>` : ''}
  </aside>`;
}

const picker = (name, caption, selected) => `<div class="row sound-picker" data-sound-picker>
  <label>${caption}<select name="${name}">${Object.entries(storySounds).map(([id, sound]) =>
    `<option value="${id}"${id === (selected || 'none') ? ' selected' : ''}>${sound}</option>`).join('')}</select></label>
  <button type="button" class="quiet" hidden>Listen</button></div>`;

export function storyEditorPage(project, revisionId, label, build, story, { report, writing, scope, canReview, starter, ferry = false, decisions, crew = '', change } = {}) {
  const base = projectPath(project.id);
  const field = (name, caption, value, limit) => `<label>${caption}
    <input name="${name}" maxlength="${limit}" value="${e(value)}" required></label>`;
  const area = (name, caption, value, limit) => `${writingNotes(writing, name)}<label>${caption}
    <textarea rows="3" name="${name}" maxlength="${limit}" required>${e(value)}</textarea></label>
    ${starter?'':`<a class="story-link" href="${base}/bible/check?medium=play&amp;target=revision/${revisionId}&amp;field=${name}">Check continuity · ${e(caption)}</a>`}`;
  const heading = starter ? 'Make a choice game' : 'Edit decisions';
  return layout(heading, `<section class="idea">
    ${starter ? `<a class="back" href="${base}/idea">← ${e(project.title)} · Your idea</a>
    <h1>${heading}</h1>
    ${decisions ? '<p>Play your three saved decisions. The objective, setbacks and ending are examples. Adjust them to fit your game.</p>' :
    ferry ? `<p>Try <em>Moon Ferry</em> with the sound off. Which clue keeps you off the rocks?</p>
    <p class="muted">This example starts with the three crossings. Your brief stays private. Change a clue below to try your version.</p>` :
    '<p>Try the <em>Night Mail</em> example. Can you find the dock with the sound off?</p>'}
    <details><summary>Your private brief</summary><p class="prose">${e(starter.body)}</p></details>` :
    `<a class="back" href="${base}/canvas?revision=${revisionId}">← ${e(project.title)} · ${e(label)}</a>
    <h1>Edit decisions</h1>${originNote(base,change)}
    <button type="button" class="quiet" data-player-view="early" aria-haspopup="dialog" hidden>Player view</button>
    <p class="muted">Players can turn on sound or replay each cue. Keep the clue in the text for players who play silently.</p>
    <p class="muted">Save a separate private revision. The original game and its test results stay intact. Continuity checks use the saved text.</p>
    <p><a href="${base}/revisions/${revisionId}/play">Export the saved game to Godot or story JSON</a></p>
    ${crew}
    ${clueSummary(base, revisionId, build, report, scope, canReview)}
    ${writingSummary(base, revisionId, build, writing, scope, canReview)}`}
    <form method="post" class="idea-form story-edit" action="${starter ? base + '/idea/rehearse' + (ferry ? '?example=tide' : '') : base + '/revisions/' + revisionId + '/story'}">
      ${starter ? `<input type="hidden" name="briefId" value="${starter.brief_id}">` :
        `<input type="hidden" name="sha256" value="${e(build.files[0].sha256)}">`}
      <div>${story.turns.map((turn, i) => `<section class="panel" id="decision-${i + 1}"${turn.advanceButton ? ` data-advance-button="${e(turn.advanceButton)}"` : ''}>
        <div class="clue-header"><h2>Decision ${i + 1}</h2>
          <button type="button" class="quiet" hidden data-try="${i}">Play from here</button></div>
        ${clueDetails(report?.decisions[i])}
        ${area('scene' + i, 'Scene and clue', turn.scene, 280)}
        ${picker('sound' + i, 'Sound for decision ' + (i + 1), turn.sound)}
        ${field('advance' + i, 'Move that advances', turn.advance, 70)}
        ${field('mistake' + i, 'Move that costs a chance', turn.mistake, 70)}
        <button type="button" class="quiet" hidden data-swap="${i}">Swap outcomes</button>
        <p hidden role="status">Moves swapped. Check that the consequence still fits the losing move.</p>
        ${area('setback' + i, 'Consequence', turn.setback, 220)}
      </section>`).join('')}
      <section class="panel"><h2>Game</h2>
        ${field('title', 'In-game title', story.title, 72)}
        <label>Illustration<select name="theme">${Object.entries(storyThemes).map(([id, title]) =>
          `<option value="${id}"${id === story.theme ? ' selected' : ''}>${title}</option>`).join('')}</select></label>
        ${area('objective', 'Objective', story.objective, 180)}
        <div id="ending">${cueNote(report?.ending)}${area('ending', 'Ending', story.ending, 240)}</div>
        ${picker('endingSound', 'Ending sound', story.endingSound)}
        ${field('label', 'New revision name', (starter ? 'First play · ' : 'Story edit · ') + randomUUID().slice(0, 8), 80)}
        ${starter ? '<p>Save a private browser game. You can keep editing, ask specialists to check your clues or export a Godot project.</p>' : ''}
        <button class="action">Save and play revision</button></section></div>
      <div id="rehearsal"${starter ? ' data-open data-first-play' : ''} hidden>
        <div class="clue-header"><h2>Try your draft</h2>
          <button class="quiet" type="button" data-player-view aria-haspopup="dialog" hidden>Player view</button></div>
        ${starter ? '' : '<p class="muted">Edits restart this preview. Progress stays here.</p>'}
        <iframe title="Playable draft" sandbox="allow-scripts"></iframe>
        ${change?`<a class="story-link" href="${base}/missions/${e(change.mission_id)}#continuity">Return to continuity check</a>`:''}
        <div class="clue-header"><a data-return href="#decision-1">Edit decision 1</a>
          <a href="#ending">Save options</a>${starter ? '' : '<a href="#clues">Clue review ↑</a>'}</div>
      </div>
    </form>
    <dialog class="story-focus" aria-label="Player view">
      <div class="story-focus-bar">
        <button class="quiet" type="button" data-close>Back to editor</button>
        <span data-version></span>
        <button class="quiet" type="button" data-jump hidden></button>
      </div>
      <div class="story-screen"></div>
    </dialog>
    </section><script type="module" src="/story-sound-editor.js"></script>
    ${crew ? '<script type="module" src="/rehearsal-crew.js"></script>' : ''}`, 'studio');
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

export function videoIdeaPage(voice) {
  return layout('Film or video', `
    <section class="idea">
      <a class="back" href="/studio">← Studio</a>
      <h1>Start a film or video</h1>
      <p class="muted">Describe the opening shot, the story you want to tell or the footage you already have.</p>
      <form class="idea-form" method="post" action="/studio/idea/video">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <section class="idea-brief">
          <label>Private Canvas brief<textarea name="brief" rows="7" maxlength="1800" required
            placeholder="A 90-second portrait of the last projectionist in town. Open on the projector starting up. Save the empty auditorium for the final shot."></textarea></label>
          ${voice ? voiceDraft('brief') : ''}
          <div class="idea-credit">
            <label>Working title<input name="title" maxlength="120" required></label>
            <label>Creator credit<input name="creator" value="Studio" maxlength="100" required></label>
          </div>
          <label>Public description<textarea name="description" rows="2" maxlength="1600" required>A film in production.</textarea></label>
          <p class="muted">Your brief stays private. The title, credit and description can appear on a future listing.</p>
        </section>
        <section class="panel">
          <h2>On your Canvas</h2>
          <p>Ask the team for direction, plan a storyboard or start a cut with footage from your Library.</p>
          <button class="action">Save video brief</button>
          <p>Nothing filmed yet? Change the timing and sound of an example.</p>
          <button class="quiet" name="action" value="rehearse">Save and try a two-shot cut</button>
          <p class="muted">This creates a private project. You decide when to run a mission.</p>
        </section>
      </form>
    </section>`, 'studio');
}

function moveFields(move) {
  return `<label>First move<textarea name="move" rows="2" maxlength="140" required>${e(move.move)}</textarea></label>
    <label>Game response<textarea name="response" rows="3" maxlength="180" required>${e(move.response)}</textarea></label>
    <label>Manual check<textarea name="manualCheck" rows="3" maxlength="180" required>${e(move.check)}</textarea></label>`;
}

function choiceFields(ferry, saved, build) {
  const starter = saved ?? (ferry ? firstStory('Moon Ferry', true).turns : []);
  return `<div class="idea-story idea-decisions">
    ${build ? '' : '<input type="hidden" name="style" value="story">'}
    <label class="idea-check"><input type="checkbox" name="keepChoices" value="yes"${saved ? ' checked' : ''}>Keep my three decisions</label>
    <div>
      <p>These clues, moves and sounds appear in your game as written. ${build ? 'The team writes the consequences and ending.' : 'Edit the example consequences and ending when you play.'}</p>
      ${[0, 1, 2].map(i => {
        const turn = starter[i], prefix = 'keep-' + i + '-';
        const field = (name, label, limit) => `<label>${label}<input name="${prefix + name}" maxlength="${limit}" value="${e(turn?.[name] ?? '')}"></label>`;
        return `<fieldset><legend>Decision ${i + 1}</legend>
          <label>Clue<textarea rows="2" name="${prefix}scene" maxlength="280">${e(turn?.scene ?? '')}</textarea></label>
          <div class="idea-moves">
            ${field('advance', 'Move that advances', 70)}
            ${field('mistake', 'Move that costs a chance', 70)}
          </div>
          ${picker(prefix + 'sound', 'Sound', turn?.sound)}
        </fieldset>`;
      }).join('')}
      <a class="open" href="#game-settings">Continue to ${build ? 'build settings' : 'save options'}</a>
    </div>
  </div>`;
}

export function ideaPage({ project, brief, source, plan, decisions, storyFieldHash, scope, models, permitted, team, phone, canRecord, canReviewClues, starter, missionDispatch, voice, setup, browserAvailable, manual }) {
  const review = source?.review;
  const scenery = (key, label, choices, preset) => `<label>${label}<select name="${key}">
    <option value="">Team chooses</option>${Object.entries(choices).map(([id, name]) =>
      `<option value="${id}"${starter === 'sky' && id === preset ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`;
  const [title, prompt] = Object.hasOwn(starters, starter) ? starters[starter] : ['Untitled game', ''];
  const ferry = !project && starter === 'tide' && manual;
  const route = !project && Object.hasOwn(threeStarters, starter) ? threeStarters[starter].route : '';
  const base = project ? projectPath(project.id) : '/studio';
  const path = project ? base + '/prototype/' + brief.id + (plan ? '?fromPlan=' + e(plan.id) : '') : '/studio/idea';
  const build = models.length > 0 && permitted;
  const selectDecisions = !source && (build || (manual && !project));
  const trySaved = manual && project && decisions
    ? `<p><a class="open" href="${base}/idea/rehearse">Play my saved decisions</a> · No model needed</p>` : '';
  if (setup) return layout('Prepare a game build', `<section class="idea">
    <a class="back" href="${plan ? base + '/missions/' + plan.id : base + '/canvas'}">← ${plan ? 'Team plan' : 'Canvas'}</a>
    <h1>${e(project.title)}</h1>
    <div class="idea-form">
      <section class="idea-brief production-brief"><h2>${plan ? e(plan.title) : 'Your brief'}</h2>
        <p class="prose">${e(brief.body)}</p>${trySaved}
        ${plan ? `<h3>From ${e(plan.specialist)}</h3>
          <p class="prose">${e(plan.handoff.move)}</p><p class="prose">${e(plan.handoff.response)}</p>
          <p class="prose"><strong>Try this</strong> · ${e(plan.handoff.check)}</p>
          <p class="muted">You can edit this direction on the next screen.</p>` : ''}</section>
      <section class="panel">${productionPermissions(base, path, setup, { game: true, browserAvailable, plan })}</section>
    </div></section>`, 'studio');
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
            ${source.experiment?.direction ? `<h3>Check both versions</h3>
              <p>${e(source.experiment.question)}</p><p>${e(source.experiment.repeat)}</p>
              <a href="${originalCheck(base, source.experiment)}" target="_blank" rel="noopener">Try the original ↗</a>` :
              source.experiment ? `<label>One change to try<textarea name="experimentChange" maxlength="500" rows="4">${e(source.experiment.change)}</textarea></label>
              <p class="muted">Edit the suggestion to fit the part you’re changing. Clear it to send just your note.</p>
              <p>${e(source.experiment.repeat)} ${e(source.experiment.question)}</p>` : ''}
            ${source.clip ? `<p class="muted">Gameplay clip${source.position === null ? '' : ' · ' + (source.position / 1000).toFixed(3) + ' s'}. The team uses your note and the game. It does not watch the clip.</p>` : ''}
            <p><a class="open" href="${base}/canvas?note=${e(brief.id)}">Reopen ${e(source.label)}</a></p>
            ${revisionFields(source)}
            ${review ? `<h2>First move in this version</h2>
              <input type="hidden" name="moveDigest" value="${e(review.digest)}">
              <p>Keep what worked. If the goal changed, adjust the response and describe what you can see on screen.</p>
              ${moveFields(review.firstMove)}
              ${review.baseline ? `<p>Original phone check · ${e(review.baseline.outcome)} · ${review.baseline.total} steps.</p>
                <p class="muted">${phone ? 'Keep the phone check on and leave the steps unchanged to repeat it. If the intended behavior changed, review Extra gameplay checks before continuing.' : 'Phone testing is unavailable. This edit will not repeat the check.'}</p>` : ''}` : ''}
            <details class="edit-hash"><summary>Source file · SHA-256</summary><code class="preview-hash">${e(source.build.files[0].sha256)}</code></details>` :
          brief ? `<h2>Private Canvas brief</h2><p class="prose">${e(brief.body)}</p>${trySaved}
            ${plan ? `<h2>${e(plan.title)}</h2>
              <p>From <a href="${base}/missions/${e(plan.id)}">${e(plan.specialist)}</a>. Edit this build’s direction without changing the original brief or plan.</p>
              <input type="hidden" name="planDigest" value="${e(plan.digest)}">
              ${moveFields(plan.handoff)}
              <p class="muted">Choose a style that supports this move. The developer receives your direction. Try the check yourself after the build.</p>` : ''}
            <p><a href="${base}/canvas#lc-chat">Write another brief on Canvas</a></p>` : `
            <div class="row"><span class="muted">Try a starter</span>
              ${Object.entries(starters).map(([key, [name]]) => `<a class="quiet" href="?starter=${key}"${starter === key ? ' aria-current="page"' : ''}>${name}</a>`).join('')}
            </div>
            ${route ? `<p><a class="open" href="/studio/idea/example/${starter}" target="_blank" rel="noopener">Play ${e(title)} example ↗</a></p>
              <p class="muted">Try the Studio example in a new tab. No model needed. Keep its name in your 3D brief to give the developer the working example as a starting point.</p>` : ''}
            ${ferry?`<p class="muted">Try one crossing before you build. Give the player a clue, two actions and a reason to try again.</p>`:''}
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
          ${selectDecisions ? choiceFields(ferry, decisions, build) : ''}
        </section>
        <section class="panel">
          <h2 id="game-settings" tabindex="-1">${source ? 'Edit settings' : 'Browser prototype'}</h2>
          ${!missionDispatch ? '<p class="notice">Mission dispatch is held on this host.</p>' : ''}
          ${ferry ? `<p>Play <em>Moon Ferry</em> with the example choices or your own. Edit the story as you play. Your private brief stays in Studio.</p>
            <button class="${build?'quiet':'action'}" type="submit" name="action" value="rehearse" formaction="/studio/idea?example=tide">Save and play Moon Ferry</button>
            <p class="muted">No model needed.${build?' To have the team build your version from the brief, use the settings below.':''}</p>` :
          manual && !build && !trySaved ? `<p>Play a three-decision example and rewrite the clues. No model needed.</p>
            ${project ? `<a class="action" href="${base}/idea/rehearse">Make a choice game</a>` :
            '<button class="action" name="action" value="rehearse">Save and make a choice game</button>'}` : ''}
          ${!models.length ? `<p>To build with the team, start Studio with an installed local text model. Use <code>GAMEBRAIN_OLLAMA_MODEL</code>, <code>GAMEBRAIN_OMARCHY_MODEL</code> or <code>GAMEBRAIN_LM_STUDIO_MODEL</code>.</p>
            <p>Choose <strong>${source ? 'Revise this game' : 'Build prototype'}</strong> beside your message when ready.</p>` :
            !permitted ? `<p>Allow Build for Local model prototype trial in the <a href="${base}/missions">project scope</a>.</p>` : `
            ${source ? '' : `<label>Game style<select name="style"><option value="story">Illustrated choices</option>
              <option value="courier"${starter === 'sky' ? ' selected' : ''}>3D sky courier · Three.js</option>
              <option value="three"${['rain', 'wind'].includes(starter) ? ' selected' : ''}>Custom 3D · Three.js</option>
              <option value="custom"${plan ? ' selected' : ''}>${plan ? 'One-button game · custom code' : 'Custom code · experimental'}</option></select></label>
            <p class="idea-story muted">In a free draft the developer chooses 3–6 clues and sounds. Select Keep my three decisions to use your own.</p>
            <div class="idea-courier">
              <p class="muted">Fly through six rings with touch or keyboard. Requires WebGL 2. These choices override the brief for this build.</p>
              <div class="idea-credit">${scenery('courierWorld', 'Landscape', courierWorlds, 'city')}${scenery('courierSky', 'Sky', courierSkies, 'polar')}</div>
            </div>
            <p class="idea-code muted">${plan ? 'Each tap advances one turn. Studio supplies the button, move counter and restart. The model writes the scene and rules. If the result is incomplete or fails validation, the same model gets one more try. Test the game to check how it plays.' : 'Let the model write the game and controls from scratch.'}</p>`}
            <p class="idea-three muted">The developer codes your scene and rules. Studio supplies three buttons, keyboard controls, score and restart. Requires WebGL 2. Review experimental code before opening it outside Studio.</p>
            <label>Build model<select name="model">${models.map(({ id, label }) => `<option value="${e(id)}">${e(label)}</option>`).join('')}</select></label>
            <label>Creative team<select name="crew">
              ${team ? '<option value="team">Studio team</option>' : ''}
              <option value="solo">Solo developer</option></select></label>
            <p class="muted">${team ? 'Studio team adds a Gameplay Designer and Playability Specialist. Both send their plans to the developer. Solo goes straight to the build.' :
              'Solo builds directly from your idea. Team mode needs a running local text model and permission for specialist planning.'}</p>
            ${team && canReviewClues ? `<div class="idea-story idea-clues">
              ${source ? '' : `<label class="idea-check"><input type="checkbox" name="sceneTeam" value="yes">Build three scenes in parallel</label>
              <div class="idea-builders">
                <p>The build model directs the story. Each specialist writes one decision, or just the consequence if you supplied the moves. A blind clue review is included.</p>
                ${sceneRoles.map(({ slot, name, label }) => `<label>${e(label)} · ${e(name)}<select name="${slot}Model">
                  <option value="">Use build model</option>${models.map(model => `<option value="${e(model.id)}">${e(model.label)}</option>`).join('')}</select></label>
                  <label>${e(label)} direction (optional)<input name="${slot}Direction" maxlength="240" placeholder="A note for this builder only"></label>`).join('')}
                <p class="muted">Requests start together. Your local model server may queue them.</p>
                <label class="idea-check"><input type="checkbox" name="reviewWriting" value="yes" checked>Check story continuity</label>
                <p>The Narrative Continuity Specialist compares the finished game with your brief and suggests rewrites after the blind review.</p>
              </div>`}
              <label class="idea-check idea-reader"><input type="checkbox" name="reviewClues" value="yes" checked>Check clues after the build</label>
              <p class="muted">A fresh reading without the answer key checks both button orders and compares sound labels.</p></div>` : ''}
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
                <details${review?.baseline?.checks ? ' open' : ''}><summary>Extra gameplay checks</summary>
                  <p class="idea-code">After reset, try a sequence from your brief. Use up to 9 more steps, one per line.</p>
                  <div class="idea-three"><p>After reset, use up to 8 more steps, one per line. Tap <code>#left</code>, <code>#action</code> or <code>#right</code>. Check <code>#score</code>, <code>#scene</code>, <code>#status</code> or <code>#result</code> (Won or Lost).</p>
                    <label>3D gameplay steps<textarea name="threeChecks" rows="${route ? 8 : 4}" maxlength="2000"
                      placeholder="tap #left&#10;tap #action&#10;expect text #result | Won">${review?.baseline && isThreeGame(source.build) ? e(review.baseline.checks) : route && e(route + '\nexpect text #score | 2\nexpect text #result | Won')}</textarea></label></div>
                  <label class="idea-code">Additional steps<textarea name="checks" rows="4" maxlength="2000"
                    placeholder="tap #action&#10;tap #action&#10;expect text #moves | 2">${review?.baseline && !isThreeGame(source.build) ? e(review.baseline.checks) : ''}</textarea></label>
                </details>
              </div>` :
              '<p class="muted">Phone checks need a configured Chromium browser and Test permission. Play manually on Canvas.</p>'}
            <p>${scope ? `Uses the <a href="${base}/missions">current project scope</a>.` :
              'Creates a local project scope for Build plus any selected Plan and Test work.'} No publishing or source edits.</p>`}
          <div class="idea-actions">
          ${build && scope?.mode !== 'yolo' ? '<button class="action" name="action" value="mission">Review mission</button>' : ''}
          ${!project ? `<button class="${build || manual ? 'quiet' : 'action'}" name="action" value="save">Save idea only</button>` : ''}
          ${build && scope?.mode !== 'mission' ? `<details${scope ? ' open' : ''}><summary>Scoped YOLO</summary>
            <p>Queue this build immediately. Future missions within the project scope can also run automatically.</p>
            <button class="quiet" name="action" value="yolo">Run with Scoped YOLO</button></details>` : ''}
          </div>
        </section>
      </form>
      ${selectDecisions ? `<script type="module" src="/story-fields.js" integrity="${storyFieldHash}"></script>` : ''}
    </section>`, 'studio');
}
