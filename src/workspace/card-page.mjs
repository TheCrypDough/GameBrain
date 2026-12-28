import {promoColors,promoSizes,promoCards} from '../promo.mjs';
import {trailerCopy} from './trailer-cards.mjs';

export function cardDeck(e,fields,links){
  const settings={colors:promoColors,sizes:promoSizes,timing:promoCards,copy:trailerCopy(fields)};
  const labels=[['hook','Opening A'],['other','Opening B'],['action','Closing card']];
  return `<section class="ws-cards" id="compare" aria-label="Compare trailer cards"
      data-card-deck="${e(JSON.stringify(settings))}"${links?' data-card-links="'+e(JSON.stringify(links))+'"':''}>
    <div class="ws-line ws-between">
      <h2>At a glance</h2><small data-card-size></small>
    </div>
    <div class="ws-frames">${labels.map(([key,label])=>`<figure data-card="${key}">
      <figcaption>${label} <small>· ${(key==='action'?promoCards.close:promoCards.open)/1000} s</small></figcaption>
      <canvas role="img" aria-label="${label}"></canvas>
      <button type="button" hidden data-card-try aria-label="Enlarge and time ${label}">Enlarge &amp; time</button>
      <button type="button" hidden data-card-save="trailer-${key}.png" aria-label="Download ${label} as a PNG">Save PNG ↓</button>
      <small data-card-help></small>
    </figure>`).join('')}</div>
    <dialog aria-label="Timed reading" data-card-time>
      <div class="ws-line ws-between">
        <strong data-timed-label></strong><button type="button" data-close-card autofocus>Close</button>
      </div>
      <div class="ws-card-screen"><canvas role="img"></canvas></div>
      <p dir="auto" data-large-copy hidden></p>
      <div class="ws-line">
        <button type="button" data-replay-card>Replay</button>
        <button type="button" data-hold-card>Read at my pace</button>
        <span role="status"></span>
      </div>
    </dialog>
    <p class="ws-caption">PNG cards use a plain background. In a video, the footage appears behind the text and the editor adds your creator credit.</p>
  </section>`;
}
