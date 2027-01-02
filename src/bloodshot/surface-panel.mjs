import {createHash} from 'node:crypto';
import {offlineStyle} from './detail-player.mjs';
import {drillPanel} from './print-review.mjs';
import {printProgram,printStyle,printBody} from './surface-player.mjs';

const hash=text=>createHash('sha256').update(text.replaceAll('\r\n','\n')).digest('base64');
const slide=(key,name,value,min=0,max=100)=>`<label>${name} <output data-su-${key}-text>${value}%</output>
  <input type="range" min="${min}" max="${max}" value="${value}" data-su-${key}></label>`;

function branch(id,label,text){
  return `<div class="su-outcome" role="group" aria-label="${label}">
    <label>${label}<textarea data-su-${id} maxlength="320" rows="2">${text}</textarea></label>
    <div class="su-tools">
      <button type="button" class="quiet" data-su-${id}-add aria-label="Add shot · ${label}">Add shot</button>
      <span data-su-${id}-note>Text only</span>
      <button type="button" class="quiet" data-su-${id}-remove hidden aria-label="Remove shot · ${label}">Remove</button>
    </div>
  </div>`;
}

function actionTiming(){
  return `<details data-su-opportunity>
    <summary>Time the choice <span data-su-chance-label></span></summary>
    <video data-su-moment playsinline muted preload="auto" aria-label="Selected frame with the print"></video>
    <div class="su-moment">
      <span data-su-at-frame></span>
      <span>Drag or use arrow keys</span>
    </div>
    <canvas data-su-chances height="16" aria-hidden="true"></canvas>
    <input data-su-frame type="range" value="0" min="0" step="1" aria-label="Inspect the timing of the choice">
    <div class="su-points">
      <button type="button" class="quiet" data-su-set-first>Set start here</button>
      <button type="button" class="quiet" data-su-set-last>Set end here</button>
    </div>
    <p data-su-range-note role="status"></p>
    <div class="su-tools">
      <button type="button" class="quiet" data-su-longest>Use longest stretch</button>
      <button type="button" class="quiet" data-su-entire>Entire shot</button>
      <button type="button" class="quiet" data-su-undo-time hidden>Undo crew timing</button>
    </div>
    <small>Mint bars let players act. Gold bars show the print for viewing only. A gap has no target. The picture and sound stay the same.</small>
  </details>`;
}

function shotPicker(){
  return `<section data-su-picker hidden>
    <h2 data-su-target tabindex="-1"></h2>
    <p data-su-caption></p>
    <fieldset data-su-settings hidden>
      <legend>Choose a shot of up to six seconds</legend>
      <label>Pinned video<select data-su-pin></select></label>
      <video data-su-preview playsinline controls muted preload="metadata" aria-label="Source preview"></video>
      <small data-su-at></small>
      <div class="su-points">
        <div><label>First frame<input data-su-in type="number" step="1" min="0" inputmode="numeric"></label>
          <button class="quiet" type="button" data-su-from>Start here</button></div>
        <div><label>Last frame<input data-su-out type="number" step="1" min="1" inputmode="numeric"></label>
          <button class="quiet" type="button" data-su-until>End here</button></div>
      </div>
      <p data-su-duration></p>
      <label>Sound<select data-su-audio><option value="silent">Silent</option><option value="source">Keep clip audio if present</option></select></label>
      <button class="action" type="button" data-su-cut>Preview ending</button>
    </fieldset>
    <div data-su-proof hidden>
      <video controls playsinline data-su-trim aria-label="Prepared ending"></video>
      <p data-su-info></p>
      <div class="su-tools">
        <button type="button" class="action" data-su-use>Use this ending</button>
        <button type="button" class="quiet" data-su-change>Change frames</button>
      </div>
    </div>
    <p data-su-error role="status"></p>
    <button type="button" class="quiet" data-su-cancel>Cancel</button>
  </section>`;
}

