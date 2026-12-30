import {directorMovie} from './movie-page.mjs';
import {publicScene} from '../story-lab/scene.mjs';

const story=(base,id)=>base+'/'+id+'/director-cue';
export function linkPanel({links,source},e){
  if(!links)return '';
  const {project,board,version,options,saved}=links;
  const home='/studio/projects/'+project,base=home+'/story-lab';
  return `<details class="dr-connect" data-link-panel data-endpoint="${base}" data-board="${board}"
    data-version="${version}" data-revision="${e(source.seq.revision)}" data-digest="${source.sha256}">
    <summary>Connect a playable choice${saved.length?' · '+saved.length+' linked':''}</summary>
    <p>Use a frame as the last image before the player takes control. This private rehearsal leaves the film, chapter and game unchanged.</p>
    ${options.length?`<label>Approved scene from a chapter<select data-link-choice>
      <option value="">Choose a scene</option>
      ${options.map(x=>`<option value="${x.take}.${x.review}">${e(x.title)} · Take ${x.version} · ${e(x.chapter)} v${x.edition}</option>`).join('')}
    </select></label>
    <button type="button" class="quiet" data-link-hold>Choose the current frame</button>
    <p data-link-held></p>
    <button type="button" class="action" data-link-save disabled>Save private rehearsal</button>
    <p role="status" data-link-status></p>`:
      `<p>Approve a chapter in <a href="${home}/manuscript" target="_blank" rel="noopener">Manuscript ↗</a>. Choose a passage, adapt it and approve its playable take in Story lab. Return to this board and reload.</p>`}
    <ul data-link-list>${saved.map(x=>`<li><a href="${story(base,x.id)}" target="_blank" rel="noopener">Frame ${x.frame} · ${e(x.title)} · Take ${x.version} ↗</a></li>`).join('')}</ul>
  </details>`;
}

export function sceneBookmarks(view,e){
  if(!view.directorLinks?.length)return '';
  return `<details class="sl-bookmarks"><summary>Director frames · ${view.directorLinks.length}</summary>
    <p>Rehearse the cut from the original placement.</p>
    ${view.directorLinks.map(link=>`<a href="${story(view.base,link.id)}">${e(link.revision)} · Frame ${link.frame} · +${link.offset}</a>`).join('')}
  </details>`;
}

export function directorScene(view,e,stage){
  const {base,project,link}=view;
  const {board,source,take,frame,current,notes,index,version,offset}=link;
  const {passage,scene}=take;
  const shot=source.shots[index];
  const root='/studio/projects/'+project.id;
  const data={marker:frame,shots:source.shots.slice(0,index+1).map(({start,title,picture,sound})=>({start,title,picture,sound})),
    scene:publicScene(scene,take.location)};
  const line=view.chapter.body.slice(0,passage.start).split('\n').length;
  return `<div class="sl sl-linked" data-joined="${e(JSON.stringify(data))}">
    <nav><a href="${root}/content/storyboards/${board}/${version}#director-frame-${frame}">← Director storyboard v${version}</a>
      <a href="${base}/${take.id}">Story lab · Take ${take.version}</a><a href="${root}/manuscript/map">Chapter map</a>
      ${view.movie?'<a href="#movie">Make a playable movie ↓</a>':''}</nav>
    <span class="sl-tag">Private rehearsal · 24 fps</span>
    <h1>${e(scene.title)}</h1>
    ${current?'':'<p class="sl-quote" data-link-older>Earlier approval. This rehearsal stays with the original passage, cut and choice.</p>'}
    <div class="sl-grid sl-match">
      <div>
        <section class="sl-marker" data-film>
          <div class="sl-between"><strong data-link-shot>Shot ${index+1} · +${offset}</strong>
            <span data-link-frame>Frame ${frame}</span></div>
          <div class="sl-picture">
            <span class="sl-tag">Picture cue · Timing only</span>
            <h2 data-link-title>${e(shot.title)}</h2>
            <p data-link-picture>${e(shot.picture)}</p>
            <small data-link-sound>${e(shot.sound)}</small>
          </div>
          <label>Opening to frame ${frame}<input aria-label="Opening frame" data-link-scrub type="range" min="0" max="${frame}" value="${frame}" step="1"></label>
          <div class="sl-actions">
            <button type="button" class="action" data-link-play disabled>Play to choice</button>
            <button type="button" data-link-skip disabled>Skip opening</button>
            <button type="button" class="quiet" data-link-mark disabled>Return to frame ${frame}</button>
          </div>
          <p class="sl-help">The shot directions play from the start through the marked frame. The game then waits for a choice. Skip gives the player the scene’s reminder instead. No footage or sound recording is copied.</p>
        </section>
        <div hidden data-linked-stage>
          <div class="sl-actions"><button type="button" data-link-return>Return to frame ${frame}</button>
            <button type="button" class="quiet" data-link-retry>Try the choice again</button></div>
          ${stage(take.location)}
        </div>
        <p role="status" data-link-state></p>
      </div>
      <aside class="sl-info">
        <span class="sl-tag">Source passage</span>
        <h2>${e(passage.title)}</h2>
        <a href="${root}/manuscript/${passage.revision}/compare?take=${take.id}">Chapter v${passage.version} · Line ${line}</a>
        <blockquote class="sl-quote" dir="auto" data-linked-passage>${e(passage.text)}</blockquote>
        <h3>Where control begins</h3>
        <p>Director ${e(source.seq.revision)} · Storyboard v${version}<br>Shot ${index+1} · Offset ${offset} · Frame ${frame} (zero-based)</p>
        ${notes.map(note=>`<p class="sl-quote" data-linked-note>${e(note.body)}</p>`).join('')}
        <p><strong>After Skip</strong><br>${e(scene.reminder)}</p>
        <details><summary>Check the original frame</summary>
          <p>Placement · ${e(shot.placement)}<br>Shot · ${e(shot.shot)}<br>SHA-256 · <code>${source.sha256}</code></p>
          <p>The mark stays on this placement if a later version reorders the shots. Source frames and game frames use separate clocks.</p>
        </details>
      </aside>
    </div>
    ${directorMovie(view,e)}
  </div><script type="module" src="/director/story-player.mjs"></script>`;
}
