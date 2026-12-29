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
          <p data-rl="notice" role="status"></p>
          <button type="button" class="rl-save" data-rl="save">Save a new assignment →</button>
          <small>Private to this project. Saving sends no message and starts no mission.</small>
        </div>
      </section>`;
}
