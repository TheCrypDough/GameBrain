import {formats} from './model.mjs';

export function coverTrialContent({project,trial,from,images,history,next},e){
  const root='/studio/projects/'+project.id,path=root+'/content/covers';
  const info={root,path,trial,next,images:images.map(({id,asset_id,sha256,title,label})=>({id,asset_id,sha256,title,label}))};
  const selected=trial?.cards[trial.pick];
  return `<div class="ed ct" data-project-name="${e(project.title)}" data-cover-trials="${e(JSON.stringify(info))}">
    <div class="ct-head">
      <a class="back" href="${root}/content">← ${e(project.title)} · Content Studio</a>
      <div data-ct-nav>
        ${history.length?`<label>Saved tests <select data-ct-history><option value="">New comparison</option>
        ${history.map(h=>`<option value="${h.id}"${h.id===trial?.id?' selected':''}>Test ${h.version}</option>`).join('')}</select></label>`:''}
        <a href="${root}/art-direction">Art Direction</a>
      </div>
    </div>
    <h1 data-ct-heading>Compare covers</h1>
    <p data-ct-intro>What would make you stop scrolling? Compare two to four pictures and titles at reading size.</p>
    ${images.length?`<div data-ct-work hidden>
      <div class="ct-bar">
        <label>Preview size <select data-ct-format>${Object.entries(formats).map(([key,f])=>
          `<option value="${key}">${f.name} · ${f.width} px</option>`).join('')}</select></label>
        <button type="button" class="quiet" data-ct-glance aria-pressed="false">Blur pictures</button>
        <button type="button" data-ct-shuffle disabled>Shuffle &amp; choose</button>
        <button type="button" data-ct-back class="quiet" hidden>Change options</button>
      </div>
      <div data-ct-setup>
        <div class="ct-bar">
          <label for="ct-image">Pinned artwork</label>
          <select id="ct-image" data-ct-image>
            ${images.map(f=>`<option value="${f.id}">${e(f.title)} · ${e(f.label)}</option>`).join('')}
          </select>
          <button type="button" data-ct-add>Add option</button>
        </div>
        <p>Add the same picture twice to test two titles. Mark the subject on the full image to check each crop.</p>
        <div class="ct-set" data-ct-cards></div>
      </div>
      <div class="ct-stage" data-ct-stage>
        <h2 tabindex="-1" data-ct-prompt>At a glance</h2>
        <div class="ct-tiles" data-ct-tiles></div>
      </div>
      <div class="ct-result" data-ct-result hidden>
        <h2 tabindex="-1" data-ct-answer></h2>
        <p data-ct-winner dir="auto"></p>
        <div data-ct-verdict>
          <label for="ct-reason">What caught your eye first?</label>
          <textarea id="ct-reason" data-ct-reason rows="3" maxlength="600" autocomplete="off" placeholder="The flare was still visible on a small screen."></textarea>
          <button type="button" data-ct-save>Save my choice</button>
          <button type="button" data-ct-retry class="quiet">Pick again</button>
        </div>
        ${selected?`<div data-ct-saved>
          <p dir="auto">${e(trial.note)}</p>
          <div class="ct-bar">
            ${from?`<a data-ct-frame href="${root}/content/frame-notes/${from.movie}?cover=${trial.id}">Watch frame ${from.frame} in context</a>`:''}
            <a data-ct-review href="${root}/art-direction/${selected.version}">Review the chosen artwork →</a>
            <a data-ct-feedback href="${path}/${trial.id}/feedback">Review cover notes</a>
            <a data-ct-crew href="${root}/canvas?studioWork=covers.${trial.id}">Draft a crew question</a>
            <button type="button" class="quiet" data-ct-sheet>Download comparison</button>
            <button type="button" class="quiet" data-ct-again>Try a variation</button>
          </div>
          <p>The crew gets the format, counts and choice letter. The PNG includes artwork and proposed titles. Check rights before sharing.</p>
        </div>`:''}
        <p>This is your preference. Art approval and publishing are separate decisions.</p>
      </div>
      <p data-ct-status role="status"></p>
      <p data-ct-warning role="alert"></p>
    </div>
    <noscript>Enable JavaScript to compare your pinned artwork.</noscript>`:
    `<div class="ct-empty"><h2>Start with one picture</h2>
      <p>Pin a PNG, JPEG or WebP up to 4 MiB. You can compare two different titles on one image.</p>
      <a href="${root}#project-assets">Open project assets</a> · <a href="${root}/art-direction">Art Direction</a></div>`}
    <script type="module" src="/covers/client.mjs"></script>
  </div>`;
}
