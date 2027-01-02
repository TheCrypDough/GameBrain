import {keepWithPiece} from '../production/work-page.mjs';
import {drawingNotes} from '../workspace/drawing-notes-panel.mjs';
import {poseDialog} from './acting-panel.mjs';
import {places} from './places.mjs';
import {actions,palettes} from './study.mjs';
import {formats} from './model.mjs';

const icons={
  pen:'m4 20 5-1 12-12-4-4L5 15z M14 6l4 4 M5 15l4 4',
  eraser:'m4 16 10-12 7 6-9 10H8zM9 10l7 6 M12 20h9',
  line:'M4 20 20 4 M3 18v3h3 M18 3h3v3',
  oval:'M21 12a9 7 0 1 0-18 0a9 7 0 1 0 18 0',
  box:'M4 5h16v14H4z',
  move:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
  undo:'m8 4-6 6 6 6M2 10h12a6 6 0 0 1 6 6v3',
  redo:'m16 4 6 6-6 6M22 10H10a6 6 0 0 0-6 6v3',
  prev:'M6 4v16M18 5 9 12l9 7z',next:'M18 4v16M6 5l9 7-9 7z',
  play:'M6 4v16l14-8z',pause:'M6 4h3v16H6zM15 4h3v16h-3z',
  add:'M12 5v14M5 12h14',copy:'M9 9h11v12H9zM5 16H3V3h11v2',
  light:'M14 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0M22 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0',
  focus:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6'
};
function icon(key,fill=false){
  return `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${fill?'currentColor':'none'}"><path d="${icons[key]}"/></svg>`;
}
const action=(key,label,picture=key,text='')=>`<button data-cel="${key}" title="${label}" aria-label="${label}">${icon(picture)}${text}</button>`;
const tools=[['pen','Brush (B)'],['eraser','Eraser (E)'],['move','Move layer (V)'],['line','Straight line (L)'],
  ['oval','Ellipse'],['fillOval','Solid ellipse'],['box','Rectangle'],['fillBox','Solid rectangle']];
function moves(study,e){
  const select=(key,title,values,active)=>`<label>${title}<select data-cel="${key}">${Object.entries(values).map(([id,label])=>
    `<option value="${id}"${id===active?' selected':''}>${e(Array.isArray(label)?label[0]:label)}</option>`).join('')}</select></label>`;
  return `<details class="ce-block" id="moves">
    <summary>Draw a movement</summary>
    <p>Choose a stand-in action. Each drawing has separate ink and color. Edit any line or add in-betweens.</p>
    ${select('movement','Movement',actions,study?.kind)}
    ${select('scheme','Colors',palettes,study?.theme)}
    ${select('speed','Frames per drawing',{1:'One frame',2:'Two frames',3:'Three frames',4:'Four frames'},String(study?.step??2))}
    ${select('place','Backdrop',places,study?.place)}
    <canvas data-cel="place-preview" aria-label="Preview this pose with the selected backdrop"></canvas>
    <button type="button" data-cel="apply-place">Replace backdrop</button>
    <small>The preview uses this pose. Replace only the background on all drawings. Undo to return.</small>
    <label class="ce-scenery"><input data-cel="scenery" type="checkbox"${study?.scenery?' checked':''}> Include backdrop on a blank action</label>
    <button data-cel="study">Add drawings</button>
    <small>New drawings follow your last pose. A blank first pose can be replaced. Existing backdrops stay in place.</small>
  </details>`;
}
function compareTakes(){
  const variation=index=>`<section>
    <label>${index?'Second take':'First take'}<select data-side="${index}"></select></label>
    <canvas width="480" height="270" data-side-screen="${index}" aria-label="Timing preview ${index+1}"></canvas>
    <p data-side-info="${index}"></p>
    <span data-side-note="${index}" dir="auto"></span>
    <button type="button" data-side-use="${index}">Work from this take</button>
  </section>`;
  return `<dialog class="ce-compare" data-compare aria-labelledby="ce-compare-title">
    <header class="ce-bar"><h2 id="ce-compare-title">Compare timing</h2>
      <button type="button" data-cel="compare-close" autofocus>Back to notes</button></header>
    <p>Watch the same stand-in at each take’s original speed. Read the pose names to check the intended action. A shorter take holds on its last drawing.</p>
    <div class="ce-pair">${variation(0)}${variation(1)}</div>
    <div class="ce-row">
      <button type="button" data-cel="compare-play" class="ce-primary">Play both</button>
      <label>Time<input type="range" min="0" max="1" step="any" value="0" data-cel="compare-time"></label>
      <output data-cel="compare-at" aria-live="off"></output>
    </div>
    <p data-cel="compare-check" role="status"></p>
  </dialog>`;
}

