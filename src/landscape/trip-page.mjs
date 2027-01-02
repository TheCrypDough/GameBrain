import {firstMove,moveFields} from './move-design.mjs';

function designer(){
  const fields=Object.entries(moveFields).map(([key,[label,options]])=>
    `<label>${label}<select data-direct-field="${key}">${Object.entries(options).map(([value,name])=>
      `<option value="${value}"${value===firstMove[key]?' selected':''}>${name}</option>`).join('')}</select></label>`).join('');
  return `<details data-shot-design>
    <summary>Plan a camera move</summary>
    <p>Pick a stop and the view you want. The camera aims just above the stop and checks the ground along the move. Open view looks for a clear angle across the land. Check trees and waves in preview.</p>
    <div class="tr-design">${fields}</div>
    <div class="tr-line">
      <button type="button" data-shot-add>Add move and preview</button>
    </div>
    <div class="tr-line">
      <button type="button" data-shot-landing>Glide into play · 4 s</button>
      <button type="button" data-shot-series>Tour the land · 9 s (3 shots)</button>
    </div>
    <p data-shot-guide>Glide into play uses your Movement for the first shot, then descends to the starting view. Tour the land visits three stops. Both use preset lenses and timing. Undo removes the whole sequence.</p>
    <p data-shot-error role="status"></p>
  </details>`;
}

function cameraDesk(){
  return `<div class="tr-shot-list">
    <div class="tr-line">
      <button type="button" data-shot-new>Start shot</button>
      <button type="button" data-shot-end hidden>Set end here</button>
      <button type="button" data-shot-open aria-expanded="false" aria-controls="tr-timeline">Shots · 0</button>
      <button type="button" data-shot-preview hidden>Preview</button>
    </div>
    <p role="status" data-shot-status>Start a shot here. Move or change the lens, then set its end. Leave the end unset for a still camera.</p>
    ${designer()}
    <section id="tr-timeline" hidden data-shot-desk aria-label="Camera shots">
      <div class="tr-line" data-shot-choices role="group" aria-label="Choose a shot"></div>
      <div data-shot-edit hidden>
        <p data-shot-detail></p>
        <div class="tr-line">
          <label>Seconds <input type="number" inputmode="decimal" aria-label="Shot seconds" data-shot-length min=".5" max="6" step="any" required></label>
          <label>Frames <input type="number" inputmode="numeric" aria-label="Shot frames" data-shot-frames min="12" max="144" step="1" required></label>
          <label>Motion <select data-shot-motion><option value="ease">Ease in and out</option><option value="linear">Steady</option></select></label>
          <button type="button" data-shot-start>Replace start</button>
          <button type="button" data-shot-lock>Hold still</button>
        </div>
        <div class="tr-line">
          <button type="button" data-shot-left>Move earlier</button>
          <button type="button" data-shot-right>Move later</button>
          <button type="button" data-shot-drop>Remove shot</button>
        </div>
      </div>
      <div class="tr-line">
        <button type="button" data-shot-undo disabled>Undo</button>
        <span data-shot-total></span>
      </div>
      <p>Four shots · 12 seconds total · 24 fps. The editor’s weather clock sets the start. The camera rises over terrain. Check for trees. Save a version or recipe in the editor to keep your shots.</p>
    </section>
  </div>`;
}

function previewBar(){
  return `<div class="tr-preview" data-shot-player hidden>
    <div class="tr-line">
      <button type="button" data-shot-toggle>Pause film</button>
      <span data-shot-counter></span>
      <button type="button" data-shot-finish>Back to exploring</button>
    </div>
    <input type="range" data-shot-seek min="0" value="0" step="1" aria-label="Preview frame">
  </div>`;
}

