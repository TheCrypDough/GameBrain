import {draftWords} from './wording.mjs';

export function draftComparison(text,brief,canCorrect,e){
  const {parts,options}=draftWords(text,brief);
  const markup=parts.map(({text,kind})=>kind==='new'?`<mark>${e(text)}</mark>`:e(text)).join('');
  const count=parts.filter(p=>p.kind==='new').length;
  return `<dd><details data-draft-words>
    <summary>Check wording · ${count?count+(count===1?' new word':' new words'):'All words in brief'}</summary>
    <p class="ws-caption">Underlined words are absent from your original request. This checks spelling without case, so review the meaning yourself.</p>
    <strong>Original request</strong><p class="ws-pre" dir="auto">${e(brief)}</p>
    <strong>Draft</strong><p dir="auto" data-draft-text>${markup}</p>
    ${canCorrect&&options.length?`<label>Leave out of the next draft
      <select data-draft-phrase dir="auto"><option value="">Choose a word or name</option>
        ${options.map(value=>`<option value="${e(value)}">${e(value)}</option>`).join('')}
      </select></label>
      <button type="button" data-draft-exclude disabled>Review exclusion</button>
      <small>Opens a private correction. Nothing is sent or changed in this draft.</small>`:''}
  </details></dd>`;
}
