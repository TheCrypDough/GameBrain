import {expectations} from './knowledge.mjs';

export function knowledgePanel(){
  return `<details class="ol-knowledge" data-kn-desk>
    <summary>Who knows what? <span data-kn-total></span></summary>
    <p>Check what a character and the audience know as a beat begins. A reveal counts after its beat. Facts stay with your outline unless you choose one for a writing invitation.</p>
    <div class="kn-tools">
      <label data-kn-index>Fact to follow<select data-kn-pick></select></label>
      <button type="button" class="quiet" data-kn-add>+ Trace a fact</button>
      <button type="button" class="quiet" data-kn-remove>Remove</button>
    </div>
    <div class="kn-desk" data-kn-work hidden>
      <div>
        <button class="quiet kn-mobile" data-kn-jump type="button">At the decision ↓</button>
        <label>Character<input data-kn-actor maxlength="80" dir="auto" placeholder="Who makes the choice?"></label>
        <label>Fact<input data-kn-fact maxlength="280" dir="auto" placeholder="What could change that choice?"></label>
        <label>Decision to check<select data-kn-decision></select></label>
        <label>What do you intend at that point?
          <select data-kn-goal>${Object.entries(expectations).map(([value,name])=>`<option value="${value}">${name}</option>`).join('')}</select>
        </label>
        <label>When does the character learn it?<select data-kn-character></select></label>
        <label>When does the audience learn it?<select data-kn-audience></select></label>
        <div data-kn-play>
          <small data-kn-other hidden>From a game version. This timing is saved but excluded from this format’s check.</small>
          <label>When does a player who skips learn it?<select data-kn-skip></select></label>
          <label>Where is the clue after Skip? <small>Optional</small>
            <input data-kn-cue maxlength="160" dir="auto" placeholder="A changed objective, a radio reply…"></label>
        </div>
        <label>Continuity reference <small>Optional</small><select data-kn-source></select></label>
        <p data-kn-link></p>
      </div>
      <div class="kn-rehearsal">
        <div class="ms-line"><h3 tabindex="-1" data-kn-headline>At the decision</h3>
          <button class="quiet kn-mobile" data-kn-edit type="button">↑ Edit timing</button></div>
        <div role="status" data-kn-result></div>
        <div data-kn-difference></div>
        <button type="button" data-kn-ask class="quiet" hidden>Ask the writing team about this fact</button>
        <small data-kn-advice role="status"></small>
        <section class="kn-walk">
          <h3>Step through the story</h3>
          <label>Knowledge on entry <b data-kn-beat></b>
            <input data-kn-cursor type="range" min="1" step="1" value="1"></label>
          <small>Gold marks the current moment. Green shows when each person knows.</small>
          <div data-kn-read aria-live="polite"></div>
          <div class="ms-line">
            <button type="button" class="quiet" data-kn-before>← Earlier</button>
            <button type="button" class="quiet" data-kn-after>Later →</button>
            <button type="button" class="quiet" data-kn-reset>At decision</button>
          </div>
        </section>
        <small>Based on the timings you mark here. Check the actual shot, game state and player controls during a playtest.</small>
      </div>
    </div>
    <p data-kn-status role="status"></p>
  </details>`;
}
