import { randomUUID } from 'node:crypto';
import { soundSpecialist } from './earshot-runner.mjs';
import { earPreferences, hearingModes, listeningPositions, versionName } from './effect-review.mjs';
import { canConsultSpecialists, findSpecialist } from './specialist-roster.mjs';
import { e, layout, projectPath, formatPostTime } from './studio-pages.mjs';

export function effectSource(base, ref) {
  if (!ref) return '';
  return ref.decision
    ? `<p><strong>${e(ref.text.title)}</strong> · Accepted</p>
       <p class="prose">${e(ref.text.direction)}</p><p class="muted prose">${e(ref.text.rationale)}</p>
       <a href="${base}/decisions">Project decisions</a>`
    : `<p class="prose">${e(ref.text.brief)}</p>
       <a href="${base}/missions/${e(ref.missionId)}#task-${e(ref.crewSource)}">Project Lead suggestion${ref.text.revision ? ' · '+e(ref.text.revision) : ''}</a>`;
}

const request = scope => `<input type="hidden" name="scopeId" value="${e(scope.id)}">
  <input type="hidden" name="requestId" value="${randomUUID()}">`;

const sceneLink = (base, review) =>
  base + '/content/sounds/design/' + e(review.planId) + '/scene?takes=' + e(review.takes);

export function exerciseHistory(base, mission) {
  const review=mission.effectReview;
  const {mode,frame,cue,side,placement,fit,audio}=review.mark;
  const link=sceneLink(base,review);
  return `<section class="review">
    <h3>Your marked moment</h3>
    <p>${e(hearingModes[mode])} · frame ${frame} · ${cue===null?'No turn':'Turn at frame '+cue} · ${e(fit)} hood</p>
    <p>Sound ${side} · ${e(listeningPositions[placement])} · audio ${e(audio)} · preference ${e(earPreferences[review.favorite])}</p>
    <p>The team works from your note, the marked timing and the two sound measurements. They have no audio or picture.</p>
    ${mission.complete ? `<a class="action" href="${link}&amp;review=${e(mission.id)}#team-check">Try the lead’s test</a>` :
      `<a href="${link}">Open the original pair in the scene</a>`}
  </section>`;
}

function recommended(base, suggestion) {
  const {id,results,review}=suggestion;
  const {by,exercise}=results[2];
  const member=e(findSpecialist(by).name);
  const trial = (v,i)=>`<button type="button" data-sound-check="${e(JSON.stringify({...v, fit:review.mark.fit}))}">
    Try ${i+1} · ${e(versionName(v))}</button>`;
  return `<div id="team-check" class="lesson" role="region" aria-label="Team listening test">
    <div><p class="label">Audio &amp; Performance Lead · ${member}’s test</p>
    <h2>${e(exercise.question)}</h2><p>${e(exercise.why)}</p>
    <p>Directed replays use the ${e(review.mark.fit)} hood. They leave your turns untouched.</p>
    <a href="${base}/missions/${e(id)}">Review both handoffs</a></div>
    <div class="cue-trials">${exercise.versions.map(trial).join('')}</div>
  </div>`;
}

// The offline scene never includes these forms, previous notes or choices.
export function listeningPanel(base, action, stamp, history, suggestion, scope, dispatch) {
  const marker=canConsultSpecialists(scope) ? '<button id="mark-sound" type="button" disabled>Mark for team</button>' : '';
  const form=marker ? `<form id="listening-note" action="${action}" method="post">
    ${request(scope)}<input type="hidden" name="stamp" value="${stamp}">
    ${['mode','frame','cue','fit','side','placement','audio'].map(k=>`<input type="hidden" name="${k}">`).join('')}
    <p id="marked-sound" aria-live="polite">Watch the film or play. Select Mark for team at a moment you want to discuss.</p>
    <label>What did you notice?<textarea required name="observation" rows="3" maxlength="380"
      placeholder="B sounds like a warning. I want the turn to feel like my choice."></textarea></label>
    <label>Your preference <select name="favorite" required><option value="">Choose</option>
      ${Object.entries(earPreferences).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>
    <p id="listening-crew">The Sound Effects Designer and the Editor or Gameplay Designer suggest a test. The Audio &amp; Performance Lead picks one.</p>
    <p>The team gets this note, your preference, the marked settings and sound measurements. You make the final call.</p>
    <div class="listening-actions"><button disabled>${scope.mode==='mission'?'Review team mission':dispatch?'Ask the team':'Queue review'}</button>
      <a href="#comparison">Back to sound controls</a></div>
  </form>` : `<p><a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a> to bring in the sound team.</p>`;
  const checks=suggestion ? recommended(base,suggestion) : '';
  const note=`<section class="return" aria-labelledby="sound-team">
    <h2 id="sound-team">Ask the sound team</h2>${form}
    ${history.length ? `<details><summary>Recent reviews of this pair</summary><ol>
      ${history.map(h=>`<li><a href="${base}/missions/${e(h.id)}">${e(h.goal)}</a></li>`).join('')}
    </ol></details>` : ''}
  </section>`;
  return {marker,checks,note};
}

