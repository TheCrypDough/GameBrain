import { modes,keys,decisions,ledger } from './spec.mjs';
import { rates } from '../edits/timeline.mjs';
import { keptPanels } from './store.mjs';

const opts=(options,selected='')=>Object.entries(options).map(([key,label])=>
  `<option value="${key}"${key===selected?' selected':''}>${label}</option>`).join('');
const number=(name,label,min,max,value)=>`<label>${label}<input type="number" name="${name}" min="${min}" max="${max}" value="${value}" required></label>`;
const path=f=>`/studio/library/assets/${f.asset_id}/versions/${f.id}/preview`;
const sourceLink=(file,e)=>`<a href="/studio/library/assets/${file.asset_id}#version-${file.id}">${e(file.title)} · ${e(file.label)}${file.pinned?'':' · Pin again'}</a>`;
function resultPage({saved:s,base,project,selection,canBuild,cut,stems=[]},e){
  if(!s)return '';
  const route=base+'/'+s.id;
  const fields=`<input type="hidden" name="stamp" value="${s.stamp}"><input type="hidden" name="selection" value="${selection}">`;
  const {parts,plan,atlas}=s.sheet,film=s.mode==='panels';
  const preview=output=>{
    const part=parts.find(p=>p.cell===output.cell);
    const review=s.reviews.find(r=>r.cell===output.cell);
    const heading=film?`${part.cell} · ${e(part.label)} · ${part.frames} frames`:`${atlas.width} × ${atlas.height} · ${parts.length} cells`;
    return `<div class="fs-result" data-item="${output.cell}">
      <strong>${heading}</strong>
      ${film?`<video controls muted playsinline preload="metadata" src="${path(output)}" aria-label="${e(part.label)}"></video>`:
        `<img class="fs-out" loading="lazy" src="${path(output)}" alt="Finished sprite grid">`}
      <div>${sourceLink(output,e)}</div>
      ${film&&output.pinned?`<a href="/studio/projects/${project.id}/content/recordings?source=${output.id}">Edit this panel →</a>`:''}
      <label>Decision<select required data-vote><option value="">Review</option>${opts(decisions,review?.status)}</select></label>
      <label>What did you notice?<input data-why maxlength="240" required value="${e(review?.note||'')}" placeholder="${film?'Check the edges and action':'Check the pivot and loop'}"></label>
    </div>`;
  };
  const ready=s.outputs.length&&s.outputs.every(o=>o.pinned);
  const score=film&&ledger(s.sheet,s.reviews);
  const kept=keptPanels(s);
  return `<section id="results" class="ed-card fs-finish">
    <div class="ed-flex"><h2>${s.outputs.length?'Review the results':'Make the files'}</h2><span>Saved v${s.version} · ${e(s.title)}</span></div>
    <a href="/studio/projects/${project.id}/canvas?studioWork=sheet.${s.id}" data-crew-review>Review the layout with ${film?'Editing and Continuity':s.mode==='sprites'?'Animation and Performance QA':'VFX and Performance QA'} →</a>
    <p data-stale hidden>Save the new layout before processing it or <a href="${route}#results">reopen v${s.version}</a>.</p>
    <div>${sourceLink(s.file,e)} <small>· ${e(s.file.credit||'Check credits')} · ${e(s.file.rights||'Check usage rights')}</small></div>
    ${!s.file.pinned?'<p>Pin the source again to work with this version.</p>':!ready?canBuild||s.outputs.length?
      `<form method="post" action="${route}/build" data-build>
        <input type="hidden" name="stamp" value="${s.stamp}">
        <label><input type="checkbox" name="rights" value="yes" required> I checked the layout and have the rights to work with this source.</label>
        <button>${s.outputs.length?'Pin these results again':film?'Extract silent panels':'Build sprite sheet'}</button>
        <span role="status"></span></form>`:
      '<p>Enable GAMEBRAIN_LOCAL_FFMPEG on the Studio host to process this source.</p>':
      `${film?`<p>Each clip has its own frame range. The original mixed audio stays with the source.</p>`:
        `<div class="fs-check"><strong>${s.report.empty.length?'Empty cells · '+s.report.empty.join(', '):'All cells contain artwork'}</strong>
        <p>${s.report.edges.length?'Check for clipped edges in cells '+s.report.edges.join(', ')+'.':'No visible pixels touch a cell edge.'}
        ${(s.report.rgbaBytes/1048576).toFixed(2)} MiB raw RGBA before mipmaps and engine overhead.</p>
        <details><summary>Check repeating backgrounds</summary>
          <p>Compare the opposite edges. Zero means matching edge pixels, with transparent colors weighted by opacity. Watch the tile in motion too.</p>
          <ol>${s.report.seams.map(r=>`<li>${r.cell} · Left to right ${r.horizontal} · Top to bottom ${r.vertical}</li>`).join('')}</ol>
        </details></div>`}
        <form method="post" action="${route}/review" data-rating>${fields}
          <div class="fs-result-list">${s.outputs.map(preview).join('')}</div>
          <div class="ed-flex"><button>Save review</button><button type="reset" class="quiet">Reset review</button></div><span role="status"></span></form>
        ${film?`<p>${score.seconds.toFixed(2)} s kept of ${(score.frames/plan.fps).toFixed(2)} s.
          ${score.perSecond===null?'':score.perSecond.toFixed(2)+' per kept second.'}
          ${plan.spent&&plan.separate?`Whole batch ${plan.spent} · Estimate for separate clips ${plan.separate}. Compare only if the usable footage is equivalent.`:''}</p>`:''}
        ${kept.length?kept.some(p=>p.end<100)?'<p>For a film cut, keep at least a tenth of a second per shot.</p>':
          `<form method="post" action="${route}/cut" data-film-cut>${fields}
            ${!cut&&stems.length?`<label class="ed-flex"><input type="checkbox" name="audio" checked value="${stems.map(f=>f.id).join(',')}">
              Add Wick’s music and flight sounds as two editable tracks</label>`:''}
            <button>${cut?'Open the film cut':'Make a film cut'}</button>
            <small>${cut?'Resume your timeline edits.':'Arrange the shots in order. Edit sound and captions in the cut.'}
              Cells ${kept.map(p=>p.cell).join(' → ')}</small></form>`:''}
        ${s.reviews.some(r=>r.status==='keep')?`<form method="post" action="${route}/download" data-download>${fields}
          <button class="quiet">${film?'Download kept panels':'Download sprites and Godot project'}</button>
          <small>${film?'Silent MP4 files':'Transparent PNG, Godot 4 resources and offline preview'}, frame map, credit and rights. Review notes and costs stay here.</small></form>`:''}`}
  </section>`;
}