function direction(crew,base,e){
  const url=crew?base+'/workspace/'+crew.id:base+'/workspace?job=cel';
  const rows=crew?.suggestions??[],count=rows.filter(row=>!row.prior).length;
  return `<details class="ce-block ce-crew" data-cel="planning"${rows.length?' open':''}>
    <summary>Exposure sheet${rows.length?' · Cel Animator ('+rows.length+')':''}</summary>
    <a href="${url}">${crew?'Back to '+e(crew.title):'Meet the animation crew'} ↗</a>
    ${crew?.duet&&!rows.length?'<p>The team performance needs a complete reply from each of the six original specialists. Check the assignments in the workspace.</p>':''}
    ${crew?.brief?`<p dir="auto">${e(crew.brief)}</p>`:''}
    ${rows.length?`<label>Take<select data-cel="take" disabled>${rows.map((row,i)=>`<option value="${i}">${e(row.prior??((crew.solo?'Solo proposal ':'Proposal ')+(count-i)))}</option>`).join('')}</select></label>
       ${rows.length>1?'<button type="button" data-cel="compare">Compare timing</button>':''}
       <p data-cel="keys"></p><p data-cel="cleanup"></p><a data-cel="mission">Read the contribution ↗</a>`:''}
    <p>One drawing per hold. Separate poses with a new line or a vertical bar. Change the numbers to try another rhythm.</p>
    <label>Frames per second and holds<textarea rows="5" data-cel="plan"${rows.length?' disabled':''} maxlength="1600" placeholder="24 fps&#10;4: Ready&#10;2: Lift&#10;6: Settle"></textarea></label>
    <p data-cel="timing" aria-live="polite"></p>
    <details class="ce-speed">
      <summary>Try a different pace</summary>
      <p>Keep the pose names and frame rate. Share a new total across the holds. Changes affect only this sheet until you draw or retime.</p>
      <div class="ce-row">
        <button type="button" data-cel="quick">Shorten 20%</button>
        <button type="button" data-cel="long">Extend 20%</button>
        <button type="button" data-cel="restore-rate" disabled>Undo timing</button>
      </div>
      <label>Total frames<input data-cel="span" type="number" min="1" max="1440" step="1"></label>
      <button type="button" data-cel="fit">Fit to frames</button>
      <small data-cel="pace-result" role="status"></small>
    </details>
    <small>Append drawings to the end, or replace an empty starter pose.</small>
    <button data-cel="direct-sheet" class="ce-primary">Direct these poses</button>
    <div class="ce-row"><button data-cel="apply">Add blank poses</button>
      <button data-cel="draw-plan">Draw these holds</button></div>
    <a href="#moves" data-cel="motion-label">Choose a movement</a>
    <button data-cel="retime">Retime my drawings</button>
    <small>Use one row per drawing to apply only the frame rate and holds. All art and pose notes stay in place.</small>

  </details>`;
}

