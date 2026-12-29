import {requestPanel} from './review-page.mjs';

export function shelf(root,{saved,history,recent,canKeep,canPrint,crew},e){
  const base=root+'/content/frames/animate',query=crew?'?from='+crew.id:'';
  const row=r=>`<a href="${base}/${r.id}${query}"${r.id===saved?.id?' aria-current="page"':''}>
    ${e(r.name)} · v${r.edition} · ${r.poses} poses · ${r.frames}f at ${r.fps} FPS</a>`;
  const prior=recent.filter(r=>r.family!==saved?.family);
  const timing=saved?.mission?`<a href="${root}/workspace/${saved.workflow}">Team timing · ${e(saved.mission.slice(0,8))}</a>`:'';
  return `<section class="lt-library" data-project-desk data-root="${root}" data-active="${saved?.id??''}"
    data-credit="${e(JSON.stringify(saved?.mission?{workflow:saved.workflow,mission:saved.mission}:null))}">
    <div class="lt-row">
      ${recent.length?`<details><summary>Saved takes</summary>
        <nav>${history.map(row).join('')}${prior.map(row).join('')}</nav></details>`:''}
      ${saved?`<strong>${e(saved.name)} · v${saved.edition}</strong>${timing}
        <a href="${base}${query}">New take</a>`:''}
      ${canKeep?`<details class="lt-keep"><summary>${saved?'Save a new version':'Save to project'}</summary>
        <form data-keep>
          <label>Take name<input name="title" maxlength="72" required value="${e(saved?.name??'')}"></label>
          <p>Save prepared pictures and timing on your Studio host. Other versions stay available.</p>
          <button class="action" data-commit disabled>Save to Studio</button>
        </form></details>`:
        '<span class="lt-muted">Enable the Library on your Studio host to keep takes here.</span>'}
    </div>
    ${saved?`<div data-film-controls data-printer="${canPrint?'yes':'no'}"
      data-short="${saved.frames*10<saved.fps?'yes':'no'}" data-initial="${e(JSON.stringify(saved.movie))}">
      <div class="lt-row"><span data-version></span>
        <button class="action" data-print hidden>Print and pin MP4</button>
        <a data-play-level href="${root}/levels?drawing=take.keep.${saved.id}" hidden>Play as this take →</a>
        <button class="quiet" data-pin hidden>Pin movie</button>
        <button class="quiet" data-cut hidden>Start rough cut</button>
        <a data-sound-edit-link hidden>Add sound</a>
        <a data-edit hidden>Open rough cut</a><a data-download-movie download hidden>Download MP4</a>
      </div>
      <p class="lt-muted" data-film-hint></p>
      ${requestPanel(saved)}
      <details data-film-view hidden><summary>Watch the saved print</summary>
        <video data-watch controls playsinline preload="none" aria-label="Saved silent movie"></video>
      </details>
    </div>`:''}
  </section>`;
}
