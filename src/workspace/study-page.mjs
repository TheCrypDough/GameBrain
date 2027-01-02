import {editReading} from './edit-reading.mjs';
import {studioCheck} from './study-check.mjs';
import {editorRequest} from './study-edit-page.mjs';

export function previewSwitch(steps=false){
  return `<div class="rl-compare-controls" data-quick hidden>
    <div class="rl-v-row rl-v-quick" role="group" aria-label="Switch at this position">
      <button type="button" aria-pressed="false" data-see="A">View A</button>
      <button type="button" aria-pressed="false" data-see="B">View B</button>
    </div>
    <div class="rl-v-row" role="group" aria-label="Compare at this position">
      <button type="button" aria-pressed="false" data-screen="both">${steps?'See both steps':'View both'}</button>
      ${steps?'':'<button type="button" aria-pressed="false" data-screen="wipe">Wipe A / B</button>'}
    </div>
    ${steps?'':`<label data-screen="reveal" hidden>A<input type="range" min="0" max="100" value="50" aria-label="Reveal A from the left">B</label>`}
    <button type="button" data-screen="first" hidden>First picture change</button>
    <small data-screen="message" role="status"></small>
  </div>`;
}

function combinedReview(data,e,assignment){
  if(!data?.authors)return '';
  const comparing=data.kind==='compare';
  const {start:optionA,menu:optionB}=data.proposal;
  const options={optionA,optionB,brief:data.brief};
  return `<section data-combined-edit>
    ${['A','B'].map(side=>`<div><p><strong>${side} · ${comparing?e(data.authors.find(a=>a.side===side).pick):side==='A'?'Original':'Combined changes'}</strong></p>
      ${studioCheck(data.proof,side,options,'',e)}</div>`).join('')}
    ${data.authors.map(row=>editReading(row.reading,e,assignment)).join('')}
    <details>
      <summary>Read the individual proposals</summary>
      ${data.authors.map(row=>`<p><strong>${row.side?row.side+' · ':''}${e(row.author)} · ${e(row.pick)}</strong></p>
        <p dir="auto">${e(row.basis)}</p>
        <p dir="auto"><strong>Trade-off</strong> ${e(row.cost)}</p>
        <p dir="auto"><strong>Try this</strong> ${e(row.test)}</p>`).join('')}
      <p>Each person considered the original separately. The Studio checked these two versions.</p>
    </details>
  </section>`;
}

function savedChoice(data,e){
  const {people,kind,side}=data.history;
  const empty={brief:'',optionA:'',optionB:''};
  return `<div data-choice-history>
    <div class="rl-saved-from"><strong>You kept ${side}</strong>
      <a href="#rl-preview">See both versions ↓</a></div>
    ${people.map(person=>`<p><strong>${e(person.name)}</strong>
      ${kind==='pair'?'recommended your version '+side:'proposed '+e(person.change)}.</p>`).join('')}
    <p>These are the settings you compared at the time. Saving again creates an independent assignment.</p>
    <p data-rc-state role="status"></p>
    <details><summary>Compare the results</summary>
    ${['A','B'].map(code=>studioCheck(data.proof,code,empty,'',e)).join('')}</details>
  </div>`;
}

export function comparisonHistory(info,base,e){
  if(!base||!info.comparisons?.length&&!info.reopen&&!info.baseline&&!info.proposals?.length)return '';
  const desk=id=>base+'/workspace/lineups?desk='+id;
  const data=info.reopen,answer=data?.answer;
  return `<aside class="rl-saved">
    ${info.baseline?`<div class="rl-saved-from">
      <span>${data?.kind==='mix'?'A · Original / B · Combined':data?.kind==='compare'?'Compare two independent proposals':data?'A · Original / B · Proposal':'Original controls for '+e(info.baseline.name)}</span>
      <a href="${base}/workspace/${info.baseline.id}">Assignment →</a>
    </div>`:''}
    ${data?.history?savedChoice(data,e):data?`<div class="rl-saved-from">
      <a href="#rl-preview">See the preview ↓</a>
      ${data.proposal?'':`<a href="${desk(data.id)}">Crew desk →</a>`}</div>
      ${answer?`<p><strong>${e(answer.author)} suggested ${e(answer.change??answer.pick)}</strong></p>
      ${studioCheck(data.proof,answer.pick,{...(data.options??{optionA:data.proposal.start,optionB:data.proposal.menu}),brief:data.brief},answer.basis,e)}
      ${editReading(answer.reading,e,base+'/workspace/'+data.id)}
      <details><summary>Why this choice and how to test it</summary>
        <p dir="auto"><strong>Proposed reason</strong> ${e(answer.basis)}</p>
        ${answer.cost?`<p dir="auto"><strong>Trade-off</strong> ${e(answer.cost)}</p>`:''}
        <p dir="auto"><strong>Try this</strong> ${e(answer.test)}</p>
      </details>`:''}
      ${combinedReview(data,e,base+'/workspace/'+data.id)}
      <p data-rc-state role="status"></p>
      <details>
        <summary>Settings shared as text</summary>
        <p dir="auto">${e(data.brief)}</p>
        ${data.proposal?`<p>${e(data.proposal.start)}</p><p>${e(data.proposal.menu)}</p>`:`<p dir="auto"><b>A</b> ${e(data.options.optionA)}</p>
        <p dir="auto"><b>B</b> ${e(data.options.optionB)}</p>`}
      </details>`:''}
    ${info.proposals?.length?`<details><summary>Recent edit requests</summary>
      ${info.proposals.map(item=>`<p><a href="${base}/workspace/${item.workflow}">${item.version} · ${e(item.title)}</a></p>`).join('')}
    </details>`:''}
    ${info.comparisons?.length?`<details><summary>Recent crew comparisons</summary>
      ${info.comparisons.map(item=>`<p dir="auto"><a href="?pair=${item.crew}">${e(item.brief)}</a> · <a href="${desk(item.crew)}">Crew desk</a></p>`).join('')}
    </details>`:''}
  </aside>`;
}