export function effectBriefPage(project, scope, ref, recent, dispatch) {
  const base = projectPath(project.id);
  const path = base + '/content/sounds/design';
  const query = ref?.decision ? '?decision='+e(ref.decision) : ref?.crewSource ? '?crewSource='+e(ref.crewSource) : '';
  return layout('Compare two sounds', `<div class="hero"><a class="back" href="${base}/content/sounds">← Sound effects</a>
    <h1>Compare two sounds</h1><p>${e(project.title)} · Sound Effects Designer</p></div>
    <div class="detail-grid studio-grid effect-room">
      <section class="panel"><h2>What should the audience notice?</h2>
        ${ref ? `<div class="effect-source">${effectSource(base, ref)}</div>` : ''}
        ${canConsultSpecialists(scope) ? `<form method="post" action="${path}${query}">
          ${request(scope)}
          <label>Sound brief<textarea required name="brief" maxlength="500" rows="4" aria-describedby="sound-hint"
            placeholder="A bell calls across the water. Should it feel close enough to touch?"></textarea></label>
          <p id="sound-hint">Name the moment and what’s at stake. The designer will use your brief${ref ? ' and the direction above' : ''} to suggest a pair and a listening test. You can review both sounds before making audio.</p>
          <button class="action">${scope.mode === 'mission' ? 'Review design mission' : dispatch ? 'Ask the designer' : 'Queue a proposal'}</button>
        </form>` : `<p><a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a> to ask the designer.</p>`}
      </section>
      <section class="panel"><h2>${recent.length ? 'Recent proposals' : 'Start with a contrast'}</h2>
        ${recent.length ? `<ol class="index">${recent.map(row=>`<li><a href="${path}/${e(row.id)}">${e(row.goal)}</a></li>`).join('')}</ol>`
          : '<p>One footstep on a plank. One in water. Would you know where the character landed with your eyes closed?</p>'}
        <p>Already know the sound? <a href="${base}/content/sounds#brief">Describe a single take</a>.</p>
      </section>
    </div>`, 'studio');
}

function playSide(base, pair, prompt, i) {
  const letter = i ? 'B' : 'A';
  const path = base + '/content/sounds';
  const take = pair.takes?.sounds[i].take;
  return `<section class="panel"><h2>${letter} · ${e(prompt[0].toUpperCase()+prompt.slice(1))}</h2>
    ${take ? `<audio class="library-audio" controls preload="none" aria-label="Play ${letter} · ${e(prompt)}" src="${path}/${e(take.id)}/preview"></audio>
      <p>${take.durationSeconds.toFixed(3)} s · peak ${e(take.peakDbfs)} dBFS</p>
      <p class="muted">${take.approximate ? 'Closest guess' : 'Earshot match'} · ${e(take.sound)}</p>
      ${take.missing.length ? `<p>Unmatched words · ${e(take.missing.join(', '))}</p>` : ''}
      ${take.checksPassed ? '' : '<p>Earshot flagged this take. Listen for clicks or rough edges.</p>'}
      <div class="row"><form method="post" action="${path}/${e(take.id)}/library"><button class="quiet">Pin ${letter} to Library</button></form>
        <a href="${path}?from=${e(take.id)}#brief">Vary ${letter}</a></div>`
      : pair.takes ? '<p>Take unavailable. Check the render mission.</p>' : ''}
    </section>`;
}

