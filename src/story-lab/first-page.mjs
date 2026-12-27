import {lookLimits} from './first-look.mjs';

// This template never contains the project's pitch. The private desk
// proposes excerpts only when the creator opens this exercise.
export function openingStudy(){
  return `<template data-look-template><dialog class="look-studio" aria-labelledby="look-title">
    <div class="look-heading">
      <h2 id="look-title" tabindex="-1">Try your opening</h2>
      <button type="button" data-look-close>Close</button>
    </div>
    <div class="look-grid">
      <div class="look-player">
        <div class="look-modes" role="group" aria-label="Experience the opening">
          <button type="button" data-version="read" aria-pressed="true">Read</button>
          <button type="button" data-version="watch" aria-pressed="false">Watch</button>
          <button type="button" data-version="play" aria-pressed="false">Play</button>
        </div>
        <div class="look-glass">
          <div class="look-print" data-look-book>
            <div><p dir="auto"></p><p dir="auto"></p></div>
          </div>
          <canvas width="1280" height="720" data-look-canvas aria-hidden="true" hidden></canvas>
          <span data-look-line class="look-sr" role="status"></span>
        </div>
        <div class="look-meter" hidden data-look-meter>
          <progress aria-label="Film position" value="0" max="1"></progress>
          <span data-look-clock></span>
        </div>
        <div class="look-controls">
          <button type="button" class="action" data-look-action>Watch cut</button>
          <button type="button" data-look-borrow hidden>Use my timing</button>
          <span role="status" data-look-report></span>
        </div>
      </div>
      <div class="look-editor">
        <p data-look-intro>Try two lines here. Only you see this rehearsal.</p>
        <label>First line<textarea dir="auto" rows="2" maxlength="${lookLimits.opening}"
          placeholder="What do we see?" data-look-first autocomplete="off"></textarea></label>
        <label>Reveal<textarea dir="auto" rows="2" maxlength="${lookLimits.clue}"
          placeholder="What changes everything?" data-look-last autocomplete="off"></textarea></label>
        <div class="look-options">
          <label>Cut to the reveal <output data-look-time></output>
            <input type="range" min="${lookLimits.min}" max="${lookLimits.max}" step="1" value="72"
              data-look-delay aria-label="Cut to the reveal"></label>
          <label>Backdrop<select data-look-art><option value="coast">Beacon</option><option value="ink">Ink</option></select></label>
        </div>
        <p role="status" data-look-hint></p>
        <div class="look-end">
          <button type="button" class="quiet" data-look-keep>Use both lines</button>
          <span>Copy to Opening and Clue. The scene has its own timing.</span>
        </div>
        <p class="look-unsaved">Edits stay in this tab until you copy them. No request goes to the crew.</p>
      </div>
    </div>
  </dialog></template>`;
}
