import {findSpecialist} from '../specialist-roster.mjs';

import {correctionDiff} from './reply-comparison.mjs';

export function correctionNote(entry,base,chat,e,comparison){
  const {plan,id,revised}=entry;
  const note=plan.correction;
  if(!note)return '';
  const role=note.role&&findSpecialist(note.role);
  const i=plan.jobs.findIndex(([key])=>key===note.role);
  const review=base+'/canvas?studioWork=workflow.'+id;
  return `<section aria-label="Creator correction" class="ws-correction" data-correction>
    <strong>Your correction</strong>
    <p dir="auto">${e(note.text)}</p>
    ${note.omit?`<p data-omitted>Keep out of new specialist drafts · <strong dir="auto">${e(note.omit.join(', '))}</strong></p>`:''}
    ${note.task?`<a href="${base}/missions/${note.mission}#task-${note.task}" target="_blank" rel="noopener">Earlier reply · ${e(role?.name??'Specialist')} ↗</a>`:''}
    ${correctionDiff(comparison,base,note.omit,e)}
    <p class="ws-caption">This applies to this version. The earlier reply stays here. Editing a separate copy starts without the correction.</p>
    ${revised||!chat?'':`<div class="ws-line">
      ${i>=0&&role&&plan.key!=='solo'?`<a data-correct-one href="${review}.J${i+1}#independent">Ask only ${e(role.name)} →</a>`:''}
      <a data-correct-team href="${review}#${plan.key==='solo'?'independent':'handoff'}">${plan.key==='solo'?'Review assignment':'Review team message'} →</a>
    </div>`}
  </section>`;
}

export function correctionForm({entry,correctable},e){
  if(entry.revised||!correctable)return '';
  const {plan}=entry;
  const {space,capacity,shared}=correctable;
  const reference=plan.correction?.task?plan.correction:null;
  if(!space)return '<p class="ws-caption">The message is full. Edit a shorter copy to add a correction.</p>';
  return `<details id="correct-brief" class="ws-correction" data-correction-editor>
    <summary>${plan.correction?'Revise your correction':'Correct an assumption'}</summary>
    <form method="post" data-capacity="${capacity}" data-source-brief="${e(plan.brief)}" data-ws-correct="${entry.id}"${reference?` data-reference="${reference.task}" data-source-stamp="${reference.stamp}"`:''}>
      <p class="ws-caption">Save a separate version. Keep the assignments, fixed choices and connections. Nothing runs until you review the message.</p>
      <div data-correct-private${reference?'':' hidden'}>
        <p><strong>Earlier reply</strong> · <span data-correct-author>${reference?e(findSpecialist(reference.role)?.name??'Specialist'):''}</span></p>
        <blockquote dir="auto" data-correct-quote>${reference?'This keeps the private link shown with your correction.':''}</blockquote>
        <div data-correct-matches hidden>
          <p class="ws-caption"><mark>Highlighted</mark> words also appear in your original request. <s>Struck</s> words match your exclusions. Matching words do not verify a claim.</p>
          <button type="button" data-correct-use>Exclude selected text</button>
        </div>
        <button type="button" data-correct-clear>Remove private link</button>
      </div>
      <label>What should the crew rely on?
        <input name="correction" type="text" dir="auto" required maxlength="${space}" value="${e(plan.correction?.text??'')}"
          placeholder="State the fact or boundary in your words.">
      </label>
      <label>Words to leave out <span class="ws-caption">· Optional</span>
        <input name="omit" type="text" dir="auto" autocomplete="off" maxlength="298"
          placeholder="Comma-separated words or phrases" value="${e(plan.correction?.omit?.join(', ')??'')}">
      </label>
      <p class="ws-caption">Up to six phrases. Matches whole words in any case. Add separate entries for variations. Any matching specialist draft is held back on this unchanged request. Lead directions and open chat are outside this check.</p>
      <p class="ws-caption">All recipients see the correction and exclusions with the existing shared material. Only text you choose enters the new message. ${plan.correction?'This replaces your previous correction.':''}</p>
      <details><summary>Review existing shared material</summary>
        <p class="ws-pre" dir="auto">${e(shared)}</p>
      </details>
      <div class="ws-line">
        <button type="submit">Save for review</button>
        <span class="ws-caption" data-correct-room></span>
      </div>
      <p role="status" data-correct-state></p>
    </form>
  </details>`;
}
