import {detailPanel} from './detail-panel.mjs';

export function clipStart(content,clips,tracking,e){
  const base=content+'/details';
  const top=`<a class="back" href="${base}">← Playable details</a>
    <h1>Make a playable shot</h1>`;
  if(!clips.length)return `<article class="dt-desk">${top}
    <p>Start with a video that belongs to this project. Pin a version of an MP4 or WebM in your Library, then return here to pick the moment.</p>
    <a class="action" href="/studio/library">Open Library</a></article>`;
  const menu=clips.map(c=>`<option value="${e(c.version_id)}" data-src="/studio/library/assets/${e(c.asset_id)}/versions/${e(c.version_id)}/preview">${e(c.title)}${c.label?' · '+e(c.label):''}</option>`).join('');
  return `<article class="dt-desk qs" data-clip-start>
    ${top}
    <form method="post" action="${base}/new" data-qs-form>
      <p>Tap a detail in the picture. Give the viewer a different ending if they catch it.</p>
      <label>Pinned video<select name="source" data-qs-source>${menu}</select></label>
      <div class="qs-work">
        <section>
          <div class="qs-screen">
            <video data-qs-video aria-label="Pinned clip" muted playsinline preload="auto"></video>
            <canvas data-qs-aim tabindex="0" role="img" aria-label="Place the ring"></canvas>
          </div>
          <div class="qs-actions">
            <button class="quiet" type="button" data-qs-play disabled>Play</button>
            <input type="range" min="0" step="1" value="0" data-qs-time aria-label="Choose the moment" disabled>
            <output data-qs-clock></output>
          </div>
          <small>Tap to pause and place the ring. Use the arrow keys to move it or Shift + arrows for larger steps.</small>
        </section>
        <section class="qs-set">
          <label>Ring movement<select name="method" data-qs-method>
            ${tracking?'<option value="follow">Follow with Bloodshot</option>':''}
            <option value="hold">Hold here</option>
          </select></label>
          <p data-qs-help></p>
          <label data-qs-box>Area to follow<select data-qs-size>
            <option value="12">Small</option><option value="20" selected>Medium</option>
            <option value="32">Large</option><option value="48">Wide</option><option value="64">Widest</option>
          </select></label>
          <div class="qs-pair">
            <label>Length<select name="length" data-qs-length>
              ${[1,2,3,4,5,6].map(n=>`<option value="${n}"${n===6?' selected':''}>${n} sec</option>`).join('')}
            </select></label>
            <label>Frame rate<select name="rate" data-qs-rate>
              <option value="24">24 fps</option><option value="30">30 fps</option>
            </select></label>
          </div>
          <label>Sound<select name="sound" data-qs-sound>
            <option value="silent">Silent</option>
            <option value="source">Keep clip audio if present</option>
          </select></label>
          <p class="qs-window" data-qs-window></p>
          <button class="action" type="submit" data-qs-run disabled>Prepare shot</button>
          <button class="quiet" type="button" data-qs-stop hidden>Cancel</button>
        </section>
      </div>
      <p role="status" data-qs-notice></p>
      <small>Only your selected excerpt is prepared on this Studio host. You can correct individual frames and write both outcomes before saving.</small>
      ${tracking?'':'<p><small>To follow a moving subject automatically, enable Bloodshot on the Studio host. You can also move the ring by hand in the next step.</small></p>'}
    </form>
    <div data-qs-edit hidden>
      <details data-qs-change><summary>Choose a different moment</summary>
        <p>Save the scene first if you want to keep it. Returning to the video discards unsaved changes.</p>
        <button type="button" data-qs-again class="quiet">Discard changes and return to the video</button>
      </details>
      ${detailPanel()}
    </div>
    <script type="module" src="/bloodshot/clip-start.mjs"></script>
  </article>`;
}
