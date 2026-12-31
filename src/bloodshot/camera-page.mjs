import {pathPanel} from './detail-panel.mjs';
import {formats,magnifications} from './reframe.mjs';

export function cameraPanel(){
  return `<section data-rf class="rf dt-follow">
    <div class="dt-top"><h2 tabindex="-1" data-dt-title>Compose the shot</h2></div>
    <div class="rf-setup">
      <label>Format<select data-rf-ratio>${Object.entries(formats).map(([key,[w,h,label]])=>
        `<option value="${key}">${label} · ${key==='scope'?'2.4:1':w+':'+h}</option>`).join('')}</select></label>
      <label>Camera<select data-rf-camera>
        <option value="steady">Smooth follow</option>
        <option value="exact">Follow each frame</option>
        <option value="locked">Lock on marked frame</option>
        <option value="keys">Ease between my pins</option>
      </select></label>
      <label>Zoom<select data-rf-zoom>${magnifications.map(n=>`<option value="${n}">${n}%</option>`).join('')}</select></label>
      <label>Place subject<select data-rf-anchor>
        ${['Upper left','Upper center','Upper right','Left','Center','Right','Lower left','Lower center','Lower right']
          .map((label,i)=>`<option value="${i}"${i===4?' selected':''}>${label}</option>`).join('')}
      </select></label>
    </div>
    <div class="rf-reel">
      <section class="rf-input">
        <p data-dt-status role="status"></p>
        <div class="rf-keys" data-rf-keys hidden>
          <small>Tap the picture on two or more frames. Your camera eases between the blue pins and holds at either end. The automatic path stays available.</small>
          <div class="dt-options">
            <button type="button" class="quiet" data-rf-back>Previous pin</button>
            <button type="button" class="quiet" data-rf-mark>Pin this point</button>
            <button type="button" class="quiet" data-rf-forward>Next pin</button>
          </div>
        </div>
        ${pathPanel(true)}
      </section>
      <section class="rf-composition">
        <div class="rf-view">
          <strong data-rf-size>Preview</strong>
          <div class="rf-matte"><canvas data-rf-picture role="img" aria-label="Clean crop"></canvas></div>
          <p data-rf-note></p>
          <button type="button" class="quiet" data-rf-ease hidden>Use my own pins</button>
        </div>
        <div class="rf-delivery">
          <label>Output sound<select data-rf-sound>
            <option value="silent">Silent</option>
            <option value="source">Use excerpt audio if present</option>
          </select></label>
          <button type="button" class="action" data-rf-make disabled>Render MP4</button>
          <button type="button" class="quiet" data-rf-cancel hidden>Cancel</button>
        </div>
      </section>
    </div>
    <p data-rf-status role="status"></p>
    <section data-rf-output hidden>
      <h3 tabindex="-1" data-rf-ready>Review the MP4</h3>
      <p data-rf-spec></p>
      <video data-rf-movie aria-label="Rendered clean clip" playsinline controls preload="auto"></video>
      <div class="rf-save">
        <a class="quiet" data-rf-file>Download MP4</a>
        <label>Shot title<input type="text" data-rf-name maxlength="80"></label>
        <button type="button" class="action" data-rf-save>Pin to this project</button>
      </div>
      <p data-rf-receipt role="status"></p>
      <a data-rf-link hidden>Open the new Library clip</a>
    </section>
    <small class="rf-privacy">The MP4 contains only the cropped picture and your chosen sound. The original stays intact. Pin a copy to use it in another cut. Check rights before sharing.</small>
  </section>`;
}

export function cameraPage(base,row,e){
  const path=base+'/'+e(row.id);
  return `<article class="dt-desk qs" data-rf-resume="${path}">
    <a class="back" href="${path}">← ${e(row.title)} · v${row.version}</a>
    <h1>Reframe this clip</h1>
    <p>Start from the full saved path, including corrections outside the playable moment. Adjusting the camera here leaves the choice and its endings intact.</p>
    <p role="status" data-rf-loading>Opening the saved clip…</p>
    <div data-rf-session hidden>${cameraPanel()}</div>
    <script type="module" src="/bloodshot/camera-editor.mjs"></script>
  </article>`;
}
