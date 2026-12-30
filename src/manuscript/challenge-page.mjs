import {confirmedService} from '../subscriptions/page.mjs';
import {challengePath} from './challenge.mjs';
import {opinionPath} from './opinion.mjs';

export function creditLine({credit},root,e){
  if(!credit)return '';
  const {parent,task,author,mission,subject,prior}=credit;
  const token='mission.'+mission;
  const comeback=subject.startsWith('opinion.')?opinionPath(subject,token):challengePath(parent,token);
  const link=root+comeback.split('#')[0]+'#suggestion-'+task;
  return `<div class="ct-credit" data-ct-credit>
    <b>Direction from the ${e(author)}</b> · ${subject.startsWith('opinion.')?'Second opinion on':'Suggestion for'} v${prior}
    <a href="${e(link)}">See the exact reply</a>
  </div>`;
}

export function challengePanel({connection:work,row,before},root,e){
  if(!work||!work.current&&!work.post)return '';
  const {subject,post,current,count}=work;
  const path=token=>e(root+challengePath(row.id,token));
  const nav=(token,name)=>token?`<a href="${path(token)}">${name}</a>`:'';
  function otherViews(source){
    const next=source.opinion;
    if(!next||!current&&!next.post)return '';
    const {post:other}=next;
    const href=token=>e(root+opinionPath(next.subject,token));
    return `<section class="ct-second" data-ct-second id="opinion-${source.sourceTask}">
      <h5>Second opinion</h5>
      ${other?`<p>${e(other.disclosure)}</p><p class="ct-words" dir="auto">${e(source.reading.proposal)}</p>
        <div class="ms-line">
          ${other.mission?`<a href="${root}/missions/${other.mission}" target="_blank" rel="noopener">Review second mission ↗</a>
            <a href="${href(other.token)}" data-ct-reload>Check for another view</a>`:''}
          ${other.older?`<a href="${href(other.older)}">Earlier opinion</a>`:''}
          ${other.newer?`<a href="${href(other.newer)}">Newer opinion</a>`:''}
        </div>
        <details><summary>Second brief</summary><p class="ct-words" dir="auto">${e(other.body)}</p></details>
        ${other.replies.length?other.replies.map(reply).join(''):'<p>Waiting for a reply to this brief.</p>'}`:''}
      ${current?`<a class="ct-ask" data-ct-peer href="${root}/canvas?studioWork=${next.subject}">Ask the ${e(next.name)} for another view →</a>
        <p>Review the method alone or share this suggestion and both lines in Canvas.</p>`:''}
    </section>`;
  }
  const reply=r=>{
    const test=r.reading;
    return `<article data-ct-answer id="suggestion-${e(r.sourceTask)}">
      <h4>${e(r.author)}</h4>${confirmedService(r,e)}
      ${r.saved?`<a data-ct-saved href="${root}/manuscript/continuity?ref=${r.saved.id}#reference">Used in draft v${r.saved.version} →</a>`:''}
      ${test?.stance?`<p class="ct-stance">${e(test.stance)}</p>`:''}
      ${test?`<p dir="auto"><small>Possible risk</small> · ${e(test.reason)}</p>
        <details><summary>Try this check</summary><p>${e(test.check)}</p></details>
        ${test.proposal?`<details class="ct-proposed"${r.opinion?.current?' open':''}><summary>${test.stance?'Compare an alternative':'Compare the direction'}</summary>
          <small>Earlier clue or question</small><p dir="auto">${e(before.guidance)}</p>
          <small>Your guidance · v${row.version}</small><p dir="auto">${e(row.guidance)}</p>
          <small>Suggested addition</small><p dir="auto" data-ct-suggestion>${e(test.proposal)}</p>
          <p class="ct-caution">Your wording stays intact. Only the suggested direction is added. The risk above is a hypothesis.</p>
          ${current?(row.guidance.length+test.proposal.length+1<=280?`<button type="button" class="quiet" data-ct-try="${e(r.sourceTask)}">Try in my draft</button>`:'<p>Adding the entire direction would exceed 280 characters. Edit the next draft in your own words.</p>'):''}
          ${!r.opinion?.post?otherViews(r):''}
        </details>`:''}`:`<p class="ct-words" dir="auto">${e(r.body)}</p>`}
      ${r.opinion?.post?otherViews(r):''}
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