function crewPanel(){
  return `<div class="rl-ask" data-study-crew hidden>
    <button type="button" data-ask="open">Ask a crew about A and B</button>
    <p class="rl-note" data-ask="privacy">Preview both sets of controls on your Studio host. Photos stay on this device.</p>
    <div data-ask="setup" hidden>
      <h3>What should they compare?</h3>
      <div data-ask="facts"></div>
      <div class="rl-excerpts">
        <p dir="auto"><b>A</b> <span data-ask="A"></span></p>
        <p dir="auto"><b>B</b> <span data-ask="B"></span></p>
      </div>
      <label><strong>Your question</strong><textarea data-ask="brief" rows="4" dir="auto"></textarea></label>
      <h3>Choose reviewers</h3>
      <div data-ask="cast"></div>
      <label>Invite another specialist<select data-ask="extra"></select></label>
      <p class="rl-note">Both versions, including any text or attempts, are saved privately in this project. Reviewers get only your question and the two lines above. They can advise on the settings without seeing the picture.</p>
      <button type="button" class="rl-save" data-ask="save" disabled>Save both and prepare the crew</button>
      <small>No agents run until you start a Studio call.</small>
      <button type="button" data-ask="close">Back to editing</button>
    </div>
    <p data-ask="status" role="status"></p>
    <div data-ask="saved" hidden>
      <a data-ask="call">Review in Studio call →</a>
      <a data-ask="desk">Crew desk</a>
    </div>
  </div>`;
}

export function variationPanel(project){
  return `<div class="rl-versions" data-variants>
    <button type="button" data-vr="start">Compare two versions</button>
    ${project?editorRequest():''}
    <div data-vr="panel" hidden>
      <div class="rl-v-row" role="group" aria-label="Version to edit">
        <button type="button" data-vr="A" aria-pressed="false">Edit A</button>
        <button type="button" data-vr="B" aria-pressed="false">Edit B</button>
      </div>
      <p data-vr="status" role="status"></p>
      <p class="rl-note">Switch to compare at the same position, or the last step if shorter. Saves and exports use the version on screen.</p>
      <div data-vr="diff" hidden>
        <table>
          <thead><tr><th scope="col">Changed</th><th scope="col">A</th><th scope="col">B</th></tr></thead>
          <tbody data-vr="rows"></tbody>
        </table>
      </div>
      <button type="button" data-vr="recover" hidden>Restore last valid settings</button>
      ${project?crewPanel():''}
      <button type="button" data-vr="end">End comparison</button>
      <div data-vr="confirm" hidden>
        <p data-vr="warning"></p>
        <div class="rl-v-row">
          <button type="button" data-vr="stay">Keep both</button>
          <button type="button" data-vr="discard">Discard other version</button>
        </div>
      </div>
    </div>
  </div>`;
}


export function studyPanel(info,e,title){
  const {key,connected,wiring}=info;
  return `<section id="rl-send" class="rl-review">
        <div><h2>${title}</h2>
          <p class="rl-note">All recipients see the fixed words below. The rest of the draft still needs your judgment.</p>
          ${key==='puzzle'?`<label class="rl-check"><input type="checkbox" data-rl="share">Share the verified solution with everyone</label>
            <small>Leave this off to omit the checked answer. Review the brief and inputs for spoilers. Test any proposed solution before using it.</small>`:''}
          <div data-rl="facts"></div>
          ${info.inputs.length?`<div class="rl-inputs-kept"><strong>Also shared from earlier drafts</strong>
            ${info.inputs.map(row=>`<p dir="auto">${e(row.text)}</p>`).join('')}</div>`:''}
          <div data-rl="other"></div>
        </div>
        <div class="rl-apply">
          ${connected?'<p>Your existing crew connections stay in place.</p>':wiring.length?`<label class="rl-check"><input data-rl="wire" type="checkbox" checked>Connect the assignments</label>
            <details><summary>Who receives what</summary>${wiring.map(row=>`<p><strong>${e(row.name)}</strong><br>${row.read.map(r=>e(r.name+' · '+r.label)).join(', ')}</p>`).join('')}</details>`:''}
          <label class="rl-check" data-rl="replacement" hidden><input data-rl="replace" type="checkbox">Replace the changed fixed fields in the new version</label>
          <label class="rl-check" hidden><input data-rl="single" type="checkbox"><span></span></label>
          ${info.offers?`<label class="rl-check" hidden><input data-rl="credit" type="checkbox" checked>
            <span>Keep both versions and the contributors privately<br><small></small></span></label>`:''}
          ${info.origin?.piece?`<label class="rl-check"><input data-rl="keep-piece" type="checkbox" checked>
            Keep the new game with the piece in plan v${info.origin.version}</label>`:''}
          <p data-rl="notice" role="status"></p>
          <button type="button" class="rl-save" data-rl="save">Save a new assignment →</button>
          <small>Private to this project. Saving sends no message and starts no mission.</small>
        </div>
      </section>`;
}
