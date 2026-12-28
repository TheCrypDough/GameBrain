import {fieldList} from './contribution.mjs';
import {compareWords} from './wording.mjs';

export function carryover(before,after){
  const parts=text=>text.split(/(?<=[.!?。！？])\s+|\n/u).map(s=>s.trim()).filter(Boolean);
  const earlier=parts(before);
  const next=parts(after);
  return earlier.filter(line=>line.length>=12&&next.includes(line));
}

export function correctionDiff(match,base,omit,e){
  if(!match)return '';
  if(match.unavailable)return '<p class="ws-caption">The linked reply could not be verified. Comparison is unavailable.</p>';
  const {prior,current,mission,task}=match;
  const rows=fieldList(current.shape);
  const changed=([key])=>prior.fields[key]!==current.fields[key];
  const count=rows.filter(changed).length;
  const highlight=text=>compareWords(text,'',omit??[]).map(part=>
    part.kind==='omit'?`<s>${e(part.text)}</s>`:e(part.text)).join('');
  return `<details class="ws-diff" data-correction-diff>
    <summary>Compare replies · ${count} of ${rows.length} fields changed</summary>
    <p class="ws-caption">Showing the latest matching draft for this request. ${omit?.length?'Struck words match your exclusions. ':''}Check the meaning before using a change.</p>
    <a href="${base}/missions/${mission}#task-${task}" target="_blank" rel="noopener">Open revised reply ↗</a>
    ${rows.map(([key,label])=>{
      const before=prior.fields[key],after=current.fields[key];
      const same=before===after;
      const held=current.held?.includes(key);
      const repeats=same?[]:[...new Set(carryover(before,after))];
      return `<section data-field-change="${same?'same':'changed'}">
        <h4>${e(label)}<span>${same?'Unchanged':'Changed'}${held?' · Fixed by you':''}</span></h4>
        ${same?`<p class="ws-pre" dir="auto">${e(before)}</p>`:`<div class="ws-diff-pair">
          <div><b>Earlier</b><p class="ws-pre" dir="auto">${highlight(before)}</p></div>
          <div><b>New draft</b><p class="ws-pre" dir="auto">${e(after)}</p></div>
        </div>`}
        ${repeats.map(text=>`<p class="ws-caption">Repeated in both · <span dir="auto">${e(text)}</span></p>`).join('')}
      </section>`;
    }).join('')}
  </details>`;
}
