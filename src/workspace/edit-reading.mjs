// The numbers and reply are separate. Flags invite a second look at
// specific units. They do not change the proposal or block a preview.
export function editReading(reading,e,assignment=''){
  if(!reading)return '';
  const {author,ref,changes,before,after,attention,flags}=reading;
  const inspect=ref?assignment?
    `<a href="${assignment}#recheck-${e(ref)}">Question this reply →</a>`:
    `<button type="button" data-edit-question="${e(ref)}" hidden>Question this reply</button>`:'';
  return `<details data-edit-check class="edit-figures"${flags.length?' open':''}>
    <summary>${e(author)} · ${flags.length?'Check the numbers':'Check the edit'}</summary>
    <p class="edit-change"><strong>Original → individual proposal</strong></p>
    ${changes.map(([a,b])=>`<p>${e(a)} → ${e(b)}</p>`).join('')}
    ${before===after?`<p>Both · ${e(before)}</p>`:`<p>Original · ${e(before)}</p><p>Proposed · ${e(after)}</p>`}
    ${attention?`<p class="edit-alert">${e(attention)}</p>`:''}
    ${flags.length?`<p>These numbers don’t match the settings checked here. They may describe another option or a separate test.</p>
      ${flags.map(({label,terms,value})=>`<p class="edit-alert" data-edit-flag><strong>${e(label)}</strong> · ${e(terms.join(', '))}<br><q dir="auto">${e(value)}</q></p>`).join('')}`:''}
    ${inspect}
  </details>`;
}
