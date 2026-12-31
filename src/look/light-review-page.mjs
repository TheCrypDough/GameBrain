export function lightReview(){
  return `<dialog class="lk-scope" data-proof aria-labelledby="proof-title">
    <div class="proof-top">
      <h2 id="proof-title">Check the light</h2>
      <button type="button" data-proof-close>Back to color</button>
    </div>
    <p data-proof-task hidden></p>
    <div class="proof-reference" data-proof-reference hidden>
      <label>Team reading <select data-proof-area></select></label>
      <button type="button" data-proof-locate>Show area</button>
      <p data-proof-prior></p>
    </div>
    <div class="proof-layout">
      <div>
        <div class="proof-actions" role="group" aria-label="Ways to compare">
          <button type="button" data-proof-mode="color">Color</button>
          <button type="button" data-proof-mode="mono">Grayscale</button>
          <button type="button" data-proof-mode="clip">Clipping</button>
          <button type="button" data-proof-mode="change">Change</button>
          <button type="button" data-proof-phone aria-pressed="false">Phone size</button>
        </div>
        <div class="proof-stage" data-proof-stage>
          <canvas role="img" data-proof-picture></canvas>
          <div class="proof-grid" data-proof-grid role="group" aria-label="Pick an area to measure"></div>
        </div>
        <div class="proof-wipe">
          <button type="button" data-proof-before>Original</button>
          <input type="range" aria-label="Show more of the adjustment" min="0" max="100" step="1" data-proof-wipe>
          <button type="button" data-proof-after>Adjusted</button>
        </div>
        <p data-proof-key></p>
        <div class="proof-trial">
          <div class="proof-faders">
            <label>Exposure <output data-proof-lamp></output>
              <input type="range" data-proof-light min="-50" max="50" value="0" step="1">
            </label>
            <label>Warmth <output data-proof-heat></output>
              <input type="range" data-proof-warmth min="-60" max="60" value="0" step="1">
            </label>
          </div>
          <div class="proof-actions">
            <button type="button" data-proof-fix>Reduce clipping</button>
            <button type="button" data-proof-reset>Reset</button>
            <button type="button" data-proof-keep class="lk-use">Keep in draft</button>
          </div>
          <p data-proof-status role="status"></p>
        </div>
      </div>
      <div class="proof-readings">
        <div class="proof-actions">
          <button type="button" data-proof-full>Whole frame</button>
          <button type="button" data-proof-peak>Find change</button>
        </div>
        <p data-proof-position></p>
        <p data-proof-reading role="status"></p>
        <div data-proof-info>
          <canvas data-proof-chart role="img" width="576" height="168"></canvas>
          <div class="proof-scale"><span>Dark</span><span>Bright</span></div>
          <div class="proof-legend"><span>Original</span><span>Adjusted</span></div>
          <p data-proof-impact></p>
          <p data-proof-total></p>
          <details>
            <summary>Read the graph</summary>
            <p>Tall bars mean more pixels of that brightness. Left is black and right is white. Brightness uses display luma from 0 to 255. The graph compares both versions of the entire selected area, regardless of the split.</p>
            <p>A new limit means at least one red, green or blue channel just reached 0 or 255. A pixel can hit both. Check detail before deciding. Values are rounded. Nearly transparent pixels are excluded.</p>
          </details>
          <details data-proof-share>
            <summary>Ask the art team</summary>
            <p data-proof-line></p>
            <button class="lk-use" type="button" data-proof-add>Add readings to brief</button>
            <p>Only this line is added. Review it before sending. The picture stays on this device.</p>
          </details>
        </div>
      </div>
    </div>
  </dialog>`;
}
