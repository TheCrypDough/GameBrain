import {media} from './continuity.mjs';

function plannedSelection({focus,options},e){
  return `<p>Start with this beat. Add another moment only if the team needs it. Chapter text stays in your editor unless you include a passage from Continuity.</p>
    <div class="mw-selection"><strong>Selected beat</strong><p class="mw-excerpt" data-beat-focus dir="auto">${e(focus)}</p></div>
    ${options.map(x=>`<label class="ob-near">
      <input type="checkbox" data-beat-part value="${x.part}">
      <span>${x.label} · Beat ${x.number}<small dir="auto">${e(x.text)}</small></span>
    </label>`).join('')}`;
}

function orderSelection(plan,e){
  const max=Math.min(8,plan.steps.length);
  return `<p>Choose a section of saved outline v${plan.version}. The team sees the titles and any setup links inside that section. Include descriptions only if they need more context. Private reasoning, linked chapters and edits in progress stay here.</p>
    <label>What should the team review?
      <select data-wr-span><option value="range">Neighboring beats</option>
        <option value="arc">A story arc across the outline</option></select>
    </label>
    <div class="ol-arc" data-wr-arc hidden>
      <div data-wr-reveal hidden class="ol-reveal">
        <label>Follow a saved fact
          <select data-wr-fact><option value="">Keep facts private</option></select>
        </label>
        <p data-wr-meaning></p>
        <label class="ol-include" data-wr-cue-label hidden><input type="checkbox" data-wr-cue> Include my fallback cue</label>
        <small>Choosing a fact selects its decision and reveal beats. Review the exact words before sending. Continuity guidance stays here unless you add it separately.</small>
      </div>
      <label>Which beat can move?<select data-wr-focus>
        ${plan.steps.map((step,i)=>`<option value="${i}">${i+1} · ${e(step.title)}</option>`).join('')}
      </select></label>
      <div class="ms-line"><button type="button" class="quiet" data-wr-connect>Follow setup links</button>
        <button type="button" class="quiet" data-wr-clear-arc>Keep only the focus</button></div>
      <p data-wr-suggestion></p>
      <div class="ol-journey"><div><label>Find a beat<input type="search" data-wr-search autocomplete="off" placeholder="Title or number"></label>
      <div class="ol-anchors" role="group" aria-label="Beats to share" data-wr-anchors></div></div>
      <div><strong>Selected for the readers</strong><p data-wr-path></p>
      <div class="ol-effects" data-wr-effects></div></div></div>
      <small>Choose two to eight beats. Readers see their numbers and the moves that keep existing setups in order. Intervening text stays here.</small>
    </div>
    <div data-wr-adjacent>
    <div class="md-target ol-pick">
      <label>Begin with<select data-wr-start>
        ${plan.steps.slice(0,-1).map((step,i)=>`<option value="${i}">${i+1} · ${e(step.title)}</option>`).join('')}
      </select></label>
      <label>How many beats?<select data-wr-count>
        ${Array.from({length:max-1},(_,i)=>`<option value="${i+2}"${i+2===Math.min(max,4)?' selected':''}>${i+2}</option>`).join('')}
      </select></label>
    </div>
    <label>Which beat can move?
      <select data-wr-move><option value="">Let each reader choose</option>
        ${plan.steps.map((step,i)=>`<option value="${i}">${i+1} · ${e(step.title)}</option>`).join('')}
      </select></label>
    </div>
    <label class="ol-include"><input type="checkbox" data-wr-details> Include beat descriptions</label>
    <p role="status" data-wr-range></p>`;
}

function recommended(medium,id){
  return ['storyline-specialist','narrative-continuity-specialist','character-development-specialist',
    {book:'prose-writer',film:'screenwriter',game:'game-writer'}[medium]].includes(id);
}

export function writingRoom({root,planned,order,drafts:{first,second,room}},e){
  const {writers,rules,references=[],recent}=room;
  const other=order?'order':planned?.other??second?.id??'single';
  const medium=order?.medium??planned?.outline.medium??'book';
  const endpoint=root+'/manuscript/'+first.id+'/writers?with='+other;
  return `<details class="md-writers" id="writing-room" data-writing ${planned?'data-beat':''} data-first="${first.id}" data-second="${other}" data-endpoint="${endpoint}">
    <summary>${order?'Ask the writing team about the order':'Writing room'} <span>${order?'Pacing, motivation and payoffs':'Compare independent takes with your team'}</span></summary>
    <div class="ms-line mw-tools">
      <label>Discussions for ${order?'this outline':second?'these drafts':planned?'this beat':'this source'}<select data-wr-history>
        <option value="">Plan a new discussion</option>
        ${recent.map(({id,created,state,direction})=>`<option value="${id}">${e(created.slice(0,16).replace('T',' '))} UTC · ${e(state)} · ${e(direction||(order?'Saved sequence':second?'Two drafts':planned?'Saved beat':'Selected passage'))}</option>`).join('')}
      </select></label>
      <a href="${root}/providers" target="_blank" rel="noopener">Providers &amp; models ↗</a>
      <a href="${root}/missions" target="_blank" rel="noopener">Missions ↗</a>
    </div>
    <section data-wr-setup>
      <h2>What can the writers read?</h2>
      ${order?orderSelection(order,e):planned?plannedSelection(planned,e):`<p>Highlight words ${second?'in A or B':'in the original'} above and choose <b>For team</b>. With no highlight, the visible passage is selected. Review the excerpts before sending anything.</p>
      <div class="${second?'md-pair':'md-only'}">${(second?['A','B']:['A']).map(side=>`<div class="mw-selection">
        <div class="ms-line"><strong data-wr-line>${second?'Draft '+side:'Original passage'}</strong>
          <button class="quiet" type="button" data-wr-use="${side}">Choose ${second?side:'passage'}</button>
          <button class="quiet" type="button" data-wr-clear="${side}" hidden>Remove</button>
        </div>
        <p class="mw-excerpt" dir="auto" data-wr-text="${side}">No excerpt chosen</p>
      </div>`).join('')}</div>
      `}<div class="md-target">
        <label>Your direction <small>Optional</small>
          <textarea rows="3" data-wr-aim maxlength="400" placeholder="${order?'When should the reader understand the cost of the choice?':'Whose point of view? What must stay? What can change?'}"></textarea></label>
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
      <fieldset><legend>Invite two to four ${order?'readers':'writers'}</legend>
        <div class="mw-authors">${writers.map(({id,name,job,route},i)=>`<label>
          <input type="checkbox" data-wr-writer data-name="${e(name)}" value="${id}" ${(order?recommended(medium,id):i<2)?'checked':''}>
          <span><strong>${e(name)}</strong>${e(job)}<small>${e(route)}</small></span>
        </label>`).join('')}</div>
      </fieldset>
      ${order?`<p>Each reader can keep the sequence or move one beat. The Narrative &amp; Worlds Lead weighs the independent readings. You can try a proposal in the outline and undo it before saving.</p>`:`<label class="mw-open">Opening line from<select data-wr-opening></select></label>
      <p>Each writer sees the same plan and ${planned?'selected beats':'excerpts'}. The critic compares the drafts. The lead picks lines from two writers and adds a transition. You have the final edit.</p>`}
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
        <button type="button" class="quiet" data-wr-jump hidden>${order?'See the recommendation':'See the proposed edit'} ↓</button>
      </div>
      <div data-wr-replies></div>
      <p data-wr-added role="status"></p>
      <a href="#your-draft">Go to your ${order?'outline':'draft'} ↓</a>
    </section>
  </details>`;
}
