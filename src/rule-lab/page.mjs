import {studies} from './checks.mjs';
import {lockLimit} from '../workspace/decisions.mjs';

export function link(base,id,lab){
  if(!lab)return '';
  return `<div class="ws-line rl-entry">
    ${lab.saved?`<a class="ws-run" href="${base}/workspace/${id}/play-rules">Play the challenge →</a>`:''}
    <a class="ws-run" href="${base}/workspace/${id}/rules">${lab.saved?'Replay rule check':studies[lab.key].action} →</a>
    <span class="ws-caption">${lab.saved?'Saved settings · Test a change without editing this version.':'Rule lab · Try the mechanics before asking the team.'}</span>
  </div>`;
}
function control(field){
  const {name,label,max,min,length,hint}=field;
  const input=min===undefined?`type="text" maxlength="${length}" spellcheck="false" autocomplete="off"`:
    `type="number" inputmode="numeric" step="1" min="${min}" max="${max}" required`;
  return `<label class="${length>2?'rl-wide':''}"><span>${label}</span><input data-rl-input="${name}" ${input}>
    ${hint?`<small>${hint}</small>`:''}</label>`;
}
export function rulesPage(info,base,e){
  const {key,id,version,brief,name,connected,wiring,saved}=info;
  const study=studies[key],back=base+'/workspace/'+id;
  return `<article class="rl" data-rule-lab="${e(JSON.stringify({...info,lockLimit}))}" data-back="${back}" data-guide-choices>
    <header class="rl-header">
      <div><a href="${back}">← Assignment ${version}</a><span aria-hidden="true"> / </span>Rule lab</div>
      <a href="#rl-send">Review handoff ↓</a>
      ${saved?`<a href="${back}/play-rules">Play saved version →</a>`:''}
    </header>
    <div class="rl-heading"><h1>${study.title}</h1><span>${e(name)}</span></div>
    <p>${study.help}</p>
    ${brief?`<details class="rl-brief"><summary>Your original brief</summary><p dir="auto">${e(brief)}</p></details>`:''}
    <noscript>Enable JavaScript to test these rules locally.</noscript>
    <fieldset class="rl-shell" disabled data-rl="shell">
      <legend class="rl-sr">Test settings</legend>
      <div class="rl-stage">
        <section class="rl-picture" aria-label="Rule preview">
          <div class="rl-top"><strong data-rl="verdict"></strong><button type="button" data-rl="restore">${saved?'Revert':'Reset'}</button></div>
          <div class="rl-demo" data-rl="demo"></div>
          <div class="rl-stats" data-rl="stats"></div>
          <div class="rl-transport" data-rl="transport" hidden>
            <button type="button" data-rl="back" aria-label="Previous step">←</button>
            <input type="range" min="0" step="1" data-rl="position" aria-label="Trial step">
            <button type="button" data-rl="next" aria-label="Next step">→</button>
            <output data-rl="step"></output>
          </div>
          <div class="rl-actions" data-rl="actions"></div>
        </section>
        <div class="rl-observe" aria-live="polite" aria-atomic="true">
          <strong data-rl="caption"></strong><p data-rl="result"></p>
        </div>
        ${key==='puzzle'?`<details data-rl="answer" class="rl-answer">
          <summary>See a shortest solution</summary>
          <div class="rl-row"><span data-rl="solution"></span><button type="button" data-rl="try">Play this sequence</button></div>
        </details>`:''}
      </div>
      <section class="rl-inputs">
        <h2>${saved?'Saved settings':'Try your rules'}</h2>
        <p class="rl-note">${saved?'You can change these values and keep a new version.':'These example settings are independent of your brief. Change them to match your project.'}</p>
        <div class="rl-fields">${study.fields.map(control).join('')}</div>
        <p data-rl="error" role="alert"></p>
      </section>
      <section id="rl-send" class="rl-review">
        <div><h2>Keep these rules for the team</h2>
          <p class="rl-note">All recipients see the fixed words below. The rest of the draft still needs your judgment.</p>
          ${key==='puzzle'?`<label class="rl-check"><input type="checkbox" data-rl="share">Share the verified solution with everyone</label>
            <small>Leave this off to omit the checked answer. Review the brief and inputs for spoilers. Test any proposed solution before using it.</small>`:''}
          <div data-rl="facts"></div>
          ${info.inputs.length?`<div class="rl-inputs-kept"><strong>Also shared from earlier drafts</strong>
            ${info.inputs.map(row=>`<p dir="auto">${e(row.text)}</p>`).join('')}</div>`:''}
          <div data-rl="other"></div>
        </div>
        <div class="rl-apply">
          ${connected?'<p>Your existing crew connections stay in place.</p>':wiring.length?`<label class="rl-check"><input data-rl="wire" type="checkbox" checked>Connect the assignments</label>
            <details><summary>Who receives what</summary>${wiring.map(row=>`<p><strong>${e(row.name)}</strong><br>${row.read.map(r=>e(r.name+' · '+r.label)).join(', ')}</p>`).join('')}</details>`:''}
          <label class="rl-check" data-rl="replacement" hidden><input data-rl="replace" type="checkbox">Replace the changed fixed fields in the new version</label>
          <p data-rl="notice" role="status"></p>
          <button type="button" class="rl-save" data-rl="save">Save a new assignment →</button>
          <small>Private to this project. Saving sends no message and starts no mission.</small>
        </div>
      </section>
    </fieldset>
    <script type="module" src="/rule-lab/client.mjs"></script>
  </article>`;
}
