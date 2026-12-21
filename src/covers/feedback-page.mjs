import {tools} from '../frame-notes/notes.mjs';
import {letter,topics} from './feedback.mjs';

function composer(cards,chosen,e){
  const options=items=>Object.entries(items).map(([value,label])=>`<option value="${value}">${e(label)}</option>`).join('');
  return `<section data-cf-compose hidden aria-labelledby="cw-title">
    <div class="ct-bar">
      <h2 id="cw-title">Write cover notes</h2>
      <button data-cw-exit type="button" class="quiet">Back</button>
    </div>
    <div class="cf-desk">
      <div class="cf-picture">
        <label>Cover and title
          <select data-cw-card>${cards.map(({title},i)=>`<option value="${i}"${i===chosen?' selected':''}>${letter(i)} · ${e(title)}</option>`).join('')}</select>
        </label>
        <div class="cf-screen"><div>
          <img data-cw-image alt="">
          <canvas data-draw tabindex="0" role="img" aria-label="Draw on the cover" aria-describedby="cw-help"></canvas>
        </div></div>
        <div class="ct-bar cw-tools">
          <label>Mark <select data-tool>${options(tools)}</select></label>
          <button class="quiet" type="button" data-undo>Undo</button>
          <button class="quiet" type="button" data-centre>Add point</button>
          <span data-count hidden></span>
        </div>
        <small id="cw-help">One mark per note. Tap for a point or drag to draw. Use arrows to move, Enter to start and finish, and Escape to cancel.</small>
      </div>
      <div class="cf-reader">
        <label>Topic <select data-cw-topic>${options(topics)}</select></label>
        <p data-cw-hint id="cw-hint"></p>
        <label>What should change?
          <textarea data-cw-text dir="auto" rows="3" maxlength="2000" autocomplete="off"
            placeholder="Move the title left so the face stays clear." aria-describedby="cw-hint"></textarea>
        </label>
        <div class="ct-bar">
          <button data-cw-add type="button" disabled>Add to review</button>
          <button data-cw-discard type="button" class="quiet" hidden>Discard draft</button>
        </div>
        <section class="cw-review" aria-labelledby="cw-batch">
          <h2 id="cw-batch" data-cw-batch>Review draft</h2>
          <ol data-cw-list></ol>
          <p data-cw-empty>Check your notes here before saving them to this private project.</p>
          <div data-cw-conflict hidden role="status">
            <strong>Another review was saved.</strong>
            <p>Your draft is still here. Check the other review, then save yours as a separate version.</p>
            <a data-cw-latest target="_blank" rel="noopener noreferrer"></a>
          </div>
          <button data-cw-finish type="button" disabled>Save review</button>
        </section>
      </div>
    </div>
  </section>`;
}

function inbox(){
  return `<div class="cf-inbox">
    <button type="button" data-cf-write>Write cover notes</button>
    <small>Pick a title and draw on the original picture. Each mark stays with its own option.</small>
    <span>or</span>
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
    <summary>${saved.groups[0]?.authored?'Download for':'Send notes back to'} Vibe Package</summary>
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
        <option value="">New review</option>
        ${history.map(h=>`<option value="${h.id}"${h.id===saved?.id?' selected':''}>Review ${h.version}${h===latest?' · Latest':''}</option>`).join('')}
      </select></label>`:''}
    </div>
    <h1>Cover feedback</h1>
    ${saved?`<p class="cf-lead">${archived?'Earlier copy. Open the latest review to mark changes.':'Mark changes done, then save.'} <a href="${path}">Start another review</a></p>`:
      `${latest?`<p class="cf-lead"><a data-cf-latest href="${path}/${latest.id}">Return to review ${latest.version} →</a></p>`:''}${inbox()}`}
    <p role="status" data-cf-status></p><p role="alert" data-cf-error></p>
    ${saved?'':composer(cards,trial.pick,e)}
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
          <label>${saved?.groups[0]?.authored?'Your note':'Reviewer’s note'} <select data-cf-note></select></label>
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
