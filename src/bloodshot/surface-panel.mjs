import {createHash} from 'node:crypto';
import {offlineStyle} from './detail-player.mjs';
import {printProgram,printStyle,printBody} from './surface-player.mjs';

const hash=text=>createHash('sha256').update(text.replaceAll('\r\n','\n')).digest('base64');
const slide=(key,name,value,min=0,max=100)=>`<label>${name} <output data-su-${key}-text>${value}%</output>
  <input type="range" min="${min}" max="${max}" value="${value}" data-su-${key}></label>`;

export function surfacePanel(){
  return `<section class="su" aria-label="Artwork on a moving surface" data-surface hidden>
    <div class="su-top">
      <h2 tabindex="-1" data-su-title>Check the print</h2>
      <button type="button" class="quiet" data-su-again>Choose another area</button>
    </div>
    <div class="su-work">
      <div class="su-view">
        <video playsinline preload="auto" data-su-video hidden></video>
        <canvas data-su-picture role="img" aria-label="Tracked artwork preview"></canvas>
        <canvas width="720" height="14" data-su-strip aria-hidden="true"></canvas>
        <input type="range" min="0" value="0" step="1" data-su-time aria-label="Inspect a tracked frame">
        <div class="su-tools">
          <button type="button" class="action" data-su-play>Play</button>
          <button type="button" class="quiet" data-su-ref>Reference</button>
          <output data-su-clock></output>
        </div>
        <div class="su-tools">
          <label><input type="checkbox" data-su-grid> Show grid</label>
          <label><input type="checkbox" data-su-original> Original</label>
          <button type="button" class="quiet" data-su-gap hidden>First gap</button>
        </div>
        <p data-su-report></p>
        <p data-su-status role="status"></p>
      </div>
      <div class="su-print">
        <div data-su-team hidden></div>
        <label>Artwork<select data-su-preset>
          <option value="star">North star</option><option value="swift">Swift</option>
          <option value="tide">Rising tide</option>
        </select></label>
        <label>Use your own PNG<input type="file" accept="image/png" data-su-file></label>
        <small>Up to 4 MiB and 2,048 pixels per side. Your image stays in this browser.</small>
        <div class="su-slides">
          ${slide('scale','Size',70,10)}
          ${slide('opacity','Opacity',96)}
          ${slide('across','Across',50)}
          ${slide('down','Down',50)}
          ${slide('shade','Surface light',65)}
        </div>
        <div class="su-tools">
          <button type="button" class="quiet" data-su-reset>Reset print</button>
          <button type="button" class="quiet" data-su-still>Save frame PNG</button>
        </div>
        <button type="button" class="action" data-su-movie disabled>Make printed MP4</button>
        <small>The movie includes your print and the excerpt’s sound. The grid and Original switch only affect the preview.</small>
        <details>
          <summary>Take the track to Bloodshot</summary>
          <p>Keep the movie and surface JSON together. Frame 0 starts this excerpt. The track uses the picture dimensions of this MP4. The grid describes a surface in the image. Folds and foreground objects may still need a mask.</p>
          <div class="su-tools"><a data-su-source>Source MP4 ↓</a>
            <button class="quiet" type="button" data-su-mesh>Surface JSON ↓</button></div>
        </details>
      </div>
    </div>
    <dialog data-su-film class="su-film" aria-label="Finished movie">
      <section data-su-review>
        <h2>Printed shot</h2>
        <video controls playsinline data-su-result hidden></video>
        <progress data-su-progress aria-label="Rendering the shot"></progress>
        <p data-su-progress-note role="status"></p>
        <div class="su-tools"><a data-su-download class="action" hidden>Download MP4</a>
          <button type="button" class="quiet" data-su-choice hidden>Make the print playable</button>
          <button type="button" data-su-close class="quiet">Back to print</button></div>
      </section>
      <section data-su-writing hidden>
        <h2>Give the print a consequence</h2>
        <p>Players can touch the moving artwork or use a button. The action is available only when the print is visible.</p>
        <label>Question<textarea data-su-prompt maxlength="150" rows="2">Someone has left you a signal. Will you answer?</textarea></label>
        <label>Action button<input data-su-action maxlength="44" value="Answer the signal"></label>
        <label>When the player answers<textarea data-su-found maxlength="320" rows="2">A light answers from the far ridge. The path opens.</textarea></label>
        <label>When they pass or the movie ends<textarea data-su-missed maxlength="320" rows="2">The last light goes out. You take the long way home.</textarea></label>
        <div class="su-tools">
          <button type="button" class="action" data-su-try>Try both choices</button>
          <button type="button" class="quiet" data-su-save>Prepare offline movie</button>
          <button type="button" class="quiet" data-su-back>Back to MP4</button>
        </div>
        <p role="status" data-su-hint></p>
        <a class="action" data-su-ready hidden>Download playable HTML</a>
        <small>This file includes the printed movie with its sound, touch areas and your words. Check rights before sharing. Download before leaving the editor.</small>
      </section>
      <section data-su-test tabindex="-1" aria-label="Rehearse your choice" hidden>
        <div data-su-playable data-code="${hash(printProgram())}" data-style="${hash(offlineStyle+printStyle)}">${printBody}</div>
        <button type="button" data-su-revise class="quiet">Edit the choice</button>
      </section>
    </dialog>
  </section>`;
}
