import {playerBody} from '../bloodshot/detail-player.mjs';

export const choiceStyle=`.gbc-screen{color-scheme:dark;background:#0b1313;color:#f4f5ea;padding:0;box-sizing:border-box;max-height:98svh;max-width:min(60rem,98vw);width:100%;border:1px solid #455b56;overscroll-behavior:contain;overflow:auto}
.gbc-screen::backdrop{background:#030707e8}
.gbc-screen [hidden]{display:none!important}
.gbc-screen [data-choice-end] video{width:100%;display:block;max-height:62svh;object-fit:contain;background:#080b0b}
.gbc-screen .gbc-reveal{padding:1rem clamp(.7rem,3vw,1.4rem);overflow-wrap:anywhere}
.gbc-screen .gbc-reveal p{font:500 clamp(1.1rem,3vw,1.5rem)/1.5 system-ui,sans-serif;margin:.35rem 0 1rem}
.gbc-screen .gbc-reveal small{color:#95e9cc;letter-spacing:.04em;font:600 .94rem/1.4 system-ui,sans-serif}
.gbc-screen .gbc-reveal button,.gbc-screen .gbc-leave{font:600 1rem/1.4 system-ui,sans-serif;min-height:44px;background:#96eacc;border:none;border-radius:.35rem;padding:.6rem 1rem;cursor:pointer;color:#0d1c18}
.gbc-screen .gbc-leave{background:none;color:#b5cfcb;display:block;margin:.25rem .5rem .55rem auto}
.gbc-screen button:focus-visible{outline:2px solid white;outline-offset:2px}
`;

export const filmPanel=opening=>`<div data-choice-opening>${opening}</div>
  <section data-choice-end hidden>
    <video playsinline controls preload="auto" data-choice-movie aria-label="Selected ending"></video>
    <div class="gbc-reveal"><small data-choice-label></small>
      <p data-choice-result aria-live="polite"></p>
      <button type="button" data-choice-skip>Skip ending</button>
      <button type="button" data-choice-continue hidden>Continue</button>
    </div>
  </section>
  <button type="button" class="gbc-leave" data-choice-leave>Exit movie</button>`;

export const filmBody=filmPanel(playerBody);
