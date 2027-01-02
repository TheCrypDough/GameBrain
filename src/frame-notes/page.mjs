import {categories,rates,tools} from './notes.mjs';

const button=(name,label,extra='')=>`<button type="button" class="quiet" data-${name} ${extra}>${label}</button>`;
const options=choices=>Object.entries(choices).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
function index(videos,base,e){
  return `<div class="fn-index"><h1>Frame notes</h1>
    <p>Pause on a moment, point out what to change and send the timing to your crew.</p>
    ${videos.length?`<h2>Choose a pinned video</h2>
      <ul>${videos.map(v=>`<li><a href="${base}/${v.id}"><span><strong>${e(v.title)}</strong> · ${e(v.label)}</span>
        <span>${v.revision?'Pass '+v.revision:'Start review'} →</span></a></li>`).join('')}</ul>`:
      `<h2>Bring in the first shot</h2><p>Pin an MP4 or WebM in this project. A gameplay capture, rehearsal or finished film all work.</p>
       <a class="button" href="/studio/library">Choose a video in Library</a>`}</div>`;
}
function stillDialog(root){
  return `<dialog class="fn-still" data-still-dialog aria-labelledby="fn-still-title">
    <h2 id="fn-still-title" data-still-title tabindex="-1" autofocus>Cover still</h2>
    <img data-still-image alt="Paused video without review marks" hidden>
    <p data-still-info role="status"></p>
    <p data-still-error role="alert"></p>
    <div class="fn-line">
      <button type="button" data-keep-still hidden>Save still</button>
      <a class="button" data-compare-stills href="${root}/content/covers" hidden>Compare covers</a>
      <a data-still-review href="${root}/art-direction" hidden>Review artwork</a>
      ${button('close-still','Back to video')}
    </div>
  </dialog>`;
}
function matchDialog(cuts,marked,e){
  return `<dialog class="fn-still fn-match" data-match aria-labelledby="fn-match-title">
    <div class="fn-line">
      <h2 id="fn-match-title">Check another cut</h2>
      ${button('match-close','Close')}
    </div>
    <p data-match-note dir="auto"></p>
    <div class="fn-line">
      <label ${cuts.length===1?'hidden':''}>Compare with
        <select data-match-version>${cuts.map(c=>`<option value="${e(c.movie)}">Edit v${c.version}</option>`).join('')}</select>
      </label>
      <div data-match-source role="status"></div>
    </div>
    <p data-match-error role="alert"></p>
    <div class="fn-pair">
      <div data-match-original></div>
      <div data-match-other></div>
    </div>
    <div class="fn-line">
      <small>Note stays on v${marked}.</small>
      <a data-match-review hidden>Review this change</a>
      <a data-match-open hidden></a>
    </div>
  </dialog>`;
}

