import { randomUUID } from 'node:crypto';
import { browserQaProfiles, canRunBrowserQa } from '../browser-qa-plan.mjs';
import { cutPreview } from '../cinematic-page.mjs';
import { canConsultSpecialists } from '../specialist-roster.mjs';
import { e, layout, projectPath } from '../studio-pages.mjs';
import { canAssembleRadio } from './missions.mjs';
import { channels, hash } from './scene.mjs';

const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const query = (path, renderId) => path + '?render=' + encodeURIComponent(renderId);

function requestFields(scope, render, scene) {
  return field('renderId', render.id) + field('scopeId', scope.id) + field('requestId', randomUUID()) + field('fingerprint', hash(scene));
}

function teamPanel({ base, scope, runner, render, scene, path, saved, team }) {
  const proposal = team?.proposal;
  if (proposal) return `<section class="radio-team">
    <h2>${saved ? 'Original team advice' : 'Review the team draft'}</h2>
    <h3>Game Systems Lead</h3>
    <p>${e(proposal.test)} ${e(proposal.reason)}</p>
    <h3>Accessibility Specialist</h3>
    <p>${e(proposal.suggestion)}</p>
    <details><summary>Try the accessibility check</summary><p>${e(proposal.check)}</p></details>
    <p class="muted">Gameplay and Dialogue drafted the puzzle from your text. Check it against the film. You can change any line.</p>
    <div class="row"><a href="${base}/missions/${e(team.id)}">Read the handoffs</a>
    <a href="${query(path, render.id)}">Start another draft</a></div>
  </section>`;
  if (team) return `<section class="radio-team"><h2>The team’s draft</h2>
    <p>${e(team.request.clue)}</p>
    <a class="quiet" href="${base}/missions/${e(team.id)}">View mission · ${e(team.state)}</a>
  </section>`;
  if (saved) return '';
  if (!runner.localTextConfigured || !canConsultSpecialists(scope)) return `<details class="radio-team">
    <summary>Draft this puzzle with the team</summary>
    <p>Set up a local text model and allow Plan for Local specialist conversations.</p>
    <a class="quiet" href="${base}/missions?agents=1#scope">Review project permissions</a>
  </details>`;
  return `<form method="post" class="radio-team" action="${path}">
    ${requestFields(scope, render, scene)}${field('intent', 'team')}
    <h2>Start with a clue</h2>
    <p>Gameplay and Dialogue will draft three choices and replies. Accessibility and the Game Systems Lead will suggest how to test them.</p>
    <label>What can the player notice?<textarea dir="auto" required name="clue" maxlength="440" rows="3"
      placeholder="Only the boats on each end have a light. The red boat is between them."></textarea></label>
    <label>Right answer<input dir="auto" required name="answer" maxlength="46" placeholder="Red boat in the middle"></label>
    <label>Keep my question <span class="muted">(optional)</span>
      <input dir="auto" name="prompt" maxlength="140" placeholder="Which boat lost its light?"></label>
    <label>Correct channel<select name="route">${channels.map((channel, i) =>
      `<option value="${i}"${i === 1 ? ' selected' : ''}>Channel ${channel}</option>`).join('')}</select></label>
    <p class="muted">The local team reads your words. You review the draft before building.</p>
    <div class="row"><button class="action">${scope.mode === 'yolo' ? 'Ask the team' : 'Draft team mission'}</button>
      <a href="#write">Write it myself</a></div>
  </form>`;
}

