import {crewNotes} from './shot-brief.mjs';
import {trackingMenus,gestureJoint} from './shot-roles.mjs';
import {joints} from './pose-adjust.mjs';

function capturePlan(base,order,e){
  if(!order)return `<a data-move-plan href="${base}/workspace?job=capturemove">Plan with a crew →</a>`;
  const {proposals}=order;
  const back=`<a data-move-back href="${base}/workspace/${e(order.id)}">← Crew assignment</a>`;
  if(!proposals.length)return `${back}<p>Finish one run with all five assignments to try its settings here. You can also start by hand.</p>`;
  return `<section class="gmp-plan" aria-label="Movement crew">
    ${back}
    ${proposals.length>1?`<label>Completed run<select data-move-order>${proposals.map(({mission},i)=>
      `<option value="${i}">Proposal ${i+1} · ${e(mission.slice(0,8))}</option>`).join('')}</select></label>`:''}
    ${proposals.map(({crew,settings},i)=>{
      const first=crew[0].notes[0],{takeLength,sampleRate,footwork,inspect}=settings;
      return `<div data-lead="${first.fixed?e(gestureJoint(first.value)??''):''}" data-move-offer="${e(JSON.stringify(settings))}"${i?' hidden':''}>
        <p><strong>${first.fixed?'Your gesture':'Gesture'}</strong> ${e(first.value)}</p>
        <p class="gmp-proposal">Suggested · ${takeLength} s · ${sampleRate} fps · ${e(trackingMenus.footwork[1][footwork])} · ${e(joints[inspect])}</p>
        <p data-move-cue="stage">${e(crew[1].notes[0].value)}. ${e(crew[1].notes[1].value)}</p>
        <p data-move-cue="start" hidden><strong>Start</strong> ${e(crew[2].notes[2].value)}</p>
        <p data-move-cue="fit" hidden><strong>Check</strong> ${e(crew[3].notes[2].value)}</p>
        <p data-move-cue="play" hidden><strong>In play</strong> ${e(crew[4].notes[0].value)} ${e(crew[4].notes[1].value)}</p>
        ${crewNotes(crew,e)}
      </div>`;
    }).join('')}
  </section>`;
}

