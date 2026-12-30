import {pictureEditor} from './place-page.mjs';
import {picturePoints} from './places.mjs';
import {randomUUID} from 'node:crypto';
import {cutSubject,cutReviewPath} from './cut-review.mjs';
import {endingKeys,screenPath} from './endings.mjs';
import {sceneNotes} from './notes-page.mjs';
import {movieWaitSeconds,routes,trace} from './rehearsal.mjs';

const seconds=n=>(n/24).toFixed(2)+' s';

const keys=['board','version','review','frame'];
const pins=(cut,e,names=keys)=>names.map(key=>`<input type="hidden" name="${key}" value="${e(String(cut[key]))}">`).join('');

function filmSelect(take,films,selected,e){
  const choices=['left','right'];
  const path=i=>i?'B':'A';
  return `${choices.map((choice,i)=>`<label>${path(i)} · <bdi>${e(take.scene[choice])}</bdi>
        <select name="ending${path(i)}" required>
          <option value="">Choose a rehearsal</option>
          ${films.map((film,j)=>`<option value="${film.id}" data-source-board="${film.board}"${selected?.[i].asset.id===film.id?' selected':''}>${j+1}. ${e(film.title)} · Rehearsal ${film.number} · ${e(film.format)} · ${seconds(film.frames)}</option>`).join('')}
        </select></label>`).join('')}`;
}

export function rehearsalMenu(root,take,ref,e){
  const {cut,films}=ref;
  if(films.length<2||take.id!==take.latest||take.status==='source-changed'||take.checks.blocks.length)return '';
  const selected=cut.endingA&&[cut.endingA,cut.endingB].map(id=>({asset:{id}}));
  const ready=selected?`<a data-screen-films class="action" href="${e(root+screenPath(take.id,cut))}">Rehearse the film</a>`:'';
  return `${ready}<details data-select-endings>
    <summary>${selected?'Try different endings':'Rehearse with two films'}</summary>
    <p>The opening and both endings play in full. Try the choice before saving a playable cut.</p>
    <form method="get" action="${root}/story-lab/${take.id}/screen" target="_blank" rel="noopener">
      ${pins(cut,e,['board','version','frame'])}
      ${filmSelect(take,films,selected,e)}
      <button type="submit" class="quiet">Rehearse in a new tab ↗</button>
      <p role="status"></p>
    </form>
  </details>`;
}

function stageMenu({root,take,cut,staged,opening},e){
  if(!staged)return '';
  const {format}=opening;
  const {endingA,endingB,...base}=cut;
  const desk=root+'/story-lab/'+take.id+'/cut';
  const returnTo=e(root+cutReviewPath(take.id,base));
  const selected=opening.endings?.[0].stage&&opening.endings;
  const label=film=>`${e(film.title)} · Scene ${film.stage.number} · ${seconds(film.frames-film.fromFrame)}`;
  const link=film=>root+'/actors/'+film.stage.take+'/stage/'+film.stage.id+'#story-frame-'+film.fromFrame;
  const clips=staged.clips.filter(v=>v.shot>=3&&v.format===format);
  const paths=['left','right'].map((arm,i)=>{
    const side=i?'B':'A',name=e(take.scene[arm]);
    const films=clips.filter(v=>v.arm===arm);
    const boards=staged.boards.filter(v=>v.arm===arm);
    const board=boards[0];
    const selectedId=selected?.[i]?.asset.id;
    return {films,
      line:`<div class="ms-stage-arm">
          <strong>${side} · <bdi>${name}</bdi></strong>
          ${board?`<a href="${root}/content/storyboards/${board.board}/1#film-timing" target="_blank" rel="noopener">Open latest board ↗</a>`:''}
          <form method="post" action="${desk}?block=${arm}" data-block="${side}" target="_blank" rel="noopener">
            ${pins(cut,e)}<input type="hidden" name="request" value="${randomUUID()}">
            <label class="ms-same-cast"><input type="checkbox" name="carry" value="yes" checked>Use opening cast and set</label>
            <button class="quiet">${board?'New board for':'Stage'} ${side} in 3D ↗</button>
          </form>
          ${films.length?`<a href="${link(films[0])}" target="_blank" rel="noopener">Watch latest ↗</a>`:
            staged.clips.some(v=>v.arm===arm)?`<small>Use at least three shots and ${format} framing.</small>`:''}
        </div>`,
      select:`<label><span>${side} · <bdi>${name}</bdi></span>
        <select name="ending${side}" required>
          <option value="">Choose a performance</option>
          ${films.map(f=>`<option value="${f.asset.id}"${f.asset.id===selectedId?' selected':''}>${label(f)}</option>`).join('')}
        </select></label>`};
  });
  const current=selected?`<div data-selected-endings>
    ${selected.map((v,i)=>`<p><b>${i?'B':'A'}</b> · <a href="${link(v)}" target="_blank" rel="noopener">${label(v)} ↗</a></p>`).join('')}
    <a href="${returnTo}">Return to written endings</a></div>`:'';
  return `${current}<details id="stage-endings" data-staged-endings>
    <summary>${selected?'Change 3D endings':'Stage both endings in 3D'}</summary>
    <p>Start each path on shot two. The player has seen the opening. Use your final shot for what changes later.</p>
    ${paths.every(p=>p.films.length)?`<form method="get" action="${desk}" data-pick-stages>
      ${pins(cut,e,cut.spots?[...keys,'spots']:keys)}
      ${paths.map(p=>p.select).join('')}
      <button class="action">Review both performances</button></form>`:''}
    ${paths.every(p=>p.films.length)?'<details><summary>Direct another version</summary>':''}
    <p>Save one board per path. On Film stage, render a ${format} movie with at least three shots. Then return to this tab.</p>
    ${paths.map(p=>p.line).join('')}
    ${paths.every(p=>p.films.length)?'</details>':''}
    <button type="button" class="quiet" data-refresh-stages>Check for new performances</button>
  </details>`;
}