export function celContent({project,view,palette},e){
  const path='/studio/projects/'+project.id;
  const {crew,...info}=view;
  const colors=palette.length?palette:['#222433','#bb3d36','#ec914a','#1f7770','#79a5cc'];
  const labels={wide:'Landscape',portrait:'Portrait',scope:'Cinema',square:'Square',sprite:'Sprite'};
  return `<div class="cel" data-cels="${e(JSON.stringify({...info,crew}))}" data-root="${path}">
    <div class="ce-breadcrumb"><a href="${path}/workspace">← ${e(project.title)}</a>
      <span aria-hidden="true">/</span><h1>Cel Studio</h1>
      <div class="ce-links"><button type="button" data-cel="direct">Direct poses</button><a href="#moves">Movement</a><a href="#exposure" data-cel="crew">${crew?'Crew notes':'Timing'}</a>
      ${crew?.duet&&crew.suggestions.length?'<button type="button" class="ce-primary" data-cel="pair">Try team performance</button>':
        `<a href="${path}/workspace?job=duet">Two-actor team</a>`}
      <a href="#versions">Actions</a><a href="${path}/levels?designer=new">Direct a player</a><a data-cel="game" hidden>Play in a level</a><a data-cel="planes" hidden>Stage with a camera</a><a href="#export">Export</a>
        ${action('focus','Focus on the desk')}</div>
    </div>
    <div class="ce-bar ce-title">
      <input data-cel="name" aria-label="Action name" maxlength="80" spellcheck="false">
      <small data-cel="version"></small>
      <div class="ce-row">${action('undo','Undo (Ctrl Z)')}${action('redo','Redo (Ctrl Shift Z)')}</div>
      <button class="ce-primary" data-cel="save">Save action</button>
    </div>
    ${info.study?.back||info.back?keepWithPiece(info.study?.back??info.back,e):
      info.study?`<div class="ce-pitch ce-row"><a href="${path}/idea">← My idea</a>
      <a href="${path}/${e(info.study.review)}">${info.study.excerpt?'Choose pitch excerpt':'Review animation crew'} →</a></div>`:''}
    <p role="status" class="ce-msg" data-cel="notice">Draw a pose, duplicate it, then move the copy. Play to check your timing.</p>
    <noscript>Enable JavaScript to draw and play animation.</noscript>
    <div class="ce-editor">
      <div class="ce-tools" role="group" aria-label="Drawing tools">
        ${tools.map(([k,label])=>`<button data-tool="${k}" title="${label}" aria-label="${label}" aria-pressed="${k==='pen'}">${icon(k.replace('fillBox','box').replace('fillOval','oval'),k.startsWith('fill'))}</button>`).join('')}
        <input type="color" aria-label="Brush color" title="Brush color" data-cel="color" value="${e(colors[0])}">
      </div>
      <div class="ce-monitor">
        <div class="ce-bar ce-top">
          <select aria-label="Canvas format" data-cel="size">${Object.entries(formats).map(([k,[w,h]])=>
            `<option value="${k}">${labels[k]} · ${w} × ${h}</option>`).join('')}</select>
          <button data-cel="ghost" title="Tint the previous and next drawings" aria-pressed="true">${icon('light')} Onion skin</button>
          <button data-cel="grid" title="Show safe area and thirds" aria-pressed="false">Grid</button>
        </div>
        <div class="ce-stage"><canvas data-cel="pad" tabindex="0" aria-label="Drawing area. Use a pen, mouse or finger."></canvas></div>
        ${drawingNotes(view.review,path,e)}
      </div>
      <div class="ce-properties">
        <div class="ce-brush">
          <div class="ce-bar"><b data-cel="brush">Brush</b><span data-cel="widthText"></span></div>
          <input type="range" min="1" max="128" value="10" aria-label="Brush width" data-cel="width">
          <div class="ce-palette">${colors.map((c,i)=>`<button data-color="${e(c)}" title="Use ${e(c)}" aria-label="Use color ${i+1}, ${e(c)}"><canvas width="40" height="40"></canvas></button>`).join('')}</div>
          <a href="${path}/look">${palette.length?'Project palette':'Choose a palette'} ↗</a>
        </div>
        <div class="ce-layers" role="group" aria-label="Layers">
          <b>Layers</b>
          ${[['ink','Ink'],['paint','Color'],['back','Backdrop']].map(([key,label])=>`<div>
            <input type="checkbox" data-visible="${key}" aria-label="Show ${label}" title="Show ${label}" checked>
            <button data-layer="${key}" aria-pressed="${key==='ink'}">${label}<small>${key==='back'?'All':'Pose'}</small></button>
          </div>`).join('')}
          <button data-cel="clear">Clear active layer</button>
        </div>
        <div class="ce-paper">
          <label>Paper<input type="color" data-cel="paper"></label>
          <label><input type="checkbox" data-cel="transparent"> Transparent paper</label>
          <small>Hidden layers still export. Clear the backdrop for a cutout.</small>
        </div>
      </div>
      ${timeline()}
    </div>
    <div class="ce-bottom">
      <div id="exposure">${direction(crew,path,e)}${moves(info.study,e)}</div>
      ${files()}
    </div>
    ${crew?.suggestions.length>1?compareTakes():''}
    ${poseDialog(e,crew?.duet&&crew.suggestions.length)}
  </div><script type="module" src="/cels/client.mjs"></script>`;
}

