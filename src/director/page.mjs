import {linkPanel} from './story-page.mjs';
import {liftDigests,liftPicture} from './lift.mjs';

const stamp=n=>String(n).padStart(2,'0');
const storyboards=base=>base.slice(0,base.lastIndexOf('/'))+'/storyboards';
function index({base}){
  return `<div data-director-home><h1>Director sequences</h1>
    <div class="dr-grid">
      <section><a class="dr-poster" data-dr-example href="${base}/r04">${liftPicture()}<strong>Play The Lift</strong></a>
        <p class="dr-meta">3 shots · 6.5 seconds · 24 fps</p>
        <p>The lift stops between floors. Play the last shot twice. When should the bell ring?</p>
        <a href="${base}/r05">See the return shot first</a> · <a href="${base}/practice" download>Download practice</a>
      </section>
      <section class="dr-side"><h2>Preview your sequence</h2>
        <p>Choose a Director JSON file with approved picture and sound directions. Check its timing here. Nothing is saved. To create a linked storyboard, open the board in Director.</p>
        <form method="post" enctype="multipart/form-data" action="${base}/preview">
          <label>Sequence file<input type="file" name="sequence" accept=".json,application/json" required></label>
          <button class="action">Preview sequence</button>
        </form>
        <p class="muted">1–12 shots at 24 fps · Up to 64 KiB</p>
        <details><summary>What travels with the file?</summary>
          <p>Only include the approved shot titles, directions, timing and exchange IDs. Keep prompts, names of source files and private notes out. The file carries no footage.</p>
          <p>Use <code>director.sequence/1</code> in landscape or portrait. For a longer sequence, first approve a shorter selection in Director.</p></details>
      </section>
    </div>
  </div>`;
}

function review({source,native,notes=[],more,links},lift,e){
  return `<section class="dr-side" data-dr-desk data-digest="${source.sha256}">
    <h2>${lift?'When should the bell ring?':'What changes here?'}</h2>
    <p>${lift?'The editor can announce a cut with sound. The sound designer can wait for motion. Which gives you more suspense?':
      'Step to the first frame that feels too early or too late. Describe what you see and what you want to hear.'}</p>
    ${native?`<p>Director · ${e(source.seq.revision)} · ${notes.length}${more?'+':''} ${notes.length===1?'note':'notes'} on this version</p>`:''}
    <button class="action" type="button" data-dr-mark disabled>Note this frame</button>
    <fieldset data-dr-editor hidden>
      <legend data-dr-anchor></legend>
      <label>Draft a timing note<textarea name="text" rows="3" maxlength="1500" autocomplete="off" placeholder="${lift?'Let the bell ring just as the doors begin to open.':'What should change on this frame?'}"></textarea></label>
      <div class="dr-row"><button class="quiet" data-dr-back type="button">Go to frame</button>
        <button class="quiet" type="button" data-dr-move>Move draft here</button></div>
      <button class="action" data-dr-copy type="button" disabled>Copy note</button>
      <p role="status" data-dr-copied></p>
      ${native?'<a hidden data-dr-return target="_blank" rel="noopener noreferrer">Open this shot in Director ↗</a>':''}
    </fieldset>
    <p class="muted">This draft lasts until you leave. ${native?'Copy your words, choose the shown offset in Director and approve your review there.':'Copy your words before changing sequences. Only Director saves a linked review.'}</p>
    ${linkPanel({links,source},e)}
    ${more?'<p>Showing the 25 most recent returns. Open Director for earlier reviews.</p>':''}
  </section>`;
}

