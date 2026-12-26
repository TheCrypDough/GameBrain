export function crewPanel(view,e){
  if(!view.offer)return '';
  const {offer,base,root,chapter,crewId}=view;
  const {scopeId,mode,requestId,receipt,seats,blocked,recent}=offer;
  const automatic=mode==='yolo';
  const submit=automatic?'Ask the crew now':!scopeId?'Allow planning and draft mission':'Draft crew mission';
  const disclosure=automatic?'Automatic planning is on. Asking starts this mission.':
    scopeId?'Review the exact assignments before approving the mission.':
    'This enables Plan for specialist conversations and the Main Studio Agent. You approve each mission.';
  return `<details class="ms-crew" data-crew data-endpoint="${base}/${chapter.id}/crew"
      data-scope="${scopeId}" data-mode="${mode}" data-receipt="${receipt}" data-request="${requestId}"
      data-reopen="${e(crewId||'')}" data-project="${root}"${crewId?' open':''}>
    <summary>Ask the scene crew</summary>
    <p>Six specialists can turn the selected passage into a film scene with two playable endings. You choose what to use.</p>
    <div data-crew-compose>
      <label>What should survive the adaptation? · Optional
        <textarea data-direction rows="2" maxlength="240" placeholder="Keep the cost of both actions visible."></textarea></label>
      <details class="ms-kept">
        <summary>Set the two outcomes yourself</summary>
        <p>Give the crew two facts to keep, or leave both blank for suggestions. These words become the world state after each choice. You can edit them before saving.</p>
        <label>After action A<input data-keep-a maxlength="100" placeholder="What is gained or lost?"></label>
        <label>After action B<input data-keep-b maxlength="100" placeholder="What changes instead?"></label>
      </details>
      <details class="ms-assignments"${seats.some(seat=>seat.route!=='Local default')?' open':''}>
        <summary>Who receives this passage?</summary>
        <ol>${seats.map(({name,job,route})=>`<li><strong>${e(name)}</strong>
          <small>${e(route)}</small><span>${e(job)}</span></li>`).join('')}</ol>
      </details>
      <p>Each assigned model gets the selected words, your direction, any outcomes above and the crew’s earlier suggestions. Studio saves this discussion in the project. Other chapter text stays out.</p>
      ${blocked?`<p>${e(blocked)}</p>`:`${scopeId?'':`<label data-crew-first>Planning permission for this project
        <select data-crew-mode><option value="mission">Approve each mission</option>
        <option value="yolo">Automatic planning</option></select></label>`}<p data-crew-terms>${disclosure}</p>
        <button type="button" class="action" data-ask-crew disabled>${submit}</button>`}
      <div class="ms-line"><a href="${root}/providers" target="_blank" rel="noopener">Providers &amp; models ↗</a>
        <a href="${root}/missions" target="_blank" rel="noopener">Missions ↗</a></div>
    </div>
    <p data-crew-message tabindex="-1" aria-live="polite"></p>
    <div data-crew-board hidden>
      <p class="ms-kicker" data-crew-count></p>
      <p data-crew-destinations></p>
      <p data-crew-kept></p>
      <button type="button" class="quiet" data-crew-preview hidden>Try the crew’s scene</button>
      <div data-crew-turns></div>
      <div data-crew-ruling hidden>
        <h3>Check the two paths</h3>
        <details><summary>Compare with the original words</summary><p class="ms-quote" data-crew-quote dir="auto"></p></details>
        <small>Before either choice</small><p data-crew-clue></p>
        <small>After Skip</small><p data-crew-reminder></p>
        <div class="ms-pair" data-crew-paths></div>
        <h3>Try this film ending</h3><p data-crew-why></p>
        <p class="ms-quote" data-crew-check></p><p data-crew-warnings></p>
        <label class="ms-radio" data-crew-ending hidden><input type="checkbox" data-crew-literal>
          Use my exact outcomes for the two final captions</label>
      </div>
      <div class="ms-line">
        <button type="button" class="action" data-crew-control hidden></button>
        <button type="button" class="action" data-crew-use hidden>Fill empty fields</button>
        <button type="button" class="quiet" data-crew-undo hidden>Undo fill</button>
        <button type="button" class="quiet" data-crew-restore hidden>Return to passage</button>
        <button type="button" class="quiet" data-crew-retry hidden>Check progress</button>
        <a data-crew-open target="_blank" rel="noopener">Full mission ↗</a>
      </div>
      <button type="button" class="quiet" data-crew-again hidden>Ask for another reading</button>
    </div>
    <div class="ms-line" data-crew-history>${recent.map(({id,start})=>`<button class="quiet" type="button" data-crew-id="${id}">Reading at character ${start+1}</button>`).join('')}</div>
  </details>
  <p data-crew-source hidden></p>`;
}