function endingMenu({root,take,cut,films,opening},e){
  if(!films||opening.endings?.[0].stage)return '';
  const standalone=root+'/story-lab/short';
  const print=film=>`<bdi>${e(film.title)}</bdi> · Rehearsal ${film.number} · ${seconds(film.frames)}`;
  const {board,version,review,frame}=cut;
  const path=i=>i?'B':'A';
  const selected=opening.endings;
  const current=selected?`<div data-selected-endings>
    ${selected.map((ending,i)=>{
      const film=films.find(r=>r.id===ending.asset.id);
      const href=root+'/content/storyboards/'+film.board+'/1/reel?print='+film.id+'#film';
      return `<p><b>${path(i)}</b> · <a href="${href}" target="_blank" rel="noopener">${print(film)}</a></p>`;
    }).join('')}
    ${frame+1===opening.frames?`<a data-screen-films href="${e(root+screenPath(take.id,cut))}" target="_blank" rel="noopener">Rehearse the whole film ↗</a>`:''}
    <a href="${e(root+cutReviewPath(take.id,{board,version,review,frame}))}" target="_blank" rel="noopener">Review with scene endings ↗</a>
    </div>`:'';
  const title=selected?'Change filmed endings':'Choose filmed endings';
  return `${current}<details id="filmed-endings" data-select-endings>
    <summary>${title}</summary>
    <p>${!films.length?'Make two more rehearsals in this project. Each will play in full.':films.length===1?'Make one more rehearsal to try both paths.':'Choose a different film for each path. Both play in full. Shot 3 reveals what changes later.'}</p>
    <p data-choice-return role="status"></p>
    <div class="ms-which-ending">
      ${['left','right'].map((arm,i)=>`<a data-direct-ending="${path(i)}"
        href="${e(root+cutReviewPath(take.id,cut))}&amp;direct=${path(i)}" target="_blank" rel="noopener">
        <span>Direct ${path(i)} · <bdi>${e(take.scene[arm])}</bdi> ↗</span></a>`).join('')}
    </div>
    ${!films.length?'':`<form method="get" action="${root}/story-lab/${take.id}/cut" target="_blank" rel="noopener">
      ${pins(cut,e)}
      ${filmSelect(take,films,selected,e)}
      ${films.length>1?'<button type="submit" class="quiet">Review in a new tab ↗</button>':''}
      <p role="status"></p>
    </form>`}
    <a href="${standalone}" target="_blank" rel="noopener">Start a blank film ↗</a>
    <p>Close this panel to keep working on the cut in this tab.</p>
  </details>`;
}

function previewFilm(ending,label){
  if(!ending)return '';
  const start=ending.frame-ending.offset;
  return `<video controls playsinline muted preload="metadata" aria-label="Ending ${label}"
    data-ending-from="${ending.fromFrame??0}" data-ending-payoff="${start}" src="/studio/library/assets/${ending.assetId}/versions/${ending.asset.id}/preview"></video>
    <p class="ms-ending-time">Shot ${ending.shot} at F${start-(ending.fromFrame??0)} · ${seconds(start-(ending.fromFrame??0))}${ending.sound?' · Sound available':''}</p>`;
}

