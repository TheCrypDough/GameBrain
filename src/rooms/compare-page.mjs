import { summary } from './review.mjs';
import { follow } from './navigation.mjs';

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

export function comparisonContent({project,path,base,trial},e){
  const {source,kind,job,next,blockers,id,from,to}=trial;
  const frames=follow(source.plan);
  const [width,config,before,after,check]=summary(trial);
  const detail={source:visible(source.plan),candidate:visible(next),job};
  const issues=(name,report)=>`<h3>${name}</h3><p>${e(report.issues.join(' ')||'No local geometry warning.')}</p>`;
  return `<section class="rm" data-compare>
    <nav class="rm-row rm-top"><a href="${base}">← Layout &amp; walk</a>
      <span>Private comparison · v${source.revision}</span></nav>
    <header class="rm-row rm-head"><h1>${e(width)}</h1>
      <div class="rm-row rm-mode" aria-label="Comparison view" role="group">
        <button type="button" data-show="split" aria-pressed="true">Split</button>
        <button type="button" data-show="before" aria-pressed="false">Before</button>
        <button type="button" data-show="after" aria-pressed="false">After</button>
        <button type="button" data-show="plan" aria-pressed="false">Plan</button>
      </div>
    </header>
    <div class="rm-columns">
      <div class="rm-scene">
        <div class="rm-view"><canvas data-diff width="960" height="540" aria-label="Width comparison"></canvas></div>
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
          <h2>One property · ${e(job.target)}</h2>
          <p>${e(config)}</p><p>${e(before)}</p><p>${e(after)}</p><p>${e(check)}</p>
          <ul>${blockers.map(v=>`<li>${e(v)}</li>`).join('')}</ul>
        </div>
        ${verdict(path,trial,e)}
        <div class="rm-verdict">
          <h2>Second opinion</h2>
          <p>Ask Level Design, Unreal, Blender Camera and Performance QA. They get the category, widths, view settings and check results. You choose whether to send the draft.</p>
          <a data-layout-crew href="/studio/projects/${project.id}/canvas?studioWork=layout.${id}">Prepare a crew question →</a>
        </div>
        <details><summary>What was checked?</summary>
          <p>Compared every saved property except the selected width. Repeated starting, door, camera and standing checks. Checked wider furniture against adjacent solids. Real editor, device and accessibility tests are separate.</p>
          ${issues('Before',from)}${issues('After',to)}
          <p>Keeping this authored change adds a revision. Reverting it creates another copy of the original, as long as the changed revision is still current.</p>
        </details>
      </div>
    </div>
    <textarea hidden data-pair>${e(JSON.stringify(detail))}</textarea>
    <script type="module" src="/rooms/compare-client.mjs"></script>
  </section>`;
}
