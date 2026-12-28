import {teams} from './replay.mjs';

export function replayContent({project,summary,data,game,player,reviews,tick},e){
  const base='/studio/projects/'+project.id,back=base+'/encounters/'+game.id,url=back+'/runs/'+summary.id;
  const config={config:game.data,data,player,tick,url,base};
  return `<section class="ac ec er" inert data-replay="${e(JSON.stringify(config))}">
    <header class="ac-head">
      <div>
        <div class="ac-links">
          <a href="${back}">← ${e(game.data.title)} · v${game.version}</a>
          ${game.actor?`<a href="${base}/actors/${game.actor}">Player performance</a>`:''}
          ${game.workflow?`<a href="${base}/workspace/${game.workflow}">Design team</a>`:''}
        </div>
        <h1>Playtest · Run ${summary.number}</h1>
      </div>
      <div class="ac-links">
        <a data-er-link href="${url}?tick=${tick}">Link to tick ${tick}</a>
        <a data-er-highlight href="${url}/clips?tick=${tick}">Make a highlight →</a>
        <a data-er-image hidden download="playtest-frame.png">Frame PNG ↓</a>
      </div>
    </header>
    <div class="ac-status">
      <span>Private · ${e(summary.result)} · ${data.actions.length} inputs</span>
      <span data-er-error role="alert"></span>
    </div>
    <div class="ec-body">
      <div class="ec-playtest">
        <div class="ec-scene">
          <canvas data-er-scene width="960" height="600" aria-label="Replayed encounter at the selected tick"></canvas>
        </div>
        <div class="er-clock">
          <output data-er-tick></output>
          <input type="range" aria-label="Game tick" min="0" step="1" max="${data.last}" value="${tick}" data-er-time>
          <output data-er-seconds></output>
        </div>
        <div class="ec-buttons">
          <button class="ac-main" data-er-play>Play</button>
          <button data-er-back aria-label="Back one tick">−1</button>
          <button data-er-step aria-label="Forward one tick">+1</button>
          <select aria-label="Playback speed" data-er-rate>
            <option value=".25">¼ speed</option><option value=".5">½ speed</option><option value="1" selected>1× speed</option>
          </select>
        </div>
        <div class="er-now">
          <strong data-er-moment></strong><span data-er-lane></span>
          <span class="er-coach" data-er-coach></span>
          <span data-er-note></span><span data-er-action></span>
        </div>
        <details id="guard-trial" class="er-trial" data-er-trial>
          <summary>Test a different guard time</summary>
          <p data-er-proof></p>
          <label>Try a guard at tick <output data-er-press></output>
            <input type="range" min="0" max="1" value="0" data-er-guard>
          </label>
          <div class="er-tune">
            <button data-er-earlier aria-label="Try one tick earlier">−1</button>
            <strong data-er-outcome aria-live="polite"></strong>
            <button data-er-later aria-label="Try one tick later">+1</button>
            <button data-er-first>First valid tick</button>
          </div>
          <p class="ac-hint">A trial replaces this round’s guards with one press. All other moves keep their timing. If the recording ends before contact resolves, the trial waits without adding moves. Your run stays unchanged.</p>
        </details>
        <span data-er-fallback hidden class="ac-hint">A stand-in is showing. Use a WebGL 2 browser for the saved actor.</span>
      </div>
      <aside class="ec-inspector" aria-label="Review this run">
        <section>
          <div class="ec-heading"><h2>Key moments</h2><span>60 ticks / s</span></div>
          <div data-er-cues class="er-cues" aria-label="Jump to an event"></div>
        </section>
        <section class="er-request">
          <h2>Bring in the team</h2>
          <label>Who should weigh in?
            <select data-er-team>${Object.entries(teams).map(([key,[title]])=>
              `<option value="${key}">${e(title)}</option>`).join('')}</select>
          </label>
          <p data-er-brief class="ac-hint"></p>
          <button class="ac-main" data-er-prepare>Prepare workflow →</button>
          <p class="ac-hint">Saves this brief for review. The team gets the text when you start its mission. No video or private names are included.</p>
          ${reviews.length?`<details open><summary>Recent briefs for this run</summary>
            <ol>${reviews.map(r=>`<li><a href="${base}/workspace/${r.workflow}">Tick ${r.tick} · ${e(teams[r.team][0])}</a></li>`).join('')}</ol></details>`:''}
        </section>
      </aside>
    </div>
  </section><script type="module" src="/encounter/replay-client.mjs"></script>`;
}
