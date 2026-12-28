import {reviewPage} from './party-review-page.mjs';
import {pickQuest,controls,guide,teamOptions} from './party-setup.mjs';

function lobby(view,e){
  const {base,saved,rows,before,next,crew}=view;
  const path=base+'/quest/'+saved.id;
  return `<div class="pq-lobby pq-setup" data-project="/studio/projects/${view.project.id}"><section><h2>Bring a party</h2>
    <p>${e(saved.data.offer)}</p>
    <form method="post" action="${path}" data-pq-form>
      <input type="hidden" name="key" value="${next}">
      <fieldset tabindex="-1" data-ac-canvas><legend>Seats at the table</legend>
        ${[2,3,4].map(size=>`<label><input type="radio" name="size" value="${size}"${size===2?' checked':''}>${size}</label>`).join('')}
      </fieldset>
      ${controls(view,e)}
      <button type="submit" class="pq-main">Start private party</button>
    </form>
    <p>Choose as many heroes as you want to play. Every seat must vote. You can switch seats to rehearse alone.</p>
    <p>Each window needs Studio access. Keep this link and your sign-in private. Solo downloads and releases do not include this room.</p>
  </section><aside>${teamOptions(view,e)}<section><h2>Resume a party</h2>
    ${rows.map(r=>`<a class="pq-round" href="${base}/play/${r.id}"><strong>${r.size} heroes · Move ${r.step}</strong>
      <span>${e(r.updated.slice(0,16).replace('T',' '))} UTC →</span></a>`).join('')||'<p>Your moves save here automatically with this version of the quest.</p>'}
    ${before?`<a href="${path}/${before}${crew?'?from='+crew.id:''}">Older parties →</a>`:''}
  </section></aside></div><script type="module" src="/quest/party-setup-client.mjs"></script>`;
}
function table({saved,live,room,project},e){
  const {rules}=room;
  return `<div class="pq-table" data-pq-state="${e(JSON.stringify({data:saved.data,rules,...live}))}">
    <section aria-label="Party map" class="pq-stage">
      <canvas data-pq-map width="1200" height="720" aria-label="Party positions. Each place and hero is also listed below."></canvas>
    </section>
    <section class="pq-commands">
      <div class="pq-controls"><div><strong data-pq-who></strong> <span data-pq-step></span></div>
        <div data-pq-enter class="pq-row"></div></div>
      <div class="pq-row" data-pq-connection><span role="status" data-pq-status></span>
        <button type="button" data-pq-retry hidden>Reconnect</button></div>
      <h2 data-pq-goal></h2>
      <p data-pq-bag></p>
      <div class="pq-line"><strong data-pq-speaker></strong><p data-pq-line></p></div>
      <div data-pq-choices></div>
      <p data-pq-vote></p>
    </section>
    <div data-pq-team class="pq-team"></div>
    <div class="pq-details">${guide(room,'/studio/projects/'+project.id,e)}
    <details class="pq-about"><summary>How to play together</summary>
      <p>In a second signed-in Studio window, open this same address. Choose a free seat. Select Switch seats to let someone else continue from the same spot or to play both roles yourself. A seat frees up after ${rules.hold} seconds without a connection.</p>
      <p>Choose your class. Gather at ${e(saved.data.mine)}, ${rules.share==='Meet'?'meet to pass supplies':'trade at any distance'}, craft a tool or recruit an ally. One person can recover ${e(saved.data.item)} for everyone. All players vote at ${e(saved.data.tower)}. ${rules.tie==='Finder'?'The finder':'Player one'} breaks a tie.</p>
      <p>Everyone collects their own reward from ${e(saved.data.keeper)}. Earn extra XP by crafting and recruiting. Cross ${e(saved.data.gate)} together. The room remembers up to 4,096 moves.</p>
    </details></div>
    <section class="pq-history"><div class="pq-row"><h2>Recent moves</h2>
      <a href="/studio/projects/${project.id}/parties/review/${room.id}" target="_blank" rel="noopener">Replay &amp; ask ↗</a></div><ol data-pq-feed></ol></section>
  </div><script type="module" src="/quest/party-client.mjs"></script>`;
}
export function partyContent(view,e){
  if(view.record)return reviewPage(view,e);
  if(view.menu)return pickQuest(view,e);
  const {project,base,saved,live}=view;
  return `<div class="pq">
    <nav class="pq-row"><a href="/studio/projects/${project.id}/levels/${saved.id}">← Level v${saved.version}</a>
    ${live?`<a href="${base}/quest/${saved.id}">Parties</a> <a href="" target="_blank" rel="noopener">New window ↗</a>`:'<span>Private playtest</span>'}</nav>
    <h1>${e(saved.data.title)}</h1>
    ${live?table(view,e):lobby(view,e)}
  </div>`;
}
