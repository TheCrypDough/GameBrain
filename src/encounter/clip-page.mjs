import {clipFormats,clipSpeeds,overlays,holds,effects} from './clip.mjs';

export function highlightContent({project,id,run,take,name,no,version,data,config,figure,number,clip,printing,film,history},e){
  const base='/studio/projects/'+project.id,game=base+'/encounters/'+take,replay=game+'/runs/'+run,url=replay+'/clips';
  const options={base,url,replay,no,id,data,config,figure,clip,printing,film};
  const select=(key,label,opts)=>`<label>${label}
    <select data-hl-opt="${key}">${Object.entries(opts).map(([k,v])=>
      `<option value="${k}"${k===String(clip[key])?' selected':''}>${e(Array.isArray(v)?v[0]:v)}</option>`).join('')}</select>
  </label>`;
  const mark=(key,label)=>`<label>${label}
    <input type="number" data-hl-bound="${key}" min="0" max="${data.last}" step="1" value="${clip[key]}" inputmode="numeric">
  </label>`;
  return `<section class="ac hl" inert data-highlight="${e(JSON.stringify(options))}">
    <header class="ac-head">
      <div>
        <div class="ac-links">
          <a data-hl-source href="${replay}?tick=${clip.beat}">← Run ${no} · tick ${clip.beat}</a>
          <a href="${game}">${e(name)} · v${version}</a>
          <a href="${base}/content">Video studio</a>
        </div>
        <h1>${id?'Highlight '+number:'Make a highlight'}</h1>
      </div>
      <div class="ac-links">
        <button data-hl-frame>Frame PNG ↓</button>
        <button data-hl-wav>Effects WAV ↓</button>
        <button data-hl-save class="ac-main">${id?'Save as new':'Save clip'}</button>
      </div>
    </header>
    <div class="ac-status">
      <span data-hl-info role="status">Preparing the action…</span>
      <span data-hl-error role="alert"></span>
    </div>
    <div class="hl-grid">
      <div class="hl-view">
        <div class="hl-screen">
          <p hidden data-hl-no-preview>WebGL 2 is unavailable here. You can still set the range and render on a compatible host.</p>
          <canvas data-hl-view width="1280" height="720" aria-label="Framed clip preview"></canvas>
        </div>
        <div class="hl-scrub">
          <button data-hl-play class="ac-main">Play</button>
          <input type="range" data-hl-time aria-label="Clip frame" min="0" max="1" step="1">
          <button data-hl-prev aria-label="Previous frame">−1</button>
          <button data-hl-next aria-label="Next frame">+1</button>
        </div>
        <div class="ac-under">
          <span data-hl-position></span>
          <button data-hl-jump>Go to highlight</button>
        </div>
        <div class="ac-links">
          <button data-hl-mark="first">Start here</button>
          <button data-hl-mark="beat">Highlight here</button>
          <button data-hl-mark="last">End here</button>
        </div>
        <details class="hl-sounds">
          <summary data-hl-count>Effects</summary>
          <div class="ac-links" data-hl-cues></div>
        </details>
        <div data-hl-output hidden>
          <video data-hl-video playsinline controls preload="metadata" aria-label="Saved MP4"></video>
        </div>
      </div>
      <aside aria-label="Direct the clip">
        <section class="hl-export" data-hl-export hidden>
          <h2>Private movie</h2>
          <p data-hl-status class="ac-hint"></p>
          <progress hidden data-hl-meter aria-label="Rendering movie"></progress>
          <div class="ac-links">
            <button hidden class="ac-main" data-hl-render>Render MP4</button>
            <button hidden data-hl-pin>Restore pin</button>
            <a hidden data-hl-download download>Download MP4 ↓</a>
            <button hidden data-hl-cut>Start rough cut</button>
            <a hidden data-hl-edit>Open rough cut →</a>
          </div>
        </section>
        <fieldset data-hl-settings>
          <legend>Source ticks · 60 per second</legend>
          <div class="hl-range">
            ${mark('first','First') }${mark('beat','Highlight') }${mark('last','Last')}
          </div>
          <div class="ac-links">
            <button data-hl-round>This round</button>
            <button data-hl-whole>Entire run</button>
            <button data-hl-reset>Reset</button>
          </div>
          <div class="ac-fields">
            ${select('speed','Speed',clipSpeeds)}
            ${select('freeze','Hold highlight',holds)}
          </div>
          ${select('format','Camera',clipFormats)}
          ${select('overlay','On screen',overlays)}
          ${select('sound','Sound',effects)}
        </fieldset>
        <p class="ac-hint">The chosen tick always makes the cut. A hold freezes the picture and lets the sound decay. Choose Vertical split to follow both sides of the encounter on a phone.</p>
        <details><summary>Clips from this run</summary>
          <ol data-hl-list>${history.rows.map(row=>`<li><a href="${url}/${row.id}"${row.id===id?' aria-current="page"':''}>Clip ${row.number} · tick ${row.beat} · ${e(clipFormats[row.format][0])}${row.printed?' · MP4':''}</a></li>`).join('')}</ol>
          ${history.before?`<button data-hl-more="${history.before}">More clips</button>`:history.rows.length?'':'<p>Save a clip to return to it later.</p>'}
        </details>
      </aside>
    </div>
  </section><script type="module" src="/encounter/clip-client.mjs"></script>`;
}