function makePair(base, path, pair, scope, ready, dispatch) {
  if (!pair.current) return '<p>The source has changed or a sound option was retired. Start a new brief to render another pair.</p>';
  if (!ready) return `<p>To hear these sounds, <a href="${base}/content/sounds#brief">set up local Earshot</a>.</p>`;
  if (!scope?.agents.includes(soundSpecialist.id) || !scope.actions.includes('render')) {
    return `<p><a href="${base}/missions?agents=1#scope">Allow Render for Sound Effects Designer (Earshot)</a> to make this pair.</p>`;
  }
  const seed = pair.takes ? (pair.takes.seed+1)%1000000 : 21;
  const form = `<form method="post" action="${path}">${request(scope)}
    <input type="hidden" name="digest" value="${e(pair.digest)}">
    <div class="row"><label>Seconds for each<input type="number" name="seconds" min="0.1" max="10" step="0.001" required value="${pair.takes?.seconds ?? pair.study.seconds}"></label>
    <label>Shared seed<input type="number" name="seed" min="0" max="999999" step="1" required value="${seed}"></label></div>
    <p>The seed holds the variation setting steady. A strike may ring out past the requested time. Earshot makes two private WAVs on this computer.</p>
    <button class="action">${scope.mode === 'mission' ? 'Review both renders' : dispatch ? 'Make both sounds locally' : 'Queue both renders'}</button>
    </form>`;
  return pair.takes ? `<details><summary>Make another pair</summary>${form}</details>` : form;
}

export function effectAuditionPage(project, scope, pair, ready, dispatch) {
  const base = projectPath(project.id);
  const index = base + '/content/sounds/design';
  const path = index + '/' + e(pair.id);
  const mix = pair.takes;
  const both = mix?.sounds.every(side => side.take);
  const title = both ? 'Listen to A and B' : mix ? 'Sound comparison' : 'Sound proposal';
  const view = !pair.study ? `<p class="prose">${e(pair.answer)}</p><a class="quiet" href="${base}/content/sounds#brief">Direct a sound</a>`
    : `<div class="effect-lead"><p><strong>Sound Effects Designer</strong> · Try ${e(pair.selected.first)} first</p>
        <h2>${e(pair.study.question)}</h2><p>${e(pair.selected.test)}</p></div>
      ${mix ? `<p>${mix.seconds} s requested · seed ${mix.seed} · <a href="${base}/missions/${e(mix.id)}">Render mission</a></p>` : ''}
      <div class="effect-sides">${pair.study.sounds.map((prompt,i) => playSide(base,pair,prompt,i)).join('')}</div>
      ${both ? `<p class="muted">Play either take to pause the other. Their levels may differ. Start with the volume low.</p>
        <div class="row"><a href="${path}/scene?takes=${e(mix.id)}" class="action">Hear both in The Second Bell</a>
        <span>Watch the film, then choose when Mina turns.</span></div>` : ''}
      ${makePair(base, path, pair, scope, ready, dispatch)}
      ${pair.versions.length > 1 ? `<details><summary>Recent pairs</summary>
        <ol>${pair.versions.map(v=>`<li><a href="${path}?takes=${e(v.id)}">${e(formatPostTime.format(new Date(v.created_at)))}</a>${v.id===mix.id?' · Selected':''}</li>`).join('')}</ol></details>` : ''}
      ${mix ? '<script type="module" src="/effect-players.js"></script>' : ''}`;
  return layout(title,`<div class="hero"><a class="back" href="${index}">← Compare two sounds</a>
      <h1>${title}</h1><p>${e(project.title)}</p></div>
    <section class="panel effect-room">
      ${view}
      <details ${!mix?'open':''}><summary>Sound brief</summary>
        <p class="prose">${e(pair.brief)}</p>${effectSource(base,pair.source)}
        <p><a href="${base}/missions/${e(pair.id)}">Design mission</a></p></details>
    </section>`, 'studio');
}
