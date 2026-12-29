export function cameraTeam(crew){
  return `<button type="button" class="pl-ask" data-camera="open">${crew?.runs.length?'Compare crew move':'Direct this frame'}</button>
    <dialog class="camera-team" data-camera="desk" aria-labelledby="camera-team-title">
      <div class="pl-row pl-between">
        <h2 id="camera-team-title">Direct this frame</h2><button type="button" data-camera="close">Close</button>
      </div>
      <p data-camera="where"></p>
      <p data-camera="limits"></p>
      <div class="pl-row"><a data-camera="source" hidden>Open the take this team reviewed ↗</a>
        <a data-camera="crew" hidden>View the assignment ↗</a></div>
      <section data-camera="review" hidden>
        <div class="cam-pair">
          <figure><figcaption>Original</figcaption><canvas data-camera="original" aria-label="Original camera"></canvas></figure>
          <figure><figcaption>Crew preview</figcaption><canvas data-camera="preview" aria-label="Proposed camera"></canvas></figure>
        </div>
        <div class="pl-row cam-time">
          <button data-camera="play">Play</button><output data-camera="at"></output>
          <input type="range" min="0" step="1" data-camera="scrub" aria-label="Compare at frame">
          <button data-camera="jump">Return to key</button>
        </div>
        <div class="pl-row pl-between">
          <label>Team reply<select data-camera="run"></select></label>
          <button data-camera="clear">Clear suggestions</button>
        </div>
        <div class="cam-choices" data-camera="people"></div>
        <p data-camera="held"></p>
        <div class="cam-outcome">
          <p role="status" data-camera="diff"></p>
          <button class="pl-save" data-camera="apply">Try on timeline</button>
        </div>
        <small>One editable camera key. This can change the path between neighboring keys. Undo restores the original. Saving creates a new take.</small>
      </section>
      <details data-camera="ask">
        <summary>Prepare a camera assignment</summary>
        <p>Choose the plane that should hold the eye. The Film Director, Cinematographer, Blender Camera and Shots Specialist and Compositor can each propose settings.</p>
        <label>Reference plane<select data-camera="layer"></select></label>
        <fieldset class="cam-holds">
          <legend>Keep fixed at this frame</legend>
          <label><input type="checkbox" data-camera="x"> Center horizontally</label>
          <label><input type="checkbox" data-camera="y"> Center vertically</label>
          <label><input type="checkbox" data-camera="focus"> Focus on this plane</label>
          <label><input type="checkbox" data-camera="soft"> Defocus up to 5 px</label>
        </fieldset>
        <small>Centering uses the layer pivot. Focus sets the sharp distance. Defocus softens planes farther from that distance.</small>
        <label>Direction<textarea rows="3" data-camera="question" maxlength="420" placeholder="Move closer, keep the subject sharp and soften the skyline."></textarea></label>
        <small>Shared with your team after you authorize the mission</small>
        <p data-camera="facts" class="cam-facts"></p>
        <div class="pl-row"><button data-camera="go" class="pl-save">Prepare with team</button>
          <small data-camera="room"></small></div>
        <small>Only your direction, fixed choices and these settings go in the brief. Picture, audio, project name and layer names stay here.</small>
      </details>
      <p data-camera="feedback" role="status"></p>
    </dialog>`;
}
