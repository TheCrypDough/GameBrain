import { objectKinds } from './frame.mjs';
import { furniture } from '../rooms/plan.mjs';
import { scanControls } from './target-sheets.mjs';

export function pane(i,record,urls){
  const title=i?'Second view':'First view';
  return `<div data-pane="${i}">
    <div class="sv-strip">
      <select data-camera disabled aria-label="${title}">
        ${record.report.poses.map(({index})=>`<option value="${index}" ${urls[index]?'':'disabled'}>Photo ${index+1}${urls[index]?'':' · unpinned'}</option>`).join('')}
      </select>
      <button data-zoom disabled aria-label="Zoom ${title.toLowerCase()}">1×</button>
      <button data-clear disabled>Clear</button>
    </div>
    <canvas data-image tabindex="0" width="${record.report.width}" height="${record.report.height}"
      aria-label="${title}. Select a point, then adjust with the arrows. Shift moves five pixels."></canvas>
    <p data-tip></p>
  </div>`;
}
export function floorContent({site,base,state,ready},e){
  const {record,urls,revision}=state;
  const path=base+'/reconstruct/'+record.capture;
  return `<div class="pl-page rc sv" data-survey data-path="${path}">
    <textarea hidden data-state>${e(JSON.stringify(state))}</textarea>
    <nav><a href="${path}">← ${e(site.name)}</a><a href="${base}/layout">Layout &amp; walk</a></nav>
    <h1>Mark a floor</h1>
    ${state.arrival?`<p data-arrival>Next · <b>${e(state.arrival.label)}</b> in Walk. Studio checks the position against your boundary and obstacles before moving the camera.</p>`:''}
    <p>Pick three details on one flat surface. Match each in two photos. Use a different view to double-check.</p>
    <fieldset class="sv-setup" data-floor-tools disabled>
    ${state.example?`<div data-tutorial class="rc-row">
      <button data-example>Try the three practice marks</button>
      <p>The Tide Room · A and B sit under the two lamps, 6.4 m apart. C is the far left corner. Review all three marks before saving.</p>
    </div>`:''}
    <section class="sv-stage">
      <div class="rc-row">
        <div class="rc-toggle" role="group" aria-label="Ground points">
          ${'ABC'.split('').map((label,i)=>`<button data-mark="${i}">${label}</button>`).join('')}
          <button data-edge disabled>Trace walls</button>
        </div>
        <button data-object disabled>Trace furniture</button>
        <button data-return hidden>Show marked views</button>
      </div>
      <p data-task></p>
      ${scanControls(base,record.capture,ready,state.marked)}
      <div class="sv-photos">${pane(0,record,urls)}${pane(1,record,urls)}</div>
      <div class="rc-row">
        <p role="status" data-match></p>
        <button data-next disabled>Next point</button>
        <button data-remove hidden>Undo wall</button>
      </div>
      <div data-object-tools hidden>
        <div class="pl-fields">
          <label>Shape<select data-kind>${objectKinds.map(k=>`<option value="${k}">${furniture[k][0]}</option>`).join('')}</select></label>
          <label>Height · metres<input type="number" inputmode="decimal" data-height value="1" min=".1" max="12" step="any"></label>
        </div>
        <p>Mark the two front corners where the object meets the floor. Tap once along the back edge. Use either photo and check the gold outline from both sides. Violet boxes are already in the draft.</p>
        <p role="status" data-object-size></p>
        <div class="rc-row">
          <button data-add-object disabled>Add to plan</button>
          <button data-back-object disabled>Undo point</button>
        </div>
        <div data-saved-objects hidden>
          <label>Revisit a trace<select data-object-list></select></label>
          <button data-delete-object hidden>Remove from plan</button>
        </div>
      </div>
      <details><summary>How to line up a match</summary>
        <p>Choose a corner or seam that stays put. Move sideways between photos. The dashed gold line shows where the second mark should land. Two repeating patterns can still be confused along this line.</p>
        <p>Tap to mark, then use the zoom button to get closer. Drag when zoomed. For keyboard access, press Enter at the centre and nudge the active mark with the arrows. Change a photo to see predictions in other views. A hollow ring is a prediction. It can be hidden by something closer.</p>
        <p>Mark C away from the line between A and B. Avoid stairs and raised objects. Slopes, distortion and imprecise matches can shift the whole floor. The pixel error uses the working resolution of ${record.report.width} × ${record.report.height}.</p>
      </details>
    </section>
    <section data-result>
      <h2>Check the play area</h2>
      <div class="rc-duo">
        <div>
          <label>Measured A–B distance · metres <input type="number" inputmode="decimal" step="any" min=".1" max="500" data-span
            placeholder="${record.options.baseline===null?'Optional · use preview scale':'Use saved camera distance'}"></label>
          <p>The line from A to B becomes the local east axis. This frame has no map coordinates.</p>
          ${record.options.baseline===null?`<div data-approx>
            <label class="pl-check"><input type="checkbox" data-fit-height> Try a human-scale preview</label>
            <div data-estimate hidden>
              <label>Typical camera height · metres<input type="number" inputmode="decimal" step="any" min=".4" max="5" value="1.63" data-eye></label>
              <p>Choose the height you think the camera was held. This sets the median height across matched photos. Keep it for a rough walk. Measure A–B before joining rooms.</p>
            </div>
          </div>`:''}
          <label>Boundary<select data-area>
            <option value="path">Include the camera path</option>
            <option value="markers">Use marks and furniture only</option>
          </select></label>
          <p data-size></p>
          <p data-check role="status"></p>
          <p data-wall-info></p>
          <p data-solid-info></p>
        </div>
        <div data-preview hidden>
          <canvas width="780" height="410" data-plot aria-label="Proposed perimeter, ground marks, traced walls, furniture and recovered camera path"></canvas>
          <p>Dashed boundary · inferred. Orange walls · traced. Teal line · camera path. Violet boxes · objects. The boundary expands to include traced furniture. Test openings in Plan.</p>
        </div>
      </div>
      <p>${revision?`This starts a fresh layout. Keep v${revision} and all its edits in revision history. Only the floor marks, original traces and eligible camera path carry over. Check later Plan edits in the older version.`:
        'This creates an editable plan and keeps its photo alignment private.'} The splat supplies the view. Only layout geometry blocks movement.</p>
      <label class="pl-check"><input type="checkbox" data-confirm>I checked the matches, scale and proposed boundary.</label>
      <div class="rc-more">
        <button class="pl-go" data-save disabled>Save layout &amp; walk</button>
        <p data-saving role="status"></p>
      </div>
    </section>
    </fieldset>
    <script type="module" src="/survey/client.mjs"></script>
  </div>`;
}
