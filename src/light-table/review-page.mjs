export function requestPanel(saved){
  if(!saved||saved.poses<2)return '';
  return `<details class="lt-direct" data-motion-team>
    <summary>Ask the animation team about this take</summary>
    <p data-motion-old>Open this saved take or save your edit first. Your question stays here.</p>
    <form data-timing-brief>
      <div class="lt-visual">
        <div>
          <strong data-motion-reading></strong>
          <div class="lt-pair">
            <div><canvas data-motion-left aria-label="Earlier step"></canvas><span data-motion-left-label></span></div>
            <div><canvas data-motion-right aria-label="Later step"></canvas><span data-motion-right-label></span></div>
          </div>
          <p data-motion-why></p>
          <details><summary>How the pictures changed</summary>
            <p>Each pair uses a thumbnail up to 96 pixels across its longer side. A change in opacity or a visible color channel of at least 24 out of 255 counts. Small details can disappear. Use these numbers to find a moment worth checking.</p>
            <ol data-motion-pairs></ol>
          </details>
          <label class="lt-pass"><input type="checkbox" data-motion-include disabled>Include the largest change in my request</label>
        </div>
        <div>
          <label class="lt-choice">Ask the Animator to
            <select data-motion-purpose disabled>
              <option value="alternative">Try a different rhythm</option>
              <option value="review">Review my timing</option>
            </select>
          </label>
          <div class="lt-pace">
            <label class="lt-choice">Keep one hold
              <select data-motion-step disabled>
                <option value="">Leave timing open</option>
                ${Array.from({length:saved.poses},(_,i)=>`<option value="${i+1}">Step ${i+1}</option>`).join('')}
              </select>
            </label>
            <label data-motion-hold-row hidden>Frames
              <input data-motion-hold type="number" min="1" max="240" step="1" required disabled>
            </label>
          </div>
          <p class="lt-muted" data-motion-rule hidden>Studio fixes this hold and the frame rate. The Animator chooses the time spent on the other steps. Their lengths can change when this step starts.</p>
          <label>What should the action feel like?
            <textarea data-motion-question rows="4" maxlength="420" disabled placeholder="A short pause before the jump should make the landing feel heavy."></textarea>
          </label>
          <p>The Styling Specialist, Blender Build Specialist, Animator and Blender Camera and Shots Specialist share a request. The Animator can propose a new rhythm. Check the handoffs before running the team.</p>
        </div>
      </div>
      <h3>Request preview</h3>
      <p class="lt-note" data-motion-packet dir="auto"></p>
      <div class="lt-row"><button class="action" data-motion-plan disabled>Prepare workflow</button>
        <span data-motion-budget></span><a data-motion-result hidden>Review and send →</a>
      </div>
      <p role="status" data-motion-error></p>
      <p class="lt-muted">Preparing saves this request and a private link to the take. It does not run a model. Only this text enters the brief. The pictures, take name and Studio link stay here.</p>
    </form>
  </details>`;
}

export function comparison(){
  const screen=(key,label)=>`<div><div class="lt-row">
      <strong>${label}</strong><span data-${key}-total></span></div>
      <canvas data-${key} aria-label="${label}"></canvas>
      <span data-${key}-at></span>
    </div>`;
  return `<dialog class="lt-clock" data-compare-time aria-labelledby="lt-timing">
    <div class="lt-row"><h2 id="lt-timing">Compare timing</h2><button class="quiet" data-compare-close>Close</button></div>
    <div class="lt-dual">${screen('original','Your edit')}${screen('alternate','Animator')}</div>
    <div class="lt-row lt-both"><button class="quiet" data-compare-play>Play both</button>
      <input aria-label="Comparison time" type="range" data-compare-clock min="0" max="1000" step="1" value="0">
      <span data-compare-now></span>
    </div>
    <p>Same pictures and start time. The shorter version holds its last frame. Choose a step to jump to the Animator’s cue.</p>
    <p class="lt-note" data-compare-fixed hidden></p>
    <p data-compare-same hidden>Both versions have the same timing. You can still read each cue and keep the Animator’s credit.</p>
    <div class="lt-row lt-steps" data-compare-steps></div>
    <p data-compare-cue dir="auto"></p>
    <button class="action" data-compare-adopt>Try proposed timing</button>
    <p class="lt-muted">Adjust or undo on the Light table. Save a new version to keep the change.</p>
  </dialog>`;
}
