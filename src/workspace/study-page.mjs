export function previewSwitch(){
  return `<div class="rl-v-row rl-v-quick" role="group" aria-label="Switch at this position" data-quick hidden>
    <button type="button" aria-pressed="false" data-see="A">View A</button>
    <button type="button" aria-pressed="false" data-see="B">View B</button>
  </div>`;
}

export function variationPanel(){
  return `<div class="rl-versions" data-variants>
    <button type="button" data-vr="start">Compare two versions</button>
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
          <p data-rl="notice" role="status"></p>
          <button type="button" class="rl-save" data-rl="save">Save a new assignment →</button>
          <small>Private to this project. Saving sends no message and starts no mission.</small>
        </div>
      </section>`;
}
