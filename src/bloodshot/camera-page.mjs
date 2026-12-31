import {crewLink} from './shot-brief.mjs';
import {pathPanel} from './detail-panel.mjs';
import {formats,magnifications} from './reframe.mjs';

export function cameraPanel(canRender=true,crew=''){
  return `<section data-rf class="rf dt-follow">
    <div class="dt-top"><h2 tabindex="-1" data-dt-title>Compose the shot</h2></div>
    ${crew}
    ${crew?`<section class="rf-test" data-rf-test hidden>
      <div class="dt-top"><h3 tabindex="-1" data-rf-offer></h3>
        <button type="button" class="quiet" data-rf-close>Close comparison</button></div>
      <p data-rf-reason></p>
      <div class="rf-match">
        <div><strong>My framing</strong><canvas role="img" aria-label="My framing" data-rf-mine></canvas></div>
        <div><strong>Proposed framing</strong><canvas role="img" aria-label="Proposed framing" data-rf-trial></canvas></div>
      </div>
      <input type="range" min="0" step="1" aria-label="Compare framings at frame" data-rf-scrub>
      <p data-rf-difference></p>
      <div class="dt-thread">
        <button type="button" class="quiet" data-rf-watch>Play together</button>
        <button type="button" class="quiet" data-rf-edge hidden></button>
        <button type="button" class="action" data-rf-apply>Use framing</button>
      </div>
    </section>
    <div data-rf-used hidden><span role="status">Staged on this page. Save a new version to keep the change.</span>
      <button type="button" class="quiet" data-rf-undo>Restore my framing</button></div>`:''}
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
          <button type="button" class="action" data-rf-make disabled${canRender?'':' hidden'}>Render MP4</button>
          ${canRender?'':'<p>Enable local FFmpeg for MP4 output. You can still edit and save the camera.</p>'}
          <button type="button" class="quiet" data-rf-cancel hidden>Cancel</button>
        </div>
      </section>
    </div>
    <div class="rf-archive">
      <label>Shot title<input type="text" data-rf-name maxlength="80"></label>
      <button type="button" class="quiet" data-rf-keep disabled>Save editable take</button>
    </div>
    <small data-rf-custody>Keep the full excerpt with its prepared sound and your camera moves in this project. You can reopen it and change the framing.</small>
    <p data-rf-status role="status"></p>
    <p data-rf-saved hidden><a data-rf-version></a>${canRender?' · <a data-rf-scene></a>':''}</p>
    <section data-rf-output hidden>
      <h3 tabindex="-1" data-rf-ready>Review the MP4</h3>
      <p data-rf-spec></p>
      <video data-rf-movie aria-label="Rendered clean clip" playsinline controls preload="auto"></video>
      <div class="rf-save">
        <a class="quiet" data-rf-file>Download MP4</a>
        <small>Use the shot title above for this finished clip.</small>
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

function versions(base,takes,e,active){
  if(!takes.length)return '';
  return `<details class="rf-shelf" data-rf-shelf>
    <summary>${active?'Other takes and history':'Open a saved camera take'} · ${takes.length}</summary>
    <p>${active?'Open a version and change it to branch from that framing. Each take shares one source clip.':'The latest version of each shot is listed here. Open one to see its history.'}</p>
    <ol class="dt-saved">
      ${takes.map(row=>`<li><div>
        ${row.id===active?.id?`<strong aria-current="page">${e(row.title)} · Open</strong>`:`<a data-rf-card href="${base}/${e(row.id)}">${e(row.title)}</a>`}
        <span>v${row.version}${row.from_version?' · from v'+row.from_version:''} · ${e(row.saved.slice(0,10))}</span>
        </div><small>${e(formats[row.ratio][2])} · ${e({steady:'Smooth follow',exact:'Follow each frame',locked:'Locked camera',keys:'Camera pins'}[row.camera])}${row.pinned?'':' · Source unpinned'}</small></li>`).join('')}
    </ol>
  </details>`;
}

export function takePage(content,shot,takes,start,tracking,canStart,e,begin,crew,choices=[],order){
  const base=content+'/reframe',shelf=versions(base,takes,e,shot);
  if(!shot){
    if(start)return begin(content,start,tracking,e,true,shelf,order);
    return `<article class="dt-desk"><a class="back" href="${content}">← Content Studio</a>
      <h1>Reframe a shot</h1>${shelf}${order?crewLink(content,order,true,e):''}
      <p>Enable local FFmpeg on the Studio host to start a new shot or render an MP4.</p></article>`;
  }
  const asset='/studio/library/assets/'+e(shot.asset_id)+'#version-'+e(shot.version_id);
  return `<article class="dt-desk qs" data-rf-resume="${base}/${e(shot.id)}" data-camera-take>
    <a class="back" href="${base}">← Reframe a shot</a>
    <h1>${e(shot.title)}</h1>
    <p>Camera take · v${shot.version}${shot.from_version?' from v'+shot.from_version:''} · <a href="${asset}">Source clip</a></p>
    ${shot.pinned&&canStart?`<p><a class="quiet" data-rf-play href="${base}/${e(shot.id)}/play">Make this framing playable</a>
      · Uses saved v${shot.version}. Save changes first to use them here.</p>`:''}
    ${choices.length?`<details data-rf-choices><summary>Playable choices · ${choices.length}</summary>
      <ul>${choices.map(c=>`<li><a href="${content}/details/${e(c.id)}">${e(c.title)} · v${c.version}</a></li>`).join('')}</ul>
    </details>`:''}
    ${shelf}
    ${shot.pinned?`<p role="status" data-rf-loading>Opening the saved take…</p>
      <div data-rf-session hidden>${cameraPanel(canStart,crew)}</div>
      <script type="module" src="/bloodshot/camera-editor.mjs"></script>`:
      `<p>Pin this <a href="${asset}">exact version of the camera source</a> to the project to open the take again.</p>`}
  </article>`;
}
