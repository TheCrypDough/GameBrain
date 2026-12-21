import { motion,summary } from './review.mjs';
import { follow } from './navigation.mjs';
import { subjects } from './mark.mjs';

const visible=plan=>({...plan,name:'Set',basis:'design',source:'',sheet:null});

function verdict(path,trial,e){
  const {head,source,choice,result,resultNumber,reverted,blockers}=trial;
  const ended=choice==='reject';
  const lines=ended?'Original kept.':reverted?'Reverted in a new revision.':result?
    'Kept as v'+resultNumber+'.':head.id!==source.id?'A newer plan is saved. Review this proposal against the latest version.':
      blockers.length?'Resolve the new issue in the plan before keeping this proposal.':'The saved plan is unchanged.';
  const approve=action=>`<form method="post" action="${path}/${action}">
    <label class="rm-inline"><input type="checkbox" name="checked" value="yes" required>
      I compared both views and checked the route.</label>
    <button class="rm-main">${action==='keep'?'Keep as v'+(head.revision+1):'Restore v'+source.revision+' as a new revision'}</button>
    </form>`;
  return `<div class="rm-verdict"><h2>Decision</h2><p data-choice>${e(lines)}</p>
    ${choice?(!reverted&&result===head.id?approve('revert'):''):
    `${!blockers.length&&head.id===source.id?approve('keep'):''}
      <form method="post" action="${path}/reject"><button>Dismiss proposal</button></form>`}
      <a href="${path.split('/change/')[0]}">Open current plan · v${head.revision}</a>
    </div>`;
}

function drawing(project,path){
  return `<div class="rm-drawing" data-marks data-action="${path}/mark" data-canvas="/studio/projects/${project.id}/canvas">
    <div class="rm-row rm-pick-mark">
      <button type="button" data-pen disabled>Mark this view</button>
      <label hidden>Saved drawings<select data-previous><option value="">No overlay</option></select></label>
    </div>
    <div data-palette hidden>
      <p id="rm-draw-help">Tap to circle a detail or drag to draw. With a keyboard, focus the picture, move with arrows and press Space to mark.</p>
      <div class="rm-row">
        <button type="button" data-undo-line>Undo stroke</button>
        <button type="button" data-discard>Cancel</button>
      </div>
      <label>What should the team check?
        <select data-topic>${Object.entries(subjects).map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}</select>
      </label>
      <label>Private note · optional<textarea data-direction rows="2" maxlength="400"
        placeholder="What should stay the same?"></textarea></label>
      <button type="button" class="rm-main" data-save-mark disabled>Save marked view</button>
    </div>
    <div data-annotation hidden>
      <strong data-description></strong>
      <p data-comment></p>
      <div class="rm-row">
        <a data-mark-crew>Prepare crew question →</a>
        <button type="button" data-plate>Save marked PNG</button>
        <button type="button" data-unmark>Hide</button>
      </div>
      <p>The draft uses the topic, screen area, view, change and checks. The drawing and note stay private. A downloaded PNG shows the marked scene and omits your note.</p>
    </div>
    <p data-ink-status role="status"></p>
  </div>`;
}

