import {randomUUID} from 'node:crypto';
import {quickPass} from '../content-shelf-page.mjs';

import {screenTime} from '../content-clock.mjs';

function history(path,{rows,before,more},e){
  const home=path+'/content',base=home+'/assembly';
  return `<article class="cs-home as-history">
    <header>
      <div><a class="back" href="${home}">← Content Studio</a><h1>Saved drafts</h1></div>
      <nav aria-label="Drafts"><a href="${home}/footage">Project footage</a><a href="${base}">New sequence →</a></nav>
    </header>
    <p>${rows.length?'Reopen any sequence. Saving your changes keeps both drafts.':
      'No drafts here yet. Add clips in Make a rough cut and choose Save draft.'}</p>
    <ol>${rows.map(row=>`<li>
      <a data-as-resume href="${base}?draft=${row.id}">
        <span>Draft ${row.number}</span><b dir="auto">${e(row.title)}</b>
        <small>${row.count} ${row.count===1?'shot':'shots'} · ${screenTime(row.duration)} · ${row.format==='portrait'?'9:16':'16:9'} · ${row.created.slice(0,10)}</small>
      </a>
      ${row.earlier?`<a class="as-from" href="${base}?draft=${row.parent}">From draft ${row.earlier}</a>`:''}
    </li>`).join('')}</ol>
    <nav aria-label="Draft pages">
      ${before?`<a href="${base}?drafts">Latest drafts</a>`:''}
      ${more?`<a href="${base}?drafts=${rows.at(-1).number}">Earlier drafts →</a>`:''}
    </nav>
  </article>`;
}

export function assemblyPage(path,model,e,formats){
  if(model.history)return history(path,model.history,e);
  const files=model.files.map(v=>`<option data-size="${v.size}" data-title="${e(v.title)}"
    data-media="/studio/library/assets/${e(v.asset_id)}/versions/${e(v.id)}/preview"
    value="${e(v.id)}"${model.first===v.id?' selected':''}>${e(v.title)} · ${e(v.label)}</option>`).join('');
  const back=`<header>
    <div><a class="back" href="${path}/content">← Content Studio</a><h1>Make a rough cut</h1></div>
    <nav aria-label="Rough cut"><a href="${path}/content/assembly?drafts" target="_blank" rel="noopener">Saved drafts ↗</a><a href="${path}/content/footage" target="_blank" rel="noopener">Find footage ↗</a><a href="/studio/library">Library</a><a href="${path}/workspace?job=cut">Plan with the editor ↗</a></nav>
  </header>`;
  if(!files)return `<article class="cs-home">${back}
    <section class="cs-path">
      <h2>Start with footage</h2>
      <p>Pin an MP4 or WebM video to this project in the Library. You can use different moments of the same take.</p>
      <a class="action" href="/studio/library">Open Library →</a>
      <a class="cs-link" href="${path}/content/storyboards">Storyboard first</a>
    </section>
  </article>`;
  return `<article class="cs-home" data-as-room data-draft-request="${randomUUID()}"${model.saved?` data-parent="${model.saved.id}"`:''}${model.first?' data-whole':''}${model.draft?` data-selection="${e(JSON.stringify(model.draft))}" data-logged="${e(JSON.stringify(model.labels))}"`:''} data-limits="${e(JSON.stringify(model.limits))}" data-request="${randomUUID()}" data-home="${path}/content">
    ${back}
    <fieldset class="as-desk" data-as-desk>
      <legend>Assemble pinned clips</legend>
      <div class="as-grid">
        <section class="as-left">
          <div data-as-source>
            <label>Pinned video<select data-as-file>${files}</select></label>
            <video data-as-movie preload="metadata" aria-label="Original video, including any source audio" controls playsinline></video>
            <p class="as-clock"><output data-as-current></output><span data-as-duration></span></p>
            <div class="as-marks">
              <label>In · seconds<input type="number" min="0" step="0.001" inputmode="decimal" data-as-start disabled></label>
              <label>Out · seconds<input type="number" min="0.1" step="0.001" inputmode="decimal" data-as-end disabled></label>
              <button type="button" class="quiet" data-as-in disabled>Start here</button>
              <button type="button" class="quiet" data-as-out disabled>End here</button>
            </div>
            <div class="cs-actions">
              <button type="button" class="quiet" data-as-all disabled>Whole clip</button>
              <button type="button" class="quiet" data-as-check disabled>Play trim</button>
              <button type="button" class="action" data-as-add disabled>Add shot</button>
              <button type="button" class="quiet" data-as-cancel hidden>Cancel edit</button>
            </div>
            <p role="status" data-as-tip></p>
            <button class="quiet" type="button" data-as-retry hidden>Check video again</button>
          </div>
          <div data-as-pass hidden>
            <button class="quiet" type="button" data-as-back>← Back to trimming</button>
            ${quickPass([],1,e)}
            <p class="cs-caption">Picture only. Check pacing here. The cut editor keeps the original sound available.</p>
          </div>
        </section>
        <section class="as-edit">
          ${model.saved?`<p data-as-opened>Draft ${model.saved.number}${model.saved.earlier?` · <a href="${path}/content/assembly?draft=${model.saved.parent}" target="_blank" rel="noopener">From draft ${model.saved.earlier} ↗</a>`:''}</p>`:model.draft?'<p>From Project footage · Edit, move or remove a shot before saving.</p>':''}
          <div class="as-heading"><h2>Sequence</h2><output data-as-count></output></div>
          <p data-as-empty>${model.first&&!model.draft?'Your whole shot is selected. Trim it or add it to start the cut.':'Choose the part of the video you want, then add your first shot. The initial selection is up to three seconds.'}</p>
          <ol data-as-order aria-label="Ordered shots"></ol>
          <div class="cs-actions">
            <button type="button" class="quiet" data-as-review disabled>Watch sequence</button>
            <button type="button" class="quiet" data-as-undo disabled>Undo</button>
          </div>
          <div class="as-save">
            <label>Cut title<input type="text" maxlength="100" autocomplete="off" data-as-title value="${e(model.saved?.title??'')}"></label>
            <label>Frame format<select data-as-format>${formats}</select></label>
            <div class="cs-actions">
              <button type="button" class="quiet" data-as-draft disabled>${model.saved?'Save new draft':'Save draft'}</button>
              <button type="button" class="action" data-as-save disabled>Create cut</button>
            </div>
            <p>${model.saved?'Save changes as a new draft to keep this version.':'Save a draft to resume later on any signed-in device.'} Create cut opens a separate timeline.</p>
          </div>
        </section>
      </div>
    </fieldset>
    <p data-as-status role="status"></p>
  </article><script type="module" src="/assembly/desk.mjs"></script>`;
}
