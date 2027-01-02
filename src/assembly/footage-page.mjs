export function footagePage(path,files,access,e){
  const base=path+'/content';
  const header=`<header>
    <div><a class="back" href="${base}">← Content Studio</a><h1>Project footage</h1></div>
    <nav aria-label="Footage"><a href="${base}/register">Asset register</a>
      <a href="${base}/takes">Take log</a><a href="/studio/library">Library</a></nav>
  </header>`;
  if(!files.length)return `<article class="cs-home">${header}
    <section class="cs-path"><h2>Bring in a first shot</h2>
      <p>Pin a video from your Library, or make a video in Studio and pin it here. Every version keeps its own history.</p>
      <a class="action" href="/studio/library">Browse Library →</a></section></article>`;
  return `<article class="cs-home fp" data-fp-files="${e(JSON.stringify(files))}" data-limits="${e(JSON.stringify(access.limits))}" data-base="${base}"
      ${access.assembly?'data-edit':''} ${access.direct?'data-direct':''} ${access.library?'data-media':''}>
    ${header}
    ${access.assembly?`<form class="fp-choices" data-fp-choices hidden method="post" action="${base}/assembly?selection" target="_blank" rel="noopener">
      <input type="hidden" name="shots">
      <div>
        <details>
          <summary data-fp-total></summary>
          <ol data-fp-order></ol>
        </details>
        <button type="submit" class="action">Edit selection ↗</button>
      </div>
      <small>Only in this tab. Open a draft to reorder and trim. Your cuts stay intact.</small>
    </form>`:''}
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
        <div class="fp-count"><output data-fp-count aria-live="polite"></output>
          <button type="button" data-fp-reset hidden>Clear filters</button></div>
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
