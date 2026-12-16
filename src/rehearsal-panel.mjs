import { randomUUID } from 'node:crypto';
import { stageOptions } from './animatic.mjs';
import { rehearsalCrew, rehearsalFields } from './rehearsal-review.mjs';
import { canConsultSpecialists } from './specialist-roster.mjs';
import { e, projectPath } from './studio-pages.mjs';

function requestForm(base, moments, { scope, configured, initial }, point) {
  const roles = rehearsalCrew(moments[0].kind);
  const game = moments[0].kind === 'game';
  const names = roles.map(role => e(role.name));
  const introduction = `<p>The ${names[0]} and ${names[1]} suggest ${game ? 'a clue and a consequence' : 'a length and a sound change'}.
    The ${names[2]} picks a first test. They read the saved ${game ? 'decision' : 'shot description, notes and timing'} and your observation.
    They can’t ${game ? 'play the game' : 'watch or hear the shot'}.</p>`;
  if (!configured || !(scope ? canConsultSpecialists(scope) : initial)) {
    return introduction + `<p>${configured ? '' : 'Configure a local text model. '}<a href="${base}/missions?agents=1#scope">Check local specialist planning permissions</a></p>`;
  }
  const preferred = point ?? moments.find(item => !['Silent', 'silence'].includes(item.sound)) ?? moments[0];
  return `<form method="post" action="?crewReview=1" data-ask>
    <input type="hidden" name="requestId" value="${randomUUID()}">
    <input type="hidden" name="scopeId" value="${e(scope?.id ?? '')}">
    <label>Where should we look?<select name="index">${moments.map(moment => {
      const title = game ? moment.scene : moment.title;
      return `<option value="${moment.index}"${preferred.index === moment.index ? ' selected' : ''}>${moment.label} · ${e(title.slice(0, 38))}${title.length > 38 ? '…' : ''}</option>`;
    }).join('')}</select></label>
    <label>What did you notice? (optional)<textarea name="observation" rows="2" maxlength="400"
      placeholder="${game ? 'I guessed the right move before I read the clue.' : 'I hear the train before I understand where we are.'}"></textarea></label>
    ${introduction}
    ${scope ? '' : `<label>Project planning<select name="mode"><option value="mission">Approve each mission</option>
      <option value="yolo">Scoped YOLO · run planning automatically</option></select></label>
      <p>Allow the Main Studio Agent and local specialists to plan in this project. Only you can save an edit.</p>`}
    <button class="action" data-draft-review>${scope?.mode === 'yolo' ? 'Ask the crew now' : 'Draft crew review'}</button></form>`;
}

export function rehearsalPanel(projectId, moments, review, options) {
  const base = projectPath(projectId);
  if (!moments.length || (!options.current && !review)) return '';
  const point = review?.point;
  const ask = () => requestForm(base, moments, options, point);
  const panel = (content, live = false) => `<details id="crew" data-kind="${moments[0].kind}"${review ? ` open data-mission="${review.id}"` : ''}${live ? ' data-live' : ''}>
    <summary>${review ? point.label + ' · Crew review' : 'Compare two changes with the crew'}</summary>
    <div data-response>${content}</div><p role="status"></p></details>`;
  if (!review) return panel(ask());
  const { steps, id, state, complete, stale, reviewKey } = review;
  const next = steps.find(step => step.state !== 'completed');
  const stopped = next?.state && !['queued', 'running', 'sending', 'starting'].includes(next.state);
  const live = options.current && state === 'ready' && options.dispatch && !stale && !stopped && !complete;
  const control = (intent, label) => `<form method="post" action="?crewReview=1"><input type="hidden" name="id" value="${id}">
    <input type="hidden" name="intent" value="${intent}">
    ${reviewKey ? `<input type="hidden" name="reviewed" value="${reviewKey}">` : ''}
    <button class="quiet">${label}</button></form>`;
  const ready = complete && steps.every(step => step.advice);
  const lead = steps[2];
  const observation = point.observation ? `<p>You · ${e(point.observation)}</p>` : '';
  const actions = ready && options.current ? `<div class="row">${steps.slice(0, 2).map(({ advice }, i) =>
    `<button type="button" class="${lead.advice.pick === 'AB'[i] ? 'action' : 'quiet'}" data-option="${'AB'[i]}"
       data-control="${advice.field}${point.index}" data-value="${e(advice.value)}" data-index="${point.index}">Try ${'AB'[i]}</button>`).join('')}
    <button type="button" class="quiet" data-undo hidden>Undo trial</button></div>` : '';
  const proposals = ready ? `<p><strong>${e(lead.name)}</strong> · Try ${lead.advice.pick} first. <span data-check>${e(lead.advice.check)}</span></p>
    ${steps.slice(0, 2).map(({ name, advice }, i) => `<p data-summary="${'AB'[i]}"><strong>${'AB'[i]} · ${e(name)}</strong> · ${rehearsalFields[advice.field]}<br><span>${point.kind === 'film' ? e(stageOptions[advice.field][point[advice.field]]) + ' → ' : ''}${e(advice.label)}</span></p>`).join('')}
    ${actions}<details><summary>Why these changes?</summary>${observation}
    ${steps.slice(0, 2).map(({ name, advice }) => `<p>${e(name)} · ${e(advice.reason)}</p>`).join('')}</details>` :
    `${observation}<ol>${steps.map(step => `<li>${e(step.name)}${step.advice ? ' · replied' : ''}</li>`).join('')}</ol>
    ${!options.current || stale ? '<p>The version or permissions changed. Ask again from the current rehearsal.</p>' :
      reviewKey ? `<p>Plan only · Compare two changes to the saved ${point.label.toLowerCase()}. You decide what to save.</p>${control('approve', 'Approve crew review')}` :
      live ? `<p>Waiting for the ${e(next.name)}…</p>${control('pause', 'Pause review')}` :
      state === 'paused' ? control('resume', 'Resume review') :
      `<p>${options.dispatch ? 'Open the mission to check this handoff.' : 'Studio dispatch is on hold.'}</p>`}`;
  return panel(`${proposals}<a href="${base}/missions/${id}" target="_blank" rel="noopener">Open mission in a new tab</a>
    ${!live && options.current && (ready || stale || stopped || reviewKey) ? `<details><summary>Ask about another moment</summary>${ask()}</details>` : ''}`, live);
}
