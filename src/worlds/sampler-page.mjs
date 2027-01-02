import {e,layout} from '../studio-pages.mjs';

export function samplerPage(p,take,choices){
  const root='/studio/projects/'+p+'/content/takes/';
  const path=root+take.id;
  const back=root+take.board+'/'+take.version+'/'+take.shot+'#take-'+take.id;
  const duration=(take.end_ms-take.start_ms)/1000;
  return layout('Make an offline story',`<div class="world-picker world-sampler">
    <a class="back" href="${back}">← Back to ${e(take.slate)}</a>
    <h1 class="world-heading">Make an offline story</h1>
    <p>Let someone read the opening, watch the clip and play through the scene. One HTML file works without an account or a connection.</p>
    <figure><video controls playsinline aria-label="Chosen clip" data-preview="${path}/rehearse" hidden></video>
      <figcaption><span>${e(take.slate)} · ${duration} s</span>
        <button type="button" class="quiet" data-load>Check the clip</button>
      </figcaption><p data-note role="status"></p></figure>
    <form action="${path}/story" method="post" class="review" data-make>
      <label>Story title<input dir="auto" name="title" maxlength="120" required></label>
      <label>Credit · optional<input dir="auto" name="credit" maxlength="120"></label>
      <label>Opening<textarea dir="auto" name="passage" maxlength="4000" required rows="6" placeholder="What happens just before the clip?"></textarea></label>
      <div class="world-game">
        <label>What can they play?<select name="choice" data-choice disabled>
          <option value="">Signal Keeper · switch puzzle</option>
          ${choices.map(x=>`<option value="${x.id}">${e(x.title)} · v${x.version}</option>`).join('')}
        </select></label>
        <small>To use your own endings, first approve a scene in <a href="/studio/projects/${p}/story-lab" target="_blank" rel="noopener">Story Lab ↗</a>. Reload this page before filling it out.</small>
        <p role="status" data-cue></p>
      </div>
      <fieldset data-route disabled hidden><legend>Included in the file</legend>
        <input type="hidden" name="decision">
        <dl></dl>
        <label><input type="checkbox" name="includeChoices" required value="include">
          Include these lines, the film route and both outcomes.</label>
      </fieldset>
      <fieldset data-train><legend>Signal Keeper</legend>
      <label>At dawn · optional<textarea name="ending" dir="auto" maxlength="600" rows="3" placeholder="What changes when the last train arrives?"></textarea></label>
      <p>The player guides three trains home. Finishing reveals your last lines. Anyone with the file can also inspect them.</p>
      </fieldset>
      <label><input type="checkbox" name="consent" value="include" required>
        Include these words and the entire trimmed clip with visible text and sound. I have permission to use them.</label>
      <button class="action">Download offline story</button>
      <p data-result role="status"></p>
      <p class="muted">Keep the download. Studio does not save these fields, publish a page or send the file to anyone.</p>
    </form>
    <script type="module" src="/worlds/make.js"></script>
    <script type="module" src="/worlds/scene.mjs"></script>
  </div>`,'studio');
}
