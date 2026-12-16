import { randomUUID } from 'node:crypto';
import { stageOptions } from './animatic.mjs';
import { filmAlternatives, rehearsalCrew, rehearsalFields, rehearsalProposals } from './rehearsal-review.mjs';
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

function requestedDetail(point) {
  if (point.words) return `<p>Keep these words · <strong>${e(point.words)}</strong></p>`;
  if (point.setting) return `<p>Use this setting · <strong>${e(point.setting)}</strong></p>`;
  return '';
}

function reviewLink(base, source, id) {
  const path = source.kind === 'game' ? '/revisions/' + source.id + '/story' :
    '/content/storyboards/' + source.id + '/' + source.version + '/rehearse';
  return base + path + '?crew=' + id + '#crew';
}

export function rehearsalThread(projectId, review, open) {
  if (!review) return '';
  const base = projectPath(projectId);
  const { id, source, point, title, steps, complete } = review;
  const [planner, author, lead] = steps;
  return `<details class="project-team" id="rehearsal-thread"${open ? ' open' : ''}>
    <summary>Rehearsal · ${e(title)} · ${e(point.label)}</summary>
    <p><strong>You</strong> · ${e(point.observation)}</p>${requestedDetail(point)}
    <p class="muted">Earlier ${rehearsalFields[point.earlier.advice.field]} · ${e(point.earlier.advice.label)}</p>
    ${planner.advice ? `<p><strong>${e(planner.name)} → ${e(author.name)}</strong> · ${e(planner.advice.direction)}</p>` : ''}
    ${author.advice ? `<p><strong>${e(author.name)}</strong> · ${e(author.advice.label)}<br>${e(author.advice.reason)}</p>` : ''}
    ${lead.advice ? `<p><strong>${e(lead.name)}</strong> · ${e(lead.advice.check)}</p>` : ''}
    <a href="${reviewLink(base, source, id)}">${complete ? 'Compare both trials' : 'Open revision request'}</a>
  </details>`;
}

function revisionForm(options, review, proposals) {
  const { scope } = options;
  if (review.stale || !options.current || !options.configured || !canConsultSpecialists(scope)) return '';
  return `<details data-revise><summary>Tell the crew what happened</summary>
    <form method="post" action="?crewReview=1" data-follow>
      <input type="hidden" name="previousId" value="${review.id}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${scope.id}">
      <input type="hidden" name="index" value="${review.point.index}">
      <label>Which trial should we revise?<select name="option" required>
        <option value="">Choose a trial</option>
        ${proposals.map(({ name, advice }, i) => `<option value="${'AB'[i]}">${review.previousId ? ['Earlier', 'Revised'][i] : 'AB'[i]} · ${e(name)} · ${e(advice.label.slice(0, 46))}</option>`).join('')}
      </select></label>
      <label>What should stay or change?<textarea name="observation" required rows="2" maxlength="400"
        placeholder="${review.point.kind === 'game' ? 'I understood the mistake, but the answer was too obvious.' : 'Keep the rumble. Let it start before the doors move.'}"></textarea></label>
      ${review.point.kind === 'game' ? `<label>Words to keep exactly (optional)
        <input name="keep" maxlength="70" placeholder="a raised lantern"></label>` :
        `<label>Exact setting (optional)<select name="keep">
          <option value="">Let the specialist choose</option>
          ${proposals.map(({ advice }, i) => `<optgroup label="${rehearsalFields[advice.field]}" data-for="${'AB'[i]}">
            ${filmAlternatives(review.point, advice).map(label => `<option>${e(label)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>`}
      <p>The Project Lead will brief the original specialist. Your note and their replies go to the private project conversation. Your draft stays here.</p>
      <button class="action">${scope.mode === 'yolo' ? 'Ask for a revision now' : 'Draft a revision request'}</button>
    </form></details>`;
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
  const observation = point.observation ? `<p>You · ${e(point.observation)}</p>${requestedDetail(point)}` : '';
  const revising = Boolean(review.previousId);
  const choices = rehearsalProposals(review);
  const labels = revising ? ['Earlier', 'Revised'] : ['A', 'B'];
  const undo = '<button type="button" class="quiet" data-undo hidden>Undo trial</button>';
  const actions = ready && options.current ? `<div class="row">${choices.map(({ advice }, i) =>
    `<button type="button" class="${lead.advice.pick === 'AB'[i] ? 'action' : 'quiet'}" data-option="${'AB'[i]}"
       data-control="${advice.field}${point.index}" data-value="${e(advice.value)}" data-index="${point.index}">Try ${revising ? labels[i].toLowerCase() : labels[i]}</button>`).join('')}
    ${undo}</div>` : '';
  const recommended = ready && (revising ? (lead.advice.pick === 'A' ? 'the earlier trial' : 'the revision') : lead.advice.pick);
  const direction = revising && steps[0].advice ? `<p><strong>Project Lead → ${e(steps[1].name)}</strong> · ${e(steps[0].advice.direction)}</p>` : '';
  const proposals = ready ? `<p><strong>${e(lead.name)}</strong> · Try ${recommended} first. <span data-check>${e(lead.advice.check)}</span></p>
    ${choices.map(({ name, advice }, i) => `<p data-summary="${'AB'[i]}"><strong>${labels[i]} · ${e(name)}</strong> · ${rehearsalFields[advice.field]}<br><span>${point.kind === 'film' ? e(stageOptions[advice.field][point[advice.field]]) + ' → ' : ''}${e(advice.label)}</span></p>`).join('')}
    ${actions}<details><summary>Why these changes?</summary>${observation}${direction}
    ${choices.map(({ name, advice }, i) => `<p>${labels[i]} · ${e(name)} · ${e(advice.reason)}</p>`).join('')}</details>
    ${revisionForm(options, review, choices)}` :
    `${observation}${revising ? `<p>Earlier trial · ${e(point.earlier.advice.label)}</p>${direction}${undo}` : ''}<ol>${steps.map(step => `<li>${e(step.name)}${step.advice ? ' · replied' : ''}</li>`).join('')}</ol>
    ${!options.current || stale ? '<p>The version or permissions changed. Ask again from the current rehearsal.</p>' :
      reviewKey ? `<p>Plan only · Compare two changes to the saved ${point.label.toLowerCase()}. You decide what to save.</p>${control('approve', 'Approve crew review')}` :
      live ? `<p>Waiting for the ${e(next.name)}…</p>${control('pause', 'Pause review')}` :
      state === 'paused' ? control('resume', 'Resume review') :
      `<p>${options.dispatch ? 'Open the mission to check this handoff.' : 'Studio dispatch is on hold.'}</p>`}`;
  const links = revising ? `<p><a href="${base}?crewNote=${id}#rehearsal-thread" target="_blank" rel="noopener">Project conversation</a>
    · <a href="${reviewLink(base, review.source, review.previousId)}" target="_blank" rel="noopener">Previous review</a></p>` : '';
  return panel(`${proposals}${links}<a href="${base}/missions/${id}" target="_blank" rel="noopener">Open mission in a new tab</a>
    ${!live && options.current && (ready || stale || stopped || reviewKey) ? `<details><summary>Ask about another moment</summary>${ask()}</details>` : ''}`, live);
}
