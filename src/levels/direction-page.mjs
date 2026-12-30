export function directionPanel({direction,replyDirection,saved,crew},base,e){
  return invitation(direction,saved,crew,base,e,'lv')+invitation(replyDirection,saved,null,base,e,'rp');
}
function invitation(direction,saved,crew,base,e,id){
  const replies=id==='rp';
  if(!direction)return '';
  const {lead,people,example,observation,lockLimit,briefLimit}=direction;
  const linked=crew?.levelTake===saved.id;
  const count=crew?.runs[0]?.people.length??0;
  return `<section class="lv-direction" data-${id}-direction="${lockLimit}">
    ${linked?`<div class="lv-row lv-invited">
      <strong>Team for v${saved.version}</strong>
      ${count?`<button class="ac-main" data-${id}-compare>Compare directions · ${count} ${count===1?'reply':'replies'}</button>`:
        `<span>Waiting for directions.</span> <a href="?from=${crew.id}">Check for replies</a>`}
      <a href="${base}/workspace/${crew.id}#team-work">Review assignments</a>
      <a href="${base}/levels/${saved.id}">Original v${saved.version}</a>
    </div>`:''}
    <details data-${id}-invite>
      <summary>${replies?'Direct the conversation · ':'Direct '}${people.length} specialists on v${saved.version} <span>with the ${e(lead)}</span></summary>
      <div class="lv-request" id="${replies?'conversation-crew':'direction-crew'}" tabindex="-1">
        <div>
          <label>${replies?'What should the player hear and see?':'What would you like the team to improve?'}
            <textarea rows="4" maxlength="${briefLimit}" data-${id}-brief dir="auto">${e(example)}</textarea>
          </label>
          <p class="lv-size" data-${id}-count></p>
          <section class="lv-finding">
            <strong>${replies?'Choices and items · add only if you want to share them':'From the saved level'}</strong>
            <p data-${id}-observation>${e(observation)}</p>
            <button data-${id}-include>Add to request</button>
          </section>
          <p>${replies?'Writers propose nine lines. The acting team reads the proposals and suggests expressions.':'Start with this suggestion or write your own.'} The team works on the saved version. Save any newer edits first to use them.</p>
        </div>
        <div>
          <strong>Who works together</strong>
          <p>Pick up to ${lockLimit} settings to share and keep fixed. Open a name to see their assignment and inputs.</p>
          ${people.map(({name,job,settings,from})=>`<details class="lv-person">
            <summary>${e(name)} <span data-${id}-held></span></summary>
            <p>${e(job)}</p>
            ${from.length?`<p>Uses work from ${e(from.join(' and '))}.</p>`:''}
            ${settings.map(({key,label,value})=>`<label>
              <input type="checkbox" data-${id}-keep="${e(key)}">
              <span>${e(label)} <b dir="auto">${e(value)}</b></span>
            </label>`).join('')}
          </details>`).join('')}
          <p data-${id}-fixed></p>
        </div>
      </div>
      <p>Only the request and checked values go into the standard assignments. The link back to your map stays private. You can inspect the handoffs before starting a mission.</p>
      <div class="lv-row">
        <button class="ac-main" data-${id}-prepare>Prepare assignments</button>
        <a data-${id}-review-request target="_blank" rel="noopener" hidden>Review in Workspace ↗</a>
        <span data-${id}-invite-message role="status"></span>
      </div>
    </details>
  </section>`;
}
