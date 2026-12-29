import {subjects,startLines,size} from './subjects.mjs';
import {techniques} from '../look/profiles.mjs';

const option=(id,label,e)=>`<option value="${e(id)}">${e(label)}</option>`;
const button=(id,title,extra='')=>`<button type="button" data-ds-${id} ${extra}>${title}</button>`;
const range=(id,label,min,max,value)=>`<label class="ds-bar"><span>${label} <output data-ds-${id}-value>${value}%</output></span>
  <input type="range" data-ds-${id} min="${min}" max="${max}" value="${value}"></label>`;

export function designContent({project,artists,crew,active,imageOptions,performers,archive},e){
  const base='/studio/projects/'+project.id;
  const data={artists,crew,active,performers,archive};
  const step=(n,label)=>`<button type="button" data-ds-pick="${n}" aria-pressed="${n===0}">
      <span><small>0${n+1}</small> <b>${label}</b></span>
      <canvas width="384" height="384" aria-hidden="true"></canvas></button>`;
  return `<div class="ds" data-design-desk="${e(JSON.stringify(data))}" data-project="${base}">
  <div class="ds-nav"><a href="${base}/look">← Look Studio</a><span>/</span>
    <a href="${base}">${e(project.title)}</a>
    <div class="ds-row ds-versions" data-ds-library-row hidden>
      <select data-ds-versions aria-label="Project design sheets"></select>
      ${button('more','Earlier','hidden') }<a data-ds-browse>Open</a>
    </div>
    <a href="${base}/content/frames/animate">Light table →</a></div>
  <header class="ds-head">
    <h1>Design sheets</h1>
    <label>Study <select data-ds-study>${Object.entries(subjects).map(([id,[label]])=>option(id,label,e)).join('')}</select></label>
    <div class="ds-row ds-files">${button('open','Add pictures') }${button('actor','3D actor') }${button('export','Sheet PNG')}</div>
  </header>
  <noscript>Use JavaScript to draw or compare pictures. <a href="${base}/workspace?job=designsheet">Open the team brief</a></noscript>
  <p data-ds-recovery hidden class="ds-error">This version could not open. Check the Studio connection and the saved layers.
    <a href="${base}/look/sheets">Start a new sheet</a></p>
  <div class="ds-body">
    <section aria-label="Design drawing" class="ds-board">
      <div class="ds-row ds-tools" role="group" aria-label="Drawing tools">
        ${['Draw','Erase','Position'].map((v,i)=>`<button data-ds-tool="${i}" aria-pressed="${i===0}">${v}</button>`).join('')}
        <input aria-label="Ink color" type="color" data-ds-ink value="#1a3038">
        <label class="ds-weight">Size <input type="range" min="1" max="64" value="6" data-ds-width></label>
        ${button('undo','Undo','disabled') }${button('redo','Redo','disabled')}
      </div>
      <div class="ds-work">
        <div class="ds-main">
          <div class="ds-frame"><canvas width="${size}" height="${size}" data-ds-paper aria-label="Front drawing"></canvas></div>
          <div class="ds-row ds-strip">
            <strong data-ds-slot tabindex="-1">01 · Front</strong>
            <label><input type="checkbox" data-ds-ghost> Trace</label>
            <label><input type="checkbox" data-ds-guides checked> Guides</label>
            ${button('all','Compare all','aria-pressed="false"')}
          </div>
        </div>
        <div class="ds-minis" role="group" aria-label="Select a drawing">
          ${subjects.turn[1].map((v,i)=>step(i,v)).join('')}
        </div>
      </div>
      <div class="ds-row ds-options">
        ${button('animate','Make it move') }${button('frames','Animation frames') }<input type="file" hidden multiple accept="image/png,image/webp,image/jpeg,.gbframes" data-ds-file>
        ${imageOptions.length?`<select data-ds-library aria-label="Choose a Library image"><option value="">Library image…</option>
          ${imageOptions.map(i=>option('/studio/library/assets/'+i.asset_id+'/versions/'+i.id+'/preview',i.title+' · '+i.label,e)).join('')}</select>`:''}
        ${button('copy','Copy to next view') }${button('wipe','Clear view')}
      </div>
      <p class="ds-tip" data-ds-pending hidden>Unsaved action timing · Open Make it move and save the take to keep these steps.</p>
      <p class="ds-msg" data-ds-msg role="status">Draw in a view or add up to three pictures. Undo also restores replaced drawings.</p>
      <p class="ds-tip" data-ds-tip></p>
      <details class="ds-adjust"><summary>Align drawings and guides</summary>
        <div class="ds-pair">
          ${range('x','Across',-100,100,0)}${range('y','Down',-100,100,0)}
          ${range('zoom','Scale',25,400,100)}
          <div class="ds-row">${button('flip','Mirror view','aria-pressed="false"') }${button('fit','Reset position')}${button('bake','Apply framing')}</div>
        </div>
        <h3>Shared guide lines</h3>
        <div class="ds-pair">${startLines.map((value,i)=>range('line'+i,['Top','Middle','Base'][i],1,99,value)).join('')}
        <label>Trace from<select data-ds-under></select></label></div>
        <p>Trace shows a second view under your drawing. Guides and tracing stay off the export. Apply framing crops at the paper edge and lets you draw in new margins. Ink stays separate.</p>
      </details>
    </section>
    <aside class="ds-panel" aria-label="Sheet controls">
      <label>Sheet name<input type="text" placeholder="Untitled study" data-ds-title maxlength="64" autocomplete="off"></label>
      <div class="ds-row ds-save">
        ${archive.enabled?button('save','Save version','disabled'):''}
        <span data-ds-state role="status">${archive.enabled?'New sheet':'Local tab · enable the Library to save'}</span>
      </div>
      <label>Preview and export
        <select data-ds-look>
          <option value="original">Original colors</option>
          <option value="silhouette">Silhouette · transparent art</option>
          <option value="values">Light and dark</option>
          ${archive.pinned&&archive.pinned.id!==active?.id?option('pinned','Saved · '+archive.pinned.name+' · v'+archive.pinned.version,e):''}
          ${active?option('active','Project · '+active.name+' · v'+active.version,e):''}
          ${Object.entries(techniques).map(([id,t])=>option(id,t.name,e)).join('')}
        </select>
      </label>
      <div data-ds-swatches class="ds-row ds-swatches" aria-label="Ink colors"></div>
      <label><span data-ds-caption>Front note</span><textarea data-ds-note rows="3" maxlength="180" placeholder="What must stay the same?"></textarea></label>
      <div class="ds-row ds-view">${button('return','See canvas') }${button('still','View PNG') }${button('clean','Clean strip')}</div>
      <section class="ds-crew">
        <h2>Visual development</h2>
        <a data-ds-workflow href="${base}/workspace${crew?'/'+crew.id:'?job=designsheet'}">${crew?'Review workflow '+crew.version:'Plan with five specialists'} →</a>
        <label data-ds-run-row hidden>Replies<select data-ds-run></select></label>
        <div data-ds-people></div>
      </section>
      <details class="ds-help"><summary>What goes into a file?</summary>
        <p>Save version keeps the source pictures, ink, notes, framing, guide lines, selected color treatment and art team link in this project. The version list includes earlier sheets. Opening one and saving again leaves the original in place.</p>
        <p>Sheet PNG includes the sheet name, view labels and your notes. A clean strip places three square images side by side. View PNG saves just the current image.</p>
        <p>Animation frames saves all three images as a .gbframes file for the Light table. Each lasts 12 frames at 24 fps. Empty views stay transparent. Open that file here to start from those pictures.</p>
        <p>Every download uses the current preview colors. Exports flatten images and ink. Team messages stay here unless you add them to your notes. Check permission before sharing pictures.</p>
      </details>
    </aside>
  </div>
  <dialog class="ds-motion" data-ds-motion aria-labelledby="ds-motion-title">
    <div class="ds-row ds-move-head">
      <h2 id="ds-motion-title">Make it move</h2>${button('dismiss','Close')}
    </div>
    <div class="ds-animate">
      <div class="ds-clip">
        <canvas width="640" height="640" data-ds-preview aria-label="Animation preview"></canvas>
        <div class="ds-row ds-playback">
          ${button('play','Play loop','aria-pressed="false"') }<span data-ds-step></span>
        </div>
        <input data-ds-scrub aria-label="Animation frame" type="range" min="0" step="1" value="0" max="0">
        <div class="ds-row">
          <span data-ds-length></span>
          <label>FPS <select data-ds-rate>
            ${[8,12,15,24,25,30,48,60].map(v=>`<option ${v===24?'selected':''}>${v}</option>`).join('')}
          </select></label>
        </div>
      </div>
      <div class="ds-arrange">
        <label>Action name<input type="text" data-ds-take-name maxlength="64" autocomplete="off"></label>
        <div class="ds-row ds-loops">
          ${button('forward','In order') }${button('return-loop','Ping-pong')}
          <select aria-label="Set every hold" data-ds-pace>
            ${[1,2,3,4,6,8,12,24].map(n=>`<option value="${n}" ${n===6?'selected':''}>${n}f each</option>`).join('')}
          </select>
        </div>
        <div class="ds-headers"><span>Drawing</span><span>Frames</span></div>
        <div class="ds-parts" data-ds-parts></div>
        ${button('add-step','+ Add step')}
        <p>Repeat a drawing to return to it. Give the most important pose a longer hold.</p>
      </div>
    </div>
    <section class="ds-move-last">
      <div class="ds-row">
        ${archive.enabled?button('make','Save take'):''}
        ${button('download','Download .gbframes')}
        <span data-ds-message role="status"></span>
      </div>
      <div class="ds-row" data-ds-paths hidden>
        <a data-ds-light target="_blank" rel="noopener">Film · Open in Light table ↗</a>
        <label>Play when<select data-ds-action>
          <option value="">Standing</option><option value="run">Running</option>
          <option value="jump">Jumping</option><option value="fall">Falling</option>
        </select></label>
        <label data-ds-rest-row hidden>Standing pose<select data-ds-rest></select></label>
        <a data-ds-game target="_blank" rel="noopener">Game · Play this action ↗</a>
      </div>
      <p>Only the action name and clean pictures with this timing go into a Studio take. Save the sheet separately to keep its editable layers. The checkerboard stays out of both files.</p>
    </section>
  </dialog>
  <dialog data-ds-pick-actor aria-labelledby="ds-actor-label">
    <h2 id="ds-actor-label">Sketch from a 3D actor</h2>
    <p>Use a saved performance or a Studio rig. This replaces the three images together. Undo restores them.</p>
    <label>Actor<select data-ds-source><optgroup label="Saved performances" data-ds-saved-actors></optgroup>
      <optgroup label="Studio rigs">
        <option value="story">Feature animation</option><option value="compact">Cartoon</option>
        <option value="line">Long lines</option><option value="study">Natural proportions</option>
      </optgroup></select></label>
    ${button('earlier','Earlier performances','hidden')}
    <label>Views<select data-ds-angles>
      <option value="turn">Front, profile and back</option>
      <option value="pose">Three moments in motion</option>
    </select></label>
    <label data-ds-pose-row>Pose<select data-ds-pose>
      <option value="rest">Standing reference</option>
      <option value="start">First frame</option>
      <option value="middle">Middle frame</option>
      <option value="end">Last frame</option>
    </select></label>
    <label data-ds-move-row hidden>Motion<select data-ds-move>
      <option value="take">Saved motion</option>
      <option value="greet">Wave</option><option value="jump">Jump</option>
      <option value="run">Run</option><option value="guard">Guard</option><option value="walk">Walk</option>
    </select></label>
    <div data-ds-moments hidden>
      ${[0,34,68].map((v,i)=>range('moment'+i,['First','Middle','Last'][i],0,100,v)).join('')}
      <p>Choose a percentage of the motion for each pose. Try 15%, 50% and 85% to show a jump and landing.</p>
    </div>
    <div class="ds-row">${button('place','Use three views') }${button('cancel','Cancel')}</div>
    <p data-ds-issue role="alert"></p>
    <a href="${base}/actors" target="_blank" rel="noopener">Design an actor in Performance Studio ↗</a>
  </dialog>
  <script type="module" src="/sheets/editor.mjs"></script>
</div>`;
}