function choicePreview(scene,e,endings){
  const name=path=>path==='left'?'A':'B';
  // Project just the lines the audience would encounter. Let the
  // rehearsal resolve the consequence from the changed world state.
  const outcomes=routes.map((path,i)=>{
    const {paid,echo}=trace(scene,'play',path);
    return `<div data-cut-outcome="${path}" hidden>
      ${previewFilm(endings?.[i],name(path))}
      <p data-reaction dir="auto">${e(scene[path+'Reply'])}</p>
      <p data-echo dir="auto">${e(echo)}</p>
      ${endings?`<p data-payoff dir="auto" hidden>${e(paid)}</p>`:''}
      <details><summary>What changes later?</summary><p dir="auto">${e(paid)}</p></details>
    </div>`;
  });
  return `<section data-try-choice="${scene.film}" aria-label="Rehearse the choice">
    <p class="ms-kicker">Player takes control</p>
    <div class="ms-modes" data-watch-path role="group" aria-label="Arrival at the choice" hidden>
      <button type="button" data-cut-path="watch" aria-pressed="true">After watching</button>
      <button type="button" data-cut-path="skip" aria-pressed="false">After Skip</button>
    </div>
    <div aria-live="polite">
      <h2 dir="auto" data-arrival="watch">${e(scene.line)}</h2>
      <h2 dir="auto" data-arrival="skip" hidden>${e(scene.reminder)}</h2>
    </div>
    <p data-cut-clue dir="auto">${e(scene.clue)}</p>
    <ol>${routes.map(path=>`<li><button type="button" data-choose-cut="${path}" aria-pressed="false" disabled>
      <span>${name(path)}</span><bdi>${e(scene[path])}</bdi></button></li>`).join('')}</ol>
    <div data-try-clock hidden>
      <button type="button" class="quiet" data-run-clock>Try ${movieWaitSeconds}-second timer</button>
      <span data-clock-left></span>
    </div>
    <details data-static-skip><summary>What if they skip?</summary><p dir="auto">${e(scene.reminder)}</p></details>
    <div data-cut-result aria-live="polite" aria-atomic="true">
      <p data-result-kind class="ms-kicker" hidden></p>
      ${outcomes.join('')}
    </div>
    <p data-wait-hint>The movie takes path ${name(scene.film)} after five seconds. Viewers can turn off the timer.</p>
  </section>`;
}

function cutNote(root,take,cut){
  return `<details data-keep-cut-note data-at-held>
    <summary>Record an observation at F${cut.frame}</summary>
    <form method="post" action="${root}/canvas">
      <input name="studioWork" type="hidden" value="${cutSubject(take.id,cut)}">
      <input name="id" type="hidden" value="${randomUUID()}">
      <label>What did you notice?
        <textarea name="brief" rows="3" required maxlength="1800" dir="auto" placeholder="What changed when you tried it?"></textarea>
      </label>
      <p>Save on the private project Canvas with this frame, rehearsal and approval. This sends no question to the crew.</p>
      <button type="submit" class="quiet">Save observation</button>
      <p role="status"></p>
    </form>
  </details>`;
}

