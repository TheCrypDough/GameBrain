import {cameraTeamPanel,inspectionTools} from './camera-review.mjs';
import { furniture } from './plan.mjs';

const buttons=(key,labels)=>Object.entries(labels).map(([value,title])=>
  `<button type="button" data-${key}="${value}">${title}</button>`).join('');
const select=(label,name,opts)=>`<label>${label}<select data-${name}>${Object.entries(opts).map(([v,t])=>
  `<option value="${v}">${t}</option>`).join('')}</select></label>`;
const modeButtons=buttons('mode',{plan:'Plan',walk:'Walk',film:'Film'});
const planTools=buttons('tool',{select:'Select',room:'Room',wall:'Wall',door:'Door',window:'Window',
  prop:'Furniture',floor:'Floor',start:'Start',ruler:'Measure'});
const options=Object.fromEntries(Object.entries(furniture).map(([k,[v]])=>[k,v]));

function angles(){
  return `<section data-angles aria-label="Photo coverage" hidden>
    <div class="rm-row">
      <button data-angle-run type="button">Check both directions</button>
      <span data-angle-brief>Where do you need more photos?</span>
    </div>
    <div data-angle-panel hidden>
      <div class="rm-angle-lines" aria-label="Average samples with two camera angles out of 108">
        <button type="button" data-look-film><strong>Film</strong> <span data-average-film></span>
          <canvas aria-hidden="true" data-band-film height="20"></canvas></button>
        <button type="button" data-look-back><strong>Look back</strong> <span data-average-back></span>
          <canvas aria-hidden="true" data-band-back height="20"></canvas></button>
      </div>
      <p data-angle-tip></p>
      <p data-angle-score></p>
      <label class="rm-inline"><input type="checkbox" data-angle-ink checked> Mark gaps in the view</label>
      <div class="rm-row" data-pickups></div>
      <div class="rm-row">
        <button type="button" data-field-notes>Save shot list</button>
        <a data-angle-ask>Draft a crew question</a>
      </div>
      <details><summary>How to read the check</summary>
        <p>Each frame samples 108 areas. The bars show how many have at least two candidate camera angles. A short bar suggests a view to inspect. Use the film slider to move through the shot.</p>
        <p>× means no sampled point. A ring means no close direction. A dash means only one. For a second direction, move sideways if safe and allowed. Keep the same detail in both photos.</p>
        <p>This is an estimate of camera overlap. Glass, reflections, a poor camera match and unseen surfaces can fool it. Check a second known distance. A clear spot in the drawing cannot tell you if a real location is safe.</p>
        <p>The shot list includes local positions. Keep it private. The crew draft uses counts, frame numbers and broad regions. It leaves the pictures, positions, names and notes here.</p>
      </details>
    </div>
  </section>`;
}

function connect(){
  const side=(letter,depth)=>`<div class="rm-join-side">
    <h3>${letter==='a'?'A · Here':'B · Add a space'}</h3>
    ${letter==='a'?'<p data-base-name></p>':'<label>Layout<select data-other></select></label>'}
    <label>Opening<select data-door-${letter}></select></label>
    <label>Keep the side<select data-side-${letter}></select></label>
    <label>Walk distance (m)<input type="number" inputmode="decimal" min="1" max="8" step=".1" data-depth-${letter} value="${depth}"></label>
  </div>`;
  return `<details data-link-tools>
    <summary>Connect two spaces</summary>
    <p>Line up a street and an interior using the same doorway in both plans. Keep one side of each. Try Lantern court with the front door of The Tide Room.</p>
    <button type="button" data-connect>Match doorways</button>
    <output data-connect-info role="status"></output>
  </details>
  <dialog class="rm-join" data-connect-dialog aria-labelledby="connect-title">
    <div class="rm-row"><h2 id="connect-title">Match doorways</h2><button type="button" data-close-join>Close</button></div>
    <p>Choose the same entrance, then the side of each space to keep. The map shows the result. A keeps its wall across the overlap. B moves and rotates without resizing.</p>
    <div class="rm-join-grid">
      <div class="rm-join-choose">
        ${side('a',2.6)}${side('b',4.4)}
      </div>
      <div class="rm-join-result">
        <canvas data-join-preview width="870" height="650" aria-label="Plan preview with the matched entrance circled and the route marked"></canvas>
        <div class="rm-row"><span>A · Here</span><span>B · Added</span></div>
        ${select('Route','direction',{intoA:'B → A',intoB:'A → B'})}
        <p data-join-trim></p><p data-join-warn></p>
        <output data-join-report role="status"></output>
        <p>The draft replaces your start and camera marks. B supplies shapes by default.</p>
        <label class="rm-inline" data-join-models hidden><input type="checkbox" data-join-scan> Line up both photo models</label>
        <p data-pair-hint hidden></p>
        <label class="rm-inline" data-ack-line hidden><input type="checkbox" data-join-ack> I reviewed what the draft omits</label>
        <button type="button" class="rm-main" data-use-join disabled>Try this crossing</button>
      </div>
    </div>
  </dialog>`;
}