export function poseDesk(e,project,detector,host,library,performances,order){
  const base='/studio/projects/'+project.id;
  return `<article class="gmp" data-pose-desk data-fit="${Number(host)}">
    <header class="gmp-top">
      <div><a class="back" href="${base}/content/motion">← Motion capture</a>
      <h1>Capture a performance</h1></div>
      <p class="gmp-project">${e(project.title)} <span>·</span> Private rehearsal</p>
    </header>
    <div class="gmp-deck">
      <section class="gmp-deck-view" aria-label="Rehearsal monitor">
        <div class="gmp-view">
          <figure>
            <video data-video hidden muted playsinline preload="auto" disablepictureinpicture></video>
            <canvas data-source width="800" height="720" aria-label="Body points and source video"></canvas>
            <figcaption data-label>Practice wave</figcaption>
          </figure>
          <figure data-figure hidden>
            <canvas data-rig aria-label="Solved 3D performance"></canvas>
            <figcaption data-look>3D fit</figcaption>
          </figure>
        </div>
        <div data-player>
          <div class="gmp-track">
            <button type="button" data-play>Play</button>
            <input data-frame type="range" min="0" max="72" value="30" aria-label="Pose number">
            <output data-clock></output>
          </div>
          <div class="gmp-row gmp-sequence">
            <button type="button" data-prev aria-label="Previous frame">−1</button>
            <button type="button" data-next aria-label="Next frame">+1</button>
            <button type="button" data-check hidden>Check a frame</button>
            <button type="button" data-gap hidden>Largest gap</button>
            ${order?.proposals.length?'<button type="button" data-move-inspect hidden>Inspect joint</button>':''}
            <button type="button" data-turn hidden>Side view</button>
            <button type="button" data-overlay aria-pressed="true" hidden>Body points</button>
            <button type="button" data-only aria-pressed="false" hidden>Solo 3D</button>
          </div>
        </div>
        <div class="gmp-side" data-side hidden>
          <div><p data-side-note></p><p data-side-limit hidden>Switching sides clears the 3D preview. Fit again to compare. Your pins stay unchanged.</p></div>
          <div class="gmp-row">
            <button type="button" data-reach hidden>See the pose</button>
            <button type="button" data-reflect aria-pressed="false">Mirror take</button>
          </div>
        </div>
        <details data-edit>
            <summary>Adjust a joint</summary>
            <p>Pick the actor’s left or right. Tap the correct point in the picture or nudge it two pixels. This changes one pose and keeps its estimated depth. Fit again to check it in 3D.</p>
            <label>Joint<select data-joint></select></label>
            <div class="gmp-row">
              <button type="button" data-offset="-2,0" aria-label="Nudge left">←</button>
              <button type="button" data-offset="0,-2" aria-label="Nudge up">↑</button>
              <button type="button" data-offset="0,2" aria-label="Nudge down">↓</button>
              <button type="button" data-offset="2,0" aria-label="Nudge right">→</button>
              <button type="button" data-undo>Undo</button>
              <output data-place></output>
            </div>
          </details>
        <div class="gmp-note">
          <p data-warning hidden></p>
          <p data-coach>Play the wave. Watch how the hand changes direction at the top.</p>
          <p data-report hidden></p>
        </div>
      </section>
      <aside>
        ${capturePlan(base,order,e)}
        <h2>Choose a move</h2>
        <div class="gmp-row">
          <button type="button" data-demo aria-pressed="true">Practice wave</button>
          ${detector?`<button type="button" data-pick>Choose video</button>
          <input hidden data-file type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov">`:''}
        </div>
        ${detector?`<p data-advice>Use a clip you have permission to use. Keep one person in view from head to toe with the camera still.</p>
        <button type="button" data-reselect hidden>Change section</button>
        <fieldset hidden data-window>
          <legend>Trace a short section</legend>
          ${order?.proposals.length?`<div class="gmp-row">
            <button type="button" data-move-try>Try crew settings</button>
            <button type="button" data-move-undo hidden>Restore my settings</button>
          </div><p data-move-status role="status"></p>`:''}
          <label>Start in seconds <output data-time>0.00</output>
            <input type="range" data-start min="0" step=".01" max="0" value="0"></label>
          <div class="gmp-options">
            <label>Duration<select data-duration>${[2,3,4,6,8].map(n=>`<option value="${n}">${n} seconds</option>`).join('')}</select></label>
            <label>Rate<select data-rate><option value="12">12 fps</option><option value="24" selected>24 fps</option><option value="30">30 fps</option></select></label>
          </div>
          <p>The video stays here. Only the movement and timing go to the Studio host when you choose Fit in 3D.</p>
          <button type="button" data-trace class="action">Trace on this device</button>
        </fieldset>`:`<p>Practice here. To trace a video on this device, run <code>npm run setup:motion</code> once on the host, then reopen this page.</p>`}
        <section data-step>
          <h2>Shape the motion</h2>
          ${host?`<label>Footwork<select data-style>
            <option value="steady">Steady · smooth and plant</option>
            <option value="ground">Grounded · keep the energy</option>
            <option value="direct">Free · no floor estimate</option>
          </select></label>
          <p data-style-note></p>
          <button type="button" data-solve class="action">Fit in 3D</button>`:
            `<p>To fit the movement to an actor, enable Bloodshot 0.1.1 or 0.1.2 and local FFmpeg on the Studio host.</p>`}
        </section>
        <p data-status role="status" tabindex="-1"></p>
        <button type="button" data-stop hidden>Stop</button>
        <section data-export hidden>
          <h2>Use this take</h2>
          <div class="gmp-row">
            <a data-glb download="performance.glb">3D actor · GLB</a>
            <a data-bvh download="motion.bvh">Motion · BVH</a>
          </div>
          ${library?`<label>Take name<input data-title maxlength="100" value="Practice wave"></label>
            <button type="button" class="action" data-save>Pin actor to project</button>
            <div class="gmp-row" data-links hidden>
              <a class="action" data-film>Open on Film Stage</a>
              <a data-game>Play the gesture</a><a data-asset>Library</a>
            </div>`:''}
        </section>
        ${performances.length?`<details data-pinned><summary>Recent pinned performances</summary>
          ${performances.map(move=>`<section>
            <strong>${e(move.title)}</strong><p>${e(move.label)}</p>
            <div class="gmp-row">
              <a href="${base}/film-stage?performance=${e(move.version_id)}">Film Stage</a>
              <a href="${base}/actors/practice/game?performance=${e(move.version_id)}">Play gesture</a>
            </div>
          </section>`).join('')}</details>`:''}
        <details><summary>Privacy and capture tips</summary>
          <p>Tracing happens in this browser. Fit in 3D sends body points, head direction and timing to the signed-in Studio host. The video, sound and filename stay on this device.</p>
          <p>Pinning repeats the fit, checks that it matches the preview and saves an animated GLB. Download the BVH separately for a compatible rig. It uses centimetres and Y up.</p>
          <p>Use a sharp, well-lit shot with clear feet. Hidden joints and turns are estimates. For two people, capture one performer at a time.</p>
          ${detector?`<p>MediaPipe Pose Landmarker · <a href="${base}/content/motion/perform/LICENSE">License</a> · <a href="${base}/content/motion/perform/NOTICE">Notices</a></p>`:''}
        </details>
      </aside>
    </div>
    <script type="module" src="/bloodshot/pose-client.mjs"></script>
  </article>`;
}
