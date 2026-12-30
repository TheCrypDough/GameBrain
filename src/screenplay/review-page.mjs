import {matchingExercise} from './tests.mjs';
import {confirmedService} from '../subscriptions/page.mjs';
import {scriptReturn} from './review.mjs';

function reader(r,text,e){
  const spot=matchingExercise(text,r.testRole,r.body);
  if(!spot)return `<label>Choose words to try<textarea rows="4" dir="auto" readonly>${e(r.body)}</textarea></label>
    <div class="sc-tools">
      ${r.alternative?'<button class="quiet" type="button" data-sc-borrow="all">Try this version</button>':''}
      <button class="quiet" type="button" data-sc-borrow="part">Try selected words</button>
    </div>`;
  return `<div data-sc-exercise>
    <p data-sc-instruction>${e(spot.test)}</p>
    <p class="sc-focus" dir="auto">${e(text.slice(0,spot.start))}<mark>${e(text.slice(spot.start,spot.end))}</mark>${e(text.slice(spot.end))}</p>
    <div class="sc-tools">
      <button type="button" class="quiet" data-sc-read>Rehearse this reading</button>
      <button type="button" class="quiet" data-sc-to-notes>Keep test in private notes</button>
    </div>
  </div>`;
}

export function scriptReviewPanel({current,review},project,e){
  if(!current)return '';
  const projectPath='/studio/projects/'+project.id;
  let body='';
  if(review){
    const {post,mark,text,subject}=review;
    const replies=post?.mission?post.replies:post?[{author:'My direction',body:post.body}]:[];
    const groups=[...Map.groupBy(replies,row=>row.alternative?row.body:row).values()];
    const nav=(token,label)=>token?`<a href="${e(projectPath+scriptReturn(subject,token))}">${label}</a>`:'';
    body=`<section class="sc-replies" data-sc-replies hidden tabindex="-1">
      <h2>Passage review · v${current.version}</h2>
      <p>Characters ${mark.start+1}–${mark.end} in the saved scene</p>
      <blockquote dir="auto">${e(text)}</blockquote>
      ${post?.mission?`<details><summary>My question</summary><p dir="auto">${e(post.body)}</p></details>`:''}
      ${groups.length<replies.length?`<p data-sc-group-count>${replies.length} replies · ${groups.length} distinct suggestions</p>`:''}
      ${groups.map(([r,...others],i)=>`<details data-sc-reply${i===0?' open':''}>
        <summary><bdi>${e(r.author)}</bdi>${others.length?' + '+others.length+' identical':''}</summary>
        ${others.length?[r,...others].map(person=>`<div data-sc-contributor><bdi>${e(person.author)}</bdi>${confirmedService(person,e)}</div>`).join(''):confirmedService(r,e)}
        ${reader(r,text,e)}
      </details>`).join('')}
      ${!replies.length?`<p>${post?'No shared replies yet. Check the mission.':'No comments on these words yet.'}</p>`:''}
      <div class="sc-tools">
        ${nav(post?.older,'← Earlier')+nav(post?.newer,'Newer →')}
        ${post?.mission?`<a href="${projectPath}/missions/${e(post.mission)}">Open mission</a>`:''}
        <a target="_blank" rel="noopener" href="${projectPath}/canvas?studioWork=${e(subject)}">Ask about the saved words ↗</a>
      </div>
      <dialog class="sc-practice" data-sc-practice aria-labelledby="sc-reader">
        <div class="sc-view">
          <h2 id="sc-reader" data-sc-reader></h2>
          <button type="button" class="quiet" data-sc-close>Close</button>
        </div>
        <p data-sc-task></p>
        <div data-sc-prompt-card></div>
        <div class="sc-tools">
          <button class="quiet" type="button" data-sc-cover>Cover the text</button>
          <button class="action" type="button" data-sc-time>Start first read</button>
        </div>
        <p data-sc-measures role="status"></p>
        <small>Manual timer only. No microphone or recording. Times clear when you close.</small>
      </dialog>
      <p data-sc-result role="status"></p>
      <div data-sc-preview hidden>
        <small>Original wording</small>
        <p dir="auto" class="sc-focus">${e(text)}</p>
        <label>Draft replacement<textarea data-sc-replacement dir="auto" rows="3" maxlength="1800"></textarea></label>
        <div class="sc-tools">
          <button class="action" type="button" data-sc-adopt>Replace marked words in draft</button>
          <button class="quiet" type="button" data-sc-drop>Discard wording</button>
        </div>
      </div>
      <button class="quiet" type="button" data-sc-backout hidden>Undo replacement</button>
    </section>`;
  }
  return `${body}<div data-sc-discuss hidden>
    <div class="sc-tools">
      <a class="quiet" data-sc-crew target="_blank" rel="noopener" hidden>Ask the screenplay team ↗</a>
      <small data-sc-range></small>
    </div>
    <details data-sc-earlier hidden><summary>Earlier passage reviews</summary><div data-sc-marks></div></details>
  </div>`;
}