export function comparisonContent({project,path,base,trial,marks=[]},e){
  const {source,kind,job,next,blockers,id,from,to}=trial;
  const frames=follow(source.plan);
  const move=job.placement;
  const [title,config,before,after,check]=summary(trial);
  const point=p=>'X '+Number(p.at[0].toFixed(4))+' m · Y '+Number(p.at[1].toFixed(4))+' m · '+Number(p.angle.toFixed(4))+'°';
  const detail={source:visible(source.plan),candidate:visible(next),job,marks,revision:source.revision};
  const issues=(name,report)=>`<h3>${name}</h3><p>${e(report.issues.join(' ')||'No local geometry warning.')}</p>`;
  return `<section class="rm" data-compare>
    <nav class="rm-row rm-top"><a href="${base}">← Layout &amp; walk</a>
      <span>Private comparison · v${source.revision}</span></nav>
    <header class="rm-row rm-head"><h1>${e(title)}</h1>
      <div class="rm-row rm-mode" aria-label="Comparison view" role="group">
        <button type="button" data-show="split" aria-pressed="true">Split</button>
        <button type="button" data-show="before" aria-pressed="false">Before</button>
        <button type="button" data-show="after" aria-pressed="false">After</button>
        <button type="button" data-show="plan" aria-pressed="false">Plan</button>
      </div>
    </header>
    <div class="rm-columns">
      <div class="rm-scene">
        <div class="rm-view"><canvas data-diff width="960" height="540" aria-label="${move?'Placement':'Width'} comparison"></canvas></div>
        ${drawing(project,path)}
        <details data-closeup ${move?'open':''} hidden>
          <summary>See the change up close</summary>
          <div data-crops hidden>
            <figure><canvas width="480" height="270" aria-label="Detail before"></canvas><figcaption>Before</figcaption></figure>
            <figure><canvas width="480" height="270" aria-label="Detail after"></canvas><figcaption>After</figcaption></figure>
          </div>
          <p data-crop-note></p>
        </details>
        <div class="rm-row rm-bar" data-divider>
          <span>Before</span><input data-split aria-label="Comparison split" type="range" min="0" max="100" value="50">
          <span>After</span>
        </div>
        <div class="rm-options rm-row">
          <label>Compare from<select data-comparison-angle>
            <option value="submitted">Saved angle</option><option value="start">Walk start</option>
            ${frames.length?'<option value="film">Film frame</option>':''}
          </select></label>
          <label data-comparison-frame hidden><span data-current></span>
            <input type="range" min="1" max="${Math.max(frames.length,1)}" value="1" data-frame-number></label>
          <label class="rm-inline" data-mark-target><input type="checkbox" data-tint>Highlight ${e(kind.toLowerCase())}</label>
        </div>
        <p data-note role="status">Slide across the two views. Lighting, lens and position match. The saved angle is the review view.</p>
      </div>
      <div class="rm-side">
        <div class="rm-proof">
          <h2>${e(kind)} · ${move?'position and turn':'width only'}</h2>
          ${move?`<p>From · ${e(point(motion(source,job).before))}</p>
          <p>To · ${e(point(move))}</p>
          <p>Only the position and turn of the saved furnishing can change. Its shape and finish stay the same.</p>`:''}
          <p>${e(config)}</p><p>${e(before)}</p><p>${e(after)}</p><p>${e(check)}</p>
          <ul>${blockers.map(v=>`<li>${e(v)}</li>`).join('')}</ul>
        </div>
        ${verdict(path,trial,e)}
        <div class="rm-verdict">
          <h2>${move?'Review the placement':'Review both widths'}</h2>
          <p>${move?'Ask Level Design, Blender Build, Camera and Playability about the distance and turn. Absolute positions and the file stay private.':
           'Ask Level Design, Unreal, Blender Camera and Performance QA. They get the category, widths, view settings and check results.'} You choose whether to send the draft.</p>
          <a data-layout-crew href="/studio/projects/${project.id}/canvas?studioWork=layout.${id}">Prepare a crew question →</a>
        </div>
        <details><summary>What was checked?</summary>
          <p>Compared every saved property except the selected ${move?'position and angle':'width'}. Repeated starting, door, camera and standing checks. Checked the furnishing against adjacent solids. Real editor, device and accessibility tests are separate.</p>
          ${issues('Before',from)}${issues('After',to)}
          <p>Keeping this authored change adds a revision. Reverting it creates another copy of the original, as long as the changed revision is still current.</p>
        </details>
      </div>
    </div>
    <textarea hidden data-pair>${e(JSON.stringify(detail))}</textarea>
    <script type="module" src="/rooms/compare-client.mjs"></script>
  </section>`;
}
