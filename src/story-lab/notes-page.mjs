import {confirmedService} from '../subscriptions/page.mjs';
import {cutReviewPath} from './cut-review.mjs';

const moments={
  opening:'Opening',clue:'Clue',line:'Spoken line',reminder:'After Skip',
  left:'A · Choice',leftReply:'A · Reaction',leftLater:'A · Later',
  right:'B · Choice',rightReply:'B · Reaction',rightLater:'B · Later',echo:'Clue returns'
};
export function comparison(take){
  return `<div data-compare-cue hidden>
    <label>Jump to a moment<select data-cue>${Object.entries(moments).map(([key,title])=>
      `<option value="${key}"${key==='line'?' selected':''}>${title}</option>`).join('')}</select></label>
    <div role="group" aria-label="Compare wording">
      <button type="button" class="quiet" data-inspect="saved" aria-pressed="false"${take.checks.blocks.length?' disabled':''}>Take ${take.version}</button>
      <button type="button" class="quiet" data-inspect="draft" aria-pressed="false">My draft</button>
    </div>
  </div>`;
}

// The assignment was fixed when the question was sent. Never turn
// arbitrary model text or a matching display name into a Studio action.
const tests=new Map([
  ['editor',['timing','Replay both timings']],
  ['sound-effects-designer',['listen','Listen to this shot']],
  ['gameplay-designer',['wait','Try the five-second timer']],
  ['narrative-continuity-specialist',['skip','Try after Skip']]
]);
function tryTest(role){
  const test=tests.get(role);
  return test?`<button type="button" class="quiet" hidden data-crew-test="${test[0]}">${test[1]}</button>`:'';
}

export function sceneNotes({base,project,take,discussion:post,edit,cut},e){
  if(!post)return '';
  const url=base+'/'+take.id;
  const link=(token,revise=false)=>cut?e('/studio/projects/'+project.id+cutReviewPath(take.id,cut,token)):url+(revise?'/edit':'')+'?discussion='+encodeURIComponent(token)+'#scene-notes';
  const back=post.older?`<a data-older-note href="${link(post.older)}">← Earlier</a>`:'';
  const next=post.newer?`<a data-newer-note href="${link(post.newer)}">Newer →</a>`:'';
  const canEdit=!cut&&take.id===take.latest&&!take.passage?.changed;
  const notes=post.mission?post.replies:[{author:'My direction',body:post.body}];
  const body=notes.map(({author,body,reply_service,testRole},i)=>`
    <details data-scene-note${i===0?' open':''}>
      <summary>${e(author)}</summary>
      ${confirmedService({reply_service},e)}
      ${edit?`<label>Select words to try
        <textarea rows="4" readonly data-note-text>${e(body)}</textarea></label>
        <button type="button" class="quiet" data-borrow hidden>Try selected words</button>`:`<p>${e(body)}</p>`}
      ${cut?tryTest(testRole):''}
    </details>`).join('');
  return `<section id="${cut?'cut-notes':'scene-notes'}" data-scene-notes>
    <h3>${cut?'Cut notes · F'+cut.frame:'Scene notes'} · Take ${take.version}</h3>
    ${post.mission?`<details><summary>My question</summary><p>${e(post.body)}</p></details>`:''}
    ${body||'<p>No replies yet. Open the mission to check progress.</p>'}
    <div class="sl-actions">
      ${!edit&&canEdit&&notes.length?`<a class="action" data-try-note href="${link(post.token,true)}">Try a change</a>`:''}
      ${post.mission?`<a href="/studio/projects/${project.id}/missions/${e(post.mission)}">Open mission</a>`:''}
      ${!edit?back+next:''}
    </div>
  </section>`;
}