export function sheetPage(view,e){
  const {project,base,pins,source,saved,history,latest,example,sampleId,canSample,canBuild,next}=view;
  const choices=pins.slice();
  if(saved&&!choices.some(f=>f.id===saved.file.id))choices.push(saved.file);
  const data={base,next,canBuild,pins:choices.map(f=>({id:f.id,kind:f.kind,title:f.title,preview:path(f),sample:f.sha256===sampleId})),
    example,parent:saved?.id,plan:saved?.sheet.plan,media:saved?.sheet.media,source:saved?.source_id??source};
  const link=s=>`<a href="${base}/${s.id}"${s.id===saved?.id?' aria-current="page"':''}>${e(s.title)} · v${s.version}</a>`;
  return `<div class="ed fs" data-sheet-room>
    <div class="ed-flex"><a class="back" href="/studio/projects/${project.id}/content">← ${e(project.title)} · Content Studio</a>
      <a href="/studio/library">Library</a>
      <a href="${base}/animate">Animate separate pictures →</a>
      ${view.actor?`<a href="/studio/projects/${project.id}/actors/${view.actor}/sprites">Source performance →</a>`:''}
      ${saved?`<a href="${base}">New sheet</a><a href="#results">Results</a>`:''}
    </div>
    <div class="ed-flex"><h1>Panels and sprites</h1>
      ${latest.length?`<details><summary>Saved sheets (${latest.length})</summary><nav>${history.map(link).join('')}
        ${latest.filter(s=>s.family!==saved?.family).map(link).join('')}</nav></details>`:''}</div>
    <div class="fs-intro">
      <label>Project source<select data-source ${saved?'disabled':''}><option value="">Choose a pinned picture or video</option>
      ${choices.map(f=>`<option value="${f.id}"${f.id===data.source?' selected':''}>${e(f.title)} · ${e(f.label)}</option>`).join('')}</select></label>
      <p>Pin a PNG or JPEG to animate a pose sheet. Choose an MP4 or WebM to separate shots or sample an effect.</p>
    </div>
    <section class="ed-card fs-demo" data-demo ${data.source?'hidden':''}>
      <div class="fs-moon"><canvas width="256" height="256" data-wick aria-label="Wick in flight"></canvas></div>
      <div><small>START WITH AN EXAMPLE</small><h2>Wick, the night courier</h2>
      <p>Watch the little lantern signal before takeoff. Sixteen poses give Wick four actions. Change the speed or move the pivot, then try the result in Godot.</p>
      ${canSample?`<form action="${base}/sample" method="post"><button>Try Wick’s sprite sheet</button>
        <small>Reuses a pinned example in this project.</small></form>
        ${canBuild?`<form action="${base}/sample" method="post" data-movie><input type="hidden" name="movie" value="yes">
          <button class="quiet">Try the four-shot film</button>
          <small>Pin four panels and two separate audio tracks. Keep all four in order to hear the score in your cut.</small></form>`:''}`:'<p>Open a Studio with its Library connected to try Wick.</p>'}
      </div>
    </section>
    <p role="status" data-loading></p>
    <form data-sheet="${e(JSON.stringify(data))}" action="${base}" method="post" hidden>
      <div class="ed-head fs-head">
        <label>Name<input type="text" name="title" maxlength="84" required></label>
        <label>What are you making?<select name="mode">${opts(modes)}</select></label>
      </div>
      <div class="ed-grid fs-layout">
        <section class="ed-card fs-stage">
          <div class="ed-flex"><strong data-dims></strong><span data-cell></span></div>
          <div class="fs-main" data-display>
            <canvas data-grid width="800" height="540" aria-label="Sheet with numbered crop regions"></canvas>
            <img data-image hidden alt=""><video playsinline muted preload="metadata" data-clip hidden></video>
          </div>
          <div data-video>
            <input aria-label="Source frame" type="range" min="0" max="1" value="0" data-scrub>
            <div class="ed-flex"><span data-at></span><button type="button" data-play class="quiet">Play source</button></div>
          </div>
          <div class="fs-focus">
            <div class="fs-checker" data-focus><canvas width="512" height="320" data-preview aria-label="Current action or shot"></canvas></div>
            <div>
              <div data-animation>
                <label>Preview action<select data-action></select></label>
                <div class="ed-flex"><button type="button" class="quiet" data-pause>Pause</button>
                  <button type="button" class="quiet" data-step>Next cel</button></div>
                <label><input type="checkbox" data-repeat> Scroll as a background</label>
              </div>
              <div data-panels><strong data-active></strong><p>Pick a panel in the grid to see its edges. Change its own start and end below.</p></div>
              <small data-info></small>
            </div>
          </div>
          <div class="fs-index" data-index aria-label="Select a cell"></div>
          <p data-hint></p>
        </section>
        <section class="ed-card fs-controls">
          <div class="ed-flex"><h2>Grid</h2><div class="ed-flex" data-panels>
            <button type="button" class="quiet" data-grid-count="2">2 × 2</button>
            <button type="button" class="quiet" data-grid-count="3">3 × 3</button></div></div>
          <div class="fs-pair">${number('columns','Columns',1,9,2)}${number('rows','Rows',1,9,2)}</div>
          <details data-trim><summary>Margins and gaps in pixels</summary>
          <div class="fs-pair">${number('borderX','Left and right',0,4096,0)}${number('borderY','Top and bottom',0,4096,0)}</div>
          <div class="fs-pair" data-gaps>${number('gapX','Column gap',0,8192,0)}${number('gapY','Row gap',0,8192,0)}</div></details>
          <div class="fs-pair" data-video><label>Source FPS<select name="fps">${opts(Object.fromEntries(rates.map(n=>[n,n])))}</select></label>
            <label data-motion>Max cel size<select name="size">${opts({64:'64 px',128:'128 px',256:'256 px',512:'512 px'})}</select></label></div>
          <div class="fs-pair" data-motion>${number('first','First frame',0,216000,0)}${number('stride','Step in frames',1,300,2)}</div>
          <div data-panels>
            <h2>Silent clips</h2>
            <p>Choose cells to keep. Start counting at zero and stop just before the end number.</p>
            <p>Set the order for the film cut. Each number stays with its original cell.</p>
            <div data-shots></div>
            <details><summary>Compare cost per usable second</summary>
              <p>Include retries. Use one unit for both estimates, such as credits.</p>
              <div class="fs-pair"><label>Spent on batch<input name="spent" type="number" min="0.0001" step="any"></label>
              <label>Separate estimate<input name="separate" type="number" min="0.0001" step="any"></label></div>
            </details>
          </div>
          <div data-animation>
            <label>Background<select name="key">${opts(keys)}</select></label>
            <small>Inspect keyed edges on the finished PNG. Start with a clean, uniform backdrop.</small>
            <div class="fs-pair">${number('pivotX','Pivot X %',0,100,50)}${number('pivotY','Pivot Y %',0,100,50)}</div>
            <h2>Animation states</h2>
            <p>Start at cell 1. Include both ends. Reuse a cell in as many actions as you like.</p>
            <div data-states></div>
            <button type="button" class="quiet" data-add>+ Add state</button>
            <label>Expected actions<input name="expected" placeholder="idle fly dash land" maxlength="820"></label>
            <p data-coverage></p>
          </div>
        </section>
      </div>
      <div class="ed-save"><span role="status" data-status></span>
        ${saved&&history[0].id!==saved.id?`<a href="${base}/${history[0].id}">Edit latest v${history[0].version}</a>`:
          `<button data-save>${saved?'Save next version':'Save layout'}</button>`}
      </div>
    </form>
    ${resultPage(view,e)}
    <noscript>Enable JavaScript to preview frames and change the layout.</noscript>
    <script type="module" src="/frames/editor.js"></script>
  </div>`;
}
