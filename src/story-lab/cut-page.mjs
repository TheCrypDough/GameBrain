import {cutSubject,cutReviewPath} from './cut-review.mjs';
import {sceneNotes} from './notes-page.mjs';

const seconds=n=>(n/24).toFixed(2)+' s';

export function cutPage({root,projectId,take,cut,opening,trial,available,saved,history,discussion},e){
  const {scene,version,passage}=take;
  const {frame,assetId,asset}=opening;
  const timings=[opening,trial];
  const alternative=e(root+cutReviewPath(take.id,{...cut,frame:trial.frame}));
  const gap=seconds(Math.abs(frame-trial.frame))+(trial.frame<frame?' earlier':' later');
  const total=2*(scene.reaction+scene.payoff);
  const story=root+'/story-lab/'+take.id;
  const board=root+'/content/storyboards/'+cut.board+'/1/reel?print='+asset.id+'#film';
  const compare=root+'/manuscript/'+passage.revision+'/compare?board='+cut.board+'&amp;take='+take.id+
    '&amp;frame='+frame+'&amp;review='+cut.review+'&amp;print='+asset.id;
  const play=id=>root+'/revisions/'+id+'/play';
  const controls=saved?`<a class="action" href="${play(saved)}">Open this playable cut</a>`:
    !available?'<p>Enable movie rendering and browser builds on the Studio host to make this cut.</p>':
    `<form action="${story}/cut" method="post" data-print-movie>
      ${['board','version','review','frame'].map(key=>`<input type="hidden" name="${key}" value="${e(String(cut[key]))}">`).join('')}
      <button data-make-movie class="action">Make private playable cut</button>
      <button data-stop-movie type="button" class="quiet" hidden>Stop rendering</button>
      <progress max="${total}" value="0" hidden aria-label="Frames of both endings"></progress>
      <p role="status"></p>
    </form>`;
  return `<div class="ms ms-compare ms-cut-review" data-chapter-cut="${frame}">
    <nav aria-label="Cut navigation"><a href="${compare}">← Compare</a>
      <a href="${board}">Original movie</a><a href="${story}">Take ${version}</a></nav>
    <header>
      <p class="ms-kicker">Playable cut · Private review</p>
      <h1 dir="auto">${e(scene.title)}</h1>
    </header>
    <div class="ms-screening">
      <div>
        ${timings.map(({shot,frame:f,offset,sound},i)=>`<div data-timing-label="${f}"${i?' hidden':''}>
          <h2>${i?'Trial · ':''}Shot ${shot} · F${f} · +${offset}</h2>
          <p>Keep ${f+1} ${f?'frames':'frame'} · ${seconds(f+1)} before the choice${sound?' · Clip sound':''}</p>
        </div>`).join('')}
        <video controls muted playsinline preload="auto" aria-label="Chapter opening"
          src="/studio/library/assets/${assetId}/versions/${asset.id}/preview"></video>
        <div class="ms-line ms-transport">
          <button type="button" class="quiet" data-see-opening hidden>Watch opening</button>
          ${opening.sound||trial.sound?'<button type="button" class="quiet" data-opening-sound aria-label="Clip sound" aria-pressed="false" hidden>Sound off</button>':''}
          <span role="status" data-last-picture></span>
        </div>
        <div data-timings role="group" aria-label="Compare when the player takes over" hidden>
          ${timings.map(({frame:f,sound},i)=>`<button type="button" class="quiet" data-timing="${f}" data-audio="${Boolean(sound)}"
            aria-pressed="${!i}">F${f}<span>${i?gap:'Held frame'}</span></button>`).join('')}
          <button type="button" class="quiet" data-both>Replay both</button>
        </div>
        <div class="ms-line" data-at-held>
          <a data-ask-cut href="${root}/canvas?studioWork=${cutSubject(take.id,cut)}">Ask the crew about F${frame}</a>
          ${discussion?'<a href="#cut-notes">Read cut notes</a>':''}
        </div>
      </div>
      <aside>
        <p class="ms-kicker">Player takes control</p>
        <h2 dir="auto">${e(scene.line)}</h2>
        <p dir="auto">${e(scene.clue)}</p>
        <ol>${['left','right'].map((option,i)=>`<li dir="auto"><span>${i+1}</span> ${e(scene[option])}</li>`).join('')}</ol>
        <p>After five seconds, option ${scene.film==='left'?1:2} plays. Viewers can turn off the timer.</p>
        <details><summary>What if they skip?</summary><p dir="auto">${e(scene.reminder)}</p>
          <p>The clue stays with both choices, even if the viewer skips the movie.</p></details>
        <div data-at-held>
          <p>${saved?'This cut is saved.':`Save the opening and both endings from approved take ${version} in a new revision.`} Your originals stay unchanged.</p>
          ${controls}
        </div>
        <div data-at-trial hidden>
          <p>Trying F${trial.frame} · ${gap}. Can you still spot the clue? Your notes and saved cuts stay on their original frames.</p>
          <a data-review-trial class="action" href="${alternative}">Review F${trial.frame}</a>
        </div>
      </aside>
    </div>
    ${discussion?`<div class="sl" data-at-held>${sceneNotes({project:{id:projectId},base:root+'/story-lab',take,discussion,cut},e)}</div>`:''}
    ${history.length?`<section class="ms-line" data-at-held><h2>Saved cuts from this pair</h2>
      ${history.map(row=>`<a href="${play(row.id)}">Through F${row.frame}</a>`).join('')}
    </section>`:''}
  </div><script type="module" src="/story-lab/cut-client.mjs"></script>`;
}
