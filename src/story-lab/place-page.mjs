export function pictureEditor(labels,e){
  return `<dialog class="place-picture" aria-labelledby="place-title">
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
        <div class="place-confirm">
          <button type="button" data-apply class="action">Try on picture</button>
          <button type="button" data-remove>Buttons only</button>
        </div>
        <small>Only in this tab. The timer stays off until you turn it back on.</small>
      </div>
    </div>
  </dialog><script type="module" src="/story-lab/place-client.mjs"></script>`;
}