function cameraEntry(){
  return `<details class="rm-camera-entry" data-origin hidden>
    <summary>Start at a photo</summary>
    <p data-origin-warning class="rm-trouble" role="status"></p>
    <div data-origin-choices>
      <div class="rm-row">
        <select aria-label="Choose a recovered camera" data-origin-photo></select>
        <button type="button" data-origin-eye>Go to camera</button>
        <button type="button" data-origin-feet>Eye level</button>
        <button type="button" data-origin-compare aria-pressed="false">Compare</button>
      </div>
      <label class="rm-split" data-origin-wipe hidden>Photo
        <input data-origin-pct aria-label="Photo and scene divider" type="range" min="0" max="100" value="50">Scene
      </label>
      <label class="rm-inline" data-origin-framing><input type="checkbox" data-origin-lens> Keep photo lens and tilt at eye level</label>
      <p data-origin-info></p>
      <details data-origin-film hidden>
        <summary>Put this camera in Film</summary>
        <div data-origin-replace>
          <div class="rm-row">
            <select data-origin-mark aria-label="Camera mark to replace"></select>
            <button type="button" data-origin-swap>Replace mark</button>
          </div>
          <p>Keep the timing and change one viewpoint. Check the route in Film. Undo restores the previous mark.</p>
        </div>
        <div data-origin-move>
          <p>Finish at player height with the Eye level framing you chose. This replaces the route and walk start in your draft. Reset walk uses a 72° lens. Undo restores both.</p>
          <button type="button" data-origin-landing>Try a 2 s handoff</button>
        </div>
      </details>
    </div>
  </details>`;
}

