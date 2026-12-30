import {confirmedService} from '../subscriptions/page.mjs';
import {challengePath} from './challenge.mjs';

export function challengePanel({connection:work,row,before},root,e){
  if(!work||!work.current&&!work.post)return '';
  const {subject,post,current,count}=work;
  const path=token=>e(root+challengePath(row.id,token));
  const nav=(token,name)=>token?`<a href="${path(token)}">${name}</a>`:'';
  const reply=r=>{
    const test=r.reading;
    return `<article data-ct-answer>
      <h4>${e(r.author)}</h4>${confirmedService(r,e)}
      ${test?`<p dir="auto"><small>Possible risk</small> · ${e(test.reason)}</p>
        <details><summary>Try this check</summary><p>${e(test.check)}</p></details>
        ${test.proposal?`<details class="ct-proposed"><summary>Compare the direction</summary>
          <small>Earlier clue or question</small><p dir="auto">${e(before.guidance)}</p>
          <small>Your guidance · v${row.version}</small><p dir="auto">${e(row.guidance)}</p>
          <small>Suggested addition</small><p dir="auto" data-ct-suggestion>${e(test.proposal)}</p>
          <p class="ct-caution">Your wording stays intact. Only the suggested direction is added. The risk above is a hypothesis.</p>
          ${current?(row.guidance.length+test.proposal.length+1<=280?'<button type="button" class="quiet" data-ct-try>Try in my draft</button>':'<p>Adding the entire direction would exceed 280 characters. Edit the next draft in your own words.</p>'):''}
        </details>`:''}`:`<p class="ct-words" dir="auto">${e(r.body)}</p>`}
    </article>`;
  };
  return `<section class="ct-question" id="connection" data-ct-connection>
    <h3>${row.kind==='mystery'?'Does the mystery feel intentional?':'Does the payoff follow?'}</h3>
    ${current?`<p>Ask ${count} specialists for a check. For a direction based on your own words, include both guidance lines in Canvas. Your chapter and private notes stay here.</p>
      <a class="ct-ask" href="${root}/canvas?studioWork=${subject}">Review with the story team →</a>`:
      '<p>These replies belong to this earlier version. Open the latest draft to request a new review.</p>'}
    ${post?`<div class="ms-line">
        ${post.mission?`<a href="${root}/missions/${post.mission}" target="_blank" rel="noopener">Review mission ↗</a>
          <a href="${path(post.token)}" data-ct-reload>Check for replies</a>`:''}
        ${nav(post.older,'Earlier discussion')+nav(post.newer,'Newer discussion')}
      </div>
      <details><summary>Original brief</summary><p class="ct-words" dir="auto">${e(post.body)}</p></details>
      ${post.replies.length?post.replies.map(reply).join(''):'<p>No replies to this brief yet.</p>'}`:''}
  </section>`;
}
