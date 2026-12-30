import {media} from './continuity.mjs';

function plannedSelection({focus,options},e){
  return `<p>Start with this beat. Add another moment only if the team needs it. Chapter text stays in your editor unless you include a passage from Continuity.</p>
    <div class="mw-selection"><strong>Selected beat</strong><p class="mw-excerpt" data-beat-focus dir="auto">${e(focus)}</p></div>
    ${options.map(x=>`<label class="ob-near">
      <input type="checkbox" data-beat-part value="${x.part}">
      <span>${x.label} · Beat ${x.number}<small dir="auto">${e(x.text)}</small></span>
    </label>`).join('')}`;
}

export function writingRoom({root,planned,drafts:{first,second,room}},e){
  const {writers,rules,references=[],recent}=room;
  const other=planned?.other??second?.id??'single';
  const medium=planned?.outline.medium??'book';
  const endpoint=root+'/manuscript/'+first.id+'/writers?with='+other;
  return `<details class="md-writers" id="writing-room" data-writing ${planned?'data-beat':''} data-first="${first.id}" data-second="${other}" data-endpoint="${endpoint}">
    <summary>Writing room <span>Compare independent takes with your team</span></summary>
    <div class="ms-line mw-tools">
      <label>Discussions for ${second?'these drafts':planned?'this beat':'this source'}<select data-wr-history>
        <option value="">Plan a new discussion</option>
        ${recent.map(({id,created,state,direction})=>`<option value="${id}">${e(created.slice(0,16).replace('T',' '))} UTC · ${e(state)} · ${e(direction||(second?'Two drafts':planned?'Saved beat':'Selected passage'))}</option>`).join('')}
      </select></label>
      <a href="${root}/providers" target="_blank" rel="noopener">Providers &amp; models ↗</a>
      <a href="${root}/missions" target="_blank" rel="noopener">Missions ↗</a>
    </div>
    <section data-wr-setup>
      <h2>What can the writers read?</h2>
      ${planned?plannedSelection(planned,e):`<p>Highlight words ${second?'in A or B':'in the original'} above and choose <b>For team</b>. With no highlight, the visible passage is selected. Review the excerpts before sending anything.</p>
      <div class="${second?'md-pair':'md-only'}">${(second?['A','B']:['A']).map(side=>`<div class="mw-selection">
        <div class="ms-line"><strong data-wr-line>${second?'Draft '+side:'Original passage'}</strong>
          <button class="quiet" type="button" data-wr-use="${side}">Choose ${second?side:'passage'}</button>
          <button class="quiet" type="button" data-wr-clear="${side}" hidden>Remove</button>
        </div>
        <p class="mw-excerpt" dir="auto" data-wr-text="${side}">No excerpt chosen</p>
      </div>`).join('')}</div>
      `}<div class="md-target">
        <label>Your direction <small>Optional</small>
          <textarea rows="3" data-wr-aim maxlength="400" placeholder="Whose point of view? What must stay? What can change?"></textarea></label>
        <label>Story bible <small>Optional · whole project rules</small>
          <select data-wr-rule><option value="">No rule shared</option>
          ${rules.map(rule=>`<option value="${rule.id}" data-version="${rule.version}">v${rule.version} · ${e(rule.title)}</option>`).join('')}</select>
        </label>
      </div>
      <details class="mw-sources" data-wr-desk>
        <summary>Continuity · ${references.length} available</summary>
        <p>Choose up to four ${medium==='all'?'Shared':media[medium]+' or Shared'} references for this invitation. Only include a source passage if the team should read the quoted words.
          <a href="${root}/manuscript/continuity" target="_blank" rel="noopener">Manage references ↗</a>
        </p>
        ${references.length?`<div class="mw-authors">${references.map(x=>`<div>
          <label><input type="checkbox" data-wr-ref value="${x.pick}">
            <span><strong>${e(x.name)}</strong><small>${x.kind} · v${x.version}</small></span>
          </label>
          ${x.quoted?`<label><input type="checkbox" data-wr-quote="${x.pick}" disabled> Include passage for ${e(x.name)}</label>`:''}
        </div>`).join('')}</div>`:
          '<p>Save a reference and select Use as guidance. Return here and reopen this comparison to see it.</p>'}
      </details>
      <fieldset><legend>Invite two to four writers</legend>
        <div class="mw-authors">${writers.map(({id,name,job,route},i)=>`<label>
          <input type="checkbox" data-wr-writer data-name="${e(name)}" value="${id}" ${i<2?'checked':''}>
          <span><strong>${e(name)}</strong>${e(job)}<small>${e(route)}</small></span>
        </label>`).join('')}</div>
      </fieldset>
      <label class="mw-open">Opening line from<select data-wr-opening></select></label>
      <p>Each writer sees the same plan and ${planned?'selected beats':'excerpts'}. The critic compares the drafts. The lead picks lines from two writers and adds a transition. You have the final edit.</p>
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
      <p data-wr-explain role="status"></p>
      <div data-wr-recovery hidden></div>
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
