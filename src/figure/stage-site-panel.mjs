import {vantagePoints} from './stage-site.mjs';

export function sitePanel(base,locations,e,assigned){
  if(!locations.length)return `<p class="fs-site-empty"><a href="${base}/landscape" target="_blank" rel="noopener">Make a landscape ↗</a> to film in the same world you play.</p>`;
  return `<div class="fs-site">
    <label>Landscape version
      <select data-fs-location>
        <option value="">Select a saved version</option>
        ${locations.map(({id,title,version})=>`<option value="${id}">${e(title)} · v${version}</option>`).join('')}
      </select>
    </label>
    <div data-fs-outdoor hidden>
      <label>Place actors at
        <select data-fs-point>${Object.entries(vantagePoints).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}</select>
      </label>
      <label>Face the set <span data-fs-bearing-label></span>
        <input type="range" min="0" max="359" step="1" data-fs-bearing>
      </label>
      <button type="button" data-fs-open-view disabled>Find an open view</button>
      <p data-fs-site-report aria-live="polite"></p>
      <p>The stage clears a small performance area. Your saved terrain stays unchanged. Lighting and camera cuts belong to this film.</p>
      ${assigned?'<button type="button" data-fs-ask-site>Scout with the location crew</button>':'<small>Save a scene here to ask the location crew for a view.</small>'}
      <a data-fs-visit target="_blank" rel="noopener">Open this version in Landscape ↗</a>
    </div>
    <small>Recent versions · <a target="_blank" rel="noopener" href="${base}/landscape">Browse all in Landscape ↗</a></small>
  </div>`;
}
