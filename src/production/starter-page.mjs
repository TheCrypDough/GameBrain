import {confirmedService} from '../subscriptions/page.mjs';
import {picturePanel,picturePlayers,sharedPictures,variationPath} from './first-pass.mjs';
import {teamCombinations} from './variation.mjs';
import {starterPath} from './starter-crew.mjs';

// Only combine the replies currently shared in this exact discussion.
// Labels come from the editor, never from model text.
function combinePanel(picks,mixtures,e){
  if(picks.length<2)return '';
  if(!mixtures.length)return '<p>These suggestions change the same setting or need separate tests. Try them one at a time.</p>';
  const names=entry=>entry.key.split('.').map(key=>{
    const [before,after]=picks.find(r=>r.key===key).side.split(' → ');
    return before.split(' · ')[0]+' '+after;
  }).join(' + ');
  return `<div class="pp-mixes" data-guide-clear>
    <h3>Try together</h3>
    <p>See how the changes interact. Each combination starts from the original.</p>
    <div class="pp-row">${mixtures.map(entry=>`<button type="button" class="quiet" data-starter-combine="${e(entry.key)}"
      title="${e(entry.title)}" disabled>${e(names(entry))} ↑</button>`).join('')}</div>
  </div>`;
}

export function starterPage({project,link,selected,latest,advice,canPin},e){
  const {subject,choice,review,post,suggestions}=advice;
  const root='/studio/projects/'+project.id;
  const pass=latest&&{...sharedPictures([selected]),starter:subject};
  const replyLink=(token,title)=>`<a href="${e(root+starterPath(subject,token))}">${title}</a>`;
  const picks=suggestions.filter(r=>r.key);
  const target='/studio/projects/'+(selected.project??project.id);
  const mixtures=latest?teamCombinations(choice.preview,picks).map(entry=>({
    ...entry,href:target+variationPath(choice.path,entry.key)
  })):[];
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
  ${latest?combinePanel(picks,mixtures,e):''}
  ${votes||'<p>No shared replies yet.</p>'}`:'';
  const canvas=`<a href="${root}/canvas?studioWork=${subject}" data-starter-ask>Prepare a crew question →</a>`;
  return `<div class="pp">
    <nav class="pp-links" aria-label="First pass">
      <a href="${link}">← Plan v${selected.version}</a><a href="${root}/canvas">Canvas</a>
      ${post?'<a href="#try-starter">See replies ↓</a>':latest?'<a href="#try-starter">Ask the team ↓</a>':''}
    </nav>
    <div class="pp-between pp-heading"><h1>${e(choice.label)}</h1><span class="pp-tag">Private · First pass</span></div>
    <p>${e(selected.name)} · ${e(review.assembly.slice(1).join(' · '))}</p>
    ${latest?`<section data-piece-view data-ip-url="${link}/setup" data-starter="${subject}" data-combinations="${e(JSON.stringify(mixtures))}">
      ${picturePanel(root,pass,e,canPin)}
      <div class="is-actions pp-row">
        <a data-piece-go class="action" href="${e(target+choice.path)}">Open editor →</a>
        <a data-starter-view href="${e(root+starterPath(subject,post?.token))}" target="_blank" rel="noopener" hidden>Open this view ↗</a>
        <a href="#try-starter">${post?'See replies ↓':"Get suggestions ↓"}</a>
      </div>
    </section>`:`<p>Earlier plan. Keep these notes with this version or <a href="${root}/production">open the current plan</a>.</p>`}
    <section class="pp-block" id="try-starter">
      <h2>${post?'Your team’s suggestions':'What would you try first?'}</h2>
      ${history}
      ${latest?`<p>Each person starts from the original settings. Previewing a suggestion leaves your plan as written.</p>
        <div class="pp-links">${canvas}</div><small>Review the settings and recipients in Canvas before asking.</small>`:''}
    </section>
  </div>${pass?picturePlayers(pass,e):''}`;
}
