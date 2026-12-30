import {stageInvite} from './stage-invite.mjs';
import {confirmedService} from '../subscriptions/page.mjs';
import {finishName} from './stage-style.mjs';
import {finishReturn} from './stage-finish-review.mjs';

export function finishPanel(base,review,e){
  if(!review)return '';
  const {left,right,post,frame,index,subject,draft}=review;
  const replies=post?.replies??[];
  const total=replies.filter(r=>r.vote).length;
  const count=side=>replies.filter(r=>r.vote?.side===side).length;
  const nav=(token,label)=>token?`<a href="${e(base+finishReturn(subject,token))}">${label}</a>`:'';
  function choice(side,style){
    const label=style?.mix?finishName(style)+' · '+style.mix+'%':'Original light';
    const n=count(side);
    return `<button type="button" data-fs-finish-try="${side}">
      <strong>${side} · ${e(label)}</strong>
      <i data-fs-finish-swatches="${side}" aria-hidden="true"></i><span>${total?n+' of '+total+' picks · ':''}Try on shot ${index+1}</span>
    </button>`;
  }
  function reply({author,body,vote,reply_service}){
    return `<details data-fs-finish-reply>
      <summary>${vote?`<b>${vote.side==='both'?'A + B':vote.side}</b> `:''}${e(author)}</summary>
      ${confirmedService({reply_service},e)}
      ${vote?`<p>${e(vote.reason)}</p><p>${e(vote.evidence)}</p><p><strong>Try this</strong> · ${e(vote.check)}</p>`:`<p>${e(body)}</p>`}
    </details>`;
  }
  return `<section class="fs-choices" id="finish-team" data-fs-finish-team>
    <h2>Art team · Compare finishes</h2>
    <p>${e(draft.assembly[0])} The team compares settings. Watch the picture before choosing.</p>
    <button type="button" data-fs-finish-replay>Compare A and B here</button>
    <div class="fs-pair">${choice('A',left)}${choice('B',right)}</div>
    <p data-fs-finish-current role="status"></p>
    <button type="button" data-fs-finish-undo hidden>Undo last edit</button>
    ${post?`<div class="fs-comments">
      <details><summary>Original message</summary><p>${e(post.body)}</p></details>
      ${replies.map(reply).join('')}
      <div class="ac-links">
        ${post.mission?`<a href="${base}/missions/${post.mission}" target="_blank" rel="noopener">Open mission ↗</a>${nav(post.token,'Check for replies')}`:''}
        ${nav(post.older,'Earlier discussion') + nav(post.newer,'Later discussion')}
      </div></div>`:''}
    ${stageInvite(base,review,e,'finish')}
  </section>`;
}
