import {drawingNotes} from '../workspace/drawing-notes-panel.mjs';
import {cameraTeam} from './crew-panel.mjs';
import {cameraRanges,layerRanges,scenery} from './model.mjs';

function sliders(prefix,rows){
  return Object.entries(rows).map(([key,[label,min,max,unit]])=>`
    <div class="pl-slide">
      <label for="pl-${prefix}-${key}">${label} <small>${unit}</small></label>
      <input type="range" min="${min}" max="${max}" aria-label="${label} slider" data-track="${prefix}" data-prop="${key}">
      <input type="number" min="${min}" max="${max}" id="pl-${prefix}-${key}" data-track="${prefix}" data-prop="${key}">
    </div>`).join('');
}

export function planesContent({project,view},e){
  const path='/studio/projects/'+project.id,desk=path+'/multiplane';
  return `<div class="plane-desk" data-guide-choices data-multiplane="${e(JSON.stringify(view))}" data-root="${path}">
    <div class="pl-row pl-head">
      <a class="pl-up" href="${path}/workspace">← ${e(project.title)}</a>
      <h1>Multiplane Studio</h1>
      <nav class="pl-row" aria-label="Animation"><a href="${path}/cels">Cel Studio</a>
        <a data-pl="play-link" hidden>Hand control to a player</a><a href="#pl-movies">Export</a><a href="#pl-versions">Shots</a></nav>
    </div>
    <fieldset disabled data-pl="controls">
    <div class="pl-row pl-tools">
      <input data-pl="name" aria-label="Shot name" maxlength="80">
      <small data-pl="version"></small>
      <div class="pl-row"><button data-pl="undo" title="Undo (Ctrl Z)">Undo</button><button data-pl="redo">Redo</button></div>
      <button data-pl="save" class="pl-save" disabled>Save shot</button>
    </div>
    <p role="status" data-pl="status">Opening the stage…</p>
    <noscript>Enable JavaScript to frame, animate and save a shot.</noscript>
    <div class="pl-grid">
      <div class="pl-view">
        <div class="pl-gate">
          <canvas data-pl="image" width="1280" height="720" aria-label="Shot preview. Drag to move the selected layer or the camera."></canvas>
          <span class="pl-thirds" data-pl="thirds" hidden aria-hidden="true"></span>
        </div>
        <div class="pl-row pl-clock">
          <button class="pl-play" data-pl="play" disabled>Play</button>
          <button data-pl="prev" aria-label="Previous frame">‹</button>
          <label>Frame <input type="number" data-pl="frame" min="0" max="719"></label>
          <button data-pl="next" aria-label="Next frame">›</button>
          <output data-pl="time"></output>
          <button data-pl="guide" aria-pressed="false">Thirds</button>
        </div>
        <input type="range" aria-label="Scrub shot" min="0" max="719" data-pl="bar" list="pl-stops">
        <datalist id="pl-stops" data-pl="marks"></datalist>
        ${drawingNotes(view.review,path,e)}
        <div class="pl-row pl-marks"><strong data-pl="track"></strong>
          <div data-pl="keys" class="pl-row" aria-label="Jump to keyframes"></div>
        </div>
        <div class="pl-row pl-keys">
          <button data-pl="key">Set key</button><button data-pl="unkey">Remove key</button>
          <label>To next key<select data-pl="ease">
            <option value="soft">Ease in &amp; out</option><option value="linear">Constant</option><option value="hold">Hold</option>
          </select></label>
        </div>
      </div>
      <div class="pl-panel pl-inspector">
        <div class="pl-row pl-between"><h2 data-pl="selection">Camera</h2><button data-pl="camera">Camera</button></div>
        <div data-pl="optics">
          ${sliders('camera',cameraRanges)}
          <p>Truck moves sideways. Dolly moves through depth. Changing the lens magnifies the whole picture.</p>
          <small data-pl="focus-hint"></small>
        </div>
        <div data-pl="plate" hidden>
          <label>Layer name<input data-pl="label" maxlength="42"></label>
          <div class="pl-row pl-between">
            <label>Depth <input data-pl="depth" type="number" min="520" max="7000"> cm</label>
            <button data-pl="focus">Focus here</button>
          </div>
          ${sliders('layer',layerRanges)}
          <div data-pl="picture" hidden>
            <div class="pl-row"><button data-pl="fit">Fit picture</button><button data-pl="fill">Fill frame</button></div>
            <small>Center and resize here. Fill crops the edges, Fit shows the whole picture.</small>
            <p><a data-pl="original" target="_blank" rel="noopener"></a><br><small data-pl="credit"></small></p>
          </div>
          <div class="pl-row" data-pl="drawing" hidden>
            <a data-pl="source"></a>
            <label>Use <select data-pl="channel"><option value="all">Full drawing</option><option value="figure">Ink &amp; color</option><option value="back">Backdrop</option></select></label>
            <label>Play <select data-pl="mode"><option value="loop">Loop</option><option value="once">Hold on last</option><option value="freeze">First pose</option></select></label>
            <label>Start frame<input data-pl="start" type="number" min="0" max="719"></label>
          </div>
          <div class="pl-row pl-edit"><button data-pl="show">Hide layer</button><button data-pl="duplicate">Duplicate</button><button data-pl="remove">Remove</button></div>
        </div>
        ${cameraTeam(view.review.camera)}
        <details class="pl-hint">
          <summary>How to direct a move</summary>
          <p>Set your opening pose at frame 0. Jump ahead and drag the image or change a slider. An edit makes a key at the current frame. Play to see what happens in between.</p>
          <p>Depth sets the distance from the camera’s starting line for the entire shot. Nearby layers slide faster. Try a little defocus, then choose Focus here on two different layers at different frames.</p>
          <p>Frame 0 stays in place. Change the curve on the key that starts a move. Use Space for playback and the arrow keys to step.</p>
        </details>
      </div>
      <div class="pl-panel pl-stack">
        <div class="pl-row pl-between"><h2>Layers</h2><small>Near to far</small></div>
        <div data-pl="stack"></div>
        <label>Artwork<select data-pl="add-from">
          <optgroup label="Saved actions" data-pl="available"></optgroup>
          <optgroup label="Pinned Library pictures" data-pl="pinned"${view.plates?.length?'':' hidden'}>${(view.plates??[]).map(image=>`<option value="image:${image.id}">${e(image.title)} · ${e(image.label)}</option>`).join('')}</optgroup>
          <optgroup label="Starter artwork">${Object.entries(scenery).map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}</optgroup>
        </select></label>
        <div class="pl-row pl-edit">
          <button data-pl="older">Older drawings</button>
          <button data-pl="add">+ Add layer</button><button data-pl="replace">Replace art</button>
        </div>
        <small>Replace keeps this layer’s depth and keys. <a href="${path}/cels">Draw an action →</a></small>
        <div class="pl-row"><a href="/studio/library?kind=image" target="_blank" rel="noopener">Open Library ↗</a><button data-pl="refresh">Refresh pictures</button></div>
        <small>Pin a PNG or JPEG to this project, then refresh. Up to 4 MiB and 16 MP. Pictures render at up to 2048 px on the long side. Use transparent PNGs for cutouts.</small>
      </div>
    </div>
    <div class="pl-row pl-format pl-panel">
      <label>Frame size<select data-pl="size"><option value="wide">Landscape</option><option value="portrait">Portrait</option><option value="square">Square</option><option value="scope">Cinema</option></select></label>
      <label>Frames<input type="number" min="1" max="720" data-pl="frames"></label>
      <label>FPS<input type="number" min="1" max="60" data-pl="fps"></label>
      <label>Paper<input type="color" data-pl="paper"></label>
      <small data-pl="dimensions"></small>
    </div>
    <div class="pl-below">
      <div class="pl-panel" id="pl-movies">
        <div class="pl-row pl-between"><h2>Export</h2><button data-pl="still">Current frame PNG</button></div>
        <small>To make the shot playable, save a take, find the frame where the player takes over and choose <b>Hand control to a player</b>.</small>
        <div data-pl="film" hidden>
          <p data-pl="film-status" role="status"></p>
          <small data-pl="film-format"></small>
          <div class="pl-row">
            <button class="pl-save" data-pl="print">Render and pin MP4</button>
            <button data-pl="repin" hidden>Pin this movie again</button>
            <a data-pl="mp4" hidden>Download MP4</a>
            <button data-pl="film-cut" hidden>Start a film cut</button>
            <a data-pl="cut-link" hidden>Open film editor →</a>
          </div>
          <video aria-label="Saved shot" controls playsinline preload="metadata" data-pl="screen" hidden></video>
        </div>
        <small data-pl="host" hidden>To print an MP4, enable local Chromium, FFmpeg, ffprobe and the Library on the Studio host.</small>
      </div>
      <div class="pl-panel" id="pl-versions">
        <div class="pl-row pl-between">
          <h2>Shots</h2><a href="${desk}?blank=1">New shot</a><a href="${desk}">Open starter</a>
        </div>
        <p>Each take keeps its original drawing versions. Open any take to make another pass.</p>
        <a data-pl="parent" hidden>Open previous take</a>
        <div data-pl="history"></div><button data-pl="earlier">Earlier shots</button>
      </div>
    </div>
    </fieldset>
  </div><script type="module" src="/multiplane/client.mjs"></script>`;
}
