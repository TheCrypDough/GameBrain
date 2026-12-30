export function directionPanel({direction,saved,crew},base,e){
  if(!direction)return '';
  const {lead,people,example,observation,lockLimit,briefLimit}=direction;
  const linked=crew?.levelTake===saved.id;
  const count=crew?.runs[0]?.people.length??0;
  return `<section class="lv-direction" data-lv-direction="${lockLimit}">
    ${linked?`<div class="lv-row lv-invited">
      <strong>Team for v${saved.version}</strong>
      ${count?`<button class="ac-main" data-lv-compare>Compare directions · ${count} ${count===1?'reply':'replies'}</button>`:
        `<span>Waiting for directions.</span> <a href="?from=${crew.id}">Check for replies</a>`}
      <a href="${base}/workspace/${crew.id}#team-work">Review assignments</a>
      <a href="${base}/levels/${saved.id}">Original v${saved.version}</a>
    </div>`:''}
    <details data-lv-invite>
      <summary>Direct ${people.length} specialists on v${saved.version} <span>with the ${e(lead)}</span></summary>
      <div class="lv-request" id="direction-crew" tabindex="-1">
        <div>
          <label>What would you like the team to improve?
            <textarea rows="4" maxlength="${briefLimit}" data-lv-brief dir="auto">${e(example)}</textarea>
          </label>
          <p class="lv-size" data-lv-count></p>
          <section class="lv-finding">
            <strong>From the saved level</strong>
            <p data-lv-observation>${e(observation)}</p>
            <button data-lv-include>Add to request</button>
          </section>
          <p>Start with this suggestion or write your own. The team works on the saved version. Save any newer edits first to use them.</p>
        </div>
        <div>
          <strong>Who works together</strong>
          <p>Pick up to ${lockLimit} settings to share and keep fixed. Open a name to see their assignment and inputs.</p>
          ${people.map(({name,job,settings,from})=>`<details class="lv-person">
            <summary>${e(name)} <span data-lv-held></span></summary>
            <p>${e(job)}</p>
            ${from.length?`<p>Uses work from ${e(from.join(' and '))}.</p>`:''}
            ${settings.map(({key,label,value})=>`<label>
              <input type="checkbox" data-lv-keep="${e(key)}">
              <span>${e(label)} <b dir="auto">${e(value)}</b></span>
            </label>`).join('')}
          </details>`).join('')}
          <p data-lv-fixed></p>
        </div>
      </div>
      <p>Only the request and checked values go into the standard assignments. The link back to your map stays private. You can inspect the handoffs before starting a mission.</p>
      <div class="lv-row">
        <button class="ac-main" data-lv-prepare>Prepare assignments</button>
        <a data-lv-review-request target="_blank" rel="noopener" hidden>Review in Workspace ↗</a>
        <span data-lv-invite-message role="status"></span>
      </div>
    </details>
  </section>`;
}
