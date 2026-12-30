export function writingRoom({root,drafts:{first,second,room}},e){
  const {writers,rules,recent}=room;
  const endpoint=root+'/manuscript/'+first.id+'/writers?with='+second.id;
  return `<details class="md-writers" id="writing-room" data-writing data-first="${first.id}" data-second="${second.id}" data-endpoint="${endpoint}">
    <summary>Writing room <span>Compare independent takes with your team</span></summary>
    <div class="ms-line mw-tools">
      <label>Discussions for these drafts<select data-wr-history>
        <option value="">Plan a new discussion</option>
        ${recent.map(({id,created,state,direction})=>`<option value="${id}">${e(created.slice(0,16).replace('T',' '))} UTC · ${e(state)} · ${e(direction||'Two drafts')}</option>`).join('')}
      </select></label>
      <a href="${root}/providers" target="_blank" rel="noopener">Providers &amp; models ↗</a>
      <a href="${root}/missions" target="_blank" rel="noopener">Missions ↗</a>
    </div>
    <section data-wr-setup>
      <h2>What can the writers read?</h2>
      <p>Highlight words in A or B above and choose <b>For team</b>. With no highlight, the visible passage is selected. Review the excerpts before sending anything.</p>
      <div class="md-pair">${['A','B'].map(side=>`<div class="mw-selection">
        <div class="ms-line"><strong>Draft ${side}</strong>
          <button class="quiet" type="button" data-wr-use="${side}">Choose ${side}</button>
          <button class="quiet" type="button" data-wr-clear="${side}" hidden>Remove</button>
        </div>
        <p class="mw-excerpt" dir="auto" data-wr-text="${side}">No excerpt chosen</p>
      </div>`).join('')}</div>
      <div class="md-target">
        <label>Your direction <small>Optional</small>
          <textarea rows="3" data-wr-aim maxlength="400" placeholder="Whose point of view? What must stay? What can change?"></textarea></label>
        <label>Story bible <small>Optional · whole project rules</small>
          <select data-wr-rule><option value="">No rule shared</option>
          ${rules.map(rule=>`<option value="${rule.id}" data-version="${rule.version}">v${rule.version} · ${e(rule.title)}</option>`).join('')}</select>
        </label>
      </div>
      <fieldset><legend>Invite two to four writers</legend>
        <div class="mw-authors">${writers.map(({id,name,job,route},i)=>`<label>
          <input type="checkbox" data-wr-writer data-name="${e(name)}" value="${id}" ${i<2?'checked':''}>
          <span><strong>${e(name)}</strong>${e(job)}<small>${e(route)}</small></span>
        </label>`).join('')}</div>
      </fieldset>
      <label class="mw-open">Opening line from<select data-wr-opening></select></label>
      <p>Each writer sees the same plan and excerpts. The critic compares the drafts. The lead picks lines from two writers and adds a transition. You have the final edit.</p>
      <button type="button" class="action" data-wr-preview>Preview the invitation</button>
    </section>
    <p role="status" data-wr-note></p>
    <section data-wr-session hidden>
      <div class="ms-line"><h2 data-wr-title tabindex="-1"></h2>
        <button type="button" class="quiet" data-wr-adjust>Edit invitation</button>
        <a data-wr-link href="${root}/missions" target="_blank" rel="noopener" hidden>Full mission ↗</a>
      </div>
      <details data-wr-package open>
        <summary>What the team receives</summary>
        <div data-wr-sources></div>
      </details>
      <p data-wr-explain></p>
      <div class="ms-line">
        <button type="button" class="action" data-wr-go></button>
        <button type="button" class="quiet" data-wr-refresh hidden>Refresh</button>
        <span data-wr-progress></span>
        <button type="button" class="quiet" data-wr-jump hidden>See the proposed edit ↓</button>
      </div>
      <div data-wr-replies></div>
      <p data-wr-added role="status"></p>
      <a href="#your-draft">Go to your draft ↓</a>
    </section>
  </details>`;
}
