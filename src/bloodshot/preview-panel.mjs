export function previewPanel(frames,fps){
  return `<details class="bs-watch" data-watch data-total="${frames}" data-fps="${fps}">
    <summary>Watch a Bloodshot preview</summary>
    <p>Hear the selected mix at speed. Studio renders a short MP4 on this host using the saved edit. Captions stay separate.</p>
    <div class="bs-window">
      <label>First frame<input type="number" min="0" step="1" max="${frames-1}" value="0" data-watch-first></label>
      <label>Length<select data-watch-length>
        <option value="3">3 seconds</option><option value="5">5 seconds</option>
        <option selected value="10">10 seconds</option><option value="30">30 seconds</option>
      </select></label>
    </div>
    <button type="button" class="quiet" data-watch-center>Center on playhead</button>
    <p data-watch-window></p>
    <button type="button" class="action" data-watch-render>Render preview</button>
    <button type="button" class="quiet" data-watch-cancel hidden>Cancel render</button>
    <p role="status" data-watch-status></p>
    <div data-watch-player hidden>
      <video data-watch-video controls playsinline preload="auto" aria-label="Bloodshot review movie"></video>
      <a data-watch-download>Save preview MP4</a>
    </div>
  </details>`;
}
