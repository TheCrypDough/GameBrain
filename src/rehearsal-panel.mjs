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

function editorPath(base, source) {
  const path = source.kind === 'game' ? '/revisions/' + source.id + '/story' :
    '/content/storyboards/' + source.id + '/' + source.version + '/rehearse';
  return base + path;
}

export function reviewLink(base, source, id) {
  return editorPath(base, source) + '?crew=' + id + '#crew';
}

export function crewVerdictPanel(projectId, saved, { game, versions }, discussions, scope) {
  const base = projectPath(projectId);
  const [a, b, lead] = rehearsalCrew(game ? 'game' : 'film');
  const option = (key, name, v) => `<option value="${key}"${saved.verdict === key ? ' selected' : ''}>${name}${game ? '' : ' · v' + v.source.version}</option>`;
  return `<div class="verdict-crew">
    ${discussions.map(({ id, source, start }, i) =>
      `<p><a href="${reviewLink(base, source, id)}">${i ? 'Earlier review' : 'Open latest crew review'} · ${e(start)}</a></p>`).join('')}
    ${scope ? `<details><summary>Plan another trial with the crew</summary>
      <p>The Project Lead briefs the ${e(a.name)} and ${e(b.name)}. The ${e(lead.name)} compares their ideas and explains what to check.</p>
      <form data-verdict-brief method="post" target="_blank" rel="noopener" action="${base}/crew-comparisons/${saved.id}/brief">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="job" value="${versions[1].result.job}">
        <input type="hidden" name="scopeId" value="${scope.id}">
        <label>Start from<select name="start" required><option value="">Choose a starting point</option>
          ${option('baseline', 'Original', versions[0])}${option('candidate', 'Revision', versions[1])}</select></label>
        <label>What should they try next? (optional)<textarea name="message" rows="2" maxlength="400"
          placeholder="${game ? 'Make the consequence clearer without giving away the answer.' : 'Give the reaction room before the cut.'}"></textarea></label>
        <p>The crew reads your verdict, this message, the selected ${game ? 'decision' : 'shot description and timing'}, the change and both written checks. Your private observations stay here.</p>
        <button class="action">${scope.mode === 'yolo' ? 'Share verdict and ask now' : 'Draft crew review for approval'} ↗</button>
      </form></details>` : '<p>To plan another trial, use the latest results with the same production permissions and a local text model.</p>'}
  </div>`;
}

function verdictDirection(base, { point, comparisonId, planner }) {
  if (!comparisonId) return '';
  const { decision, start, question } = point.verdict;
  return `<p><a href="${base}/comparisons/${comparisonId}#comparison-verdict">${e(decision)}</a> · Starting from ${e(start.toLowerCase())}</p>
    <details><summary>What we compared</summary><p>${e(question)}</p>
      <p>${e(point.verdict.tip)}</p></details>
    ${planner.advice ? `<p data-brief><strong>${e(planner.name)}</strong> · ${e(planner.advice.direction)}</p>` : ''}`;
}

function evidenceLink(base, { production, source }) {
  if (!production) return '';
  const game = source.kind === 'game';
  const path = game ? '/workbench/browser-qa?revision=' + source.id + '&amp;report=' + production.job :
    '/content/renders/' + production.job + '/storyboard';
  return `<p class="production-source"><a href="${base + path}#kept-check" target="_blank" rel="noopener">${game ? 'Both playtests' : 'Rendered shot'}</a>
    · ${e(production.summary)}</p>`;
}