function rideControls(race){
  return `<section class="tr-ride-panel" aria-label="Time trial">
    <div data-ride-reel hidden>
      <div data-ride-timeline>
      <div class="tr-line">
        <button type="button" data-ride-play>Play replay</button>
        <button type="button" data-ride-back>Back to race</button>
      </div>
      <input data-ride-seek type="range" min="1" max="1" value="1" step="1" aria-label="Replay frame">
      <p data-ride-count></p>
      <div class="tr-line">
        <label>Camera
          <select data-ride-angle>
            <option value="chase">Chase</option>
            <option value="side">Alongside</option>
            <option value="front">Looking back</option>
            <option value="crane">Overhead</option>
          </select>
        </label>
        <label>Jump to
          <select data-ride-marks></select>
        </label>
      </div>
      <div class="tr-line">
        <label class="tr-gates"><input type="checkbox" data-ride-gates> Show gates</label>
        <button type="button" data-ride-still>Save PNG</button>
      </div>
      <details class="tr-film-range" data-ride-angles>
        <summary data-ride-layout>Edit angles</summary>
        <div class="tr-line">
          <label class="tr-gates"><input type="checkbox" data-ride-edit> Use cuts</label>
          <button type="button" data-ride-suggest>Suggest cuts</button>
          <button type="button" data-ride-undo disabled>Undo</button>
        </div>
        <p data-ride-tip hidden></p>
        <div data-ride-layers hidden>
          <label>Jump to shot
            <select data-ride-list></select>
          </label>
          <button type="button" data-ride-remove>Remove this cut</button>
        </div>
        <p>Suggestions need one second and cover the full replay. Turn cuts off to try one camera. Leaving review clears the edit.</p>
      </details>
      </div>
      ${race?'':`<details class="tr-film-range" data-ride-film hidden>
        <summary>Make a clip</summary>
        <p>Mark In at the first frame, Out at the last. Both are included.</p>
        <div class="tr-line">
          <button type="button" data-ride-in>Mark In</button>
          <button type="button" data-ride-out>Mark Out</button>
          <button type="button" data-ride-whole>Full run</button>
        </div>
        <p data-ride-range></p>
        <div class="tr-line">
          <button type="button" data-ride-watch>Preview trim</button>
          <button type="button" data-ride-print>Save video</button>
        </div>
        <p>Silent · 24 fps · MP4 or WebM. Uses your cameras and gate setting. Pause on a frame inside the trim before saving to review it in Studio. Otherwise review starts at the first frame.</p>
      </details>
      <div data-ride-progress hidden>
        <button type="button" data-ride-cancel>Cancel export</button>
      </div>
      <details class="tr-film-range" data-ride-library hidden>
        <summary>Keep this export in Studio</summary>
        <p data-ride-receipt></p>
        <div data-ride-pin-fields>
          <label>Shot title<input type="text" data-ride-name maxlength="80" autocomplete="off" placeholder="Across the water"></label>
          <button type="button" data-ride-retain>Pin to Library</button>
          <p>Send the last exported movie, title, timing and checksum to your Studio host. The driving inputs and editable replay stay here.</p>
        </div>
        <p data-ride-kept role="status"></p>
        <div class="tr-line">
          <a hidden target="_blank" rel="noopener" data-ride-open-assembly>Start a cut ↗</a>
          <a hidden target="_blank" rel="noopener" data-ride-open-take>Log a take ↗</a>
          <a hidden target="_blank" rel="noopener" data-ride-open-film>Reframe ↗</a>
          <a hidden target="_blank" rel="noopener" data-ride-open-play>Follow a detail ↗</a>
          <a hidden target="_blank" rel="noopener" data-ride-open-link>Library ↗</a>
        </div>
      </details>`}
      <p data-ride-status role="status"></p>
      <p id="ride-replay-help">Last 30 seconds of driving at 24 fps. The clock leaves out penalties and film breaks. Changing camera holds this frame.</p>
    </div>
    <div class="tr-ride-pad" role="group" aria-label="Drive">
      <button type="button" data-ride-go="left" aria-label="Steer left">←</button>
      <button type="button" data-ride-go="right" aria-label="Steer right">→</button>
      <button type="button" data-ride-go="back" aria-label="Brake or reverse">Brake</button>
      <button type="button" data-ride-go="forward">Go</button>
    </div>
    <div class="tr-line">
      <button type="button" data-ride-help aria-pressed="true">Steering assist on</button>
      <button type="button" data-ride-boost aria-pressed="false">Boost</button>
      <button type="button" data-ride-recover disabled>Return to gate +2 s</button>
    </div>
    <p data-ride-note role="status"></p>
    <div class="tr-line"><button type="button" data-ride-try disabled>Review run</button></div>
    <details><summary>How to drive</summary>
      <p id="ride-controls">Hold Go or W to accelerate. Steer with A and D or the arrow keys. Brake with S and keep holding to reverse. Shift adds thrust. P pauses the race clock.</p>
      <p>Cross each gold gate from the front. Follow the light posts. The gold arrow points to the next gate, even behind a ridge. With steering assist on, release the steering controls while accelerating to follow the circuit. Return to gate puts you on the next approach and adds two seconds.</p>
      <p>The clock measures local simulation time. The hovercraft follows land and sea level. The race clears a path through trees for this run only. ${race?'Restart puts the craft back on the starting line.':'Returning to the walk restores the original scene and ends the run.'}</p>
    </details>
  </section>`;
}