function matchDialog(){
  return `<button type="button" data-camera-open>Match a photo</button>
    <dialog class="rm-matching" data-camera-dialog aria-labelledby="camera-title">
      <div class="rm-pair-intro">
        <div><small>Camera department</small><h2 id="camera-title">Match a photo</h2></div>
        <div class="rm-row"><button type="button" data-camera-close>Close</button></div>
      </div>
      <div class="rm-pair-body">
        <div class="rm-row" data-camera-sources>
          <input hidden type="file" accept="image/png,image/jpeg,image/webp" data-camera-file>
          <button type="button" data-camera-open-file>Choose photo</button>
          <button type="button" hidden data-camera-overlay>Use comparison photo</button>
          <button type="button" data-camera-demo>Try a practice angle</button>
          <button type="button" data-camera-practice>Practice a repair</button>
        </div>
        <div class="rm-row" data-camera-borrowed hidden>
          <strong data-camera-caption></strong>
          <button type="button" data-camera-move>Walk and retry</button>
          <small>Close clears this frame. Walk and retry keeps it in this tab and clears the points.</small>
        </div>
        <p data-camera-step role="status"></p>
        <div class="rm-pair-images" data-camera-images>
          <div><p>01 / Your set</p>
            <canvas data-camera-scene tabindex="0" role="button" aria-label="Mark a detail on the set" aria-describedby="camera-help"></canvas>
          </div>
          <div data-camera-ref><p>02 / Reference</p>
            <canvas data-camera-target tabindex="0" role="button" aria-label="Mark the same detail in the photo" aria-describedby="camera-help"></canvas>
            <div class="rm-pair-drop" data-camera-start>
              <strong>Find this angle in your set</strong>
              <p>Choose a level photo of the same place. Include details at different distances.</p>
              <small>JPEG, PNG or WebP up to 12 MiB</small>
            </div>
          </div>
        </div>
        <div class="rm-pair-controls" data-camera-controls hidden>
          <div class="rm-row">
            <strong data-camera-count></strong>
            <select data-camera-edit hidden aria-label="Pair to correct"></select>
            <button type="button" data-camera-undo>Undo point</button>
            <button type="button" data-camera-clear>Clear pairs</button>
            <label class="rm-inline"><input type="checkbox" data-camera-lock> Keep lens</label>
            <button class="rm-main" type="button" data-camera-run>Find camera</button>
            <button type="button" data-camera-stop hidden>Stop</button>
          </div>
          <p id="camera-help">Hold and drag to magnify. Release on the same corner in each picture. Include foreground and background. The last pair tests the result. Use arrows, Shift for fine steps and Enter to mark.</p>
        </div>
        <div data-camera-review hidden>
          <div class="rm-pair-result"><canvas data-camera-wipe aria-label="Reference photo on the left, set from the new camera on the right"></canvas></div>
          <label class="rm-pair-slide" data-camera-slide-box><span>Set</span><input type="range" data-camera-slide aria-label="Photo coverage" min="0" max="100" value="50"><span>Photo</span></label>
          <div class="rm-row" data-camera-viewbar hidden>
            <p data-camera-observation aria-live="polite" hidden></p>
            <button type="button" data-camera-mine hidden>My view</button>
          </div>
          <div class="rm-row rm-camera-fix" data-camera-drill hidden>
            <p data-camera-lesson></p>
            <button type="button" data-camera-answer>Put pair back</button>
          </div>
          ${inspectionTools()}
          <div class="rm-pair-numbers"><div><small>Lens</small><strong data-camera-angle></strong></div>
            <div><small>Fit error</small><strong data-camera-error></strong></div>
            <div><small>Last pair</small><strong data-camera-check></strong></div>
          </div>
          <p data-camera-position></p>
          <button type="button" data-camera-gate hidden>See film frame</button>
          <div class="rm-row">
            <button type="button" data-camera-adjust>Edit pairs</button>
            <button type="button" data-camera-worst></button>
            <button type="button" data-camera-walk>Use in Walk</button>
            <select data-camera-mark aria-label="Film camera mark"></select>
            <button type="button" class="rm-main" data-camera-film>Use in Film</button>
          </div>
          <p data-camera-instruction></p>
          ${cameraTeamPanel()}
        </div>
        <p class="rm-camera-private">The picture stays in this browser. Find camera sends point coordinates and lens settings to your Studio host. Save the plan to keep a film mark.</p>
      </div>
    </dialog>`;
}

