import { at } from '../responsibilities/page.mjs';
import { findSpecialist } from '../specialist-roster.mjs';

function pilot(run){
  if(!run.finished)return `Reached ${run.reached} · stopped before ${run.missed}`;
  return `${run.reached} in ${run.time} s`;
}

export function copyPreview({offer,root,current:v,next},e){
  const path=root+'/'+v.id;
  const flight=offer.kind==='flight';
  return `<h1>Try one adjustment</h1>
    <p><a href="${path}">← ${e(v.source.label)}</a> · ${e(findSpecialist(v.plan.role).name)} brief</p>
    <div class="rc-columns rr-columns rr-build">
      <section class="rr-anchor">
        <h2>${e(v.plan.change)}</h2>
        <p><b>Keep</b> · ${e(v.strength)}</p>
        <p><b>Test</b> · ${e(v.plan.test)}</p>
        <h3>Before the change</h3>
        <p>${e(offer.focus)}</p>
        <details><summary>See the original runs</summary>
          <p>${e(offer.method)}</p>
          ${offer.results.map(run=>`<p>${e(run.take)} · ${e(run.steering)}<br>${e(pilot(run))}</p>`).join('')}
        </details>
      </section>
      <section class="rr-next">
        <h2>${flight?'Change the clock':'Tune the pickup'}</h2>
        <p class="rc-meta">Based on simulated runs · ${e(offer.advice)}</p>
        <form method="post" action="${path}?copy=1">
          <input type="hidden" name="id" value="${next}">
          <input type="hidden" name="stamp" value="${offer.stamp}">
          <label>One change<select name="change" required>
            <option value="">Choose an adjustment</option>
            ${offer.options.map(o=>`<option value="${e(o.key)}">${e(o.description)}</option>`).join('')}
          </select></label>
          <label>Name the copy<input name="label" required maxlength="80" placeholder="${flight?'More time to turn':'First crossing, wider circle'}"></label>
          <p>Studio builds one private copy on this host. It checks the saved files, weather and ${flight?'beacons':'rafts'}, then repeats the runs. No model or publishing service is used.</p>
          <label class="rc-tick"><input type="checkbox" name="approved" value="yes" required> I approve this one adjustment. Keep the original.</label>
          <button class="action">Build and test copy</button>
        </form>
      </section>
    </div>`;
}

function reportLine(run,after,e){
  return `<li>
    <strong>${e(run.take)} · ${e(run.steering)}</strong>
    <span>${e(pilot(run))} → ${e(pilot(after))}</span>
    ${run.fastEntries!==undefined?`<span>Fast arrivals · ${run.fastEntries} → ${after.fastEntries}</span>`:''}
    ${run.groundings!==undefined?`<span>Groundings · ${run.groundings} → ${after.groundings}</span>`:''}
  </li>`;
}

export function gameReport({copy,base,current:v},e){
  const t=copy?.task;
  if(t?.state!=='complete'||(v.target&&v.target.revision!==t.revision))return '';
  const {report:r,plan}=t;
  const url=base+'/revisions/'+t.revision;
  const finished=rows=>rows.filter(item=>item.finished).length;
  const origin=base+'/revisions/'+v.source.revision;
  const advisory=r.lost?'At least one pilot reached fewer targets. Try that route first.':
    r.complete?'Both control styles finished. Decide how the change feels when you play.':'Some runs stopped early. Check where the pilot got stuck.';
  return `<aside class="rr-copy-result">
    <h3>Local test · ${e(plan.label)}</h3>
    <p><b>${e(plan.change.description)}</b></p>
    <p>Simulated finishes · ${finished(r.before)} of ${r.before.length} → ${finished(r.after)} of ${r.after.length}</p>
    <p class="${r.lost?'rc-issue':'rc-meta'}">${advisory}</p>
    <details>
      <summary>Build and QA report</summary>
      <p>Studio rebuilt a private copy with one setting changed. A separate check read both saved games and verified the same controls, weather and ${r.targets} ${plan.kind==='flight'?'beacons':'rafts'}.</p>
      <ul class="rr-pilots">${r.before.map((run,i)=>reportLine(run,r.after[i],e)).join('')}</ul>
      <p>Inspect both runs · <a href="${origin}/${plan.kind}">Original</a> · <a href="${url}/${plan.kind}">Candidate</a></p>
      <p class="rc-meta">Local task ${e(t.id.slice(0,8))} · ${at(t.started)} · ${((t.ended-t.started)/1000).toFixed(1)} s</p>
      <p class="rc-meta">Original · ${e(plan.sha.slice(0,16))}<br>Candidate · ${e(r.sha.slice(0,16))}<br>Unchanged files · ${e(r.protectedSha.slice(0,16))}<br>Simulation · ${e(r.simulator.slice(0,16))}</p>
    </details>
  </aside>`;
}

export function copyActions(data,path,e) {
  if(!data.copy)return '';
  const {task,available,kind}=data.copy;
  if(available)return `<div class="rr-copy-action">
    ${task?'<p>The last task stopped or expired without a saved copy. Check the game again before retrying.</p>':''}
    <p>Try a new ${kind==='flight'?'flight time limit':'pickup setting'}. Review the original runs and choose what to change first.</p>
    <a class="action" href="${path}?copy=1">Review a local adjustment</a>
  </div>`;
  if(task?.state==='running')return `<p>Building and checking the copy. The host holds this task until ${at(task.expires)}. <a href="${path}">Check progress</a></p>`;
  return gameReport(data,e);
}
