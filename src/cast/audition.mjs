import { randomUUID } from 'node:crypto';
import { canConsultSpecialists } from '../specialist-roster.mjs';
import { e, layout, projectPath } from '../studio-pages.mjs';
import { castCrew } from './crew.mjs';
import { acting } from './model.mjs';
import { looks } from './look.mjs';

export function castingRoom({ projectId, scope, runner, recent, source, earlier, designs, selected }) {
  const base = projectPath(projectId);
  const path = base + '/casting';
  const request = earlier?.request;
  const canPlan = runner.localTextConfigured && canConsultSpecialists(scope);
  return layout('Casting room', `<div class="cast-room">
    <a class="back" href="${base}/characters">← Live characters</a>
    <div class="cast-header"><div>
      <div class="cast-byline">Performance · ${castCrew.length} local specialists</div>
      <h1>${source ? 'Direct ' + e(source.name) : 'Cast a character'}</h1></div></div>
    <div class="cast-work">
      <section aria-label="Casting call">
        <p class="cast-intro">Put someone in a bind. The team writes two ways to answer and directs both reactions.</p>
        <form class="cast-call" method="post" action="${path}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="scopeId" value="${e(scope?.id)}">
          <label>What’s happening in the scene?
            <textarea name="brief" required rows="4" maxlength="620" dir="auto"
              placeholder="The ferry mechanic can hear a fault everyone else missed. The last boat has to leave in one minute.">${e(request?.brief)}</textarea>
          </label>
          ${source ? `<input type="hidden" name="cardId" value="${e(source.id)}">
            <input type="hidden" name="cardVersion" value="${source.version}">
            <p><strong>${e(source.name)} · v${source.version}</strong></p><blockquote>${e(source.greeting)}</blockquote>
            ${designs.length ? `<label>Keep the face and hair from
              <select name="referenceId">
                ${designs.map(row => `<option value="${e(row.id)}"${row.id === selected ? ' selected' : ''}>${e(row.settings.name)}</option>`).join('')}
                <option value=""${selected === '' ? ' selected' : ''}>Start fresh</option>
              </select>
            </label>` : ''}
            <p><a href="${path}">Try a new character instead</a></p>` : `
            <label>Name to keep (optional)<input name="name" maxlength="54" dir="auto" value="${e(request?.name)}"></label>
            <label>Exact opening line to keep (optional)<input name="greeting" maxlength="160" dir="auto" value="${e(request?.greeting)}"></label>`}
          <p class="muted">The local agents use the scene, supplied name and opening line, earlier replies and any guides you assigned them. They don’t receive the card’s private notes or recordings.</p>
          ${canPlan ? `<button class="action">${scope.mode === 'yolo' ? 'Start casting' : 'Review casting mission'}</button>` :
            `<p class="cast-notice">Set up a local text model and allow Plan for Local specialist conversations.</p>
            <a class="quiet" href="${base}/missions?agents=1#scope">Review project permissions</a>`}
          <p class="muted">You decide whether to keep a design. No character, recording or release changes during planning.</p>
        </form>
      </section>
      <section class="cast-roster"><h2>Who takes the next turn?</h2>
        <ol>${castCrew.map(seat => `<li><a href="${base}/team/${e(seat.member.id)}"><strong>${e(seat.role)}</strong></a> · ${e(seat.job)}</li>`).join('')}</ol>
      </section>
    </div>
    ${recent.length ? `<section class="cast-history"><h2>Previous calls</h2>${recent.map(row => `
      <a href="${base}/missions/${e(row.id)}"><strong>${e(row.title)}</strong><span>${e(row.brief.slice(0, 112))} · ${e(row.state)}</span></a>`).join('')}
    </section>` : ''}
  </div>`, 'studio');
}