function workspace(entries,canMatch){
  return `<div class="rm-scene">
    <div class="rm-tools rm-row" data-only="plan" aria-label="Drawing tools">
      ${planTools}
      <div data-props hidden>${select('Add','furniture',options)}</div>
      <button data-finish type="button" hidden>Close floor</button>
      <button data-cancel type="button" hidden>Cancel</button>
    </div>
    <div class="rm-view" data-view>
      <canvas data-map tabindex="0" aria-label="Room plan in metres. Pick a tool then click or tap to place it. Drag to pan."></canvas>
      <canvas data-world tabindex="0" aria-label="3D view. Use WASD or arrows to move. Drag to look." hidden></canvas>
      <canvas data-plate aria-hidden="true" hidden></canvas>
      <canvas data-photo hidden></canvas>
      <canvas data-angle-grid width="960" height="540" hidden aria-hidden="true"></canvas>
      <div data-view-gap hidden>
        <span role="status">Outside the photo view</span>
        <button data-face-model class="rm-main" type="button">Face the scene</button>
      </div>
      <div class="rm-fit" data-only="plan">
        <button data-minus type="button" aria-label="Zoom out">−</button>
        <button data-fit type="button">Fit</button>
        <button data-plus type="button" aria-label="Zoom in">+</button>
      </div>
      <div data-only="walk" class="rm-pad" hidden>
        <button type="button" data-key="w" aria-label="Walk forward">↑</button>
        <button type="button" data-key="a" aria-label="Step left">←</button>
        <button type="button" data-key="s" aria-label="Walk back">↓</button>
        <button type="button" data-key="d" aria-label="Step right">→</button>
      </div>
    </div>
    <div class="rm-row rm-bar" data-only="plan">
      <span data-hint></span>
      <label class="rm-inline">Snap<select data-snap><option value=".25">25 cm</option><option value=".1">10 cm</option>
        <option value="1">1 m</option><option value="0">Off</option></select></label>
    </div>
    <div data-only="walk" hidden>
      ${entries?cameraEntry():''}
      <div class="rm-bar rm-row">
        <button data-home type="button">Reset walk</button>
        <button data-look-behind type="button">Turn around</button>
        <button data-here type="button">Set start here</button>
        <button data-add-camera class="rm-main" type="button">+ Camera mark</button>
        <output data-position></output>
      </div>
      <p>Walk with WASD or the arrows. Drag to look around. <span data-pick>Tap an object to edit it.</span></p>
    </div>
    <div data-only="film" hidden>
      <div class="rm-row rm-bar">
        <button type="button" class="rm-main" data-play>Play</button>
        <input data-seek aria-label="Film frame" type="range" min="0" max="0" step="1" value="0">
        <output data-timecode></output>
        <button type="button" data-take>Walk from here</button>
        <button type="button" data-print-film hidden>Make a movie</button>
      </div>
      <details data-direct hidden>
        <summary>Try a prop move</summary>
        <form data-prop-direction>
          <div class="rm-row">
            <label>Furnishing<select data-actor-prop required></select></label>
            <label>Direction<input data-move-request type="text" maxlength="120" autocomplete="off"
              placeholder="15 cm east, 15° left" required></label>
          </div>
          <output data-move-status role="status"></output>
          <div class="rm-row">
            <button type="submit" class="rm-main" data-move-compare disabled>Compare</button>
            <button type="button" data-move-sample disabled>Try a move and turn</button>
          </div>
          <p>Move east, west, north or south in cm or m. Turn left or right in degrees. The crew can review the comparison.</p>
        </form>
      </details>
      ${angles()}
      <div data-marks class="rm-row"></div>
      <label class="rm-inline"><input data-eye type="checkbox">Check the same route at standing height</label>
    </div>
    <div data-seeing hidden>
      <div class="rm-options rm-row" data-looks>
        <div data-layer hidden>${select('Layer','backdrop',{photo:'Photo model',blend:'Blend both',room:'Geometry'})}</div>
        ${select('View','quality',{full:'Furnished',blockout:'Blockout',fast:'Lightweight'})}
        ${select('Light','sun',{afternoon:'Afternoon',sunset:'Sunset',blue:'Blue hour'})}
        ${select('Surroundings','coast',{flat:'Neutral ground',sea:'Coastal set'})}
      </div>
      ${canMatch?matchDialog():''}
      <details class="rm-sky" data-sky-panel>
        <summary>Light the room from a sky</summary>
        <p>Use a practice sky or measure a panorama with Bloodshot. Save the plan to carry this light into a shot or walkthrough.</p>
        <div class="rm-row">
          <label>Sky<select data-sky-source>
            <option value="low">Sample · Low sun</option>
            <option value="soft">Sample · Cloud cover</option>
          </select></label>
          <button type="button" class="rm-main" data-sky-read>Try sample</button>
          <button type="button" data-sky-cancel hidden>Stop</button>
          <a href="/studio/library" data-sky-library>Library</a>
        </div>
        <p data-sky-host></p>
        <div data-sky-controls hidden>
          <div class="rm-daylight">
            <svg viewBox="0 0 96 96" width="96" height="96" role="img" data-sky-dial>
              <circle cx="48" cy="48" r="33" data-sky-fill opacity=".22"/>
              <circle cx="48" cy="48" r="33" fill="none" stroke="currentColor" opacity=".5"/>
              <text text-anchor="middle" x="48" y="11" font-size="12" fill="currentColor">N</text>
              <g data-sky-orbit>
                <path d="M48 20 V48" stroke="#ffc877" stroke-width="2"/>
                <path d="M48 48 V76" stroke="currentColor" stroke-dasharray="3 3"/>
                <circle cx="48" cy="21" r="6" data-sky-key/>
              </g>
              <circle cx="48" cy="48" r="3" fill="currentColor"/>
            </svg>
            <div><strong data-sky-current></strong><span data-sky-position></span><span data-sky-amount></span></div>
            <div>
              <label data-sky-turn-box>Turn light <output data-sky-angle></output>
                <input type="range" min="-180" max="180" step="1" data-sky-turn>
              </label>
              <label>Exposure <output data-sky-ev></output>
                <input type="range" min="-4" max="4" step=".25" data-sky-stops>
              </label>
            </div>
          </div>
          <p data-sky-limit hidden>The sun is close to the horizon. Direct light is limited in this preview.</p>
          <div class="rm-row">
            <button type="button" data-sky-compare></button>
            <button type="button" data-sky-zero>Reset adjustments</button>
            <button type="button" data-sky-remove>Remove sky</button>
          </div>
          <small>The dotted line points down the shadow. Percentages show the light on a level surface. North follows the room plan.</small>
        </div>
        <p data-sky-status role="status"></p>
        <small>Only the lighting values travel with the room. The panorama stays private. A photo model keeps its own lighting.</small>
      </details>
      <p data-performance></p>
      <div data-match hidden class="rm-row">
        <label>Compare a photo<select data-overlay></select></label>
        <label>Photo strength<input data-alpha type="range" min="0" max="100" value="45"></label>
        <p data-gate></p>
      </div>
    </div>
    <p data-message role="status" aria-live="polite"></p>
  </div>`;
}

