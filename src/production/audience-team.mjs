import {findSpecialist} from '../specialist-roster.mjs';
import {confirmedService} from '../subscriptions/page.mjs';

const action={audience:'Try this audience',positioning:'Try this invitation',goal:'Try this test'};

function ask(root,{draft,review,access,post},e){
  const work='pitch.'+draft.id;
  return `<details class="au-invite"${post?'':' open'}>
    <summary>${post?'Ask again':'Choose the team'}</summary>
    <p>${e(review.disclosure)}</p>
    ${access?`<form method="post" action="${root}/canvas" data-au-pitch-form data-auto="${access.auto}">
      <input type="hidden" name="scopeId" value="${access.scope}">
      <input type="hidden" name="askTeam" value="yes">
      <input type="hidden" name="id" value="${access.request}">
      <input type="hidden" name="studioWork" value="${work}">
      <fieldset><legend>Who should weigh in?</legend>
        ${review.crew.map(id=>`<label><input type="checkbox" name="role-${id}" value="yes" checked>
          <span><strong>${e(findSpecialist(id).name)}</strong>${e(review.parts.asks[id].split(' · ')[1])}</span></label>`).join('')}
      </fieldset>
      <label class="au-attach"><input type="checkbox" data-au-include>
        <span>Include the three answers from Draft ${draft.version}</span></label>
      <details><summary>See the exact questions</summary>
        <p class="au-words" data-au-pitch-brief data-full="${e(review.direction)}">${e(review.question)}</p>
      </details>
      <p data-au-dirty hidden>Save or undo your changes before asking the team.</p>
      <button class="action" data-au-pitch-send type="submit" disabled>${access.auto?'Start mission · YOLO':'Draft mission'}</button>
      <p role="status" data-au-pitch-sent></p>
    </form>`:`<p>Connect a text model and enable specialist conversations for this project to invite the team.</p>`}
    <a href="${root}/canvas?studioWork=${work}" target="_blank" rel="noopener">Choose models or edit the questions in Canvas ↗</a>
  </details>`;
}

function response({here,project,audience:{draft,post,current}},e){
  if(!post)return '';
  const jump=(key,label)=>`<a href="${here}?draft=${draft.id}&amp;discussion=${e(key)}#audience-team">${label}</a>`;
  return `<nav class="pp-links" aria-label="Team conversations">
    ${post.older?jump(post.older,'← Earlier'):''}
    ${post.mission?`<a href="/studio/projects/${project.id}/missions/${post.mission}" target="_blank" rel="noopener">Open mission ↗</a>`:''}
    ${jump(post.token,'Refresh replies')}
    ${post.newer?jump(post.newer,'Later →'):''}
  </nav>
  <details><summary>Your message</summary><p class="au-words">${e(post.body)}</p></details>
  ${post.replies.length?`${current?'<p>Try one answer at a time. You can edit it or undo before saving a new draft.</p>':''}
    ${post.replies.map(r=>`<article class="au-reply">
      <div class="pp-between"><h3>${e(r.author)}</h3>${confirmedService(r,e)}</div>
      ${r.pick?`<p>${e(r.pick.suggestion)}</p><p class="au-reason">Why · ${e(r.pick.reason)}</p>
        ${current?`<button class="quiet" type="button" data-au-pick="${e(JSON.stringify({...r.pick,task:r.sourceTask,author:r.author}))}">${action[r.pick.field]}</button>`:''}`:
        `<p class="au-words">${e(r.body)}</p>`}
    </article>`).join('')}`:`<p>${post.mission?'No completed replies yet. Open the mission to check approval and progress.':'Saved to Canvas. Invite the team to get suggestions.'}</p>`}`;
}

export function audienceTeam(view,e){
  const {project,audience:desk}=view;
  if(!desk.review)return '';
  const root='/studio/projects/'+project.id;
  return `<section id="audience-team" class="au-target au-team" aria-labelledby="au-team-title">
    <div class="pp-between"><h2 id="au-team-title">Audience team</h2><span class="pp-tag">Draft ${desk.draft.version}</span></div>
    ${response(view,e)}
    ${desk.current?ask(root,desk,e):''}
  </section>`;
}