export function crewComparisonPanel(projectId, saved, { versions, game, index, field, name, review, advice, selection, tip, profileChanged, extraChanges }) {
  const base = projectPath(projectId);
  const change = rehearsalFields[field];
  const cards = versions.map(({ revision, result, story, check, value }, i) => {
    const side = i ? 'Revision' : 'Original';
    const label = game ? value : stageOptions[field][value];
    const media = game ? `<iframe title="${side} decision" sandbox="allow-scripts" data-story="${e(JSON.stringify(story))}" hidden></iframe>`
      : `<video controls playsinline preload="metadata" aria-label="${side} shot" src="${base}/content/renders/${result.job}/preview"></video>`;
    const control = game ? `data-play-decision="${index}"` : `data-replay-render data-start="${result.start}" data-end="${result.end}"`;
    const report = game ? '/workbench/browser-qa?revision=' + revision + '&amp;report=' + check.job :
      '/content/renders/' + result.job + '/storyboard';
    return `<section data-crew-version>
      <h2>${side} <span>· ${e(i ? saved.candidate_label : saved.baseline_label)}</span></h2>
      ${game ? '' : `<p class="crew-difference"><strong>${change}</strong> · ${e(label)}</p>`}
      ${media}
      <div class="row"><button type="button" class="quiet" hidden ${control}>Replay ${side.toLowerCase()}</button><span role="status"></span></div>
      ${game ? `<details><summary>Inspect saved ${field === 'scene' ? 'clue' : 'consequence'}</summary><p class="crew-difference">${e(label)}</p></details>` : ''}
      <p class="crew-proof">${e((check ?? result).summary)} <a href="${base + report}#kept-check" target="_blank" rel="noopener">${game ? 'Both reports' : 'Render details'} ↗</a></p>
    </section>`;
  });
  const lead = review.steps[2];
  return `<div class="crew-comparison">
    <div class="row"><a href="${base}?crewNote=${review.id}#rehearsal-thread">← Project conversation</a>
      <a href="#comparison-verdict">${saved.verdict ? 'View verdict' : 'Your verdict'} ↓</a></div>
    <h1>${review.point.label} · ${e(name)}</h1>
    <p class="crew-check">${e(saved.criterion)}</p>
    <p class="crew-tip">${e(tip)}</p>
    <details><summary>Your brief and the crew’s recommendation</summary>
      <p><strong>You</strong> · ${e(review.point.observation)}</p>
      <p>You kept trial ${selection} · ${e(advice.reason)}</p>
      <p><strong>${e(lead.name)}</strong> · Try ${lead.advice.pick} first. ${e(lead.advice.check)}</p>
      <a href="${reviewLink(base, review.source, review.id)}">Open both proposals</a></details>
    ${profileChanged ? '<p class="review">These playtests used different device profiles. Repeat both on the same profile to compare controls.</p>' : ''}
    ${extraChanges ? '<p class="review">Other details changed too. Replay both versions before attributing the difference to this edit.</p>' : ''}
    <div class="crew-view">
      <div class="crew-switch" role="group" aria-label="Compare versions" hidden>
        <button type="button" class="quiet" aria-pressed="true">Original</button>
        <button type="button" class="quiet" aria-pressed="false">Revision</button>
      </div>
      <div class="crew-pair">${cards.join('')}</div>
    </div>
    <script type="module" src="/crew-comparison.js"></script>
  </div>`;
}

