import {lookLimits} from './first-look.mjs';

// This template never contains the project's pitch. The private desk
// proposes excerpts only when the creator opens this exercise.
export function openingStudy(file=false,portable=false){
  return `${file?'<section class="look-studio" aria-labelledby="look-title">':'<template data-look-template><dialog class="look-studio" aria-labelledby="look-title">'}
    <div class="look-heading">
      <h2 id="look-title" tabindex="-1">Try your opening</h2>
      ${file?'<span>24 fps</span>':'<button type="button" data-look-close>Close</button>'}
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
        ${file?'':`<div class="look-end">
          <label class="look-copy-cut"><input type="checkbox" data-look-with-cut autocomplete="off"> Copy timing too</label>
          <button type="button" class="quiet" data-look-keep>Use both lines</button>
        </div>`}
        <div class="look-end look-files">
          <button type="button" class="action" data-look-file>Save offline copy</button>
          <button type="button" data-look-import>Open a copy</button>
          <input type="file" accept=".html" data-look-choose aria-label="Choose a GameBrain opening" hidden>
        </div>
        <p role="status" data-look-save></p>
        <p class="look-unsaved">${file?'Save a new HTML file to keep both lines, timing and backdrop. You can open it in Studio.':
          portable?'Save both lines, cut and backdrop here. Use them in Studio or on another offline desk.':
          'Studio supplies a blank player. Both lines, cut timing and backdrop go into your file here in the browser.'}</p>
      </div>
    </div>
  ${file?'</section>':'</dialog></template>'}`;
}
