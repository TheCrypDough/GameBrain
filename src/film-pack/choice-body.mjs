import {playerBody} from '../bloodshot/detail-player.mjs';

export const filmBody=`<div data-choice-opening>${playerBody}</div>
  <section data-choice-end hidden>
    <video playsinline controls preload="auto" data-choice-movie aria-label="Selected ending"></video>
    <div class="gbc-reveal"><small data-choice-label></small>
      <p data-choice-result aria-live="polite"></p>
      <button type="button" data-choice-skip>Skip ending</button>
      <button type="button" data-choice-continue hidden>Continue</button>
    </div>
  </section>
  <button type="button" class="gbc-leave" data-choice-leave>Exit movie</button>`;