export function cutPage({root,projectId,take,cut,opening,trial,films,staged,available,saved,history,discussion},e){
  const {scene,version,passage}=take;
  const {frame,assetId,asset,endings}=opening;
  const timings=[opening,trial];
  const {spots,...buttonsOnly}=cut;
  const points=picturePoints(spots);
  const review=root+cutReviewPath(take.id,buttonsOnly);
  const alternative=e(root+cutReviewPath(take.id,{...buttonsOnly,frame:trial.frame}));
  const gap=seconds(Math.abs(frame-trial.frame))+(trial.frame<frame?' earlier':' later');
  const total=2*(scene.reaction+scene.payoff);
  const story=root+'/story-lab/'+take.id;
  const board=opening.stage?root+'/actors/'+opening.stage.take+'/stage/'+opening.stage.id+'#story-frame-'+frame:
    root+'/content/storyboards/'+cut.board+'/1/reel?print='+asset.id+'#film';
  const compare=!opening.stage&&passage&&root+'/manuscript/'+passage.revision+'/compare?board='+cut.board+'&amp;take='+take.id+
    '&amp;frame='+frame+'&amp;review='+cut.review+'&amp;print='+asset.id;
  const play=id=>root+'/revisions/'+id+'/play';
  const controls=saved?`<a class="action" href="${play(saved)}">Open this playable cut</a>`:
    !available?'<p>Enable movie rendering and browser builds on the Studio host to make this cut.</p>':
    `<form action="${story}/cut" method="post" data-print-movie${endings?' data-finished-films':''}>
      ${pins(cut,e,[...keys,...(endings?endingKeys:[]),...(points?['spots']:[])])}
      <button data-make-movie class="action">Make private playable cut</button>
      <button data-stop-movie type="button" class="quiet" hidden>${endings?'Stop preparing':'Stop rendering'}</button>
      ${endings?'<progress hidden aria-label="Checking the three films"></progress>':`<progress max="${total}" value="0" hidden aria-label="Frames of both endings"></progress>`}
      <p role="status"></p>
    </form>`;
  return `<div class="ms ms-compare ms-cut-review" data-chapter-cut="${frame}" data-shot-start="${frame-opening.offset}">
    <nav aria-label="Cut navigation">${compare?`<a href="${compare}">← Compare</a>`:''}
      <a href="${board}">${compare?'':'← '}Original movie</a><a href="${story}">Take ${version}</a></nav>
    <header>
      <p class="ms-kicker">Playable cut · Private review${opening.stage?' · Film stage · Scene '+opening.stage.number:''}</p>
      <h1 dir="auto">${e(scene.title)}</h1>
    </header>
    <div class="ms-screening">
      <div>
        ${timings.map(({shot,frame:f,offset,sound,effects},i)=>`<div data-timing-label="${f}"${i?' hidden':''}>
          <h2>${i?'Trial · ':''}Shot ${shot} · F${f} · +${offset}</h2>
          <p>Keep ${f+1} ${f?'frames':'frame'} · ${seconds(f+1)} before the choice${effects?' · Pinned sound':sound?' · Clip sound':''}</p>
        </div>`).join('')}
        <video controls muted playsinline preload="auto" aria-label="${passage?'Chapter':'Film'} opening"
          src="/studio/library/assets/${assetId}/versions/${asset.id}/preview"></video>
        <div class="ms-line ms-transport">
          <button type="button" class="quiet" data-see-opening hidden>Watch opening</button>
          ${opening.sound||trial.sound?`<button type="button" class="quiet" data-opening-sound aria-label="${opening.effects||trial.effects?'Film sound':'Clip sound'}" aria-pressed="false" hidden>Sound off</button>`:''}
          <span role="status" data-last-picture></span>
        </div>
        <div data-timings role="group" aria-label="Compare when the player takes over" hidden>
          ${timings.map(({frame:f,sound},i)=>`<button type="button" class="quiet" data-timing="${f}" data-audio="${Boolean(sound)}"
            aria-pressed="${!i}">F${f}<span>${i?gap:'Held frame'}</span></button>`).join('')}
          <button type="button" class="quiet" data-both>Replay both</button>
        </div>
        <div data-at-held>
          <div data-check-guide hidden>
            <b data-check-name></b>
            <p data-check-prompt></p>
            <div class="ms-line">
              <button type="button" class="quiet" data-record-check>Record what I noticed</button>
              <button type="button" class="quiet" data-back-reply>Back to reply</button>
            </div>
          </div>
        </div>
        <div class="ms-line" data-at-held>
          <a data-ask-cut href="${root}/canvas?studioWork=${cutSubject(take.id,cut)}">Ask the crew about F${frame}</a>
          ${discussion?'<a href="#cut-notes">Read cut notes</a>':''}
        </div>
        <div data-at-held>
          <button type="button" class="quiet" data-place-cut hidden>${points?'Review or move choices':'Place choices on the picture'}</button>
          ${points?`<p>Choices on F${frame} · A ${points[0].join('%, ')}% · B ${points[1].join('%, ')}%</p>`:''}
        </div>
        ${cutNote(root,take,cut)}
      </div>
      <aside>
        ${choicePreview(scene,e,endings)}
        <div data-at-held>
          ${stageMenu({root,take,cut,staged,opening},e)}
          ${endingMenu({root,take,cut,films,opening},e)}
          <div data-save-reviewed>
            ${points?'<p>Players can tap the picture where both marks fit. The two buttons are always available.</p>':''}
            <p>${saved?'This cut is saved.':endings?`Keep these three films with the choices from take ${version} in a new revision.`:`Save the opening and both endings from approved take ${version} in a new revision.`} Your originals stay unchanged.</p>
            ${controls}
          </div>
        </div>
        <div data-at-trial hidden>
          <p>Trying F${trial.frame} · ${gap}. Can you still spot the clue? Your notes and saved cuts stay on their original frames.${points?' Place the actions again if you change frames.':''}</p>
          <a data-review-trial class="action" href="${alternative}">Review F${trial.frame}</a>
          <button class="quiet" type="button" data-return-check hidden>Back to F${frame} to record a note</button>
        </div>
      </aside>
    </div>
    ${discussion?`<div class="sl" data-at-held>${sceneNotes({project:{id:projectId},base:root+'/story-lab',take,discussion,cut},e)}</div>`:''}
    ${history.length?`<section class="ms-line" data-at-held><h2>Saved cuts from this ${endings?'selection':'pair'}</h2>
      ${history.map(row=>`<a href="${play(row.id)}">Through F${row.frame}${row.spots?` · A ${picturePoints(row.spots)[0].join(',')} · B ${picturePoints(row.spots)[1].join(',')}`:''}</a>`).join('')}
    </section>`:''}
  </div>${pictureEditor([scene.left,scene.right],e,{points,review})}<script type="module" src="/story-lab/cut-client.mjs"></script>`;
}
