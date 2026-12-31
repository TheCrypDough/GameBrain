import {movieReview} from './movie-note.mjs';
import {inspectionPanel} from './inspect-panel.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {studies} from './craft.mjs';

export function studyPreview(id,e,base){
  const item=studies.get(id);
  if(!item)return '';
  return `<details class="review"><summary>Bloodshot · ${e(item.title)}</summary>
    <p>${e(item.method)}</p><p>${e(item.question)}</p>
    ${base?`<a href="${base}/team/${id}#bloodshot">Try this with ${e(findSpecialist(id).name)} →</a>`:''}
  </details>`;
}

export function studyPanel(base,id,e,canAsk){
  const item=studies.get(id);
  if(!item)return '';
  const check=movieReview(id);
  return `<details class="panel" id="bloodshot" data-study data-study-role="${id}">
    <summary>Bloodshot · ${e(item.title)}</summary>
    <p data-study-method>${e(item.method)}</p>
    <div class="review">
      <h3 tabindex="-1" data-study-heading>Ask about this technique</h3>
      <p class="muted" data-study-alert hidden></p>
      <p data-study-question>Video edit study. ${e(item.question)}</p>
      <p>Start a fresh conversation with this question to let the specialist pick a first check. Add your own observation for an open reply. Keep “Video edit study.” at the start. No footage or sound is attached.</p>
      ${canAsk?`<div id="study-draft" hidden><button type="button" class="quiet">Prepare question</button>
        <p class="muted" role="status"></p></div>`:`<a href="${base}/missions?agents=1#scope">Allow Plan to ask a question</a>`}
    </div>
    <p>${check?`<a data-film-next hidden href="${base}/team/${check.next}#bloodshot" target="_blank" rel="noopener">Check the same readings with ${e(findSpecialist(check.next).name)} ↗</a>`:''}<a data-study-next href="${base}/team/${item.next}#bloodshot" target="_blank" rel="noopener">Try the next check with ${e(findSpecialist(item.next).name)} ↗</a></p>
    <p class="muted">For further reading, see the <a href="${e(item.reference)}" target="_blank" rel="noreferrer">Bloodshot craft notes ↗</a>.
      Some examples need the source tools. Studio uses the standalone editor for local previews.</p>
  </details>`;
}

export function studyPicker(base,e,recording){
  const groups=Map.groupBy(studies,([,item])=>item.group);
  return `<details class="bs-round bs-study" data-study-picker hidden>
    <summary>Ask about this frame</summary>
    <label>What would you like to check?
      <select data-study-options>${[...groups].map(([group,items])=>`<optgroup label="${e(group)}">
        ${items.map(([id,item])=>`<option value="${id}" data-method="${e(item.method)}" data-name="${e(findSpecialist(id).name)}"${id==='editor'?' selected':''}>${e(item.title)}</option>`).join('')}
      </optgroup>`).join('')}</select>
    </label>
    <p data-study-method></p>
    <div class="bs-snapshot">
      <strong data-study-position></strong>
      <button class="quiet" type="button" data-study-take>Use current frame</button>
    </div>
    ${inspectionPanel()}
    <a data-study-link data-team="${base}/team/" rel="noopener" target="_blank"></a>
    <p>Opens a question in a new tab with timing from ${recording?'the current saved recording':'the selected shot'}.
      No media, names or notes travel with it. You can edit before sending.</p>
  </details>`;
}
