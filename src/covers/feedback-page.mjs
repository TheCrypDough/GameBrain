function inbox(){
  return `<div class="cf-inbox">
    <label for="cf-file">Open a Vibe Package review</label>
    <input id="cf-file" data-cf-file type="file" accept=".json,application/json">
    <p>Choose the review JSON, up to 12 MiB. Studio matches the original image files, even after a shuffle. Only notes you keep leave this browser for your private project.</p>
  </div>`;
}

function actions(saved,archived,root){
  if(!saved)return `<div class="ct-bar">
    <button type="button" data-cf-save disabled>Keep selected notes</button>
    <button type="button" class="quiet" data-cf-clear>Close preview</button>
  </div>
  <p>Keeping notes saves a new review. Earlier copies stay available. Repeating the same selection reopens it with its last saved status.</p>`;
  return `<div class="ct-bar">
    ${archived?'':`<button type="button" data-cf-save disabled>Save progress</button>`}
    <a href="${root}/canvas?studioWork=feedback.${saved.id}" data-cf-crew>Draft a crew question</a>
  </div>
  <p data-cf-disclosure>The crew sees counts, open topics and the format. Your words, titles, artwork, marks and choice stay private.</p>
  <details data-cf-exchange>
    <summary>Send notes back to Vibe Package</summary>
    <p>Choose which notes to download. The JSON includes selected text, marks, status, original letters and image fingerprints. It excludes pictures, titles, rules and author details.</p>
    <p><strong>Vibe Package replaces its feedback list on import.</strong> Back up that review first. Use a copy with the original images in the original letter order. Text-only notes may receive a center pin there.</p>
    <button type="button" class="quiet" data-cf-download disabled>Download selected JSON</button>
  </details>`;
}

export function coverFeedbackContent({project,trial,digests,images,history,saved},e){
  const root='/studio/projects/'+project.id,back=root+'/content/covers/'+trial.id,path=back+'/feedback';
  const latest=history[0],archived=!!saved&&saved.id!==latest?.id;
  const cards=trial.cards.map((card,i)=>({title:card.title,digest:digests[i],
    url:`/studio/library/assets/${images[i].asset_id}/versions/${card.version}/preview`}));
  const info={path,cards,chosen:trial.pick,groups:saved?.groups,archived,parent:latest?.id??null};
  return `<div class="ed ct cf" data-cover-feedback="${e(JSON.stringify(info))}">
    <div class="ct-head">
      <a href="${back}" aria-label="Cover test ${trial.version} in ${e(project.title)}">← Cover test ${trial.version}</a>
      ${history.length?`<label><select aria-label="Saved reviews" data-cf-history>
        <option value="">New file</option>
        ${history.map(h=>`<option value="${h.id}"${h.id===saved?.id?' selected':''}>Review ${h.version}${h===latest?' · Latest':''}</option>`).join('')}
      </select></label>`:''}
    </div>
    <h1>Cover feedback</h1>
    ${saved?`<p class="cf-lead">${archived?'Earlier copy. Open the latest review to mark changes.':'Mark changes done, then save.'} <a href="${path}">Open another file</a></p>`:
      `${latest?`<p class="cf-lead"><a data-cf-latest href="${path}/${latest.id}">Return to review ${latest.version} →</a></p>`:''}${inbox()}`}
    <p role="status" data-cf-status></p><p role="alert" data-cf-error></p>
    <section data-cf-desk hidden aria-label="Inspect cover corrections">
      <div class="cf-desk">
        <div class="cf-picture">
          <div class="ct-bar">
            <h2 data-cf-title></h2><button type="button" class="quiet" data-cf-toggle>Hide mark</button>
          </div>
          <label data-cf-match hidden>Which title did they review?
            <select data-cf-target></select>
          </label>
          <div class="cf-screen"><div><img data-cf-image alt=""><canvas data-cf-mark aria-hidden="true"></canvas></div></div>
          <p data-cf-caption></p>
        </div>
        <div class="cf-reader">
          <label>Reviewer’s note <select data-cf-note></select></label>
          <div class="ct-bar">
            <button type="button" class="quiet" data-cf-prev>Previous</button>
            <span data-cf-position></span>
            <button type="button" class="quiet" data-cf-next>Next</button>
          </div>
          <div class="cf-comment">
            <h2 data-cf-topic></h2>
            <p data-cf-text dir="auto"></p>
            ${saved&&!archived?`<button type="button" class="quiet" data-cf-resolve>Mark done</button>`:''}
          </div>
          <div class="ct-bar">
            <label><input data-cf-include type="checkbox"> ${saved?'Include in download':'Keep this note'}</label>
            <button type="button" class="quiet" data-cf-all>Select all matched</button>
          </div>
          ${actions(saved,archived,root)}
        </div>
      </div>
    </section>
    <noscript>Enable JavaScript to open and compare notes on the original pictures.</noscript>
    <script type="module" src="/covers/feedback-client.mjs"></script>
  </div>`;
}
