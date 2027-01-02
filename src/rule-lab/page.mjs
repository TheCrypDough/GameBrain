import {studyPanel,variationPanel,previewSwitch,comparisonHistory} from '../workspace/study-page.mjs';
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
  const {key,id,version,brief,name,saved}=info;
  const study=studies[key],back=base+'/workspace/'+id;
  return `<article class="rl" data-rule-lab="${e(JSON.stringify({...info,lockLimit}))}" data-back="${back}" data-guide-choices>
    <header class="rl-header">
      <div><a href="${back}">← Assignment ${version}</a><span aria-hidden="true"> / </span>Rule lab</div>
      ${info.origin?`<a href="${e(info.origin.link)}#piece-work">Production plan v${info.origin.version}</a>`:''}
      <a href="#rl-send">Review handoff ↓</a>
      ${saved?`<a href="${back}/play-rules">Play saved version →</a>`:''}
    </header>
    <div class="rl-heading"><h1>${study.title}</h1><span>${e(name)}</span></div>
    <p>${study.help}</p>
    ${brief?`<details class="rl-brief"><summary>Your original brief</summary><p dir="auto">${e(brief)}</p></details>`:''}
    ${comparisonHistory(info,base,e)}
    <noscript>Enable JavaScript to test these rules locally.</noscript>
    <fieldset id="rl-preview" tabindex="-1" class="rl-shell" disabled data-rl="shell">
      <legend class="rl-sr">Test settings</legend>
      <div class="rl-stage">
        <section class="rl-picture" aria-label="Rule preview">
          <div class="rl-top"><strong data-rl="verdict"></strong><button type="button" data-rl="restore">${info.baseline?'Reset to original':saved?'Revert':'Reset'}</button></div>
          <div class="rl-demo" data-rl="demo"></div>
          ${previewSwitch(true)}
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
        ${variationPanel(base)}
        <div class="rl-fields">${study.fields.map(control).join('')}</div>
        <p data-rl="error" role="alert"></p>
      </section>
      ${studyPanel(info,e,'Keep these rules for the team')}
    </fieldset>
    <script type="module" src="/rule-lab/client.mjs"></script>
  </article>`;
}
