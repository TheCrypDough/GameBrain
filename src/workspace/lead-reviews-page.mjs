import {briefLimit} from './suggest.mjs';
import {approvalWording} from './claims.mjs';
import {timingBox} from './precise-page.mjs';

function contribution({author,mission,parts},base,e){
  const label=p=>(p.fixed?'Your wording · ':'')+p.label;
  return `<li data-lr-row>
    <div class="ws-line ws-between"><a target="_blank" rel="noopener" href="${base}/missions/${mission}">${e(author)} ↗</a>
      <select aria-label="Detail from ${e(author)}" data-lr-choice>
        <option value="">Leave out</option>
        ${parts.map(({ref,source})=>`<option value="${ref}" data-value="${e(source.value)}" ${approvalWording(source.value)?'data-claim':''}>${e(label(source))}</option>`).join('')}
      </select>
    </div>
    <p dir="auto" data-lr-text>${e(parts[0].source.value)}</p>
    <small hidden data-lr-claim class="ws-claim">This proposal mentions approval. Only a creator decision can approve work.</small>
  </li>`;
}

function section(group,base,e){
  const {lead,items,guest,blocked}=group;
  return `<section data-lr-group>
    <div class="ws-line ws-between">
      <h2>${e(lead)}${guest?' <small>Guest</small>':''}</h2>
      ${blocked?'':`<button type="button" data-lr-fill aria-label="Choose details for ${e(lead)}">Choose first details</button>`}
    </div>
    ${blocked?'<p>The saved brief excludes this lead. You can choose another recipient on Crew desk.</p>':
      `<ul>${items.map(item=>contribution(item,base,e)).join('')}</ul>`}
  </section>`;
}

export function reviewContent({crew,reviews,recent},base,e){
  const ready=reviews.some(g=>!g.blocked);
  return `<form class="sc-desk lr-board" method="post" autocomplete="off" data-lr="${crew.id}">
    <nav class="ws-line ws-between">
      <a href="?desk=${crew.id}">← Crew desk</a>
      <div class="ws-line"><a href="?call=${crew.id}">Studio call</a><a href="?leads=${crew.id}">Refresh</a></div>
    </nav>
    <div><p class="ws-kicker" dir="auto">${e(crew.title)}</p>
      <h1>Lead reviews</h1>
      <p>Turn independent proposals into recommendations. Each lead sees the question and the details you choose for them.</p>
    </div>
    ${recent.length?`<div class="ws-line"><b>Review lineups</b>
      ${recent.map(({id,version})=>`<a data-lr-recent href="?room=${id}">v${version} →</a>`).join('')}
    </div>`:''}
    ${!reviews.length?`<p>Waiting for individual replies. <a href="?call=${crew.id}">Start or check work in Studio call →</a></p>`:
      `<p>Pick one detail per person. Leave out private material. Department heads report to the Project Lead. The Main studio agent reviews the Project Lead. Guest reviewers join only this round.</p>
      ${ready?`<div class="ws-line sc-strip">
        <div><b role="status" data-lr-count></b><button type="button" data-lr-clear>Clear</button></div>
        <button type="button" data-lr-jump>Question ↓</button>
      </div>
      <div class="ws-line"><button type="button" data-lr-all>Choose first detail from everyone</button>
        <span>Adjust the menu next to any name to change or omit a detail.</span></div>`:''}
      <div class="lr-groups">${reviews.map(g=>section(g,base,e)).join('')}</div>
      ${ready?`<div data-lr-ask>
        <label>Question for each lead
          <textarea rows="3" maxlength="${briefLimit}" data-lr-question required dir="auto">What would you try first, what do we give up and how could we check the result?</textarea>
        </label>
        <details><summary>Use my original brief</summary>
          <p class="ws-pre" dir="auto" data-lr-original>${e(crew.brief)}</p>
          <button type="button" data-lr-copy>Use as the shared question</button>
        </details>
        <label>What should each lead do?
          <select data-lr-task>
            <option value="">Propose a direction</option>
            <option value="compare">Compare two options</option>
          </select>
        </label>
        ${timingBox(undefined,false,e)}
        <p>Each lead gets the same question and options, plus only their selected details. Long lists split into requests of up to six details each.</p>
        <label class="lr-consent"><input type="checkbox" data-lr-compare>Have the Producer compare recommendations</label>
        <p>Choose at least two lead requests. A/B reviews pass each recommendation and reason together. Larger reviews use groups, then the Main studio agent compares their results. Check every recipient and the details they will receive below.</p>
        <button type="submit" class="ws-main" data-lr-preview disabled>Preview requests →</button>
        <div data-lr-review hidden>
          <h2 tabindex="-1" data-lr-total></h2>
          <div data-lr-cards></div>
          <label class="lr-consent" data-lr-extra><input type="checkbox" data-lr-accept>Include the named guests for this review</label>
          <p>Saving opens a Producer room. Check the models and permissions there before starting work.</p>
          <button type="button" class="ws-main" data-lr-save disabled>Save review lineup →</button>
        </div>
        <p role="alert" data-lr-error></p>
      </div>`:''}`}
  </form>`;
}
