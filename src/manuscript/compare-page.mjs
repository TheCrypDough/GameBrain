import {timingPlayer} from './film-page.mjs';
import {stage} from '../story-lab/page.mjs';
import {publicScene} from '../story-lab/scene.mjs';
import {prepareCut,heldFrame} from './held-frame.mjs';

import {progressUrl} from './progress-page.mjs';

function versions({film,take,takes,boards},chapter,e){
  const paired=!!take&&boards.length>0;
  if(takes.length<2&&boards.length<2&&!paired)return '';
  const open=(board,scene)=>chapter+'/compare?'+
    [board?'board='+board:'',scene?'take='+scene:''].filter(Boolean).join('&amp;');
  return `<details class="ms-matches"><summary>Other versions of this passage</summary>
    ${paired&&!take.checks.blocks.length?`<a href="${open(null,take.id)}&amp;watch=scene"${film?'':' aria-current="page"'}>Watch the scene’s film path</a>`:''}
    ${boards.length>1||paired?`<h3>Film boards</h3>
      ${boards.map((b,i)=>`<a href="${open(b.id,take?.id)}${take?'':'&amp;watch=board'}"${b.id===film?.id?' aria-current="page"':''}>
        ${boards.length-i} · ${e(b.title)} · v1</a>`).join('')}`:''}
    ${takes.length>1?`<h3>Scenes</h3>
      ${takes.map((t,i)=>`<a href="${open(film?.id,t.id)}${paired&&!film?'&amp;watch=scene':''}"${t.id===take.id?' aria-current="page"':''}>
        ${takes.length-i} · ${e(t.title)} · Take ${t.version}</a>`).join('')}`:''}
  </details>`;
}

function screen(film,root,e){
  const {id,latest,title,script,print,miniature}=film;
  const board=root+'/content/storyboards/'+id;
  const file=print?`/studio/library/assets/${print.assetId}/versions/${print.versionId}/preview`:
    miniature?board+'/1/reel/miniature':null;
  const label=print?'Rehearsal '+print.number+' · '+(print.quality?print.quality+' · ':'')+(print.effects?'Pinned sound':print.sound?'Clip sound':'Silent'):
    miniature?'Tour miniature':'Silent timing rehearsal';
  const movie=file?`<div data-print-screen>
    <video controls playsinline preload="metadata" aria-label="${print?'Chapter rehearsal '+print.number:'Miniature film'}"
      src="${file}">${miniature?`<track kind="captions" src="${board}/1/reel/sounds" srclang="en" label="English">`:''}</video>
    <p role="status" data-film-error hidden>Could not load the film. Choose the directions to keep rehearsing.</p>
  </div>`:'';
  return `<section class="ms-film-board" data-board-screen="${e(JSON.stringify(script))}" hidden>
    <h2 dir="auto">${e(title)}</h2>
    <p>Board v1 · ${label}</p>
    ${timingPlayer(false,movie)}
    <div class="ms-line">
      ${miniature?`<a href="${file}" data-example-film="${miniature}" download="${e(title)}.mp4">Save example film</a>`:''}
      ${film.editSet?`<form method="post" action="${board}/1/reel/set" data-miniature-set="${e(film.editSet.zip)}"
        data-project-file="${e(film.editSet.title)}.blend" data-try-frame="${film.editSet.frame}">
        <button type="submit" class="quiet">${print?'Get example Blender set':'Get Blender set'}</button>
        <span role="status"></span>
      </form>`:''}
      <a href="${board}/1#film-timing">Original storyboard</a>
      ${latest>1?`<a href="${board}/${latest}#sequence-actions">Later edits · Board v${latest}</a>`:''}
      <a href="${board}/1/reel${print?'?print='+print.versionId+'#film':''}">${print?'Movie and other passes':'Rehearsal MP4'}</a>
    </div>
  </section>`;
}

function scene(comparison,root,e){
  const {take}=comparison;
  const url=root+'/story-lab/'+take.id;
  const state=take.status==='source-changed'?'Source changed':take.status==='approved'?'Author approved':
    take.status==='revise'?'Revision requested':'Proposal';
  const earlier=take.id!==take.latest;
  const blocked=take.checks.blocks;
  return `<section class="sl" data-scene-screen="${blocked.length?'':e(JSON.stringify(publicScene(take.scene,take.location)))}" hidden>
    <h2 dir="auto">${e(take.scene.title)}</h2>
    <p>${earlier?'Earlier take':'Take'} ${take.version} · ${state}</p>
    ${blocked.length?`<div data-blocks>${blocked.map(b=>`<p>${e(b)}</p>`).join('')}</div>`:
      `${stage(!!take.location)}
      <div data-results hidden><h3>What changed?</h3>
        <div class="ms-line" data-cut-options hidden>
          <button class="quiet" type="button" data-again-cut>Try this cut again</button>
          ${prepareCut(comparison,root)}
        </div>
        <p>Only paths you reached here. Try the other decision or skip the opening and compare.</p>
        <ol data-observed></ol>
      </div>`}
    <div class="ms-line">
      <a href="${url}">Open take ${take.version}</a>
      <a href="${root}/canvas?studioWork=beat.${take.id}">Ask the scene team</a>
      ${earlier?`<a href="${root}/story-lab/${take.latest}">Latest take</a>`:''}
    </div>
  </section>`;
}

