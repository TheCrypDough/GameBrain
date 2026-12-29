import {screens} from './sequence.mjs';
import {shelf} from './shelf.mjs';
import {comparison} from './review-page.mjs';

const button=(id,title,label=title)=>`<button data-${id} class="quiet" aria-label="${title}" title="${title}">${label}</button>`;
const offset=(key,label,min,max)=>`<label>${label}
  <input type="number" data-${key} min="${min}" max="${max}" step="1"></label>`;

function shootingList(root,crew,e){
  if(!crew)return '';
  const {proposals}=crew;
  const back=`<a href="${root}/workspace/${crew.id}">Return to the team</a>`;
  if(!proposals.length)return `<div class="lt-call"><strong>${e(crew.title)}</strong>
    <p>Run the four miniature assignments to get a shooting list here. You can also time the pictures yourself. ${back}</p></div>`;
  return `<section class="lt-call" data-workflow="${crew.id}" data-shoot="${e(JSON.stringify(proposals))}" aria-label="Crew proposals">
    <div class="lt-row"><h2>From the miniature crew</h2>
      <label>Proposal<select data-offer>${proposals.map(({poses,fps,mission},i)=>
        `<option value="${i}">${poses.length} poses · ${fps} FPS · ${e(mission.slice(0,8))}</option>`).join('')}</select></label>
      ${back}
    </div>
    <div class="lt-row"><p data-next-picture></p>${button('compare','Compare timing') }${button('accept','Use this timing')}</div>
    ${comparison()}
    <p class="lt-muted" data-difference></p>
    <p class="lt-check" data-registration hidden></p>
    <details><summary>See the shooting list and directions from all four specialists</summary>
      <ol data-call-sheet></ol><div data-who></div>
      <p class="lt-muted">The notes stay in this project. Only the frame rate and holds change when you use a proposal. Pictures stay here unless you save to the project.</p>
    </details>
  </section>`;
}

export function lightTable(project,e,view){
  const {crew}=view;
  const root='/studio/projects/'+project.id;
  return `<div class="lt" data-light-table>
    <nav class="lt-row"><a class="back" href="${root}/content">← ${e(project.title)} · Content Studio</a>
      <a href="${root}/content/frames">Panels and sprites</a>
      <a href="${root}/workspace?job=miniature">Miniature crew</a></nav>
    <header class="lt-row"><h1>Light table</h1>
      <div class="lt-row">
        <button class="action" data-add>Add pictures</button>${button('camera','Take a photo')}
        ${button('load','Open take')}
        <button class="action" data-save disabled>Save take</button>
      </div>
    </header>
    <input type="file" data-files multiple accept="image/png,image/jpeg,image/webp" hidden>
    <input type="file" data-photo accept="image/*" capture="environment" hidden>
    <input type="file" data-open accept=".gbframes" hidden>
    ${shelf(root,view,e)}
    <p data-status role="status">Private on this device · Save a take to keep editing later.</p>
    <noscript>Enable JavaScript to prepare and play a sequence here.</noscript>
    ${shootingList(root,crew,e)}
    <div class="lt-board" data-drop>
      <section class="lt-empty" data-empty>
        <div class="lt-film" aria-hidden="true">
          <span><b></b></span><span><b></b></span><span><b></b></span>
        </div>
        <h2>Make a move, one pose at a time</h2>
        <p>Drop photos, scans or renders here. Add a few in sequence or take your first photo. Nudge your subject, keep the camera still and take another.</p>
        <p class="lt-muted">Up to 48 poses · Still PNG, JPEG or WebP · 16 MB each<br>
          Pictures are prepared at up to 1,280 px on the long side.</p>
      </section>
      <section class="lt-stage" data-stage hidden>
        <div class="lt-canvas"><canvas data-screen-view tabindex="0" aria-label="Current picture and registration guides"></canvas></div>
        <div class="lt-transport lt-row">
          ${button('prev','Previous pose','‹')}<button class="action" data-play>Play</button>${button('next','Next pose','›')}
          <label><input type="checkbox" data-loop checked> Loop</label>
          <span data-time></span>
        </div>
        <input data-scrub type="range" min="0" step="1" aria-label="Scrub by frame">
        <div class="lt-row">
          <label><input type="checkbox" data-ghost> Onion skin</label>
          <label><input type="checkbox" data-grid> Guides</label>
          <span data-length></span>
        </div>
      </section>
      <div data-poses class="lt-poses" role="group" aria-label="Poses in playback order" hidden></div>
      <aside>
        <div class="lt-row"><h2 data-selection>New take</h2>
          ${button('undo','Undo last change','Undo')}</div>
        <div class="lt-settings">
          <label>Shape<select data-screen>${Object.entries(screens).map(([v,[label]])=>
            `<option value="${v}">${label}</option>`).join('')}</select></label>
          ${offset('fps','FPS',1,60)}
          <label>Framing<select data-fit><option value="contain">Fit inside</option><option value="cover">Fill frame</option></select></label>
          ${offset('hold','Hold',1,240)}
        </div>
        <div class="lt-row"><label><input type="checkbox" data-sort checked> Sort new batch by name</label></div>
        <p class="lt-muted" data-tip></p>
        <div data-adjust hidden>
          <div class="lt-row">${button('all','Apply this hold to all poses','Hold all alike')}
            ${button('copy','Duplicate pose','Duplicate')}</div>
          <div class="lt-row">${button('left','Move earlier','← Earlier')}
            ${button('right','Move later','Later →')}
            ${button('remove','Remove this pose','Remove')}</div>
          <details><summary>Align this picture</summary>
            <p class="lt-muted">Use onion skin to line up a fixed edge with the previous pose. Drag the picture or set percentages below.</p>
            <div class="lt-align">${offset('x','Across',-100,100)}${offset('y','Down',-100,100)}${offset('zoom','Zoom',25,400)}</div>
            ${button('reset','Reset this alignment','Center at 100%')}
          </details>
        </div>
      </aside>
    </div>
    <section data-strip hidden>
      <div class="lt-row"><h2>Export</h2><span class="lt-muted">Focus the picture · ← → one frame · space to play</span></div>
      <div class="lt-row lt-exports">
        ${button('still','Download clean PNG of this pose','Pose PNG')}
        <label>Sprite size<select data-size>${[64,128,256,512].map(v=>`<option ${v===256?'selected':''}>${v}</option>`).join('')}</select></label>
        ${button('sheet','Download transparent sprite sheet','Sheet PNG')}
        ${button('timing','Download timing for the sheet','Timing JSON')}
      </div>
      <p class="lt-muted" data-map></p>
    </section>
    <details class="lt-help">
      <summary>How to direct the take</summary>
      <p><strong>Camera</strong> · Keep light and exposure steady. Tape the tripod feet in place and use a fixed edge to check alignment.</p>
      <p><strong>Animation</strong> · Give the audience a moment to read the starting pose. Space pictures further apart for a faster move. Hold at the point of contact.</p>
      <p><strong>Editing</strong> · Play without looping and watch the last hold. Check the first and last pose together with looping on. Guides and onion skin stay out of exports.</p>
      <p>Use images you have permission to work with. Open take restores a .gbframes file on this device. Keep originals for a full-resolution finish.</p>
    </details>
    <script type="module" src="/light-table/editor.mjs"></script>
  </div>`;
}
