import {comparisonTools} from '../register/takes-page.mjs';

function compareFootage(){
  return `<link rel="stylesheet" href="/register/takes.css">
  <div class="fp-anchor" data-fp-anchor hidden>
    <span data-fp-held></span>
    <button type="button" class="quiet" data-fp-release>Release A</button>
  </div>
  <dialog class="tk fp-pair" data-fp-pair aria-labelledby="fp-pair-title" data-guide-clear>
    <div class="fp-pair-bar">
      <h2 id="fp-pair-title">Compare footage</h2>
      <button type="button" class="quiet" data-fp-dismiss autofocus>Close</button>
    </div>
    <section class="tk-monitors" aria-label="Compare clips">
      ${comparisonTools()}
      <div class="tk-grid" data-sides="2">
        ${['A','B'].map((letter,i)=>`<section class="tk-screen" data-side="${i}">
          <div class="fp-which"><b>${letter}</b> <span data-clip-name></span></div>
          <div class="tk-picture"><video playsinline muted preload="metadata" aria-label="Clip ${letter}"></video></div>
          <div class="tk-line">
            <button type="button" class="quiet" aria-pressed="false" data-listen>Listen to ${letter}</button>
            <button type="button" class="quiet" data-file-side>File ${letter}</button>
          </div>
        </section>`).join('')}
        <div data-focus-area hidden role="group" aria-label="Zoomed view. Use the arrow keys to move."></div>
      </div>
      <div class="tk-transport">
        <button type="button" class="action" data-play>Play both</button>
        <input type="range" min="0" value="0" step="1" aria-label="Time into the overlap in milliseconds" data-scrub>
        <output data-clock>0.000 s</output>
        <button type="button" class="quiet" data-rewind>Restart</button>
      </div>
      <div class="tk-line fp-pair-mark">
        <button type="button" class="quiet" data-shift="-100">−0.1 s</button>
        <button type="button" class="quiet" data-shift="100">+0.1 s</button>
        <button type="button" class="quiet" data-fp-match hidden>Match review frames</button>
      </div>
      <p class="tk-muted" role="status" data-monitor-status></p>
    </section>
  </dialog>`;
}