function tracing(){
  return `<details data-trace>
    <summary>Trace a floor plan</summary>
    <p data-trace-guide>Choose a floor plan you have permission to use. Set its scale before tracing. Recalibration moves only the image.</p>
    <div data-paper hidden>
      <label>Saved image<select data-sheet></select></label>
      <form data-sheet-settings hidden>
        <div data-sheet-fields class="rm-fields"></div>
        <button type="submit">Align image</button>
      </form>
      <label>Known distance in metres<input type="number" data-length step="any" min=".01" max="800" value="3"></label>
      <button data-tool="scale" type="button">Mark two points to set scale</button>
      <p data-calibrated></p>
    </div>
  </details>`;
}
function screenings(films){
  return `<details data-screening ${films.length?'':'hidden'}>
    <summary>Saved movies</summary>
    <label>Layout and film<select data-film-list>
      <option value="">Choose a movie</option>
      ${films.map(v=>`<option value="${v.id}">Layout v${v.layout} · Film ${v.version}</option>`).join('')}
    </select></label>
    <div data-screen-box hidden>
      <video data-screen controls playsinline preload="metadata" aria-label="Saved camera pass"></video>
      <p data-screen-facts></p>
      <div class="rm-row rm-frames">
        <button type="button" data-prev-frame aria-label="Previous frame">−1</button>
        <output data-film-frame></output>
        <button type="button" data-next-frame aria-label="Next frame">+1</button>
      </div>
      <button type="button" data-to-frame>Open this frame in Film</button>
      <form method="post" target="_blank" rel="noopener" data-film-cut>
        <input type="hidden" name="at">
        <button type="submit" data-film-edit disabled>Open as editable cut ↗</button>
        <small>Starts or reopens a full-length cut at this frame. Your set stays open.</small>
      </form>
      <div class="rm-row">
        <a data-save-movie>Download MP4</a>
        <a data-frame-notes-link>Draw a frame note</a>
        <button type="button" data-save-terms>Save credits</button>
      </div>
      <details><summary>Credits and use</summary><p data-film-terms></p></details>
      ${select('Ask about this frame','film-topic',{handoff:'Return control to the player',camera:'Frame the subject',light:'Match light and surfaces',sound:'Time the sound'})}
      <button type="button" data-film-ask>Draft a crew question</button>
      <p>The draft uses timing, route checks and your topic. The picture and location stay private.</p>
    </div>
    <output data-screen-note role="status"></output>
  </details>`;
}
function kit(canBlend,canFilm){
  return `<details data-engine>
    <summary>Play offline or take to an engine</summary>
    <label>Output<select data-output><option value="kit">Engine kit · Godot &amp; GLB</option>
      <option value="page">Playable page · web browser</option>
      <option value="usd">Unreal &amp; film · OpenUSD</option>
      <option value="linked">Linked set · Blender</option>
      <option value="film">Movie · MP4 to Library</option></select></label>
    <p data-for-kit>Open a playable Godot 4 project, or edit the two GLBs in another tool. The set and its collision shapes share one origin.</p>
    <p data-for-stage hidden>Open Walkthrough.usda in a film tool or load it in the Unreal 5.9 study. Compare Collision.usda at the same frame. Unreal/Check.html checks readings, text changes and frame times offline.</p>
    <div data-for-linked hidden>
      <p>Edit Ground, Architecture and Props separately. Open Stage.blend for the shared shot and Inspect.html to find a part. The Godot project keeps the original layout.</p>
      ${canBlend?'':'<p>Configure Blender on the Studio host to download this set. You can plan the work now.</p>'}
      <button type="button" data-set-ask>Draft a crew question</button>
      <p data-set-note role="status"></p>
      <button type="button" data-prop-open aria-expanded="false" aria-controls="rm-prop-form">Bring back a prop</button>
      <div data-prop-return id="rm-prop-form" hidden>
        <p>In Props.blend, move one furnishing along the floor or turn it about Z in Object Mode. Keep its name, height and scale.</p>
        <p>Export glTF 2.0 as GLB. Use Selected Objects, Custom Properties and +Y Up. Turn off animations.</p>
        <label class="rm-choose-prop"><span data-prop-label>Choose a GLB</span><input type="file" data-prop-file disabled accept=".glb"></label>
        <p>The file stays on this device. Compare sends the part tag and placement to your Studio host. Your existing model and finish stay in use.</p>
        <output data-prop-result role="status"></output>
        <label data-prop-angle>Film frame, optional<input type="number" data-prop-frame min="1" step="1" disabled placeholder="Auto"></label>
        <button type="button" data-prop-compare disabled>Compare placement</button>
      </div>
    </div>
    <div data-for-page hidden>
      <p>Watch and walk in a single HTML file with no sign-in. Hold a still to compare views. A plan works without 3D graphics.</p>
      <label>Title for this copy<input data-visit-label maxlength="64" placeholder="Walkthrough" autocomplete="off"></label>
    </div>
    <p data-kit-look></p>
    <p>Use Walk to change the light or detail level. Source photos, addresses and notes stay here. Floor plans can still identify a place.</p>
    <form data-kit class="rm-kit">
      <div data-native>${canBlend?'<label class="rm-inline"><input type="checkbox" data-blend>Add an editable Blender scene</label>':
        '<p>For an additional .blend file, configure Blender on the Studio host.</p>'}</div>
      <div data-with-photo hidden>
        <label class="rm-inline"><input type="checkbox" data-with-scan><span data-include-label>Include the aligned photo model</span></label>
        <div data-model-terms hidden>
          <p>A model can reveal faces, signs and private spaces. <span data-scan-tool>Godot uses the geometry. Blender needs 5.3 for the splats.</span></p>
          <label><span data-credit-label>Credits and reuse terms for this copy</span><textarea data-attribution rows="3" maxlength="1200" placeholder="Creator, source, licence and changes"></textarea></label>
          <label data-partner-line hidden>B · Credits and reuse terms<textarea data-partner-credit rows="3" maxlength="1200" placeholder="Creator, source, licence and changes"></textarea></label>
          <label class="rm-inline"><input type="checkbox" data-rights><span data-rights-text>I have permission to export this model.</span></label>
        </div>
      </div>
      <div data-for-film hidden>
        <p>1280 × 720 · 24 fps. The movie follows the saved camera marks. It leaves out tracing photos, overlays and the standing-height check.</p>
        ${select('Sound','film-sound',{score:'Score and room tone',steps:'Score with footsteps',silent:'Silent'})}
        <p data-foot-guide hidden>Steps follow the distance travelled. The floor material changes the sound. Check jumps or fast moves before keeping the mix.</p>
        ${canFilm?'<label class="rm-inline"><input type="checkbox" data-approve-film> Keep this movie in the private Library</label>':'<p>Enable Chromium and FFmpeg on the Studio host to make a movie.</p>'}
        <p data-shot-note></p>
      </div>
      <button type="submit" class="rm-main" data-deliver>Download engine kit</button>
      <div data-printing hidden>
        <progress data-film-progress aria-label="Movie frames"></progress>
        <button type="button" data-stop-film>Stop</button>
      </div>
      <output data-kit-status role="status"></output>
    </form>
  </details>`;
}
export function roomContent({site,project,path,back,state,changes,blocks=[],films=[],canExport,canBlend,canFilm},e){
  return `<section class="rm" data-rooms data-path="${path}">
    <textarea hidden data-state>${e(JSON.stringify(state))}</textarea>
    <nav class="rm-row rm-top"><a href="${back}">← ${e(site?.name||'Build a place')}</a>
      <a data-location href="/studio/projects/${project.id}/places/floors">Connect floors</a>
      <span>${e(project.title)} · Private</span></nav>
    <header class="rm-row rm-head">
      <h1 data-title>Layout &amp; walk</h1>
      <div class="rm-row rm-mode" role="group" aria-label="View layout">${modeButtons}</div>
      <div class="rm-row rm-changes">
        <button type="button" data-undo>Undo</button><button type="button" data-redo>Redo</button>
        <button type="button" class="rm-main" data-save>Save plan</button>
      </div>
    </header>
    ${state.draft?`<aside class="rm-scan-draft" data-from-scan>
      <strong>Scan v${state.draft.version} · ${e(state.draft.label)}</strong>
      <p>Check the level floor, 2.4 m walls and ${state.draft.doors} inferred door${state.draft.doors===1?'':'s'}. These dimensions are estimates. Camera marks follow the selected floor.</p>
      <p>Save plan creates a layout revision. Undo the import to restore the previous design. <a href="${e(state.draft.link)}">Open source scan</a></p>
    </aside>`:''}
    <div class="rm-columns">
      ${workspace(state.entries,state.canMatch)}
      <div class="rm-side">
        <div class="rm-proof">
          <div class="rm-row"><strong data-check>Walk check</strong><span data-revision></span></div>
          <div class="rm-ground" data-registration hidden>
            <strong>Photo alignment</strong>
            <p data-capture-info></p>
            <p>Only drawn walls and objects stop you. Switch to Geometry to inspect the boundaries. In Film, check both directions for missing photos. Local east runs from A to B.</p>
            <div class="rm-row">
              <a data-original>Source views</a>
              <button type="button" data-unpair hidden>Keep only A’s model</button><a data-measure>Recheck floor</a>
              <button type="button" data-detach>Detach</button>
            </div>
          </div>
          <p data-totals></p><ul data-issues></ul><p data-path-test></p>
        </div>
        <div data-inspector></div>
        <details data-tests>
          <summary>Compare one change · ${changes.length}</summary>
          <p>Select a door, window or piece of furniture. Try one new width or bring back a prop in Linked set. Compare the same view and consult your crew.</p>
          <div class="rm-history">${changes.map(v=>`<a href="${path}/change/${v.id}">v${v.revision} · ${e(v.target)} · ${e(({keep:'Kept',reject:'Dismissed',open:'Proposed',reverted:'Reverted'})[v.status])}</a>`).join('')}</div>
        </details>
        ${connect()}
        <details data-block-tools>
          <summary>Block workshop</summary>
          <p>Turn the set into an island of editable blocks. Cut a passage and walk through it. Record an orbit or compare frame times. The roof comes off for this view.</p>
          <p>We use the shapes in this version. Photos, scans and notes stay here. Keep edits in the project or save an offline HTML copy.</p>
          <button type="button" class="rm-main" data-blocks>Save &amp; open workshop</button>
          <output data-block-note role="status"></output>
          ${blocks.length?`<h3>Saved block versions</h3>
            <div class="rm-history" data-block-versions>${blocks.map(v=>`<a href="${path}/blocks/${v.source}/${v.id}#project">Layout ${v.layout} · Take ${v.version}${v.movie?' · MP4':''}</a>`).join('')}</div>`:''}
        </details>
        ${canExport?kit(canBlend,canFilm):''}
        ${screenings(films)}
        ${tracing()}
        <details data-info>
          <summary>Name &amp; source</summary>
          <form data-details>
            <label>Plan name<input name="name" maxlength="80" required></label>
            <label>How was this made?<select name="basis"><option value="design">Original design</option>
              <option value="inferred">Inferred from references</option>
              <option value="measured">Based on measurements</option></select></label>
            <label>Evidence or assumptions<textarea name="source" maxlength="240" rows="3"></textarea></label>
            <button type="submit">Apply details</button>
          </form>
        </details>
        <details data-versions>
          <summary>Plans &amp; revisions</summary>
          <p data-history-tip>Open a previous version as a draft. Save to add a new revision.</p>
          <div data-history class="rm-history"></div>
          <div class="rm-row"><button type="button" data-blank>New blank</button>
            <button data-example type="button">The Tide Room</button></div>
          <p>The sample is an imagined coastal studio. The current site does not supply its rooms or surroundings.</p>
          <button type="button" data-download>Download geometry</button>
          <label>Open geometry file<input type="file" accept=".json" data-import></label>
          <p>Local JSON includes the shapes, start, camera marks and any measured lighting. It omits names, sources, images and the location.</p>
        </details>
      </div>
    </div>
    <noscript>Enable JavaScript for the room editor.</noscript>
    <script type="module" src="/rooms/client.mjs"></script>
  </section>`;
}
