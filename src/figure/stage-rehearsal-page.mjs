import {confirmedService} from '../subscriptions/page.mjs';
import {stageInvite} from './stage-invite.mjs';
import {intentions} from './stage-acting-exercise.mjs';
import {actingReturn} from './stage-acting-review.mjs';

export function actingInvitation(history,base,e,trial){
  return `<div class="fs-coach">
    <label>What should come across?
      <select data-fs-intention>${Object.entries(intentions).map(([id,[name]])=>
        `<option value="${id}"${trial?.intent===id?' selected':''}>${name}</option>`).join('')}</select>
    </label>
    <button data-fs-rehearse type="button">Rehearse this frame</button>
    <p data-fs-rehearse-help>Use the playhead to mark a word or a pause. Compare three ideas or ask your acting team.</p>
    ${history?.length?`<details><summary>Recent rehearsals</summary>
      <ol>${history.map(item=>`<li><a href="${e(base+item.link)}">${e(item.name)}</a></li>`).join('')}</ol>
    </details>`:''}
  </div>`;
}

export function actingPanel(base,trial,e){
  if(!trial)return '';
  const {post,slot,subject,draft,frame,practice,info}=trial;
  const nav=(token,title)=>token?`<a href="${e(base+actingReturn(subject,token))}">${title}</a>`:'';
  function tryPick({title,detail,beat,check}){
    const part=(label,mode)=>`<button type="button" data-fs-apply-role="${mode}">${label}</button>`;
    return `<div data-fs-acting-pick="${e(JSON.stringify(beat))}">
      ${check?'':`<b>${e(title)}</b>`}<small>${e(detail)}</small>
      ${check?`<p>${e(check)}</p>`:''}
      <div class="fs-actions ac-save">
        ${part('Try this take','both')}
        ${beat.speakerFace||beat.listenerFace?part('Faces only','faces'):''}
        ${info.listener&&info.speaker?part('Speaker only','speaker')+part('Reaction only','listener'):''}
      </div>
    </div>`;
  }
  return `<section class="fs-choices fs-rehearsal" id="acting-team" data-fs-acting-team>
    <h2>${e(intentions[info.intent][0])}</h2>
    <p>Line ${slot.toUpperCase()} · Frame ${frame+1}. ${e(draft.assembly[1])} Use Faces to see each reaction up close. Check the cut for what the audience sees.</p>
    <div data-fs-acting-live></div>
    <p data-fs-acting-status role="status"></p>
    <div class="fs-actions ac-save">
      <button type="button" data-fs-original-acting>Try saved version</button>
      <button type="button" data-fs-undo-acting>Undo last edit</button>
      <button type="button" data-fs-edit-acting>Fine-tune</button>
    </div>
    ${post?`<div class="fs-comments">
      <details><summary>Original message</summary><p>${e(post.body)}</p></details>
      ${post.replies.map(r=>`<details data-fs-acting-reply>
        <summary>${e(r.author)}${r.pick?`<small>${e(r.pick.title)}</small>`:''}</summary>
        ${confirmedService(r,e)}
        ${r.pick?tryPick(r.pick):`<p>${e(r.body)}</p>`}
      </details>`).join('')}
      <div class="ac-links">
        ${post.mission?`<a href="${base}/missions/${post.mission}" target="_blank" rel="noopener">Open mission ↗</a>${nav(post.token,'Check for replies')}`:''}
        ${nav(post.older,'Earlier discussion')+nav(post.newer,'Later discussion')}
      </div></div>`:''}
    <details data-fs-practice${post?'':' open'}>
      <summary>Three starting performances</summary>
      <p>These are built-in examples. You can try them without a model.</p>
      ${practice.map(tryPick).join('')}
    </details>
    <p>Try a whole take or combine suggestions. The speaker and listener share one accent, duration and strength. Choose Faces only to keep both gestures. Partial changes keep existing timing. A suggestion without facial settings leaves the expressions you chose.</p>
    ${stageInvite(base,trial,e,'acting')}
  </section>`;
}
