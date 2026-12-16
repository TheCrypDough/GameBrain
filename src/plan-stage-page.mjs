import { randomUUID } from 'node:crypto';
import { stageOptions, stageSummary } from './animatic.mjs';
import { stageActions, stageTitles } from './plan-stage.mjs';
import { openingId } from './creator-choice.mjs';
import { e, layout, productionPermissions, projectPath } from './studio-pages.mjs';

const example = [
  { scene: 'lift', move: 'push', seconds: 5, sound: 'clock', cue: 'start' },
  { scene: 'reveal', move: 'still', seconds: 4, sound: 'bell', cue: 'start' },
  { scene: 'arrival', move: 'pull', seconds: 4, sound: 'train', cue: 'middle' }
];
const trainExample = [
  { ...example[0], scene: 'rail', sound: 'train' },
  example[1],
  { ...example[2], scene: 'rail' }
];
const labels = { scene: 'Set', move: 'Camera', seconds: 'Length', sound: 'Sound', cue: 'Sound starts' };

export function firstChoicePage(project, idea, choices, hasFootage) {
  const base = projectPath(project.id);
  const path = base + '/content/playable-film';
  const example = [['Step aboard', 'The voice answers'], ['Wait outside', 'The train departs']];
  const branch = ([action, outcome], index) => `<fieldset>
    <legend>Path ${index + 1}</legend>
    <label>Viewer action<input name="action${index + 1}" maxlength="60" value="${action}" required></label>
    <label>What happens<input name="outcome${index + 1}" maxlength="72" value="${outcome}" required></label>
  </fieldset>`;
  return layout('Create a choice', `<div class="first-choice">
    <div class="row"><a href="${base}/idea?view=interactive">← Idea and team</a>
      <a href="${base}/canvas">Canvas</a>
      ${hasFootage ? `<a href="${path}?footage=yes">Use finished footage</a>` : ''}</div>
    <p class="eyebrow">${e(project.title)} · Playable film</p>
    <h1>Create a choice</h1>
    <div class="choice-brief">${idea.body.length > 180 ?
      `<details><summary>Private idea · ${e([...idea.body].slice(0, 90).join(''))}…</summary><p class="prose">${e(idea.body)}</p></details>` :
      `<blockquote class="prose">${e(idea.body)}</blockquote>`}</div>
    ${choices.length ? `<details><summary>Your rehearsals · ${choices.length}</summary>
      ${choices.map(({ id, title }) => `<p><a href="${path}/stage/${id}">${e(title)}</a></p>`).join('')}</details>` : ''}
    <p>Use this train example or write your own. Play both paths with stand-ins before filming.</p>
    <form action="${path}/opening" method="post" data-opening>
      <input type="hidden" name="briefId" value="${idea.brief_id}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <label>Opening scene<input name="opening" value="The empty carriage" maxlength="72" required></label>
      <div class="branch-pair">${example.map(branch).join('')}</div>
      <div class="branch-pair">
        <label>If no one acts<select name="waitChoice">
          <option value="2">Take path 2</option><option value="1">Take path 1</option><option value="0">Pause for a choice</option>
        </select></label>
        <label>Timer<select name="mode">
          <option value="during">Until the cut</option><option value="after">5 s after the cut</option>
        </select></label>
      </div>
      <button class="action">Save and rehearse</button>
      <p class="muted">Pausing turns off the timer. Your idea stays private. Viewers see the scene names and actions you keep in the film.</p>
    </form>
    <p><a href="${base}/idea?view=interactive">Plan with the team</a> or <a href="${base}/content">open Content Studio</a></p>
  </div>`, 'studio');
}

function inspector(shots, titles) {
  return shots.map((shot, i) => `<fieldset data-shot="${i}">
    <legend>${e(titles[i])}</legend>
    <div class="direct-fields">${Object.entries(stageOptions).map(([key, values]) =>
      `<label>${labels[key]}<select name="${key}${i}" data-field="${key}">
      ${Object.entries(values).map(([value, label]) =>
        `<option value="${value}"${value === String(shot[key]) ? ' selected' : ''}>${e(label)}</option>`).join('')}
    </select></label>`).join('')}</div>
    <div class="row"><button type="button" class="quiet" data-solo>Play this shot</button>
      <button type="button" class="quiet" data-shift>Change sound timing</button>
      <button type="button" class="quiet" data-audition>Compare sound</button></div>
  </fieldset>`).join('');
}

