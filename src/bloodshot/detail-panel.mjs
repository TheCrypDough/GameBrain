import {createHash} from 'node:crypto';
import {surfacePanel} from './surface-panel.mjs';
import {trackOptions,comparisonPanel} from './track-review.mjs';
import {playerBody,playerProgram,offlineStyle} from './detail-player.mjs';

const hash=value=>createHash('sha256').update(value.replaceAll('\r\n','\n')).digest('base64');

// Hash the shipped player on the host. The download remains available on
// devices where local Web Crypto is unavailable. No inline Studio scripts.
export function detailPanel(saved=false,compare=!saved,artwork=false){
  return `<details class="dt-follow" data-dt data-code="${hash(playerProgram())}" data-style="${hash(offlineStyle)}" hidden>
    <summary>${saved?'Edit and play this version':'Follow a detail · Make this shot playable'}</summary>
    <div data-dt-setup>
    <p>Pick a textured part of the marked picture. Tap the subject or move the square with the arrow keys. Try a larger square if the detail disappears.</p>
    <canvas data-dt-box tabindex="0" role="img" aria-label="Detail selection. Use arrow keys to move. Hold Shift to take larger steps."></canvas>
    <div class="dt-options">
      <label>Motion<select data-dt-method>${trackOptions}${artwork?'<option value="surface">Pin artwork to fabric or scenery</option>':''}</select></label>
      <label>Area<select data-dt-size>
        <option value="12">Small</option><option value="20" selected>Medium</option>
        <option value="32">Large</option><option value="48">Wide</option><option value="64">Widest</option>
      </select></label>
      <button type="button" class="action" data-dt-track>Track this detail</button>
      <button type="button" class="quiet" data-dt-cancel hidden>Cancel tracking</button>
    </div>
    <small data-dt-motion></small>
    <small>Up to six seconds or 180 frames. Tracking stops at a picture edit or a presenter switch. A reflection or obstruction can break the match.</small>
    </div>
    <p data-dt-status role="status"></p>
    ${compare?comparisonPanel:''}
    ${artwork?surfacePanel():''}
    <div data-dt-result hidden>
      <div class="dt-top"><h3 tabindex="-1" data-dt-title>Check the path</h3>
        <button data-dt-reselect${saved?' hidden':''} type="button" class="quiet">Discard track and choose again</button></div>
      ${pathPanel()}
      <h3>Give the viewer a choice</h3>
      <p>Write a prompt and two outcomes. A tap on the moving ring reveals one. The other appears if the viewer lets the moment pass.</p>
      <label>Prompt<input data-dt-prompt maxlength="140" value="What moves through the frame?"></label>
      <label>When found<input data-dt-found maxlength="220" value="You caught the detail."></label>
      <label>When missed or skipped<input data-dt-missed maxlength="220" value="The moment passes."></label>
      <div class="dt-options">
        <button type="button" data-dt-try class="action">Try the scene</button>
        <button type="button" data-dt-export class="quiet">Save playable HTML</button>
      </div>
      <div class="dt-keep">
        <label>Scene title<input data-dt-name maxlength="80" placeholder="Give this moment a name"></label>
        <button class="action" type="button" data-dt-keep>${saved?'Save a new version':'Save in Studio'}</button>
      </div>
      <small data-dt-hint>${saved?'Your earlier versions will stay available.':'Studio checks the render again and pins a private clip to your project. Nothing is published.'}</small>
      <p data-dt-notice role="status"></p>
      <p data-dt-saved hidden><a data-dt-link></a> · <a data-dt-film>Film both endings</a></p>
      <div data-dt-test hidden>${playerBody}</div>
      <details><summary>Take the motion into another editor</summary>
        <p>Keep the rendered excerpt and the matching JSON together. The first project frame and frame rate align the path. Centers are pixels from the upper left. Missing positions are null.</p>
        <div class="dt-options"><a data-dt-save>Save clip MP4</a><button class="quiet" data-dt-data type="button">Save motion JSON</button></div>
      </details>
      <p class="muted">Private downloads. The playable file includes the full excerpt, selected sound, path and your words. Check rights before sharing. Save your work before changing the area, frame selection or mix, or leaving the page.</p>
    </div>
  </details>`;
}

export function pathPanel(film=false){
  return `      <p data-dt-count></p>
      <div class="dt-film">
        <video data-dt-video playsinline preload="auto" aria-label="Review the motion track"></video>
        <canvas data-dt-overlay aria-label="Motion path. Pause and tap to correct this frame." role="img"></canvas>
      </div>
      <div class="dt-transport">
        <button type="button" data-dt-prev aria-label="Previous tracked frame" class="quiet">−1</button>
        <button type="button" data-dt-play class="quiet">Play track</button>
        <button type="button" data-dt-next aria-label="Next tracked frame" class="quiet">+1</button>
        <span data-dt-here></span>
      </div>
      <canvas data-dt-map width="1440" height="28" role="img" aria-label="Choice timing"></canvas>
      <input type="range" data-dt-frame aria-label="Frame to adjust" min="0" step="1">
      ${film?`<p class="rf-tip" data-rf-tip>Pause and tap the original picture to pin a correction, or use the sliders. Blue marks your changes. Red shows where a position is missing.</p>
      <details class="rf-correct"><summary>Correct or draw a path</summary>`:`<div class="dt-limits">
        <strong>When can the viewer act?</strong>
        <span data-dt-duration role="status"></span>
      </div>
      <div class="dt-options">
        <button type="button" class="quiet" data-dt-start>Start here</button>
        <button type="button" class="quiet" data-dt-end>End here</button>
        <button type="button" class="quiet" data-dt-whole>Full shot</button>
        <button type="button" class="quiet" data-dt-undo disabled>Undo</button>
      </div>
      <small>Both ends count. Full shot brings back hidden positions. Gold shows the starting path, blue shows your corrections and red marks gaps. Pause and tap the picture or use the sliders to correct one frame.</small>`}
      <div class="dt-xy">
        <label>Across<input data-dt-x type="range" min="0" step="1"></label>
        <label>Down<input data-dt-y type="range" min="0" step="1"></label>
      </div>
      <div class="dt-options">
        <button type="button" class="quiet" data-dt-gap>Next gap</button>
        <button type="button" class="quiet" data-dt-hide>Hide point</button>
        <button type="button" class="quiet" data-dt-restore>Reset frame</button>
        <button type="button" class="quiet" data-dt-fill>Join two pins</button>
        ${film?'<button type="button" class="quiet" data-dt-undo disabled>Undo</button>':''}
      </div>
      <small data-dt-between>Place a point at each end of a gap to draw a straight path between them.</small>
      ${film?'</details>':''}`;
}
