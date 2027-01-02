import {e,layout} from '../studio-pages.mjs';

function history(path,{saved,versions,expired}){
  if(!saved)return '';
  const rows=new Map(versions.map(x=>[x.id,x.number]));
  const previous=rows.get(saved.previous);
  const older=saved.id!==versions[0].id;
  return `<section class="story-history">
    <strong>Private version ${saved.number}${previous?' · from '+previous:''}</strong>
    <details><summary>Saved versions (${versions.length})</summary>
      <ol>${versions.map(x=>`<li><a ${x.id===saved.id?'aria-current="page" ':''}href="${path}/story?draft=${x.id}">${x.number} · <bdi>${e(x.title)}</bdi></a></li>`).join('')}</ol>
    </details>
    ${older?`<p>Editing an earlier opening. Changes make a new version. <a href="${path}/story">Return to latest</a></p>`:''}
    ${expired?'<p class="notice">The approved scene changed. Your written opening is still here. Pick a current scene before saving or downloading.</p>':''}
  </section>`;
}

export function samplerPage(p,take,choices,view,printable){
  const {saved,versions,expired}=view;
  const root='/studio/projects/'+p+'/content/takes/';
  const path=root+take.id;
  const back=root+take.board+'/'+take.version+'/'+take.shot+'#take-'+take.id;
  const duration=(take.end_ms-take.start_ms)/1000;
  return layout('Make an offline story',`<div class="world-picker world-sampler">
    <a class="back" href="${back}">← Back to ${e(take.slate)}</a>
    <h1 class="world-heading">Make an offline story</h1>
    <p>Let someone read the opening, watch the clip and play through the scene. One HTML file works without an account or a connection.</p>
    ${history(path,view)}
    ${!take.pinned?'<p class="notice">Your words are still here. Pin this clip again to save a version or download a copy.</p>':''}
    <figure><video controls playsinline aria-label="Chosen clip" data-preview="${path}/rehearse" hidden></video>
      <figcaption><span>${e(take.slate)} · ${duration} s</span>
        <button type="button" class="quiet" data-load${printable?'':' hidden'}>Check the clip</button>
      </figcaption><p data-note role="status"></p></figure>
    <form action="${path}/story" method="post" class="review" data-make data-latest="${versions[0]?.id??''}" data-previous="${saved?.id??''}" data-print="${printable}" data-pinned="${!!take.pinned}">
      <label>Story title<input dir="auto" name="title" maxlength="120" required value="${e(saved?.title??'')}"></label>
      <label>Credit · optional<input dir="auto" name="credit" maxlength="120" value="${e(saved?.credit??'')}"></label>
      <label>Opening<textarea dir="auto" name="passage" maxlength="4000" required rows="6" placeholder="What happens just before the clip?">${e(saved?.passage??'')}</textarea></label>
      <div class="world-game">
        <label>What can they play?<select name="choice" data-choice disabled data-initial="${saved?.choice??''}" data-review="${saved?.decision??''}">
          ${expired?'<option selected value="expired" disabled>Choose a current scene</option>':''}
          <option value="">Signal Keeper · switch puzzle</option>
          ${choices.map(x=>`<option value="${x.id}"${!expired&&saved?.choice===x.id?' selected':''}>${e(x.title)} · v${x.version}</option>`).join('')}
        </select></label>
        <small>To use your own endings, first approve a scene in <a href="/studio/projects/${p}/story-lab" target="_blank" rel="noopener">Story Lab ↗</a>. Reload this page before filling it out.</small>
        <div class="row" data-reading hidden>
          <button type="button" class="quiet" data-insert>Use approved book passage</button>
          <button type="button" class="quiet" data-undo hidden>Undo</button>
        </div>
        <p role="status" data-cue></p>
      </div>
      <fieldset data-route disabled hidden><legend>Included in the file</legend>
        <input type="hidden" name="decision">
        <dl></dl>
        <label><input type="checkbox" name="includeChoices" required value="include">
          Include these lines, the film route and both outcomes.</label>
      </fieldset>
      <fieldset data-train><legend>Signal Keeper</legend>
      <label>At dawn · optional<textarea name="ending" dir="auto" maxlength="600" rows="3" placeholder="What changes when the last train arrives?">${e(saved?.ending??'')}</textarea></label>
      <p>The player guides three trains home. Finishing reveals your last lines. Anyone with the file can also inspect them.</p>
      </fieldset>
      <button type="button" class="quiet" data-keep-story disabled>Save private version</button>
      <p class="muted">Save to reopen or edit this story. Downloading alone leaves your changes unsaved.</p>
      <label><input type="checkbox" name="consent" value="include" required>
        Include these words and the entire trimmed clip with visible text and sound. I have permission to use them.</label>
      <button class="action" data-download disabled>Download offline story</button>
      <p data-result role="status"></p>
      <p class="muted">No page is published or sent to anyone. A file you give someone can be copied.</p>
    </form>
    <script type="module" src="/worlds/make.js"></script>
    <script type="module" src="/worlds/scene.mjs"></script>
  </div>`,'studio');
}
