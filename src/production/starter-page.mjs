import {confirmedService} from '../subscriptions/page.mjs';
import {picturePanel,picturePlayers,sharedPictures} from './first-pass.mjs';
import {starterPath} from './starter-crew.mjs';

export function starterPage({project,link,selected,latest,advice,canPin},e){
  const {subject,choice,review,post,suggestions}=advice;
  const root='/studio/projects/'+project.id;
  const pass=latest&&{...sharedPictures([selected]),starter:subject};
  const replyLink=(token,title)=>`<a href="${e(root+starterPath(subject,token))}">${title}</a>`;
  const votes=suggestions.map(r=>`<article class="pp-vote" data-guide-clear>
    <div class="pp-between"><h3>${e(r.author)}</h3>${confirmedService(r,e)}</div>
    ${r.key?`<p><strong>${e(r.side)}</strong></p><p>${r.exercise?'Game rule · ':''}${e(r.why)}</p>
      <p>${r.exercise?'Studio playtest':'Check'} · ${e(r.check)}</p>
      ${latest?`<button type="button" class="quiet" data-starter-try="${e(r.key)}" aria-label="Try ${e(r.author)}’s suggestion" disabled>Try this change ↑</button>`:''}`:
      `<p class="prose">${e(r.body)}</p>`}
  </article>`).join('');
  const history=post?`<nav class="pp-links" aria-label="Questions for this first pass">
    ${post.older?replyLink(post.older,'← Earlier'):''}
    ${post.mission?`<a href="${root}/missions/${post.mission}">Open mission</a>`:''}
    ${replyLink(post.token,'Refresh replies')}
    ${post.newer?replyLink(post.newer,'Later →'):''}
  </nav>
  <details><summary>Your message</summary><p class="prose">${e(post.body)}</p></details>
  ${votes||'<p>No shared replies yet.</p>'}`:'';
  const canvas=`<a href="${root}/canvas?studioWork=${subject}" data-starter-ask>Prepare a crew question →</a>`;
  return `<div class="pp">
    <nav class="pp-links" aria-label="First pass">
      <a href="${link}">← Plan v${selected.version}</a><a href="${root}/canvas">Canvas</a>
      ${post?'<a href="#try-starter">See replies ↓</a>':latest?'<a href="#try-starter">Ask the team ↓</a>':''}
    </nav>
    <div class="pp-between pp-heading"><h1>${e(choice.label)}</h1><span class="pp-tag">Private · First pass</span></div>
    <p>${e(selected.name)} · ${e(review.assembly.slice(1).join(' · '))}</p>
    ${latest?`<section data-piece-view data-ip-url="${link}/setup" data-starter="${subject}">
      ${picturePanel(root,pass,e,canPin)}
      <div class="is-actions pp-row">
        <a data-piece-go class="action" href="${e('/studio/projects/'+(selected.project??project.id)+choice.path)}">Open editor →</a>
        <a href="#try-starter">${post?'See replies ↓':"Get suggestions ↓"}</a>
      </div>
    </section>`:`<p>Earlier plan. Keep these notes with this version or <a href="${root}/production">open the current plan</a>.</p>`}
    <section class="pp-block" id="try-starter">
      <h2>${post?'Your team’s suggestions':'What would you try first?'}</h2>
      ${history}
      ${latest?`<p>Each person starts from the original settings. Try one change at a time. Your plan stays as written.</p>
        <div class="pp-links">${canvas}</div><small>Review the settings and recipients in Canvas before asking.</small>`:''}
    </section>
  </div>${pass?picturePlayers(pass,e):''}`;
}