export function comparisonPage({root,base,project,comparison},e){
  const {passage:pin,film,take}=comparison;
  const chapter=base+'/'+pin.revision;
  const adapt=kind=>chapter+'?format='+kind+'&amp;decision='+pin.decision+'&amp;start='+pin.start+'&amp;end='+pin.end+'#adapt';
  const playable=take&&!take.checks.blocks.length;
  return `<div class="ms ms-compare" data-passage-compare>
    <nav aria-label="Passage navigation">
      <a href="${chapter}">← Chapter v${pin.version}</a>
      <a href="${progressUrl(base,pin)}">Follow this passage</a>
      <a href="${root}">${e(project.title)}</a>
    </nav>
    <header>
      <p class="ms-kicker">Compare passage · Private</p>
      <h1 dir="auto">${e(pin.title)}</h1>
      ${pin.changed?`<p class="ms-stale">Earlier approval · These versions use the original passage.
        ${pin.active?`<a href="${base}/${pin.active}">Open current chapter</a>`:''}</p>`:''}
    </header>
    ${heldFrame(comparison,root)}
    <div class="ms-modes" role="group" aria-label="Experience the passage">
      <button type="button" data-view="read" aria-pressed="true">Read</button>
      ${film||playable?'<button type="button" disabled data-view="watch" aria-pressed="false">Watch</button>':''}
      ${take?`<button type="button" disabled data-view="play" aria-pressed="false">${playable?'Play':'Check take'}</button>`:''}
    </div>
    <div class="ms-screening">
      <div>
        ${playable?`<div class="ms-cut" data-cut-actions hidden>
          <button class="action" type="button" data-try-cut disabled>Take control here</button>
          <span data-cut-hint>Pause this frame and try the player’s decision.</span>
          <button class="quiet" type="button" data-back-cut hidden>Back to film</button>
          <span data-cut-origin aria-live="polite" hidden></span>
        </div>`:''}
        <article data-book-screen>
          <p class="ms-kicker">Chapter v${pin.version} · Selected text</p>
          <blockquote dir="auto">${e(pin.text)}</blockquote>
          <div class="ms-line">
            ${pin.text.length>240&&(film||playable)?'<button class="action" type="button" data-watch-next hidden>Watch this moment</button>':''}
            <a href="${chapter}">Read the whole chapter</a>
          </div>
        </article>
        ${film?screen(film,root,e):''}
        ${take?scene(comparison,root,e):''}
        <noscript>Enable JavaScript to watch and play.</noscript>
      </div>
      <aside>
        <div data-compare-coach>
          <h2 data-question>What would you keep?</h2>
          <p data-direction>Pick a detail the reader needs. ${film?'Watch for it in the three shots.':playable?'Watch for it in the scripted ending.':''}
            ${playable?'Then try skipping the opening. Can you still make an informed choice?':''}</p>
        </div>
        <div class="ms-matched">
          <span>Book</span><a href="${chapter}">Chapter v${pin.version}</a>
          ${film?`<span>Film</span><a href="${root}/content/storyboards/${film.id}/1#film-timing">${e(film.title)} · v1</a>`:
            playable?`<span>Film path</span><a href="${root}/story-lab/${take.id}">Take ${take.version}</a>`:''}
          ${take?`<span>Game</span><a href="${root}/story-lab/${take.id}">${e(take.scene.title)} · ${take.id===take.latest?'Take':'Earlier take'} ${take.version}</a>`:''}
        </div>
        ${versions(comparison,chapter,e)}
        ${!pin.changed?`<details><summary>Develop this passage</summary>
          <p>Start with the same words. Write your own version or invite the specialists before saving.</p>
          <a href="${adapt('film')}">Direct a standalone film</a>
          <a href="${adapt('play')}">Shape a film and game</a>
        </details>`:''}
      </aside>
    </div>
  </div><script type="module" src="/manuscript/compare-client.mjs"></script>`;
}