function timeline(){
  return `<div class="ce-timeline">
    <div class="ce-bar ce-transport">
      <div class="ce-row">
        ${action('prev','Previous drawing') }
        <button data-cel="play" aria-label="Play" title="Play or pause (Space)">${icon('play',true)}${icon('pause',true)}</button>
        ${action('next','Next drawing')}
      </div>
      <output data-cel="clock"></output>
      <label><input type="number" data-cel="fps" aria-label="Frame rate" min="1" max="60"> fps</label>
      <label><input type="checkbox" data-cel="loop" checked>Loop</label>
      <div class="ce-row ce-poses">${action('add','Add blank pose','add','New')}${action('copy','Duplicate pose','copy','Duplicate')}</div>
    </div>
    <input type="range" data-cel="seek" min="1" aria-label="Preview frame">
    <div class="ce-strip" data-cel="strip" role="group" aria-label="Drawings"></div>
    <div class="ce-bar ce-options">
      <label>Hold<input type="number" data-cel="hold" min="1" max="240">frames</label>
      <input data-cel="note" aria-label="Pose note" placeholder="Name this pose or add a cue" maxlength="200">
      <div class="ce-row">
        <button data-cel="left" aria-label="Move pose earlier">←</button>
        <button data-cel="right" aria-label="Move pose later">→</button>
        <button data-cel="remove">Delete pose</button>
      </div>
    </div>
    <details class="ce-tween">
      <summary>In-between drawings</summary>
      <p>Duplicate a drawing and use Move layer to shift the copy. Choose the first pose here to add one-frame drawings between the two. Both poses must have matching strokes.</p>
      <div class="ce-row">
        <label>Insert<input data-cel="count" type="number" min="1" max="12" value="4"></label>
        <select data-cel="ease" aria-label="Spacing"><option value="smooth">Ease both ends</option>
          <option value="in">Ease in</option><option value="out">Ease out</option><option value="linear">Even spacing</option></select>
        <button data-cel="tween">Insert drawings</button>
      </div>
    </details>
  </div>`;
}

function files(){
  return `<div class="ce-stack">
    <details class="ce-block" id="versions">
      <summary>Actions and versions</summary>
      <div class="ce-row"><button data-cel="new">New action</button><button data-cel="fork">Save a copy</button></div>
      <div class="ce-history" data-cel="history"></div>
      <button data-cel="older" hidden>Show earlier versions</button>
    </details>
    <details class="ce-block">
      <summary>Reference on this device</summary>
      <p>Trace an image under the current drawing. It stays on this device and out of saves, playback and exports.</p>
      <input type="file" data-cel="trace" accept="image/png,image/jpeg,image/webp" aria-label="Reference image">
      <button data-cel="forget">Remove reference</button>
    </details>
    <details class="ce-block">
      <summary>Shortcuts and drawing tips</summary>
      <p>B brush · E eraser · V move layer · L straight line · brackets change width · left and right arrows change pose · space plays · Ctrl or ⌘ Z to undo.</p>
      <p>Ink sits over Color. The backdrop is shared. Onion skin shows the previous drawing in pink and the next in blue. A two-frame hold at 24 fps shows 12 drawings each second.</p>
      <p>Use 1–48 drawings, up to 1,440 frames and 40,000 points per action. Save versions before a big change. Earlier versions open as a starting point for a copy.</p>
    </details>
  </div>
  <details class="ce-block" id="export">
    <summary>Movie, export and import</summary>
    <div class="ce-movie" data-cel="film" hidden>
      <b>Film editor</b>
      <p data-cel="film-status" role="status"></p>
      <small data-cel="film-format"></small>
      <button class="ce-primary" data-cel="print">Render and pin MP4</button>
      <button data-cel="repin" hidden>Pin this movie again</button>
      <video aria-label="Saved animation" controls playsinline preload="metadata" data-cel="screen" hidden></video>
      <a data-cel="mp4" hidden>Download MP4</a>
      <button data-cel="film-cut" hidden>Start a film cut</button>
      <a data-cel="cut-link" hidden>Open film editor →</a>
    </div>
    <small data-cel="host" hidden>Enable local Chromium, FFmpeg, ffprobe and Library on the Studio host to print movies.</small>
    <div class="ce-row"><button data-file="still">Pose PNG</button><button data-file="editable">Editable file</button></div>
    <label>Sprite width<select data-cel="resolution"><option value="128">128 px</option>
      <option value="256" selected>256 px</option><option value="512">512 px</option><option value="1920">Full size if it fits</option></select></label>
    <small data-cel="format"></small>
    <div class="ce-row"><button data-file="sheet">Sheet PNG</button><button data-file="atlas">Timing JSON</button></div>
    <p>Use both files together. The JSON lists the top-left pixel, first frame and hold for each pose, starting at zero. The editable file includes your notes.</p>
    <label>Import an editable file<input type="file" data-cel="file" accept=".json,application/json"></label>
  </details>`;
}