function controls({ base, scope, runner, render, scene, path, saved, team }) {
  const story = saved?.story ?? team?.proposal?.story;
  const enabled = runner.filmAssemblyConfigured && canAssembleRadio(scope);
  const test = runner.browserQaConfigured && canRunBrowserQa(scope);
  const profile = saved ? saved.check?.profile ?? 'manual' : 'phone';
  const examples = ['Teal boat on the left', 'Red boat in the middle', 'Gold boat on the right'];
  return enabled ? `<form method="post" action="${path}">
    ${requestFields(scope, render, scene)}
    ${team?.proposal ? field('teamId', team.id) + field('teamHash', hash(team.proposal)) : ''}
    <h2 id="write" tabindex="-1">${team?.proposal && !saved ? 'Edit the transmission' : 'Write the transmission'}</h2>
    <label>Question for the player<input dir="auto" required name="question" maxlength="140"
      placeholder="Which boat lost its light?" value="${e(story?.question)}"></label>
    <label>Describe the clue for players who read<textarea dir="auto" required name="clue" maxlength="440" rows="3"
      placeholder="Two lamps shine, one at each end of the fleet.">${e(story?.clue)}</textarea></label>
    <p class="muted">Players can watch or read. Give them enough detail to work it out either way.</p>
    <fieldset><legend>Choose one channel to guide home</legend>
      ${channels.map((channel, i) => `<div class="radio-option">
        <label class="radio-choice"><input type="radio" name="route" value="${i}" required${story?.route === i ? ' checked' : ''}>
          Channel ${channel} guides the fleet</label>
        <label>Choice on channel ${channel}<input dir="auto" name="label${i}" required maxlength="46"
          placeholder="${examples[i]}" value="${e(story?.routes[i].label)}"></label>
        <label>Radio reply on channel ${channel}<textarea dir="auto" name="reply${i}" required rows="2"
          maxlength="154">${e(story?.routes[i].reply)}</textarea></label>
      </div>`).join('')}
    </fieldset>
    <label>Reply after three pulses<input name="ending" dir="auto" required maxlength="174"
      value="${e(story?.ending)}" placeholder="There’s the breakwater. We can see you."></label>
    <label>Private revision label<input name="label" maxlength="80" dir="auto" required placeholder="Harbor test 1"></label>
    <label>Playtest<select name="profile">${Object.entries({ ...(test && browserQaProfiles), manual: 'I’ll play it myself' })
      .map(([key, name]) => `<option value="${key}"${key === profile ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
    <p class="muted">${test ? 'The browser check ' + (scene.durationSeconds < 2 ? 'opens the text' : 'skips the film') +
      ', tries all three channels, sends three pulses and resets. Watch the film yourself to judge the clue.'
      : `For automatic checks, configure Chrome and <a href="${base}/missions?agents=1#scope">allow Test for Browser Playtest</a>.`}</p>
    <button class="action">${scope.mode === 'yolo' ? 'Build private game' : 'Draft private game mission'}</button>
    <p class="muted">The offline file contains the clip, any captions and all game text above. Your private revision label stays in Studio.</p>
  </form>` : `<section><h2 id="write" tabindex="-1">Set up the game builder</h2>
    <p>Enable the local Film Assembly worker and allow Build for the Playable Film Assembly Specialist.</p>
    <a class="quiet" href="${base}/missions?agents=1#scope">Review project permissions</a></section>`;
}

export function radioPage({ projectId, cutId, render, scene, scope, runner, saved, history, proposals, team }) {
  const base = projectPath(projectId);
  const cut = base + '/content/cuts/' + cutId;
  const path = cut + '/radio';
  const context = { base, scope, runner, render, scene, path, saved, team };
  return layout('Make a playable clue', `<div class="radio-room">
    <div class="stage-heading">
      <a class="back" href="${query(cut + '/cinematic', render.id)}">← Use in game</a>
      <h1>Make a playable clue</h1>
    </div>
    <div class="radio-layout">
      <section class="radio-source">
        <h2 dir="auto">${e(render.title)}</h2>
        ${cutPreview(base, render, 'metadata')}
        <p class="radio-meta">${render.durationSeconds.toFixed(2)} s · ${e(render.width)} × ${e(render.height)} · ${render.captions ? 'Captioned' : 'No captions'}</p>
        <h3>Weather Signal</h3>
        <p>Your clip plays at a coastal radio station. The player chooses a channel using something they noticed in the film.</p>
        <p>Give each wrong choice a useful reply. The right channel unlocks the beacon. Three pulses guide the fleet home.</p>
        ${history.length || proposals.length ? `<details class="radio-history"><summary>From this cut · ${history.length + proposals.length}</summary>
          ${proposals.map(item => `<div>
            <a href="${query(path, render.id)}&amp;team=${e(item.id)}">Draft · ${e(item.answer)}</a>
            <a href="${base}/missions/${e(item.id)}">Mission · ${e(item.state)}</a>
          </div>`).join('')}
          ${history.map(item => `<div>
            <a href="${base}/missions/${e(item.id)}">${e(item.label)}</a>
            ${item.revisionId ? `<a href="${base}/revisions/${e(item.revisionId)}/play">Play</a>` : ''}
            <a href="${query(path, render.id)}&amp;from=${e(item.id)}">Edit a copy</a>
          </div>`).join('')}</details>` : ''}
      </section>
      <div class="radio-editor">${teamPanel(context)}${controls(context)}</div>
    </div>
    </div>`, 'studio');
}