export function productionTrialPanel(projectId, info, scope, configured) {
  if (!info) return '';
  const { source, kept, result, active } = info;
  const { review, name, advice } = kept;
  const { point } = review;
  const game = source.kind === 'game';
  const base = projectPath(projectId);
  const editor = editorPath(base, source);
  if (!game && !result) return `<p class="review">This preview uses different settings from the saved storyboard.
    <a href="${editor}#crew">Review the saved timing</a> before asking the crew about that version.</p>`;
  const lead = review.steps[2];
  const compare = result && review.production ? `<form method="post" data-compare-crew action="${base}/crew-comparisons">
    <input type="hidden" name="reviewId" value="${review.id}">
    <input type="hidden" name="job" value="${result.job}">
    <input type="hidden" name="revisionId" value="${game ? source.id : ''}">
    <button class="action">Compare with original</button>
    <p>${game ? 'Play this decision in both tested revisions.' : 'Save both MP4s as private screening revisions and replay this shot in each.'} Reopening keeps your verdict.</p>
  </form>` : '';
  const replay = game ? `<a href="${editor}#crew" target="_blank" rel="noopener">Replay the decision</a>` :
    `<button type="button" class="quiet" data-replay-render data-start="${result.start}" data-end="${result.end}" hidden>Replay shot ${point.index + 1}</button>
    <span role="status"></span>`;
  const form = active && configured ? `<form method="post" data-production-reply action="${editor}?crewReview=1">
    <input type="hidden" name="requestId" value="${randomUUID()}">
    <input type="hidden" name="scopeId" value="${scope.id}">
    <input type="hidden" name="answerTrial" value="${review.id}">
    <input type="hidden" name="index" value="${point.index}">
    <input type="hidden" name="productionId" value="${result.job}">
    <label>What did you notice?<textarea name="observation" rows="2" maxlength="400" required
      placeholder="${game ? 'I saw the signal but still guessed what to do.' : 'I heard the train before I could read the sign.'}"></textarea></label>
    <p>The crew reads the saved ${game ? 'decision' : 'shot settings and notes'}, question, result and your answer.
      You judge ${game ? 'how it plays' : 'picture and sound'}.</p>
    <button class="action">${scope.mode === 'yolo' ? 'Ask the crew now' : 'Draft crew review'}</button></form>` : '';
  return `<section id="kept-check" class="production-trial">
    <h3>${point.label} · ${e(name)}</h3>
    <p>${rehearsalFields[advice.field]} · ${e(advice.label)}</p>
    ${result ? `<p data-result>${e(result.summary)}</p>` : '<p>Run both endings together to check this saved change.</p>'}
    <p><strong>${e(lead.name)}</strong> · ${e(lead.advice.check)}</p>
    <div class="row">${replay}
      ${result?.reports ? result.reports.map((id, i) => `<a href="#report-${id}">${i ? 'Victory' : 'Recovery'} report</a>`).join('') : ''}
    </div>
    ${compare}
    ${form && compare ? '<details><summary>Ask for another change</summary>' + form + '</details>' : form || (!result ? '' : !active ?
      `<p>For a new crew review, use the current version with Plan and ${game ? 'Test' : 'Render'} enabled together. Run the ${game ? 'checks' : 'render'} under those permissions.</p>` :
      '<p>Configure a local text model for crew review.</p>')}
  </section>`;
}

function trialLabel(review, selection) {
  return review.previousId ? (selection === 'A' ? 'Earlier' : 'Revised') : 'Trial ' + selection;
}

function keptPanel(base, { kept, configured, current, scope }) {
  const { review, selection, name, advice } = kept;
  const { id, steps, point } = review;
  const lead = steps[2];
  const game = point.kind === 'game';
  const change = game ? e(advice.label) : e(stageOptions[advice.field][point[advice.field]]) + ' → ' + e(advice.label);
  return `<div data-kept>
    <p><strong>${e(name)}</strong> · ${trialLabel(review, selection)} · ${rehearsalFields[advice.field]}<br>${change}</p>
    <p><strong>${e(lead.name)}</strong> · <span data-saved-check>${e(lead.advice.check)}</span></p>
    <div class="row"><button type="button" class="quiet" data-replay-kept="${point.index}">Replay saved ${point.label.toLowerCase()}</button>
    <a href="${base}?crewNote=${id}#rehearsal-thread" target="_blank" rel="noopener">Project conversation</a></div>
    ${current && !review.stale && configured && canConsultSpecialists(scope) ? `<details><summary>Answer the lead</summary>
      <form method="post" action="?crewReview=1" data-reply>
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${scope.id}">
        <input type="hidden" name="index" value="${point.index}">
        <input type="hidden" name="answerTrial" value="${id}">
        <label>What happened this time?<textarea required rows="2" name="observation" maxlength="400"></textarea></label>
        <p>The crew will compare two new changes using your reply, the saved ${game ? 'decision' : 'shot'} and this question. Your draft stays here.</p>
        <button class="action">${scope.mode === 'yolo' ? 'Ask the crew now' : 'Draft crew review'}</button>
      </form></details>` : ''}
    <a href="${reviewLink(base, review.source, id)}" target="_blank" rel="noopener">Original comparison</a>
    ${game ? ` · <a href="${base}/workbench/browser-qa?revision=${kept.target.id}#story-checks">Test both endings</a>` : ''}
  </div>`;
}