export function castReview(base, cast) {
  const { id, request, suggestion, handoffs } = cast;
  return `<section class="cast-proposal">
    <p class="cast-byline">Creative Director · Rehearsal</p>
    <h2 dir="auto">${e(suggestion.design)}</h2>
    <p>${e(suggestion.test)}</p>
    ${suggestion.reason ? `<p dir="auto">${e(suggestion.reason)}</p>` : ''}
    <p class="muted">Casting Director · ${e(suggestion.note)}</p>
    <details><summary>What each specialist proposed (${castCrew.length})</summary>
      <blockquote>${e(request.brief)}</blockquote><ol>${castCrew.map(seat => `
        <li><strong>${e(seat.role)}</strong><p>${e(seat.report(handoffs[seat.id], handoffs))}</p></li>`).join('')}</ol>
    </details>
    <div class="row"><a href="${base}/missions/${e(id)}">Open the mission</a>
      <a href="${base}/casting?again=${e(id)}">Try a different brief</a>
      <a href="${base}/casting">New casting call</a></div>
  </section>`;
}

export function castCard(cast, card) {
  const { id, request, suggestion } = cast;
  if (request.cardId) return `<p class="cast-notice">Using ${e(card.name)} · v${card.version}. Saving a design keeps your original card and greeting.</p>`;
  const code = card.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/u, '').slice(0, 22).replace(/-$/u, '') || 'actor';
  return `<details class="cast-card" open><summary>Character card</summary>
    <div class="cast-fields"><label>Name<input name="name" required maxlength="80" value="${e(card.name)}" dir="auto"></label>
      <label>Character ID<input name="cardId" required maxlength="32" pattern="[a-z](?:[a-z0-9]|-){0,31}" value="${e(code)}-${e(id.slice(0,6))}"></label></div>
    <label>Persona and voice<textarea name="persona" maxlength="960" rows="2" required dir="auto">${e(suggestion.persona)}</textarea></label>
    <label>Known facts<textarea name="canon" maxlength="1500" rows="2" required dir="auto">${e(suggestion.canon)}</textarea></label>
    <label>Fallback line<input name="fallback" maxlength="420" required value="${e(suggestion.fallback)}" dir="auto"></label>
    <p class="muted">Your first line below becomes this new card’s greeting. You can change the drafts before you save.</p>
  </details>`;
}

export function dialogueFields(scene, locked, writing = false) {
  if (!scene) return '';
  const select = (key, label, items) => `<label>${label}<select name="${key}">${Object.entries(items).map(([id, [title]]) =>
    `<option value="${id}"${id === scene[key] ? ' selected' : ''}>${e(title)}</option>`).join('')}</select></label>`;
  const pair = key => `<fieldset>
    <legend>Choice ${key}</legend><label>Player line ${key}<input name="choice${key}" value="${e(scene['choice' + key])}" maxlength="64" required dir="auto"></label>
    <label>Reply ${key}<input name="reply${key}" value="${e(scene['reply' + key])}" maxlength="160" required dir="auto"></label>
    <div class="cast-fields">${select('pose' + key, 'Movement ' + key, acting)}
      ${select('expression' + key, 'Expression ' + key, looks.expression)}</div>
  </fieldset>`;
  return `<details data-scene-choices${writing ? ' open' : ''}><summary>${writing ? 'Write the conversation' : 'Edit the conversation'}</summary>
    ${writing ? `<p class="muted">Keep the card’s greeting. Give the player two choices that change how the character responds.
      Try each reply in the preview before saving.</p>` : ''}
    <label>Greeting<input name="greeting" value="${e(scene.greeting)}" required dir="auto" maxlength="420"${locked ? ' readonly' : ''}></label>
    ${pair('A')}${pair('B')}
    <p class="muted">The replies play as text with the chosen movement. Voice timing applies to the opening take only.</p></details>`;
}

export function dialoguePanel(scene) {
  if (!scene) return '';
  return `<section aria-label="Play the conversation" class="cast-lines" data-scene>
    <p class="cast-byline" data-speaker>Opening line</p>
    <p role="status" aria-live="polite" data-line dir="auto">${e(scene.greeting)}</p>
    <div class="cast-responses">${['A', 'B'].map(key =>
      `<button class="quiet" type="button" data-answer="${key}" dir="auto">${e(scene['choice' + key] || 'Choice ' + key)}</button>`).join('')}</div>
    <button type="button" class="quiet" hidden data-replay>Back to the greeting</button>
  </section>`;
}
