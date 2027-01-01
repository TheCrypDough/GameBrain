export function photoPage(){
  return `<dialog class="lp-photo" data-game-photo aria-labelledby="lp-title">
    <header><h2 id="lp-title">Frame a photo</h2>
      <button type="button" data-photo-close autofocus>Back to level</button></header>
    <section class="lp-controls">
      <div class="lp-view">
        <canvas data-photo-picture tabindex="0" aria-describedby="lp-hint" aria-label="Photo crop. Move the picture with arrow keys."></canvas>
      </div>
      <div class="lp-options">
        <p class="lp-measure" data-photo-size></p>
        <label>Frame<select data-photo-shape>
          <option value="full">Full picture</option><option value="wide">Wide · 16:9</option>
          <option value="tall">Vertical · 9:16</option><option value="square">Square · 1:1</option>
          <option value="portrait">Portrait · 4:5</option></select></label>
        <label>Zoom <output data-photo-scale></output>
          <input type="range" data-photo-zoom min="100" max="300" value="100" step="5"></label>
        <p id="lp-hint">Zoom in, then drag the picture or use the arrow keys to move it. Your level stays as it was.</p>
        <div class="lp-actions"><button type="button" data-photo-center>Reset</button>
          <button type="button" data-photo-download>PNG ↓</button></div>
        <p class="lp-privacy">Pin a copy to your private Library to use it in another scene.</p>
        <button class="action" type="button" data-photo-save>Pin photo</button>
        <div class="lp-reply"><p role="status" data-photo-status></p>
          <div data-photo-links hidden>
            <a data-photo-film target="_blank" rel="noopener">Stage a shot here ↗</a>
            <a data-photo-title target="_blank" rel="noopener">Design a title ↗</a>
            <a data-photo-art target="_blank" rel="noopener">Try as project art ↗</a>
            <a data-photo-library target="_blank" rel="noopener">Open in Library ↗</a>
          </div></div>
      </div>
    </section>
  </dialog>`;
}
