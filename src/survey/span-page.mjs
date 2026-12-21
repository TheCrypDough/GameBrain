import { scanControls } from './target-sheets.mjs';
import { pane } from './page.mjs';
import { lengthLabel,summary } from './span.mjs';

export function distanceLink(path,record,history){
  const saved=history[0];
  const url=path+'/'+(record.parent||record.capture)+'/measure';
  return `<div class="rc-more" data-span-report>
    <h3>Check a distance</h3>
    ${saved?`<p>Last check · v${saved.version} · ${summary(saved)}</p>
     <p>${saved.stats.pass?'One measurement agrees. Look for shifts elsewhere.':'Check the marked details, measurement and camera order before relying on the model.'}</p>
     <a class="sv-link" href="${url}?check=${saved.id}">Review v${saved.version}</a>`:
      '<p>A good camera match can still put a door or wall in the wrong place. Compare another length you know.</p>'}
    <a data-check-span class="sv-link" href="${url}">${saved?'Check another distance':'Compare a measurement'} →</a>
  </div>`;
}

export function spanContent({site,base,state,history,check,ready},e){
  const {record,urls,example}=state;
  const solve=base+'/reconstruct/'+record.capture;
  const path=solve+'/measure';
  const fixed=record.options.baseline;
  return `<div class="pl-page rc sv" data-distance data-path="${path}">
    <textarea data-state hidden>${e(JSON.stringify(state))}</textarea>
    <nav><a href="${solve}">← Camera check</a><span>${e(site.name)} · Private</span></nav>
    <h1>Check a distance</h1>
    <p>${fixed===null?'First set a scale for this comparison. Then check a different length.':
      'The first and last cameras set the scale at '+lengthLabel(fixed)+'. Check a different length.'}
      The saved model stays unchanged.</p>
    ${check?`<div data-recorded class="rc-row">
        <p>Saved check v${check.version} · ${summary(check)}</p>
        <a class="sv-link" data-ask href="${base.split('/places/')[0]}/canvas?studioWork=span.${check.id}">Draft a crew question</a>
        <a class="sv-link" href="${path}">New check</a>
      </div>`:''}
    <fieldset class="sv-setup" data-inputs disabled>
    ${example&&!check?`<div class="rc-row" data-tutorial>
      <button data-try>Try the lamp bases</button>
      <p>In The Tide Room the two bases are 6.4 m apart. Try the original marks, then change one to see what happens.</p>
    </div>`:''}
    <section class="sv-stage">
      <div class="rc-row">
        <div class="rc-toggle" data-steps role="group" aria-label="Distance to enter" ${fixed!==null?'hidden':''}>
          <button data-role="reference">1 · Set scale</button><button data-role="sample">2 · Compare</button>
        </div>
        <p data-progress></p>
      </div>
      <div class="rc-duo">
        <label>What did you measure?
          <select data-kind><option value="detail">A visible feature</option><option value="cameras">Two camera positions</option></select>
        </label>
        <label><span data-label></span><input data-metre type="number" min=".1" max="2000" step="any" inputmode="decimal" placeholder="Metres"></label>
      </div>
      <p data-how></p>
      <div class="rc-row" data-marker>
        <div class="rc-toggle" role="group" aria-label="Choose an endpoint">
          <button data-point="0">A · First end</button><button data-point="1">B · Other end</button>
        </div>
        <button data-return hidden>Show marked views</button>
      </div>
      ${scanControls(base,record.capture,ready,state.marked)}
      <p data-match role="status"></p>
      <div class="sv-photos">${pane(0,record,urls)}${pane(1,record,urls)}</div>
      <div class="rc-row"><button data-next>Use this scale</button><p data-help></p></div>
      <details><summary>How do I choose a good check?</summary>
        <p>Choose a fixed, distinctive edge and measure straight between its ends. For a camera distance use the lens positions, including the height difference. A walking distance along a curve would be longer.</p>
        <p>For a feature, tap the same end in both pictures. Use the gold line and zoom. Press Enter on a photo to start at the centre and use the arrow keys to adjust. Repeat for the other end. A hollow circle is a prediction in another view.</p>
        <p>Repetition can fool the match. Check the prediction in a third photo. If the scene seems stretched or twisted, use another reference farther away and try a new camera check with more overlap.</p>
      </details>
    </section>
    <section class="sv-stage" data-verdict>
      <h2>Compare the lengths</h2>
      <div class="rc-duo">
        <div><label>Allowed difference · %<input type="number" min=".1" max="50" step="any" inputmode="decimal" data-tolerance></label>
        <p>5% is a starting example. Choose what matters for this shot or walk.</p></div>
        <div><strong data-outcome></strong>
          <p data-lengths></p><p data-advice></p></div>
      </div>
      <p data-keep-note role="status"></p>
      <div class="rc-row"><button data-save class="pl-go" disabled>Save private check</button>
      <a class="sv-link" href="${solve}">Back to camera check</a></div>
      <p>Changing a measurement or the tolerance and saving creates a new version. A crew draft shares the methods, relative difference and tolerance. Photos, marks, distances and location remain here.</p>
    </section>
    </fieldset>
    ${history.length?`<section><h2>Recent checks</h2><ol>${history.map(r=>`<li><a class="sv-link" href="${path}?check=${r.id}">v${r.version} · ${summary(r)}</a></li>`).join('')}</ol></section>`:''}
    <script type="module" src="/survey/span-client.mjs"></script>
  </div>`;
}
