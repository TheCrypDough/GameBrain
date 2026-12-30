import {writingRoom} from './writer-page.mjs';
import {media} from './continuity.mjs';
import {chapterLimit} from './store.mjs';

export function plannedPage(view,e){
  const {base,planned,chapter,next,planId}=view;
  const {step,outline,index,options}=planned;
  const earlier=outline.latest!==outline.id||chapter&&chapter.latest!==chapter.id;
  const target=base+'/outlines?plan='+outline.id;
  return `<div class="ms ob" data-beat-desk data-base="${base}">
    <nav aria-label="Writing"><a href="${target}">← ${e(outline.title)} · v${outline.version}</a>
      <a href="${base}">Manuscript</a><a href="#writing-room">Writing room</a><a href="#your-draft">Your draft</a><a href="${base}/continuity">Continuity</a>
      ${chapter?`<a href="${base}/${chapter.id}">Linked chapter · v${chapter.version}</a>`:''}
    </nav>
    <div class="ms-heading"><strong>Write a beat</strong><span>${media[outline.medium]} · Beat ${index+1} of ${outline.steps.length}</span></div>
    <h1 dir="auto">${e(step.title)}</h1>
    ${step.detail?`<p class="ob-focus" dir="auto">${e(step.detail)}</p>`:''}
    ${options.length?`<details class="ob-neighbors"><summary>Where this fits</summary>
      ${options.map(x=>`<p><strong>${x.label} · Beat ${x.number}</strong></p><p dir="auto" class="prose">${e(x.text)}</p>`).join('')}
    </details>`:''}
    ${earlier?`<p class="mw-check">A newer outline or chapter exists. Keep your changes separately or <a href="${base}/outlines?plan=${outline.latest}">open the latest outline</a>.</p>`:''}
    ${writingRoom(view,e)}
    <form method="post" id="your-draft" data-beat-save autocomplete="off">
      <fieldset disabled>
        <legend>Your draft</legend>
        <input type="hidden" name="chapter" value="${next}"><input type="hidden" name="plan" value="${planId}">
        <label>Chapter title<input name="title" maxlength="100" value="${e(chapter?.title??step.title)}" dir="auto" required></label>
        <label>Write here<textarea name="body" rows="12" maxlength="${chapterLimit}" required dir="auto" placeholder="Write the first moment, or invite the team above.">
${e(chapter?.body??'')}</textarea></label>
        <div class="ms-line"><button type="button" class="quiet" data-beat-undo disabled>Undo added passage</button>
          <output data-beat-length></output></div>
        <p>${earlier?'':'Saving links this draft to a new outline version. '}A separate direction creates its own chapter and outline. Neither changes an approval.</p>
        <div class="ms-line">
          ${earlier?'':`<button type="submit" class="action" value="no">${chapter?'Save next draft and link':'Save chapter and link'}</button>`}
          <button type="submit" class="${earlier?'action':'quiet'}" value="yes">Save separately</button>
        </div>
      </fieldset>
    </form>
    <p role="status" data-beat-message></p>
    <div class="ms-line" hidden data-beat-result>
      <a class="action" data-beat-chapter>Open draft →</a>
      <a data-beat-outline>See the new outline →</a>
    </div>
  </div><script type="module" src="/manuscript/beat-client.mjs"></script>`;
}
