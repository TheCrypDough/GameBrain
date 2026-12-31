import {movieRoles} from './movie-note.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

function matchRoom(base,rooms,e,native){
  if(!rooms?.length)return '';
  return `<details class="bp-adjust bp-room" data-pair-room-tools>
    <summary>Match B in a room</summary>
    ${native?`<p data-pair-saved hidden><a data-pair-camera target="_blank" rel="noopener noreferrer">Open B’s saved camera ↗</a> <span data-pair-location></span></p>`:''}
    <p>Pick a set that shows the same place. Mark seven details to find the camera angle for Walk or Film.</p>
    <div class="bp-inputs">
      <label>Room<select data-pair-room>${rooms.map(({space,id,place,name,revision})=>
        `<option value="${e(space)}" data-version="${e(id??'')}">${e(place)} · ${e(name)}${revision?' · v'+revision:''}</option>`).join('')}</select></label>
      <button type="button" class="quiet" data-pair-open-room="${base}/places">Open original B ↗</button>
    </div>
    <p>Only the unadjusted frame opens in the new tab. Your layout stays unchanged.</p>
    <p role="status" data-pair-room-note></p>
  </details>`;
}

export function picturePanel(base,frames,rate,timeline,e,rooms){
  if(frames<2)return '';
  const join=timeline[1]?.at;
  const point=(letter,n)=>`<div>
    <label>Frame ${letter}<input type="number" data-pair-${letter.toLowerCase()} min="0" max="${frames-1}" step="1" value="${n}"></label>
    <button type="button" class="quiet" data-pair-take="${letter}">Set ${letter} here</button>
  </div>`;
  const detail=key=>`<figure><canvas data-pair-detail="${key}" role="img"></canvas>
    <figcaption><span data-pair-tint="${key}" aria-hidden="true"></span><strong data-pair-value="${key}"></strong></figcaption></figure>`;
  return `<details class="bs-round bp" data-pair data-count="${frames}" data-fps="${rate}" hidden>
    <summary>Compare two frames</summary>
    <p>Check a cut for a jump in light, color or movement. Set A and B from the monitor above or type their frame numbers.</p>
    <div class="bp-inputs">
      ${join?`<label>At a cut<select data-pair-join>
        ${timeline.slice(1).map(({at},i)=>`<option value="${at}">Shots ${i+1} → ${i+2} · f${at}</option>`).join('')}
        <option value="">Choose frames</option>
      </select></label>`:''}
      ${point('A',join?join-1:0)}${point('B',join??frames-1)}
      <button class="action" type="button" data-pair-run>Compare</button>
      <button class="quiet" type="button" data-pair-stop hidden>Cancel comparison</button>
    </div>
    <p role="status" data-pair-status></p>
    <div data-pair-results hidden>
      <h2 data-pair-title tabindex="-1"></h2>
      <div class="bp-layout">
        <div class="bp-picture">
          <div class="bp-stage">
            <canvas data-pair-canvas role="img"></canvas>
            <div class="bp-grid" data-pair-grid role="group" aria-label="Pick an area"></div>
          </div>
          <div class="bp-wipe">
            <button class="quiet" type="button" data-pair-view="0">A</button>
            <input data-pair-wipe type="range" min="0" max="100" value="50" aria-label="Reveal frame B">
            <button class="quiet" type="button" data-pair-view="100">B</button>
          </div>
          <p>Drag to reveal B from the right. Choose an area to compare the same spot in both frames.</p>
          <div class="bp-actions">
            <button class="quiet" type="button" data-pair-view="50">Split</button>
            <button class="quiet" type="button" data-pair-map aria-pressed="false">Change map</button>
            <button class="quiet" type="button" data-pair-max>Largest change</button>
          </div>
          ${matchRoom(base,rooms,e,timeline.some(s=>s.room))}
          <p data-pair-legend hidden>Brighter gold marks larger color differences. Movement also changes color at a fixed spot.</p>
        </div>
        <div class="bp-reading">
          <p class="eyebrow" data-pair-place></p>
          <div class="bp-chips">${detail('a')}${detail('b')}</div>
          <p data-pair-now role="status"></p>
          <p data-pair-rest></p>
          <details class="bp-adjust" data-pair-adjust>
            <summary data-pair-subject>Adjust B</summary>
            <p data-pair-advice></p>
            <div class="bp-actions">
              <button class="quiet" type="button" data-pair-refresh>Try saved colors</button>
              <button class="quiet" type="button" data-pair-older hidden>Earlier versions</button>
            </div>
            <p data-pair-grades-note role="status"></p>
            <div data-pair-versions hidden>
              <label>Color on B<select data-pair-grades></select></label>
              <div data-pair-chosen hidden>
                <canvas width="300" height="15" role="img" data-pair-ramp></canvas>
                <p data-pair-treatment></p>
                <label class="bp-full"><input type="checkbox" data-pair-full>Full look</label>
                <p data-pair-effects></p>
              </div>
            </div>
            <div class="bp-actions">
              <button class="quiet" type="button" data-pair-match>Match light here</button>
              <button class="quiet" type="button" data-pair-original aria-pressed="false">Original B</button>
            </div>
            <p data-pair-limit></p>
            <div data-pair-manual>
            <label>Light <output data-pair-level></output>
              <input type="range" min="-25" max="25" step="1" value="0" data-pair-light>
            </label>
            <label>Warmth <output data-pair-heat></output>
              <input type="range" min="-20" max="20" step="1" value="0" data-pair-warmth>
            </label>
            </div>
            <p data-pair-caution role="status"></p>
            <div class="bp-actions">
              <button class="quiet" type="button" data-pair-neutral>Reset</button>
              <button class="quiet" type="button" data-pair-lut>Save color .cube</button>
              <button class="action" type="button" data-pair-motion disabled>Review in motion</button>
            </div>
            <button class="quiet" type="button" data-pair-look="${base}/look" disabled>Open B in Look Studio ↗</button>
            <p data-pair-offer role="status"></p>
            <p>Save a version in Look Studio, then refresh the colors here to try it on this shot. A new comparison clears the trial.</p>
          </details>
          <p data-pair-active></p>
          <label>Ask a specialist<select data-pair-role>
            ${['colorist','continuity-editor','lighting-artist','cinematographer','editor','look-development-artist'].map(id=>
              `<option value="${id}">${e(findSpecialist(id).name)}</option>`).join('')}
          </select></label>
          <p data-pair-note></p>
          <a data-pair-ask data-team="${base}/team/" target="_blank" rel="noopener">Review the question ↗</a>
          <p>Only these readings go into the draft. Pictures stay here.</p>
        </div>
      </div>
      <dialog class="bp-reel" data-pair-reel aria-labelledby="bp-reel-title">
        <div class="bp-header">
          <h2 id="bp-reel-title">Review in motion</h2>
          <button type="button" class="quiet" data-pair-back>Back to frames</button>
        </div>
        <p data-pair-settings class="eyebrow"></p>
        <div class="bp-scope">
          <label>Range
            <select data-pair-length>
              <option value="shot">Only this shot · up to 30 s</option>
              <option value="3">Around B · up to 3 s</option>
              <option value="6">Around B · up to 6 s</option>
              <option value="12" selected>Around B · up to 12 s</option>
              <option value="30">Around B · up to 30 s</option>
            </select>
          </label>
          <label data-pair-sound><input type="checkbox" data-pair-mix>Include separate sound tracks</label>
        </div>
        <p data-pair-timing></p>
        <div data-pair-player hidden>
          <div class="bp-header">
            <strong data-pair-edition></strong>
            <button type="button" class="quiet" data-pair-jump>Jump to B</button>
          </div>
          <video data-pair-movie aria-label="Color comparison" controls playsinline preload="auto" tabindex="0"></video>
        </div>
        <div class="bp-actions" data-pair-variations role="group" aria-label="Rendered looks" hidden></div>
        <p role="status" data-pair-message></p>
        <div class="bp-actions">
          <button class="action" type="button" data-pair-render>Render preview</button>
          <button class="quiet" type="button" data-pair-cancel hidden>Cancel</button>
          <button class="quiet" type="button" data-pair-unchanged hidden>Render original</button>
          <button class="quiet" type="button" data-pair-flip hidden>See original</button>
          <a data-pair-download>Save adjusted MP4</a>
        </div>
        <details class="bp-adjust" data-pair-meter hidden>
          <summary>Check B across looks</summary>
          <p role="status" data-pair-meter-status></p>
          <div data-pair-meter-tools hidden>
            <label>Compare the same area<select data-pair-area></select></label>
            <div class="bp-takes" data-pair-readings role="group" aria-label="B in each movie"></div>
            <p>New clipping counts pixels where a color channel first reaches 0 or 255. Compression can move a channel to the limit. Look for lost detail before changing anything.</p>
            <p class="eyebrow" data-pair-examining></p>
            <p data-pair-finding></p>
            <label>Specialist<select data-pair-expert>
              ${movieRoles.map(id=>
                `<option value="${id}">${e(findSpecialist(id).name)}</option>`).join('')}
            </select></label>
            <p>Only the readings go into the question. Images and look names stay here.</p>
            <p><a data-pair-consult target="_blank" rel="noopener">Review the question ↗</a></p>
          </div>
        </details>
        <details class="bp-adjust" data-pair-alternatives hidden>
          <summary>Compare more looks</summary>
          <p>Try up to four looks on the same range. Switch at the same moment without rendering twice.</p>
          <div data-pair-more hidden>
            <label>Saved look<select data-pair-choices></select></label>
            <label class="bp-full"><input type="checkbox" data-pair-complete checked>Full look</label>
            <div class="bp-actions">
              <button type="button" class="action" data-pair-another>Render this look</button>
            </div>
            <p data-pair-using hidden></p>
            <div class="bp-actions">
              <button type="button" class="quiet" data-pair-bring hidden>Use on B</button>
              <button type="button" class="quiet" data-pair-drop hidden>Remove preview</button>
            </div>
          </div>
          <p data-pair-loading role="status"></p>
          <div class="bp-actions">
            <button type="button" class="quiet" data-pair-reload>Refresh looks</button>
            <button type="button" class="quiet" data-pair-prior hidden>Earlier versions</button>
          </div>
        </details>
        <details class="bp-adjust" data-pair-reserve hidden>
          <summary>Keep this shot in the project</summary>
          <p>Keep this range and its sound as a private Library clip. The Studio host will render it again to verify the exact movie.</p>
          <label>Shot title<input type="text" data-pair-name autocomplete="off" maxlength="80"></label>
          <button type="button" class="action" data-pair-pin>Pin adjusted clip</button>
        </details>
        <div class="bp-kept" data-pair-result hidden>
          <strong data-pair-named></strong>
          <a data-pair-film hidden target="_blank" rel="noopener">Reframe at B ↗</a>
          <a data-pair-play hidden target="_blank" rel="noopener">Make B playable ↗</a>
          <a data-pair-asset target="_blank" rel="noopener">View in Library ↗</a>
        </div>
        <p>Embedded sound stays with the picture. Captions stay separate. This private preview is recompressed. Save it before changing the range or closing.</p>
      </dialog>
      <details><summary>How to read this</summary>
        <p>Bloodshot renders the two pictures from this saved cut at ${rate} fps. Each brightness value averages the displayed luma in a region. Change averages the absolute difference in red, green and blue at matching pixels. Both use a scale from 0 to 255.</p>
        <p>A darkening wall, a camera move and an actor crossing the frame can give similar readings. Compare a second area you expect to stay still. The color chips show average colors. Captions and audio stay separate.</p>
      </details>
    </div>
  </details>`;
}
