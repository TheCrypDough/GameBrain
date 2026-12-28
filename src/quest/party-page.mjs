function lobby({base,saved,rows,before,next},e){
  const path=base+'/quest/'+saved.id;
  return `<div class="pq-lobby"><section><h2>Bring a party</h2>
    <p>${e(saved.data.offer)}</p>
    <form method="post" action="${path}">
      <input type="hidden" name="key" value="${next}">
      <fieldset><legend>Seats at the table</legend>
        ${[2,3,4].map(size=>`<label><input type="radio" name="size" value="${size}"${size===2?' checked':''}>${size}</label>`).join('')}
      </fieldset>
      <button type="submit" class="pq-main">Start private party</button>
    </form>
    <p>Choose as many heroes as you want to play. Every seat must vote. You can switch seats to rehearse alone.</p>
    <p>Each window needs Studio access. Keep this link and your sign-in private. Solo downloads and releases do not include this room.</p>
  </section><section><h2>Resume a party</h2>
    ${rows.map(r=>`<a class="pq-round" href="${base}/play/${r.id}"><strong>${r.size} heroes · Move ${r.step}</strong>
      <span>${e(r.updated.slice(0,16).replace('T',' '))} UTC →</span></a>`).join('')||'<p>Your moves save here automatically with this version of the quest.</p>'}
    ${before?`<a href="${path}/${before}">Older parties →</a>`:''}
  </section></div>`;
}
function table({saved,live},e){
  return `<div class="pq-table" data-pq-state="${e(JSON.stringify({data:saved.data,...live}))}">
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
    <details class="pq-about"><summary>How to play together</summary>
      <p>In a second signed-in Studio window, open this same address. Choose a free seat. Select Switch seats to let someone else continue from the same spot or to play both roles yourself. A seat frees up after 18 seconds without a connection.</p>
      <p>Choose your class. Gather at ${e(saved.data.mine)}, meet to pass supplies, craft a tool or recruit an ally. One person can recover ${e(saved.data.item)} for everyone. All players vote at ${e(saved.data.tower)}. The finder breaks a tie.</p>
      <p>Everyone collects their own reward from ${e(saved.data.keeper)}. Earn extra XP by crafting and recruiting. Cross ${e(saved.data.gate)} together. The room remembers up to 4,096 moves.</p>
    </details>
    <section class="pq-history"><h2>Recent moves</h2><ol data-pq-feed></ol></section>
  </div><script type="module" src="/quest/party-client.mjs"></script>`;
}
export function partyContent(view,e){
  const {project,base,saved,live}=view;
  return `<div class="pq">
    <nav class="pq-row"><a href="/studio/projects/${project.id}/levels/${saved.id}">← Level v${saved.version}</a>
    ${live?`<a href="${base}/quest/${saved.id}">Parties</a> <a href="" target="_blank" rel="noopener">New window ↗</a>`:'<span>Private playtest</span>'}</nav>
    <h1>${e(saved.data.title)}</h1>
    ${live?table(view,e):lobby(view,e)}
  </div>`;
}
