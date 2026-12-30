function references(offer,film,root,e){
  const options=offer.guides??[];
  if(!options.length)return '';
  return `<details class="ms-guides" data-sc-guides data-medium="${film?'film':'game'}">
    <summary>Continuity · <span data-sc-count>None selected</span></summary>
    <p>Choose up to four ${film?'Film':'Game'} or Shared references for this ${film?'linear film':'playable scene, including its opening'}.
    <a href="${root}/manuscript/continuity" target="_blank" rel="noopener">Manage references ↗</a></p>
    <div class="sc-choices">${options.map(x=>`<div>
      <label><input type="checkbox" autocomplete="off" data-sc-ref value="${x.pick}">
        <span>${e(x.name)}<small>${x.kind} · v${x.version} · ${x.medium==='all'?'Shared':film?'Film':'Game'}</small></span>
      </label>
      ${x.quoted?`<label><input type="checkbox" autocomplete="off" disabled data-sc-quote="${x.pick}">Include passage for ${e(x.name)}</label>`:''}
    </div>`).join('')}</div>
    <button type="button" class="quiet" data-sc-preview disabled>Preview guidance</button>
    <p role="status" data-sc-status>Choose any source passages separately. Private notes stay out.</p>
    <div data-sc-words></div>
  </details>`;
}