function player({source},lift,e){
  const {shots,frames}=source;
  const at=0;
  const cut=lift&&shots.find(s=>s.placement==='plc_m2v').start;
  return `<section data-director-player class="dr-player" aria-label="Timing preview">
    <div class="dr-screen">
      ${lift?liftPicture():`<div class="dr-card"><span class="dr-meta">Picture cue · Footage needed</span><h2 data-dr-title>${e(shots[0].title)}</h2></div>`}
      <span class="dr-count" data-dr-counter>01 / ${stamp(shots.length)}</span>
    </div>
    <div class="dr-row dr-info"><strong data-dr-line>${e(shots[0].picture)}</strong>
      <span data-dr-sound>${e(shots[0].sound)}</span></div>
    <div class="dr-scrub">
      <label class="dr-row"><b>Frame <output data-dr-time>${at}</output> / ${frames-1}</b>
        <span data-dr-in></span><input data-dr-frame type="range" min="0" max="${frames-1}" step="1" value="${at}" aria-label="Timeline frame"></label>
      <div class="dr-row dr-buttons">
        <button data-dr-play type="button" class="action" disabled>Play</button>
        <button data-dr-prev type="button" class="quiet" aria-label="Previous frame" disabled>−1</button>
        <button data-dr-next type="button" class="quiet" aria-label="Next frame" disabled>+1</button>
        ${lift?'<button data-dr-audio type="button" class="quiet" aria-pressed="false" disabled>Sound off</button>':''}
      </div>
      ${lift?`<div class="dr-row dr-demo"><button type="button" class="quiet" data-dr-cut>Shot starts · ${cut}</button>
        <button type="button" class="quiet" data-dr-door>Doors open · ${cut+7}</button></div>`:''}
    </div>
    ${lift?`<section class="dr-listen" aria-label="Compare the bell timing">
        <div class="dr-row">
          <button class="quiet" type="button" data-dr-try="${cut}" aria-pressed="false">▶ Bell on cut</button>
          <button class="quiet" type="button" data-dr-try="${cut+7}" aria-pressed="false">▶ Bell on doors</button>
        </div>
        <p data-dr-result role="status"></p>
        <details><summary>What should I listen for?</summary>
          <p>On the cut, the bell seems to make the doors open. Seven frames later it confirms the movement. Each test plays with sound and returns to your frame.</p></details>
      </section>`:''}
    <noscript>Enable JavaScript to step through the frames. You can still read every cue below.</noscript>
  </section>`;
}

function cues({source,native,notes=[]},e){
  return `<section class="dr-list" aria-label="Shot timings"><h2>Shot order</h2>
    <ol>${source.shots.map((s,i)=>`<li>
      <button type="button" data-dr-shot data-id="${s.placement}" data-native="${native?.[i]??''}"${native?` data-link-shot="${e(s.shot)}"`:''} data-start="${s.start}" data-end="${s.end}">
        <span class="dr-number">${stamp(i+1)}</span>
        <span><b>${e(s.title)}</b><span class="dr-direction">${e(s.picture)}</span><span class="dr-audio">${e(s.sound)}</span></span>
        <span class="dr-range">F${s.start}–${s.end-1}</span>
      </button>
      ${notes.filter(n=>n.placement===s.placement).map(n=>`<div class="dr-note">
        <button data-dr-jump="${n.frame}" class="quiet" type="button">Frame ${n.frame} · +${n.offset}</button>
        <p>${e(n.body)}</p></div>`).join('')}
    </li>`).join('')}</ol></section>`;
}

function desk(view,e){
  const {source,base,native}=view;
  const lift=liftDigests.has(source.sha256);
  const other=source.seq.revision==='r04'?'r05':'r04';
  const micro=source.shots.some(s=>s.endMs-s.startMs<100);
  return `<div class="dr-grid">${player(view,lift,e)}${review(view,lift,e)}</div>
    <div class="dr-grid dr-below">${cues(view,e)}
      <section class="dr-original"><h2>Original timing</h2>
        <p>${source.frames} frames · 24 fps · ${source.seq.format} · ${(source.frames/24).toFixed(3)} s</p>
        <p>${lift?'These illustrations and the bell belong to this practice sequence.':'The player shows approved directions. Footage and audio stay separate.'} Frames and offsets start at zero.</p>
        ${micro?'<p class="dr-focus">A shot is shorter than the video editor’s 0.1 second minimum. Its exact frames stay here for planning. Choose longer trims separately for the edit.</p>':''}
        ${lift&&!native?`<p><a href="${base?base+'/':'#'}${other}">${other==='r05'?'Try the new order':'See the first order'} · ${other}</a></p>`:''}
        <details><summary>Source details</summary><p>SHA-256</p><code>${source.sha256}</code></details>
      </section>
    </div>`;
}

const client='<script type="module" src="/director/client.mjs"></script>';
export function directorPanel(view,path,e){
  if(view.original)return `<p><a href="${path}/${view.original}#director-timing">Original Director timing · v${view.original}</a></p>`;
  return `<details id="director-timing" class="dr dr-panel"><summary>Review original timing · ${e(view.source.seq.revision)} · ${view.source.frames} frames</summary>
    ${desk(view,e)}</details>${client}${view.links?'<script type="module" src="/director/story-link.mjs"></script>':''}`;
}

export function directorContent(view,e){
  const {base,source,project}=view;
  const nav=base?`<div class="dr-row dr-nav"><a href="${source?base:storyboards(base)}">← ${source?'Director sequences':'Storyboards'}</a>
    <span>${e(project.title)}</span></div>`:'';
  if(!source)return `<div class="dr">${nav}${index(view)}</div>`;
  return `<div class="dr" id="sequence">${nav}
    <div class="dr-row dr-title"><h1>${liftDigests.has(source.sha256)?'The Lift':e(source.shots[0].title)}</h1><span class="dr-meta">${source.seq.revision} · Preview</span></div>
    ${desk(view,e)}</div>${base?client:''}`;
}