export function tripPanel(escape,data=null,rehearsing=false){
  const portable=data!==null,idea=rehearsing==='idea';
  const race=!!data?.race;
  const tag=portable?'main':'dialog';
  const attr=portable?' data-trip-data="'+escape(JSON.stringify(data))+'"':'';
  return `<${tag} class="ls-trip" data-trip${attr} aria-label="Explore landscape">
    <div class="tr-body">
      <div class="tr-line">
        <h2>${idea?'First walk':rehearsing?'Rehearsal':'Field trip'}</h2>
        <button type="button" data-tr-back-shot hidden>Back to shot</button>
        ${portable&&!race?'':'<button type="button" data-tr-ride aria-pressed="false">Race</button>'}
        <button type="button" data-tr-reset>Restart</button>
        <button type="button" data-tr-time>Pause</button>
        ${portable?'':`<button type="button" data-tr-exit>Back to ${idea?'idea':rehearsing?'crew':'editor'}</button>`}
      </div>
      <div class="tr-window">
        <canvas width="960" height="540" data-tr-screen tabindex="0" aria-label="First person view. Drag to look around." aria-describedby="tr-controls"></canvas>
        <canvas width="240" height="240" data-tr-map aria-label="Map with north up and next stop marked"></canvas>
        <div class="tr-card"><strong data-tr-goal></strong><br><span data-tr-range></span></div>
        <div class="tr-cross" aria-hidden="true"></div>
        ${portable&&!race?'':`<canvas width="240" height="240" data-ride-map aria-label="Time trial circuit with the next gate in gold"></canvas>
          <svg data-ride-compass role="img" aria-label="Gate direction" viewBox="-22 -22 44 44">
            <circle r="21" fill="#09131ad4" stroke="#ffe4af" stroke-opacity=".5"></circle>
            <path d="M0 -16L12 12L0 6L-12 12Z" fill="#ffcb69" stroke="#392503" stroke-width="1.5"></path>
          </svg>
          <div class="tr-ride-card"><strong data-ride-target></strong><br><span data-ride-speed></span></div>`}
      </div>
      ${portable&&!race?'':rideControls(race)}
      ${portable||rehearsing?'':previewBar()}
      ${rehearsing&&!idea||portable&&!data.shots&&!data.handoff?'':`<section data-tr-opening hidden aria-label="Camera opening">
        <div class="tr-line">
          <button type="button">Pause opening</button>
          <button type="button" data-tr-step>Take control here</button>
          <button type="button" data-tr-skip>Skip to play</button>
          ${idea?'<button type="button" data-tr-return>Back to idea</button>':''}
        </div>
        <div class="tr-scrub">
          <input type="range" data-tr-frame aria-label="Opening picture" min="1" step="1" value="1">
          <span></span>
        </div>
        <p></p>
      </section>`}
      <section class="tr-partner" aria-label="Conversation" data-partner-panel hidden>
        <div>
          <bdi data-partner-name></bdi>
          <span data-partner-state></span>
          <p data-partner-text role="status" aria-atomic="true" dir="auto"></p>
        </div>
        <small data-partner-who hidden>Your reply</small>
        <div class="tr-line" data-partner-options role="group" aria-label="Your reply"></div>
      </section>
      <div class="tr-dock">
        <div class="tr-move" role="group" aria-label="Hold to move">
          <button type="button" data-tr-go="forward" aria-label="Move forward">↑</button>
          <button type="button" data-tr-go="left" aria-label="Step left">←</button>
          <button type="button" data-tr-go="back" aria-label="Move backward">↓</button>
          <button type="button" data-tr-go="right" aria-label="Step right">→</button>
        </div>
        <div class="tr-tools">
          <div class="tr-line">
            <button type="button" data-tr-face>Face stop</button>
            <button type="button" data-tr-flight>Fly</button>
            <button type="button" data-tr-speed aria-pressed="false">Fast</button>
            <button type="button" data-tr-go="up" aria-label="Fly higher" hidden>Rise</button>
            <button type="button" data-tr-go="down" aria-label="Fly lower" hidden>Lower</button>
          </div>
          <div class="tr-line">
            <button type="button" data-tr-map-toggle aria-pressed="true">Map</button>
            <button type="button" data-tr-lens aria-label="Change lens">24 mm</button>
            <button type="button" data-tr-photo>Photo</button>
          </div>
          <div class="tr-line" data-tr-performer hidden>
            <button type="button" data-tr-camera aria-label="Change player camera">Follow</button>
            <button type="button" data-tr-gesture aria-pressed="false">Perform</button>
          </div>
        </div>
      </div>
      <div class="tr-log"><span data-tr-state></span> <span data-tr-note role="status"></span></div>
      ${portable||rehearsing?'':cameraDesk()}
      <details class="tr-help"><summary>How to explore</summary>
        <p id="tr-controls">Reach the three gold stops or roam freely. Hold the direction buttons or use W A S D. Drag the view or use the arrow keys to look. Fly with F and change height with E and Q. Hold Shift for speed. Press P to pause. A movement control resumes travel.</p>
        <p data-tr-actor-help hidden>Switch between Follow, Portrait and First person. Drag to orbit. Perform plays the saved action in place. Move to take control again.</p>
        <p>Swimming starts in deep water. The current can carry you. Fly over steep cliffs and land on clear ground. The map faces north. The blue dot is you, with a line showing where you face.</p>
        <p>Photo saves the camera image without the controls. Weather starts at your selected time and holds its final conditions after 16 seconds. Restart returns to the start of this trip.</p>
      </details>
    </div>
  </${tag}>`;
}
