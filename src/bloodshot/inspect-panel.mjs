import {detailPanel} from './detail-panel.mjs';

export function inspectionPanel(){
  return `<section data-bq aria-label="Local picture and sound inspection" hidden>
    <div class="bq-tools">
      <button type="button" class="quiet" data-bq-render>Inspect picture and sound</button>
      <button type="button" class="quiet" data-bq-stop hidden>Cancel inspection</button>
      <small>Up to one second · Local render with your Bloodshot sound choice</small>
    </div>
    <p role="status" data-bq-status></p>
    <div data-bq-review hidden>
      <div class="bq-head"><h3 tabindex="-1" data-bq-title></h3>
        <a data-bq-save>Save frame strip ↓</a>
      </div>
      <small>Select a picture to enlarge it. The gold frame stays marked.</small>
      <div class="bq-tiles" data-bq-tiles></div>
      <div data-bq-view hidden>
        <canvas data-bq-large role="img"></canvas>
        <button type="button" data-bq-close class="quiet">Close enlarged picture</button>
      </div>
      <div data-bq-audio hidden>
        <canvas data-bq-wave width="960" height="100" aria-hidden="true"></canvas>
        <div class="bq-scale"><span data-bq-start></span><span data-bq-needle></span><span data-bq-end></span></div>
        <audio controls preload="auto" data-bq-play aria-label="Listen to the inspection range"></audio>
        <p data-bq-volume></p>
      </div>
      <p data-bq-report></p>
      <label data-bq-opt hidden><input data-bq-attach type="checkbox"> Include this timing observation in the question</label>
      ${detailPanel(false,true,true)}
      <details><summary>What did Studio measure?</summary>
        <p>Bloodshot decodes a short render of the saved timeline. The strip shows adjacent frames. The gold line marks the selected frame. A white tick marks a candidate sound onset when one is paired with a picture change. The waveform scales to the loudest sample in the excerpt. Each bar shows the louder peak across both channels.</p>
        <p>The check looks for a change in brightness and a sound beginning within 150 ms of the mark. It ignores very small changes in brightness. An unrelated movement or sound can produce either peak. Check the intended action by eye and ear.</p>
        <p>Captions stay separate. You can include the detected frame and time difference. The image and audio stay out of the question.</p>
      </details>
    </div>
  </section>`;
}
