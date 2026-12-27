export function pictureEditor(labels,e,{points,review}={}){
  return `<dialog class="place-picture" aria-labelledby="place-title"${points?` data-points="${e(JSON.stringify(points))}"`:''}>
    <header><h2 id="place-title" autofocus tabindex="-1">Place choices</h2>
      <button type="button" data-cancel>Cancel</button></header>
    <div class="place-pair">
      <div class="place-surface">
        <canvas aria-label="Held frame"></canvas>
        <span aria-hidden="true" data-letter="A">A</span>
        <span aria-hidden="true" data-letter="B">B</span>
      </div>
      <div>
        <p>Select an action. Tap its spot on the frame or move it with the arrow keys.</p>
        <div role="group" aria-label="Action to place">
          ${labels.map((label,i)=>`<button type="button" data-move="${i}" aria-pressed="${i===0}">
            <b>${i?'B':'A'}</b> <bdi>${e(label)}</bdi></button>`).join('')}
        </div>
        <p role="status"></p>
        <p data-separation></p>
        ${review?`<div class="place-confirm">
          <a data-apply data-review="${e(review)}" class="action" target="_blank" rel="noopener">Review layout ↗</a>
          ${points?`<a data-remove href="${e(review)}" target="_blank" rel="noopener">Buttons only ↗</a>`:''}
        </div>
        <small>Opens a new review. Save a playable cut there to keep this layout.</small>`:`<div class="place-confirm">
          <button type="button" data-apply class="action">Try on picture</button>
          <button type="button" data-remove>Buttons only</button>
        </div>
        <small>Choose Review this take to carry the layout forward. Trying it here pauses the timer.</small>`}
      </div>
    </div>
  </dialog><script type="module" src="/story-lab/place-client.mjs"></script>`;
}