function foregroundPanel(){
  return `<details class="su-cover" data-su-cover>
    <summary>Keep an object in front <span data-su-count></span></summary>
    <div data-su-first>
      <p>Pause where a hand or prop covers the design. Trace its edge or hide the whole print for this frame.</p>
      <div class="su-tools">
        <button type="button" class="action" data-su-draw>Draw outline</button>
        <button type="button" class="quiet" data-su-all>Hide whole print</button>
      </div>
    </div>
    <div data-su-change-cover hidden>
      <p>Move to another frame. Drag inside the outline to move it, or drag a corner. Each change sets a key. Close this panel to watch without guides.</p>
      <div class="su-tools">
        <button type="button" class="action" data-su-pin-cover>Set key here</button>
        <button type="button" class="quiet" data-su-drop>Remove key</button>
        <select data-su-jump aria-label="Go to a foreground key"></select>
      </div>
      <div class="su-tools">
        <button type="button" class="quiet" data-su-nudge>Move with keys</button>
        <button type="button" class="quiet" data-su-clear>Clear outline</button>
      </div>
    </div>
    <p data-su-cover-state></p>
    <button type="button" class="quiet" data-su-undo hidden>Undo change</button>
    <p role="status" data-su-cover-note></p>
  </details>`;
}

export function surfacePanel(reopen=false){
  return `<section class="su" aria-label="Artwork on a moving surface" data-surface hidden>
    <div class="su-top">
      <h2 tabindex="-1" data-su-title>Check the print</h2>
      <button type="button" class="quiet" data-su-again>${reopen?'Close project':'Choose another area'}</button>
    </div>
    <div class="su-work">
      <div class="su-view">
        <video playsinline preload="auto" data-su-video hidden></video>
        <canvas data-su-picture role="img" aria-label="Tracked artwork preview"></canvas>
        <div data-su-sketch class="su-cover" hidden>
          <p data-su-count-points role="status"></p>
          <div class="su-tools">
            <button type="button" class="action" data-su-finish>Finish outline</button>
            <button type="button" class="quiet" data-su-remove-point>Undo point</button>
            <button type="button" class="quiet" data-su-cancel-draw>Cancel</button>
          </div>
        </div>
        <div data-su-playback>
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
        </div>
        ${foregroundPanel()}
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
        <small>Up to 4 MiB and 2,048 pixels per side. Your source PNG stays in this browser.</small>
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
        <div data-su-keep>
          <details data-su-package>
            <summary>Save editable project</summary>
            <p>This private ZIP includes the clean clip, artwork pixels, track, words and any endings with their sound. Keep the original to reopen in Studio.</p>
            <small data-su-includes></small>
            <div class="su-tools">
              <button type="button" class="quiet" data-su-pack>Prepare project ZIP</button>
              <a data-su-project class="action" hidden>Download editable ZIP</a>
            </div>
            <p data-su-package-note role="status"></p>
          </details>
        </div>
        <details>
          <summary>Take the track to Bloodshot</summary>
          <p>Keep the movie and surface JSON together. Frame 0 starts this excerpt. The track uses the picture dimensions of this MP4. The grid describes a surface in the image. The grid contains no foreground outline. Save the editable ZIP to keep the outline with the artwork.</p>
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
        <details data-su-library hidden>
          <summary>Keep this shot in the project</summary>
          <p>Send the finished MP4 with any sound, its timing, checksum and title to your Studio host. The editable artwork, question and endings stay on this device.</p>
          <div class="su-tools" data-su-pin-fields><label>Shot title<input data-su-name type="text" maxlength="80" autocomplete="off" placeholder="A signal at dawn"></label>
            <button type="button" class="action" data-su-retain>Pin to Library</button></div>
          <p role="status" data-su-kept></p>
          <div class="su-tools">
            <a class="action" target="_blank" rel="noopener" data-su-open-assembly hidden>Start a cut ↗</a>
            <a target="_blank" rel="noopener" data-su-open-take hidden>Log a take ↗</a>
            <a target="_blank" rel="noopener" data-su-open-film hidden>Reframe ↗</a>
            <a target="_blank" rel="noopener" data-su-open-play hidden>Follow a detail ↗</a>
            <a target="_blank" rel="noopener" data-su-open-link hidden>Library ↗</a>
          </div>
        </details>
        <div data-su-after></div>
      </section>
      <section data-su-writing hidden>
        <h2>What happens next?</h2>
        <p class="su-guide">Tap the print or use the button. Waiting counts as a pass.</p>
        <label>Question<textarea data-su-prompt maxlength="150" rows="2">Someone has left you a signal. Will you answer?</textarea></label>
        <label>Action button<input data-su-action maxlength="44" value="Answer the signal"></label>
        ${actionTiming()}
        <div class="su-pair">
          ${branch('found','If they answer','A light answers from the far ridge. The path opens.')}
          ${branch('missed','If they pass','The last light goes out. You take the long way home.')}
        </div>
        <div class="su-tools">
          <button type="button" class="action" data-su-try>Try both choices</button>
          <button type="button" class="quiet" data-su-save>Prepare offline movie</button>
          <button type="button" class="quiet" data-su-back>Back to MP4</button>
        </div>
        <p role="status" data-su-hint></p>
        <a class="action" data-su-ready hidden>Download playable HTML</a>
        <small>Download before leaving. The file includes your words, touch areas, printed movie, attached endings and any sound you kept. Check rights before sharing.</small>
        ${drillPanel()}
        <details data-su-browser>
          <summary>Use the choice in a game</summary>
          <p>Try a short crossing. Answer to open the bridge or pass to follow the river. After the scene, move the traveler with arrows or touch.</p>
          <div class="su-tools">
            <button type="button" class="action" data-su-walk>Try the game</button>
            <button type="button" class="quiet" data-su-single>Prepare game HTML</button>
            <button type="button" class="quiet" data-su-build>Prepare game ZIP</button>
          </div>
          <small>The HTML plays on its own. For the ZIP, extract it and open index.html. Reuse GameBrainFilm in a browser or Three.js game.</small>
          <section class="su-native">
            <h3>Open in a game engine</h3>
            <p>Convert the finished clips with any sound on your Studio host. Your words and touch areas join the ZIP here. A text-only outcome plays over a silent background.</p>
            <div class="su-tools">
              <label>Engine<select data-su-engine><option value="godot">Godot</option><option value="unity">Unity</option><option value="unreal">Unreal</option></select></label>
              <button type="button" class="quiet" data-su-native>Prepare engine ZIP</button>
            </div>
          </section>
          <div class="su-tools">
            <button type="button" class="quiet" data-su-cancel-build hidden>Cancel</button>
          </div>
          <p data-su-build-status role="status"></p>
          <a class="action" data-su-game-ready hidden>Download game ZIP</a>
          <small>Review the opening, both results and any sound before sharing.</small>
        </details>
        <div data-su-choice-save></div>
      </section>
      ${shotPicker()}
      <section data-su-test tabindex="-1" aria-label="Rehearse your choice" hidden>
        <p data-su-trial-note hidden></p>
        <div data-su-playable data-code="${hash(printProgram())}" data-style="${hash(offlineStyle+printStyle)}">${printBody}</div>
        <div class="su-tools">
          <button type="button" class="action" data-su-apply-trial hidden>Keep this timing</button>
          <button type="button" data-su-revise class="quiet">Edit the choice</button>
        </div>
      </section>
      <section data-su-game hidden>
        <div data-su-game-play></div>
        <div data-su-game-scene class="gbc-screen" aria-label="Choose your route" tabindex="-1" hidden></div>
        <button type="button" class="quiet" data-su-game-back>Return to choices</button>
      </section>
    </dialog>
  </section>`;
}