export function crewPanel(view,e){
  if(!view.offer)return '';
  const {offer,base,root,chapter,crewId,film,moment,short,choice}=view;
  const desk=moment||short;
  const {scopeId,mode,requestId,receipt,seats,blocked,recent}=offer;
  const automatic=mode==='yolo';
  const custom=seats.some(seat=>seat.assigned);
  const submit=automatic?'Ask the crew now':!scopeId?'Allow planning and draft mission':'Draft crew mission';
  const disclosure=automatic?'Automatic planning is on. Asking starts this mission.':
    scopeId?'Review the exact assignments before approving the mission.':
    'This enables Plan for specialist conversations and the Main Studio Agent. You approve each mission.';
  const path=short?'short/crew':moment?'moment/crew':chapter.id+'/'+(film?'film-crew':'crew');
  return `<details class="ms-crew" data-crew${short?' id="film-crew"':chapter?' id="adapt-team"':''} data-endpoint="${base}/${path}"
      data-scope="${scopeId}" data-mode="${mode}" data-receipt="${receipt}" data-request="${requestId}"
      data-reopen="${e(crewId||'')}" data-project="${root}"${crewId?' open':''}>
    <summary>${film?'Ask the film crew':'Ask the scene crew'}</summary>
    <p>${moment?'Give six specialists one decision. Watch their proposal or play either ending before you put a line in your draft.':
      film?'Six specialists can propose three shots, sound directions and the timing of each cut.':'Six specialists can turn the selected passage into a film scene with two playable endings.'} You choose what to use.</p>
    <div data-crew-compose>
      ${view.script?`<label>Scene ${view.script.position+1} · ${film?'Film':'Playable scene'} brief
        <textarea readonly rows="6" ${film?'data-crew-script':'data-crew-brief'}>${e(view.script.brief)}</textarea></label>
        <p>Only this heading and excerpt come from the screenplay. Check the direction and any extra guidance below before sending.</p>`:
        choice?`<label>From path ${choice.side}
        <textarea readonly rows="6" data-crew-script>${e(choice.brief)}</textarea></label>
        <p>Only this path supplies the brief. The other ending and your private notes stay out. Check your direction and the final picture below.</p>`:
        short?`<label>Film brief
        <textarea data-crew-script rows="4" maxlength="1100" autocomplete="off"
          placeholder="What happens, and how should the audience feel?"></textarea></label>
        <button type="button" class="quiet" data-crew-copy-opening>${view.ending?'Prepare this ending for the crew':'Copy pictures 1 and 2'}</button>
        <p data-crew-copy-note role="status"></p>
        <p>${view.ending?`Pictures 1 and 2 become the brief. The direction includes your approved outcome, “${e(view.ending.change)}” and picture 3 stays fixed. Review the copy before sending.`:'The crew receives the text above only when you ask.'} Changes to the pictures won’t update the copy.</p>`:''}
      ${moment&&!view.script?`<label>Rehearsal brief
        <textarea data-crew-brief rows="4" maxlength="1100" autocomplete="off"
          placeholder="Who must decide? Name two actions and what each one costs."></textarea></label>
        <p>${view.prior?'Include only what the crew needs to know. They can suggest the next dilemma, or you can give them both actions below.':
          (view.sources?.length?'Write here or copy from Read alongside your scene. ':'')+'Name the person facing the choice. The brief stays separate from the book.'}</p>`:''}
      ${moment&&!view.prior?`<label class="ms-radio"><input type="checkbox" data-crew-develop autocomplete="off"${view.script?' checked':''}>
        <span>Develop a new choice <small>The crew can propose actions and consequences. Any pairs you give them below stay fixed.</small></span></label>`:''}
      <label>${short?'Direction for the crew':view.prior?'Where should the next choice take us?':'What should survive the adaptation?'} · Optional
        <textarea data-direction rows="2" maxlength="240" placeholder="${view.prior?'What could they lose by trying to put things right?':film?'Stay with the face until the bell stops.':'Keep the cost of both actions visible.'}">${choice?e(choice.direction):''}</textarea></label>
      ${choice?`<label>Last picture · From the take
        <textarea readonly rows="3" data-final-image>${e(choice.last)}</textarea></label>
        <p>The crew keeps this line for shot 3. You can change it on your storyboard.</p>`:
        film?`<label>Keep my last picture · Optional
        <textarea data-final-image rows="2" maxlength="380" placeholder="The ferry berth stays empty."></textarea></label>
        <p>Shot 3 will use your words. Leave blank for the storyboard artist.</p>`:`<details class="ms-kept">
        <summary>${moment?'Set actions and outcomes':'Set the two outcomes yourself'}</summary>
        ${moment?`<p>Write both actions, both outcomes or all four. Leave a pair blank for suggestions. You decide what goes into your scene.</p>
        <label>Action A<input data-command-a maxlength="60" autocomplete="off" placeholder="Wind the clock"></label>`:
        '<p>Give the crew two facts to keep, or leave both blank for suggestions. These words become the world state after each choice. You can edit them before saving.</p>'}
        <label>After action A<input data-keep-a maxlength="100" placeholder="What is gained or lost?"></label>
        ${moment?'<label>Action B<input data-command-b maxlength="60" autocomplete="off" placeholder="Walk away"></label>':''}
        <label>After action B<input data-keep-b maxlength="100" placeholder="What changes instead?"></label>
      </details>`}
      ${references(offer,film,root,e)}
      <p data-sc-summary hidden>Open Continuity and preview the selected guidance to continue.</p>
      ${custom?'':`<p data-crew-model>${e(seats[0].route)}</p>`}
      <details class="ms-assignments"${custom?' open':''}>
        <summary>${desk?'Who receives this brief?':'Who receives this passage?'}</summary>
        <ol>${seats.map(({name,job,route})=>`<li><strong>${e(name)}</strong>
          <small>${e(route)}</small><span>${e(job)}</span></li>`).join('')}</ol>
      </details>
      <p>Each assigned model gets ${desk?'this brief':'the selected words'}, your direction, ${film?'frame shape, any last picture above':moment?'any actions and outcomes above':'any outcomes above'} any references you preview and select, and the crew’s earlier suggestions. Studio saves this discussion in the project. ${desk?'The rest of your notes stay out.':'Other chapter text stays out.'}</p>
      ${blocked?`<p>${e(blocked)}</p>`:`${scopeId?'':`<label data-crew-first>Planning permission for this project
        <select data-crew-mode><option value="mission">Approve each mission</option>
        <option value="yolo">Automatic planning</option></select></label>`}<p data-crew-terms>${disclosure}</p>
        <button type="button" class="action" data-ask-crew disabled>${submit}</button>`}
      <div class="ms-line"><a href="${root}/providers" target="_blank" rel="noopener">Providers &amp; models ↗</a>
        <a href="${root}/missions" target="_blank" rel="noopener">Missions ↗</a></div>
    </div>
    <p data-crew-message tabindex="-1" aria-live="polite"></p>
    ${moment?'<div data-crew-copies hidden></div>':''}
    <div data-crew-board hidden>
      <p class="ms-kicker" data-crew-count></p>
      <p data-crew-destinations></p>
      <section data-sc-sent hidden></section>
      ${short?'<small>Brief for this discussion</small><p class="ms-quote" dir="auto" data-crew-quote></p>':''}
      ${moment?`<small>Brief for this discussion</small><p class="ms-quote" dir="auto" data-crew-quote></p>
      <small data-crew-approach hidden>Develop a new choice · Your supplied actions and outcomes take priority</small>
      <div data-crew-check-mode hidden>
        <div role="group" aria-label="Compare the writing" data-crew-versions>
          <button type="button" class="quiet" data-version="outcomes" aria-pressed="true">Outcome check</button>
          <button type="button" class="quiet" data-version="scene" aria-pressed="false">Full scene</button>
          <button type="button" class="quiet" data-version="mine" aria-pressed="false">My version</button>
        </div>
        <p data-crew-mode-note></p>
        <div data-crew-rewrite hidden>
          <label>Opening<textarea rows="2" data-rewrite="opening" maxlength="130" autocomplete="off"></textarea></label>
          <div class="fm-pair">${['left','right'].map((key,i)=>`<div>
            <label>Action ${'AB'[i]}<input data-rewrite="${key}" maxlength="60" autocomplete="off"></label>
            <label>After ${'AB'[i]}<textarea rows="2" data-rewrite="${key}Value" maxlength="100" autocomplete="off"></textarea></label>
          </div>`).join('')}</div>
          <div class="ms-line">
            <button type="button" class="quiet" data-crew-file>Save draft copy</button>
            <button type="button" class="quiet" data-crew-reset>Reset</button>
          </div>
          <p role="status" data-crew-edit-note></p>
        </div>
        <label class="ms-radio" data-crew-buttons hidden><input type="checkbox" data-crew-alternatives>
          Try the designer’s buttons instead of mine</label>
        <label class="ms-radio" data-crew-ending hidden><input type="checkbox" data-crew-literal>
          Use exact outcomes for both final captions</label>
      </div>`:''}
      <p data-crew-kept></p>
      <button type="button" class="quiet" data-crew-preview hidden>${film?'Try the crew’s timing':'Try the crew’s scene'}</button>
      ${moment?'<button type="button" class="quiet" data-crew-skip hidden>Try after Skip</button>':''}
      ${moment&&!view.prior?`<div data-crew-mix hidden>
        <button type="button" class="quiet" data-crew-play>Play with my opening</button>
        <p data-crew-mix-note></p>
      </div>`:''}
      <div data-crew-turns></div>
      <div data-crew-ruling hidden>
        <h3 data-crew-heading>${film?'Review all three shots':'Check the two paths'}</h3>
        ${moment?'<small>Film Director · Opening</small><p data-crew-opening></p>':short?'':'<details><summary>Compare with the original words</summary><p class="ms-quote" data-crew-quote dir="auto"></p></details>'}
        <div data-crew-writing>
          <small>${film?'Working title':'Before either choice'}</small><p data-crew-clue></p>
          ${film?'':'<small>Spoken line</small><p data-crew-line dir="auto"></p>'}
          <small>${film?'Direction':'After Skip'}</small><p data-crew-reminder></p>
        </div>
        ${choice?`<label>Picture for shot 2
          <select data-crew-return data-original="${e(choice.fields.picture2)}" autocomplete="off">
            <option value="crew">Storyboard Artist</option>
            <option value="original">Approved action and reaction</option>
          </select></label>
          <p>Compare the two readings below. Your choice applies to preview and empty fields. Check whether the proposed sound still fits.</p>`:''}
        ${film?`<div data-crew-sound hidden>
          <label>Sound directions<select data-crew-listen autocomplete="off">
            <option value="original">Sound Effects Designer</option>
            <option value="alternate">Continuity Editor · One sound</option>
          </select></label>
          <p data-crew-difference></p>
          <small>Compare written cues at the same cuts. Only empty sound fields can be filled.</small>
        </div>`:''}
        <div class="${film?'ms-film-cues':'ms-pair'}" data-crew-paths></div>
        <h3>${film?'Why this cut?':'Try this film ending'}</h3><p data-crew-why></p>
        <p class="ms-quote" data-crew-check></p><p data-crew-warnings></p>
        ${moment?'<p>Your existing lines, stage and film ending stay in place when filling.</p><button type="button" class="quiet" data-crew-switch>Compare versions ↑</button>':`<label class="ms-radio" data-crew-ending hidden><input type="checkbox" data-crew-literal>
          ${film?'Include shot names and timing where I left the defaults untouched':'Use my exact outcomes for the two final captions'}</label>`}
      </div>
      <div class="ms-line">
        <button type="button" class="action" data-crew-control hidden></button>
        <button type="button" class="action" data-crew-use hidden>${film?'Try these directions':'Fill empty fields'}</button>
        <button type="button" class="quiet" data-crew-undo hidden>Undo fill</button>
        <button type="button" class="quiet" data-crew-restore hidden>${short?'Restore frame shape':film?'Restore passage and shape':'Return to passage'}</button>
        <button type="button" class="quiet" data-crew-retry hidden>Check progress</button>
        <a data-crew-open target="_blank" rel="noopener">Full mission ↗</a>
      </div>
      <button type="button" class="quiet" data-crew-again hidden>Ask for another reading</button>
    </div>
    <div class="ms-line" data-crew-history>${recent.map(({id,start,label})=>`<button class="quiet" type="button" data-crew-id="${id}">${desk?'Brief · '+e(label):'Reading at character '+(start+1)}</button>`).join('')}</div>
  </details>
  <p data-crew-source hidden></p>`;
}