function recordings(base, { id, plan, request, renders }, placement) {
  if (!renders) return '';
  const scenes = request.intent === 'scenes';
  const retimed = request.intent === 'sound';
  return `<section class="panel stage-results" id="screening">
    <h2>${scenes ? 'Three private scenes' : retimed ? 'Retimed scene' : 'Your private film'}</h2>
    <p>These recordings belong to <a href="${base}/missions/${id}">the saved render mission</a>. Changing the rehearsal leaves them intact.</p>
    <div class="stage-films${scenes ? ' branches' : ''}">${renders.map((render, i) => {
      const url = base + '/content/renders/' + render.id + '/preview';
      return `<div><h3>${e(render.title)} · ${render.durationSeconds} s</h3>
        <video src="${url}" aria-label="${e(render.title)}" controls playsinline preload="metadata"></video>
        <a href="${url}" download="film-${i + 1}.mp4">Download MP4</a></div>`;
    }).join('')}</div>
    ${scenes ? placement ? `<p>Check both endings. Only empty slots will be filled in the editor. Review the draft there before saving.</p>
      <a class="action" href="${base}/content/playable-film?fromPlan=${openingId(plan)}&amp;stage=${id}">Review in playable film editor</a>`
      : `<p>Your draft already has footage or uses different paths. <a href="${base}/content/playable-film">Choose renders in the editor</a> to keep control of each placement.</p>`
      : retimed ? `<p>In the film editor, open Compare sound on the original scene to use this recording.</p>
        <a href="${base}/content/playable-film">Open film editor</a>`
      : renders[0].revision_id ? `<a href="${base}/canvas?revision=${renders[0].revision_id}">Open film on Canvas</a>` :
        `<form method="post" action="${base}/revisions">
          <input type="hidden" name="destination" value="watch">
          <input type="hidden" name="filmRenderId" value="${renders[0].id}">
          <input type="hidden" name="notes" value="Standalone film from the opening and one ending of the rehearsal.">
          <label>Film revision name<input name="label" required maxlength="80" value="${e(renders[0].title.slice(0, 80))}"></label>
          <button class="action">Save private film revision</button>
        </form>`}
  </section>`;
}

