// Keep all manuscript and scene text in the file's inert data block.
export function readingPlayer(screen){
  return `<main class="sl reading">
    <article data-reader aria-labelledby="reading-title">
      <header>
        <span><svg viewBox="0 0 30 22" width="30" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M15 5C12 2 7 1 2 2v15c6-1 10 0 13 3 3-3 7-4 13-3V2c-5-1-10 0-13 3v15"/></svg>Story excerpt</span>
        <div>
          <button type="button" data-larger aria-pressed="false">Larger type</button>
          <button type="button" data-dark aria-pressed="false" aria-label="Night mode" title="Night mode">
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">
              <path d="M20.6 14.1C14 17 7 10 9.9 3.4A9 9 0 1 0 20.6 14.1Z"/>
            </svg>
          </button>
        </div>
      </header>
      <div class="page">
        <div class="paper">
          <h1 id="reading-title" dir="auto" tabindex="-1"></h1>
          <div data-words dir="auto"></div>
        </div>
        <aside aria-label="Experience this scene">
          <canvas data-still width="960" height="540" hidden aria-hidden="true"></canvas>
          <div class="reading-actions">
            <button type="button" data-resume hidden>Return to scene</button>
            <button type="button" data-open="film">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5v17l14-8.5Z"/></svg>
              <span>Watch film<small data-duration></small></span>
            </button>
            <button type="button" data-open="play">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h8c4 0 5 4 6 10 .5 4-2 5-5 2l-2-2H9l-2 2c-3 3-5.5 2-5-2C3 10 4 6 8 6Z"/><path d="M6 11h4m-2-2v4m7-1h.1m2-2h.1"/></svg>
              <span>Play story<small>Choose what happens</small></span>
            </button>
          </div>
        </aside>
      </div>
    </article>
    <div data-reading-screen hidden>
      <button type="button" data-read-again>← Read passage</button>
      ${screen}
    </div>
    <noscript>Open this file in a browser with JavaScript to read, watch and play.</noscript>
  </main>`;
}