function replayQuestion(point) {
  return point.kept ? `<p><strong>${e(point.kept.lead)}</strong> · ${e(point.kept.check)}</p>` : '';
}

export function rehearsalThread(projectId, review, open) {
  if (!review) return '';
  const base = projectPath(projectId);
  const { id, source, point, title, steps, complete, saves } = review;
  const [planner, , lead] = steps;
  const proposals = rehearsalProposals(review);
  return `<details class="project-team" id="rehearsal-thread"${open ? ' open' : ''}>
    <summary>Rehearsal · ${e(title)} · ${e(point.label)}</summary>
    ${verdictDirection(base, review)}${evidenceLink(base, review)}
    ${replayQuestion(point)}${point.observation ? `<p><strong>You</strong> · ${e(point.observation)}</p>${requestedDetail(point)}` : ''}
    ${point.earlier && planner.advice ? `<p><strong>${e(planner.name)} → ${e(steps[1].name)}</strong> · ${e(planner.advice.direction)}</p>` : ''}
    ${proposals.map(({ name, advice }, index) => advice ? `<p><strong>${e(name)}</strong> · ${trialLabel(review, 'AB'[index])} · ${rehearsalFields[advice.field]}<br>${e(advice.label)}<br>${e(advice.reason)}</p>` : '').join('')}
    ${lead.advice ? `<p><strong>${e(lead.name)}</strong> · ${e(lead.advice.check)}</p>` : ''}
    <a href="${reviewLink(base, source, id)}">${complete ? 'Compare both trials' : 'Open revision request'}</a>
    ${saves.map(save => {
      const url = save.revision_id ? '/revisions/' + save.revision_id + '/story' :
        '/content/storyboards/' + save.storyboard_id + '/' + save.version + '/rehearse';
      return `<p>${trialLabel(review, save.selection)} kept in <a href="${base + url}#crew">${save.revision_id ? e(save.label) : 'Storyboard v' + save.version}</a>
        ${save.comparisons.map(pair => `<br><a href="${base}/comparisons/${pair.id}">${pair.verdict ? 'View verdict' : 'Compare with original'}</a>
          ${pair.profile ? '· ' + (pair.profile === 'phone' ? 'Phone emulation' : 'Desktop') : ''}`).join('')}</p>`;
    }).join('')}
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
  const kept = options.kept;
  if (!moments.length || (!options.current && !review && !kept)) return '';
  const point = review?.point;
  const ask = () => requestForm(base, moments, options, point);
  const panel = (content, live = false) => `<details id="crew" data-kind="${moments[0].kind}"${review ? ` open data-mission="${review.id}"` : kept ? ' open' : ''}${live ? ' data-live' : ''}>
    <summary>${review ? point.label + ' · Crew review' : kept ? kept.review.point.label + ' · What you kept' : 'Compare two changes with the crew'}</summary>
    ${kept && review ? `<details><summary>${kept.review.point.label} · What you kept</summary>${keptPanel(base, live ? { ...options, current: false } : options)}</details>` : ''}
    <div data-response>${content}</div><p role="status"></p></details>`;
  if (!review) return panel(kept ? keptPanel(base, options) + (options.current ?
    `<details><summary>Compare two changes with the crew</summary>${ask()}</details>` : '') : ask());
  const { steps, id, state, complete, stale, reviewKey } = review;
  const participants = review.planner ? [review.planner, ...steps] : steps;
  const fromEarlier = !options.current && review.comparisonId && !review.superseded && !stale;
  const canTry = options.current || fromEarlier;
  const next = participants.find(step => step.state !== 'completed');
  const stopped = next?.state && !['queued', 'running', 'sending', 'starting'].includes(next.state);
  const live = canTry && state === 'ready' && options.dispatch && !stale && !stopped && !complete;
  const control = (intent, label) => `<form method="post" action="?crewReview=1"><input type="hidden" name="id" value="${id}">
    <input type="hidden" name="intent" value="${intent}">
    ${reviewKey ? `<input type="hidden" name="reviewed" value="${reviewKey}">` : ''}
    <button class="quiet">${label}</button></form>`;
  const ready = complete && participants.every(step => step.advice);
  const lead = steps[2];
  const observation = point.observation ? `${replayQuestion(point)}<p>You · ${e(point.observation)}</p>${requestedDetail(point)}` : '';
  const revising = Boolean(review.previousId);
  const choices = rehearsalProposals(review);
  const labels = revising ? ['Earlier', 'Revised'] : ['A', 'B'];
  const undo = '<button type="button" class="quiet" data-undo hidden>Undo trial</button>';
  const actions = ready && canTry ? `<div class="row"${stale ? ' data-archive' : ''}>${choices.map(({ advice }, i) =>
    `<button type="button" class="${lead.advice.pick === 'AB'[i] ? 'action' : 'quiet'}" data-option="${'AB'[i]}"
       data-control="${advice.field}${point.index}" data-value="${e(advice.value)}" data-index="${point.index}">Try ${revising ? labels[i].toLowerCase() : labels[i]}</button>`).join('')}
    ${undo}</div>${fromEarlier ? `<p>Save only this trial on v${review.source.version}. Version ${review.expectedHead} stays in history.</p>
      <button form="stage-settings" name="intent" value="from-trial" disabled class="action">Save trial as v${review.expectedHead + 1}</button>` : ''}` : '';
  const recommended = ready && (revising ? (lead.advice.pick === 'A' ? 'the earlier trial' : 'the revision') : lead.advice.pick);
  const direction = revising && steps[0].advice ? `<p><strong>Project Lead → ${e(steps[1].name)}</strong> · ${e(steps[0].advice.direction)}</p>` : '';
  const proposals = ready ? `<p><strong>${e(lead.name)}</strong> · Try ${recommended} first. <span data-check>${e(lead.advice.check)}</span></p>
    ${choices.map(({ name, advice }, i) => `<p data-summary="${'AB'[i]}"><strong>${labels[i]} · ${e(name)}</strong> · ${rehearsalFields[advice.field]}<br><span>${point.kind === 'film' ? e(stageOptions[advice.field][point[advice.field]]) + ' → ' : ''}${e(advice.label)}</span></p>`).join('')}
    ${actions}<details><summary>Why these changes?</summary>${observation}${direction}
    ${choices.map(({ name, advice }, i) => `<p>${labels[i]} · ${e(name)} · ${e(advice.reason)}</p>`).join('')}</details>
    ${revisionForm(options, review, choices)}` :
    `${observation}${revising ? `<p>Earlier trial · ${e(point.earlier.advice.label)}</p>${direction}${undo}` : ''}<ol>${participants.map(step => `<li>${e(step.name)}${step.advice ? ' · replied' : ''}</li>`).join('')}</ol>
    ${!canTry || stale ? '<p>The version or permissions changed. Ask again from the current rehearsal.</p>' :
      reviewKey ? `<p>Plan only · Compare two changes to the saved ${point.label.toLowerCase()}. You decide what to save.</p>${control('approve', 'Approve crew review')}` :
      live ? `<p>Waiting for the ${e(next.name)}…</p>${control('pause', 'Pause review')}` :
      state === 'paused' ? control('resume', 'Resume review') :
      `<p>${options.dispatch ? 'Open the mission to check this handoff.' : 'Studio dispatch is on hold.'}</p>`}`;
  const links = revising || point.kept || point.verdict ? `<p><a href="${base}?crewNote=${id}#rehearsal-thread" target="_blank" rel="noopener">Project conversation</a>
    ${revising ? `· <a href="${reviewLink(base, review.source, review.previousId)}" target="_blank" rel="noopener">Previous review</a>` : ''}</p>` : '';
  return panel(`${verdictDirection(base, review)}${evidenceLink(base, review)}${proposals}${links}<a href="${base}/missions/${id}" target="_blank" rel="noopener">Open mission in a new tab</a>
    ${!live && options.current && (ready || stale || stopped || reviewKey) ? `<details><summary>Ask about another moment</summary>${ask()}</details>` : ''}`, live);
}
