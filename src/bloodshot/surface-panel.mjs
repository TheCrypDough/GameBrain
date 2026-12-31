const slide=(key,name,value,min=0,max=100)=>`<label>${name} <output data-su-${key}-text>${value}%</output>
  <input type="range" min="${min}" max="${max}" value="${value}" data-su-${key}></label>`;

export function surfacePanel(){
  return `<section class="su" aria-label="Artwork on a moving surface" data-surface hidden>
    <div class="su-top">
      <h2 tabindex="-1" data-su-title>Check the print</h2>
      <button type="button" class="quiet" data-su-again>Choose another area</button>
    </div>
    <div class="su-work">
      <div class="su-view">
        <video playsinline preload="auto" data-su-video hidden></video>
        <canvas data-su-picture role="img" aria-label="Tracked artwork preview"></canvas>
        <canvas width="720" height="14" data-su-strip aria-hidden="true"></canvas>
        <input type="range" min="0" value="0" step="1" data-su-time aria-label="Inspect a tracked frame">
        <div class="su-tools">
          <button type="button" class="action" data-su-play>Play</button>
          <button type="button" class="quiet" data-su-ref>Reference</button>
          <output data-su-clock></output>
        </div>
        <div class="su-tools">
          <label><input type="checkbox" data-su-grid> Show grid</label>
          <label><input type="checkbox" data-su-original> Original</label>
          <button type="button" class="quiet" data-su-gap hidden>First gap</button>
        </div>
        <p data-su-report></p>
        <p data-su-status role="status"></p>
      </div>
      <div class="su-print">
        <label>Artwork<select data-su-preset>
          <option value="star">North star</option><option value="swift">Swift</option>
          <option value="tide">Rising tide</option>
        </select></label>
        <label>Use your own PNG<input type="file" accept="image/png" data-su-file></label>
        <small>Up to 4 MiB and 2,048 pixels per side. Your image stays in this browser.</small>
        <div class="su-slides">
          ${slide('scale','Size',70,10)}
          ${slide('opacity','Opacity',96)}
          ${slide('across','Across',50)}
          ${slide('down','Down',50)}
          ${slide('shade','Surface light',65)}
        </div>
        <div class="su-tools">
          <button type="button" class="quiet" data-su-reset>Reset print</button>
          <button type="button" class="quiet" data-su-still>Save frame PNG</button>
        </div>
        <button type="button" class="action" data-su-movie disabled>Make printed MP4</button>
        <small>The movie includes your print and the excerpt’s sound. The grid and Original switch only affect the preview.</small>
        <details>
          <summary>Take the track to Bloodshot</summary>
          <p>Keep the movie and surface JSON together. Frame 0 starts this excerpt. The track uses the picture dimensions of this MP4. The grid describes a surface in the image. Folds and foreground objects may still need a mask.</p>
          <div class="su-tools"><a data-su-source>Source MP4 ↓</a>
            <button class="quiet" type="button" data-su-mesh>Surface JSON ↓</button></div>
        </details>
      </div>
    </div>
    <dialog data-su-film class="su-film" aria-label="Finished movie">
      <h2>Printed shot</h2>
      <video controls playsinline data-su-result hidden></video>
      <progress data-su-progress aria-label="Rendering the shot"></progress>
      <p data-su-progress-note role="status"></p>
      <div class="su-tools"><a data-su-download class="action" hidden>Download MP4</a>
        <button type="button" data-su-close class="quiet">Back to print</button></div>
    </dialog>
  </section>`;
}