function transport(locked,canStill){
  return `<div class="fn-line fn-controls" data-transport>
    ${button('play','Play')}${button('back','−1','aria-label="Previous frame"')}${button('next','+1','aria-label="Next frame"')}
    <label class="fn-jump">Frame <input data-jump type="number" aria-label="Frame number" min="0" step="1" inputmode="numeric" value="0"></label>
    <span data-time>Loading…</span>
    ${button('listen','Replay cue','disabled title="Listen either side, then return to this frame"')}
  </div>
  <div class="fn-scrub"><input data-seek type="range" aria-label="Video frame" min="0" max="0" value="0">
    <canvas data-ticks height="10" aria-hidden="true"></canvas></div>
  <div class="fn-line fn-rate">${locked?'':`<label>Review fps <select data-rate>${rates.map(rate=>
    `<option value="${rate}">${Number(rate.toFixed(3))}</option>`).join('')}</select></label>`}
    ${canStill?button('still','Try as cover','disabled aria-haspopup="dialog"'):''}
    <small data-clock></small><a data-return hidden></a></div>`;
}
function form(){
  return `<form data-correction method="post" autocomplete="off" inert>
    <div class="fn-line"><h2 data-heading>Add a note</h2>
      <label>Topic <select name="category" disabled>${options(categories)}</select></label></div>
    <label for="fn-text">What should change?</label>
    <textarea disabled id="fn-text" name="correction" rows="3" maxlength="1000" placeholder="Let the footstep land before the cut." aria-describedby="fn-error"></textarea>
    <div class="fn-line"><button disabled type="submit" data-save>Save note</button>${button('discard','Discard draft','hidden')}</div>
    <small data-help>Saving keeps the previous pass. Only you decide what to share.</small>
  </form>`;
}
function exchange(pass){
  return `<details class="fn-exchange"><summary>Exchange notes</summary>
    <p>Vibe Note v1 · Video. A download includes every saved correction, mark and status, plus a video fingerprint. It leaves out footage and private filenames.</p>
    ${pass?`<div class="fn-line">${button('export','Download JSON') + button('plain','Download text')}</div>`:''}
    <label data-pick>Preview Vibe notes <input type="file" accept=".json,application/json" disabled data-upload></label>
    <p data-result role="status"></p>
    <div data-preview hidden>
      <p>Check each moment against this cut. Quotes, authors, frame images and style rules stay out. Only selected notes will be saved.</p>
      <div data-incoming></div>
      <div class="fn-line">${button('accept','Save selected') + button('cancel','Cancel import')}</div>
    </div>
  </details>`;
}
function review(view,base,root,e){
  const {file,pass,source,versions,clock}=view;
  const path=base+'/'+file.id;
  const archived=pass&&pass.id!==versions[0].id;
  const canStill=view.canStill&&!archived;
  const canCheck=!!view.cuts?.length;
  const info={path,clock,source,pass,coverFrame:view.cover?.frame,digest:file.sha256,name:file.filename,webm:file.preview==='video/webm',archived:!!archived};
  return `<div data-frame-notes="${e(JSON.stringify(info))}">
    <div class="fn-line fn-top">
      <div><h1>Frame notes</h1><p>${e(file.title)} · ${e(file.label)}</p></div>
      <div class="fn-line">
        ${view.cover?`<a data-cover-back href="${root}/content/covers/${view.cover.trial}">← Cover choice · Frame ${view.cover.frame}</a>`:''}
        <a href="${base}">Change video</a>
        ${view.screening?`<a data-open-screen href="${path}/screen">${view.screening.id?'Screening details':'Review on Canvas'}</a>`:''}
        ${pass?`<label>Review <select data-history>${versions.map(v=>`<option value="${v.id}"${v.id===pass.id?' selected':''}>Pass ${v.version}</option>`).join('')}</select></label>`:''}
      </div>
    </div>
    ${archived?`<p class="fn-old">You’re viewing a previous pass. <a href="${path}">Open the latest to make changes</a>.</p>`:''}
    <div class="fn-work">
      <section class="fn-watch" aria-label="Review picture">
        <div class="fn-stage">
          <div class="fn-picture">
            <video playsinline preload="auto" aria-label="Review video" src="/studio/library/assets/${file.asset_id}/versions/${file.id}/preview"></video>
            <canvas data-draw ${archived?'':'tabindex="0"'} role="img" aria-label="${archived?'Review marks':'Draw on the paused frame'}" aria-describedby="fn-instructions"></canvas>
          </div>
        </div>
        ${transport(clock,canStill)}
        <div class="fn-line fn-tools" data-tools ${archived?'hidden':''}>
          <label>Draw <select data-tool>${options(tools)}</select></label>
          ${button('undo','Undo mark')}
          <span data-count></span>
          ${button('centre','Add point','title="Add a point at the centre or at the last cursor position."')}
        </div>
        <small id="fn-instructions" ${archived?'hidden':''}>Tap for a point or drag to draw. On the picture, move with arrow keys and press Enter to start and finish. Escape cancels.</small>
        <p data-state role="status"></p>
      </section>
      <section class="fn-side" aria-label="Review notes">
        <p id="fn-error" role="alert"></p>
        ${archived?'':button('rescue','Download unsaved pass','hidden title="Includes this draft and all saved corrections, marks, status and video fingerprint."')}
        <div data-read hidden><div class="fn-line"><h2 data-read-title></h2><b data-resolved></b></div>
          <p data-message dir="auto"></p><small data-range hidden></small>
          ${canCheck?button('check-cut','Check another cut','hidden aria-haspopup="dialog"'):''}
          <div class="fn-line" data-actions>${button('revise','Edit note')+button('resolve','Mark done')+button('new','New note')}</div>
          ${pass?`<a href="${root}/canvas?studioWork=notes.${pass.id}" data-crew>Draft a crew question →</a>
            ${button('focus','Set as crew focus','hidden')}
            <small data-disclosure>The crew draft uses this frame, topic, approximate area and status. No words, drawings or video are sent.</small>`:''}
        </div>
        ${archived?'':form()}
        <div><div class="fn-line"><h2>Notes <span data-total></span></h2>
          <label><input type="checkbox" data-open> Open only</label></div>
          <p data-empty></p><ol data-list></ol></div>
        ${exchange(pass)}
      </section>
    </div>
    ${canStill?stillDialog(root):''}
    ${canCheck?matchDialog(view.cuts,source.edit.version,e):''}
    <noscript>Enable JavaScript to review the pinned movie.</noscript>
    <script type="module" src="/frame-notes/client.mjs"></script>
  </div>`;
}
function screening(root,{pin,current},e){
  const path=root+'/content/frame-notes/'+pin.id;
  const format=pin.preview==='video/mp4'?'MP4':'WebM';
  return `<div class="copy-review" data-pin-review>
    <a href="${path}">← Frame notes</a>
    <h1>Private screening <span>· ${e(pin.title)}</span></h1>
    <div class="copy-pair">
      <section>
        <video preload="metadata" playsinline controls class="review-video" aria-label="Pinned video"
          src="/studio/library/assets/${pin.asset_id}/versions/${pin.id}/preview"></video>
        <p class="meta" dir="auto">${e(pin.label)} · ${format} · ${(pin.size/1048576).toFixed(2)} MiB</p>
        <details><summary>Credit and usage</summary>
          <p dir="auto">${e(pin.credit||'Check the source credit.')}</p>
          <p dir="auto">${e(pin.rights||'Confirm your rights to this recording.')}</p>
        </details>
      </section>
      <section class="panel">
        ${current?`<h2>${e(current.label)}</h2>
        <p>This exact file is already on Canvas. Continue the discussion or prepare a copy for someone to review.</p>
        <a class="action" href="${root}/canvas?revision=${current.id}">Open on Canvas</a>
        <p><a href="${root}/finish?revision=${current.id}">Finish &amp; share</a></p>`:
        `<h2>What should viewers look for?</h2>
        <p>Save the original video as a private Canvas version. You can ask for feedback and compare it with another cut.</p>
        <form method="post" action="${path}/screen">
          <input type="hidden" name="digest" value="${pin.sha256}">
          <label>Revision name<input name="label" maxlength="80" required placeholder="Gallery climb · first pass"></label>
          <label>Review question (optional)
            <textarea name="focus" maxlength="600" rows="3" placeholder="When did you notice the open door?"></textarea></label>
          <label class="check"><input type="checkbox" required name="confirm" value="yes">
            I can use the whole recording, including sound and file metadata, for this review. Keep an independent copy even if I unpin it.</label>
          <button class="action">Save private screening</button>
        </form>`}
        <p class="meta">Drawings, review notes and separate caption files stay with their sources. Nothing is sent or published.</p>
      </section>
    </div>
  </div>`;
}

export function frameNoteContent(view,e){
  const root='/studio/projects/'+view.project.id,base=root+'/content/frame-notes';
  if(view.screen)return screening(root,view.screen,e);
  return `<div class="ed fn"><a class="back" href="${root}/content">← ${e(view.project.title)} · Content Studio</a>
    ${view.file?review(view,base,root,e):index(view.videos,base,e)}</div>`;
}