export function footagePage(path,files,access,e){
  const base=path+'/content';
  const header=`<header>
    <div><a class="back" href="${base}">← Content Studio</a><h1>Project footage</h1></div>
    <nav aria-label="Footage">${access.assembly?`<a href="${base}/assembly?drafts" target="_blank" rel="noopener">Saved drafts ↗</a>`:''}<a href="${base}/register">Asset register</a>
      <a href="${base}/takes">Take log</a><a href="/studio/library">Library</a></nav>
  </header>`;
  if(!files.length)return `<article class="cs-home">${header}
    <section class="cs-path"><h2>Bring in a first shot</h2>
      <p>Pin a video from your Library, or make a video in Studio and pin it here. Every version keeps its own history.</p>
      ${access.bins.length?'<p>Your bins are saved. Pin the original versions again to see them in their bins.</p>':''}
      <a class="action" href="/studio/library">Browse Library →</a></section></article>`;
  return `<article class="cs-home fp" data-fp-files="${e(JSON.stringify(files))}" data-bins="${e(JSON.stringify(access.bins))}" data-next="${access.next}"
      data-limits="${e(JSON.stringify(access.limits))}" data-base="${base}"
      ${access.assembly?'data-edit':''} ${access.direct?'data-direct':''} ${access.library?'data-media':''}>
    ${header}
    <dialog class="fp-folder" data-fp-folder aria-labelledby="fp-bin-title" data-guide-clear>
      <form data-fp-form>
        <h2 id="fp-bin-title" data-fp-bin-title></h2>
        <p data-fp-summary></p>
        <label>Destination<select data-fp-to></select></label>
        <label>Bin name<input data-fp-name maxlength="64" autocomplete="off" placeholder="Scene 12 · night"></label>
        <p data-fp-impact></p>
        <p data-fp-failure role="alert"></p>
        <footer>
          <button type="submit" class="action" data-fp-save-bin></button>
          <button type="button" class="quiet" data-fp-remove-bin hidden></button>
          <button type="button" class="quiet" data-fp-refresh hidden>Refresh bins</button>
          <button type="button" class="quiet" data-fp-cancel>Cancel</button>
        </footer>
      </form>
    </dialog>
    ${access.assembly?`<form class="fp-choices" data-fp-choices hidden method="post" action="${base}/assembly?selection" target="_blank" rel="noopener">
      <input type="hidden" name="shots">
      <div>
        <details>
          <summary data-fp-total></summary>
          <ol data-fp-order></ol>
        </details>
        <button type="submit" class="action">Edit selection ↗</button>
      </div>
      <small>This selection lives in this tab. Choose Edit selection to trim, reorder and save a draft.</small>
    </form>`:''}
    ${access.library&&files.length>1?compareFootage():''}
    <div class="fp-view">
      <section class="fp-list" aria-label="Pinned videos">
        <label>Find a clip<input type="search" maxlength="180" data-fp-search
          placeholder="Title, cut, take or asset code" autocomplete="off"></label>
        <div class="fp-filters">
          <label>Show<select data-fp-filter>
            <option value="all">All videos</option><option value="new">Outside cuts</option>
            <option value="cut">In a cut</option><option value="many">Used twice or more</option>
            <option value="mark">Marked frames</option><option value="review">Frame notes</option>
            <option value="take">Logged takes</option><option value="keep">Keepers</option>
            <option value="fix">Needs a fix</option><option value="asset">Registered assets</option>
          </select></label>
          <label>Source<select data-fp-tool><option value="">All sources</option></select></label>
        </div>
        <div class="fp-bins">
          <label>Bin<select data-fp-bin aria-label="Filter by bin"></select></label>
          <button type="button" class="quiet" data-fp-file-results>Save to bin</button>
        </div>
        <div class="fp-bin-note" data-fp-bin-note hidden>
          <span data-fp-absent></span>
          <button type="button" class="quiet" data-fp-rename>Rename bin</button>
        </div>
        <p data-fp-bin-tip role="status"></p>
        <div class="fp-count"><output data-fp-count aria-live="polite"></output>
          ${access.library?'<button type="button" data-fp-frames aria-pressed="false" title="Load one still per clip on each page, one video at a time">Frames</button>':''}
          <button type="button" data-fp-reset hidden>Clear filters</button></div>
        <p data-fp-frame-count role="status"></p>
        <div data-fp-list></div>
        <nav aria-label="Video results" data-fp-pages hidden>
          <button type="button" class="quiet" data-fp-prev>← Previous</button>
          <button type="button" class="quiet" data-fp-next>Next →</button>
        </nav>
      </section>
      <section data-fp-panel aria-labelledby="fp-title" hidden>
        <button data-fp-back type="button">← All results</button>
        <p class="fp-meta" data-fp-meta></p>
        <h2 tabindex="-1" id="fp-title" data-fp-title></h2>
        <p data-fp-label></p>
        <div class="fp-clip-bin">
          <button type="button" class="quiet" data-fp-file-one>File clip</button>
          ${access.library&&files.length>1?'<button type="button" class="quiet" data-fp-compare>Hold as A</button>':''}
          <span data-fp-member></span>
        </div>
        <p data-fp-file-note role="status"></p>
        <div class="fp-screen" data-fp-screen></div>
        <button type="button" data-fp-recall hidden></button>
        <p role="status" data-fp-status></p>
        <nav class="fp-links" data-fp-work aria-label="Work on this clip"></nav>
        <p data-fp-notice role="status"></p>
        <button type="button" class="quiet" data-fp-see hidden>Show selection</button>
        <div data-fp-uses data-guide-clear></div>
      </section>
      <p data-fp-empty hidden>No matching video. Try fewer words or clear the filters.</p>
    </div>
    <script type="module" src="/assembly/footage.js"></script>
  </article>`;
}