export function planStagePage(project, study, { scope, setup, canPlan, offerPlan, canRender, configured, placement, otherDraft }) {
  const { plan, history, team, id, request, renders } = study;
  const base = projectPath(project.id);
  const path = base + '/content/playable-film/stage/' + openingId(plan);
  const shots = study.shots ?? (plan.choiceId ? trainExample : example);
  const titles = stageTitles(plan);
  const finished = request?.intent === 'team' ? team : renders;
  const changed = team && shots.flatMap((shot, i) => {
    const edits = Object.entries(stageOptions).flatMap(([key, values]) =>
      shot[key] === team.shots[i][key] || (key === 'cue' && shot.sound === 'silence') ? [] :
        [labels[key] + ' · ' + values[team.shots[i][key]] + ' → ' + values[shot[key]]]);
    return edits.length ? [`<li><strong>${e(titles[i])}</strong><br>${edits.map(e).join('<br>')}</li>`] : [];
  });
  const automatic = scope?.mode === 'yolo';
  const requestFields = () => `<input type="hidden" name="requestId" value="${randomUUID()}">
    <input type="hidden" name="scopeId" value="${e(scope?.id ?? '')}">`;
  const wait = plan.waitChoice;
  const waiting = wait ? (plan.mode === 'during' ? 'Decide before the cut' : 'Decide within five seconds of the cut') +
    ' or follow “' + plan.choices[wait - 1].action + '”.' : 'The opening holds until you choose.';
  const teamForm = canPlan ? `<form method="post" action="${path}">${requestFields()}
    <button name="intent" value="team" class="quiet">${automatic ? 'Ask the crew now' : 'Draft crew rehearsal'}</button></form>` :
    offerPlan ? `<form method="post" action="${path}">${requestFields()}
      <input type="hidden" name="allow" value="plan">
      <p>The Storyboard Artist picks a shot for each scene. The Editor uses those shots to suggest timing and sound.</p>
      <p class="muted">Allow the Main Studio Agent and local specialists to plan in this project. You review the mission before anyone runs.</p>
      <button name="intent" value="team" class="quiet">Allow planning and draft crew rehearsal</button></form>` :
    `<p>To ask the crew, configure a local model and <a href="${base}/missions?agents=1#scope">allow Plan for Local specialist conversations</a>.</p>`;
  return layout('Rehearse the choice', `<div class="plan-stage">
    <header class="cue-heading edit-heading">
      <div class="row">${plan.choiceId ? `<a href="${base}/idea?view=interactive">← Idea and team</a>` :
        `<a href="${base}/missions/${plan.missionId}">← Chosen plan</a>`}
        ${otherDraft ? `<a href="${base}/content/playable-film">Current film draft</a>` :
          `<a href="${base}/content/playable-film?fromPlan=${openingId(plan)}">Film editor</a>`}
        ${renders ? '<a href="#screening">View recordings ↓</a>' : ''}</div>
      <h1>${e(plan.opening)}</h1>
      <p>${e(waiting)} Play the choice or watch either route as a film.</p>
    </header>
    <div class="stage-layout">
      <section class="fork-monitor" data-mode="${plan.mode}" data-wait="${wait}" aria-label="Private rehearsal">
        <canvas width="1280" height="720" aria-label="Animated stand-in for the current shot"></canvas>
        <div class="row fork-status"><strong data-title>${e(plan.opening)}</strong><output data-time>0 s</output></div>
        <p role="status" data-status>Rehearsal · No footage needed</p>
        <p class="cue-change" data-lesson>${team ? `<strong>Editor</strong> · ${e(team.editor)}` :
          'Try moving the sound. Does it tell you what happens before you see it?'}</p>
        <div class="fork-choice" hidden>${plan.choices.map(({ action }, i) =>
          `<button class="action" data-choice="${i + 1}">${e(action)}</button>`).join('')}</div>
        <div class="row fork-controls"><button class="action" data-play>Play the choice</button>
          <button class="quiet" data-pause hidden>Pause</button>
          <button class="quiet" data-stop hidden>Reset</button>
          ${wait ? '<label><input type="checkbox" data-untimed> No timer</label>' : ''}
          <label><input type="checkbox" data-muted> Mute</label>
        </div>
        <div class="fork-routes">${plan.choices.map(({ action, outcome }, i) => `<button class="quiet" data-watch="${i + 1}">
          <span>Watch · ${e(action)}</span>${e(outcome)}</button>`).join('')}</div>
      </section>
      <div class="fork-inspector">
        <section class="panel">
          ${id ? `<a href="${base}/missions/${id}">${e(stageActions[request.intent])} · ${finished ? 'Review mission' : 'Check mission'} →</a>` : ''}
          ${team ? `<p><strong>Storyboard Artist</strong> · ${e(team.artist)}</p>
            ${team.id !== id ? `<a href="${path}?mission=${team.id}">Reopen crew rehearsal</a>` : ''}
            ${changed.length ? `<details><summary>Your changes from the crew’s take</summary><ul>${changed.join('')}</ul></details>` : ''}` : !study.shots ?
            `<p>Example sets and sounds. Choose your own or have the Storyboard Artist and Editor stage your plan.</p>` : ''}
          <form method="post" id="direct-shots" action="${path}" data-source="${id ?? 'initial'}"
            ${team ? `data-crew="${e(JSON.stringify({ editor: team.editor, shots: team.shots }))}"` : ''}>
            ${requestFields()}
            ${team ? `<input type="hidden" name="teamId" value="${team.id}">` : ''}
            <div class="stage-strip">${['Opening', 'Ending 1', 'Ending 2'].map((name, i) =>
              `<button type="button" data-select="${i}">${name}</button>`).join('')}</div>
            ${inspector(shots, titles)}
            <p role="status" data-change></p>
            <button type="reset" class="quiet" hidden>Reset my changes</button>
          </form>
          ${finished || !id || request.intent !== 'team' || study.state === 'stopped' ? teamForm : ''}
          <details><summary>Plan and rehearsal history</summary>
            <p class="prose">${e(plan.brief)}</p>
            ${plan.choiceId ? `<a href="${base}/idea?view=interactive">Your opening and team</a>` :
              `<a href="${base}/missions/${plan.fromMission}#task-${plan.fromTask}">Original team discussion</a>`}
            ${history.map(item => `<p><a href="${path}?mission=${item.id}">${e(stageActions[item.intent])} · ${e(item.created_at.slice(0, 19).replace('T', ' '))} UTC · ${e(item.state)}</a></p>`).join('')}
            <ol>${shots.map(shot => `<li>${e(stageSummary(shot))}</li>`).join('')}</ol>
          </details>
        </section>
        <section class="panel">
          ${!configured ? '<p>To make MP4s, configure Chromium and FFmpeg on the Studio host.</p>' :
            !canRender ? productionPermissions(base, path + '?access=1' + (id ? '&amp;mission=' + id : ''), setup, { stage: true }) :
            `<h2>Make private footage</h2>
            <p>${automatic ? 'Scoped YOLO starts the render immediately.' : 'Review the render mission before work starts.'} The saved draft stays intact.</p>
            <button class="action" form="direct-shots" name="intent" value="scenes">${automatic ? 'Render' : 'Draft render for'} three playable scenes</button>
            <p>Or make a standalone film</p>
            ${plan.choices.map(({ outcome }, i) => `<button class="quiet" form="direct-shots" name="intent" value="${i ? 'second' : 'first'}">${automatic ? 'Render' : 'Draft film with'} “${e(outcome)}”</button>`).join('')}`}
        </section>
      </div>
    </div>
    ${recordings(base, study, placement)}
  </div><script type="module" src="/plan-stage-player.js"></script>`, 'studio');
}
