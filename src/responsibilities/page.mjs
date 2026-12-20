import { leads, periods, evidenceTypes, kinds, notices, triggers, states } from './checks.mjs';

const date=new Intl.DateTimeFormat('en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'UTC'});
export const at=ts=>{
  const value=new Date(ts);
  return Number.isFinite(value.getTime())?`<time datetime="${value.toISOString()}">${date.format(value)} UTC</time>`:'Time unavailable';
};
const select=(labels,value,e)=>Object.entries(labels).map(([id,name])=>
  `<option value="${e(id)}"${id===value?' selected':''}>${e(name)}</option>`).join('');
const approved=v=>`<input type="hidden" name="stamp" value="${v.stamp}">`;

function nav(path,panel) {
  if (panel.page===1 && !panel.more) return '';
  return `<nav class="rc-nav" aria-label="History pages">
    ${panel.page>1?`<a href="${path}?page=${panel.page-1}">← Previous</a>`:''}
    <span>Page ${panel.page}</span>
    ${panel.more?`<a href="${path}?page=${panel.page+1}">Next →</a>`:''}</nav>`;
}
const tone=v=>v.state==='finished'?'finished':v.blocker?'blocked':v.state;
const state=v=>`<span class="rc-badge" data-rc-state="${tone(v)}">${states[v.state]}${v.blocker?' · Blocked':v.due?' · Due':''}</span>`;
const evidenceName=c=>c.asset?c.asset.title+' · '+c.asset.label:evidenceTypes[c.evidence];
const stamp=(v,e)=>`<p class="rc-meta">${e(leads[v.contract.lead])} · ${e(triggers[v.contract.trigger])} · ${at(v.expires)}</p>`;

function listing({index,link,base},e) {
  return `<section class="rc-jobs"><h2>Assigned checks</h2>
    ${index.items.length ? `<ol>${index.items.map(v=>`<li>
      <a href="${link(v.id)}"><strong>${e(v.title)}</strong>${state(v)}</a>
      <p>${e(v.contract.outcome)}</p>${stamp(v,e)}</li>`).join('')}</ol>`:
    `<p>Give a lead one outcome to track. Try keeping the exact music cue available for the final cut, or checking the files behind the next playable build.</p>`}
    ${nav(base+'/responsibilities',index)}
    <a href="${base}/missions">Assign one to an existing mission →</a>
  </section>`;
}

function create({item,link,base,pins,next},e) {
  const path=item?link(item.mission.id):base+'/responsibilities';
  return `<section class="rc-setup">
    <h2>${item?'Assign a responsibility':'Start with a new mission'}</h2>
    <p>${item?'Use a short brief you approve for this responsibility.':'This creates a private draft with no tasks.'}
      The lead is accountable for follow-up. Studio only checks saved records and files. No model is called.</p>
    <form method="post" action="${path}" data-rc-assign>
      <input type="hidden" name="id" value="${next}">
      ${item?approved(item):'<label>Mission title<input required name="title" maxlength="120" placeholder="Keep the cue ready"></label>'}
      <label>Responsible lead<select name="lead">${select(leads,'producer-coordinator',e)}</select></label>
      <label>Approved brief<textarea name="outcome" maxlength="650" required rows="3" placeholder="The signal must still be audible over the foghorn."></textarea></label>
      <label>Evidence to check<select name="evidence">
        ${select({reports:evidenceTypes.reports,web:evidenceTypes.web,video:evidenceTypes.video},'reports',e)}
        ${pins.length?`<optgroup label="Exact project pin">${pins.map(pin=>
          `<option value="asset/${e(pin.version_id)}">${e(pin.title)} · ${e(pin.label)}</option>`).join('')}</optgroup>`:''}
      </select></label>
      <p class="rc-meta">To check a specific file, pin it from <a href="/studio/library">Library</a> and reopen this form.</p>
      <label>What will you test yourself?<textarea required name="success" maxlength="360" rows="2" placeholder="Can a first-time viewer say which sound came first?"></textarea></label>
      <div class="rc-options">
        <label>When to check<select name="trigger">${select(triggers,'handoff',e)}</select></label>
        <label>Inbox<select name="notices">${select(notices,'each',e)}</select></label>
        <label>Duration<select name="days">${select(periods,'7',e)}</select></label>
      </div>
      <p>Reminders appear inside Studio. Checks run when you ask. Three consecutive failures put them on hold. You can pause earlier.</p>
      <label class="rc-tick"><input type="checkbox" name="confirm" value="yes" required> I approve this local brief and its checks. Mission execution and release require their own decisions.</label>
      <button class="action" name="action" value="assign">Save responsibility</button>
    </form>
  </section>`;
}

function receipt(record,base,e) {
  const path=base+'/missions/'+record.id;
  return `<div class="rc-record"><p><a href="${path}">${e(record.title)}</a> · ${e(record.state)}</p>
    <p>${e(record.authorization)}${record.approvedAt?' · '+at(record.approvedAt):''}
      ${record.retired?' · Earlier scope retired':''}</p>
    ${record.scope?`<p>Allowed actions · ${record.allowed.map(e).join(', ')} · ${record.mode==='mission'?'Mission approval':'Scoped YOLO'}</p>
      <p class="rc-meta">Scope fingerprint <code>${e(record.scope)}</code></p>`:''}
    ${record.steps.length?`<ol>${record.steps.map(step=>`<li>
      <a href="${path}#task-${e(step.id)}">${e(step.specialist)}</a> · ${e(step.action)} · ${e(step.state)}
      ${step.report?' · Report saved':''}${step.updated?' · '+at(step.updated):''}
    </li>`).join('')}</ol>`:'<p>No tasks requested.</p>'}
  </div>`;
}

function result(item,base,e) {
  const check=item?.evidence;
  if (!check) return '';
  return `<div class="rc-proof"><p>${e(check.detail)}</p>
    ${check.ok&&check.revision?`<a href="${base}/revisions/${e(check.revision)}/${check.kind==='web'?'play':'preview'}">${check.kind==='web'?'Play':'Watch'} ${e(check.label)}</a>`:''}
    ${check.sha256?`<p class="rc-meta">${check.files?e(check.files)+(check.files===1?' file':' files')+' · Manifest':'File'} SHA-256 <code>${e(check.sha256)}</code></p>`:''}
    ${item.note?`<p>Owner observation · ${e(item.note)}</p>`:''}
  </div>`;
}

function controls(v,path,e) {
  const button=(action,text)=>`<form action="${path}" method="post">${approved(v)}
    <button class="quiet" name="action" value="${action}">${text}</button></form>`;
  if (v.state==='finished') return '<p>The owner finished this responsibility. The mission and release keep their own states.</p>';
  if (v.state==='expired') return `<form method="post" action="${path}">${approved(v)}
    <label>Extend for<select name="days">${select(periods,'7',e)}</select></label>
    <button class="quiet" name="action" value="renew">Extend responsibility</button>
    <p>Paused checks and blockers stay on hold.</p></form>`;
  if (v.state!=='active') return `<p>${v.state==='held'?'Three failed checks stopped this responsibility. Inspect the evidence before trying again.':'Checks are paused.'}
    Resuming keeps any open blocker.</p>${button('resume','Resume checks')}`;
  const action=v.blocker?'resolve':'finish';
  return `<div class="rc-buttons">
      <form action="${path}" method="post">${approved(v)}
        <button class="action" name="action" value="check">Check now</button></form>
      ${button('pause','Pause checks')}
    </div>
    <details class="rc-decision"><summary>${v.blocker?'Resolve the blocker':'Record your test and finish'}</summary>
      <form method="post" action="${path}">${approved(v)}
        <label>What did you see or hear?<textarea name="note" required maxlength="480" rows="3"></textarea></label>
        <p>Studio will repeat the check now. If it fails, your note stays with the failed attempt.</p>
        <button class="quiet" name="action" value="${action}">${v.blocker?'Verify and resolve':'Verify and finish'}</button>
      </form>
    </details>`;
}

function timeline(v,path,base,e) {
  return `<section class="rc-events"><h2>Check history</h2>
    <p>Read the exact request, approval scope and task status at each check. A report can still need a playtest or screening.</p>
    ${v.events.map(item=>`<details>
      <summary><span>${item.serial}. ${kinds[item.kind]}</span> ${at(item.at)}</summary>
      ${result(item,base,e)}
      <p>${states[item.state]} · Ends ${at(item.expires)}
        ${item.blocker?' · Blocker from check '+item.blocker:''}</p>
      ${receipt(item.record,base,e)}
    </details>`).join('')}
    ${nav(path,v)}
  </section>`;
}

function active({item:v,base,link},e) {
  const path=link(v.mission.id);
  const c=v.contract;
  const sameIssue=v.issue && v.issue.serial===v.last?.serial;
  return `<div class="rc-columns"><section id="status">
    <div class="rc-heading"><h2>${e(leads[c.lead])}</h2>${state(v)}</div>
    <p class="rc-outcome">${e(c.outcome)}</p>
    <dl class="rc-facts">
      <dt>Check</dt><dd>${c.asset?`<a href="/studio/library/assets/${e(c.asset.assetId)}">${e(evidenceName(c))}</a>`:e(evidenceName(c))}</dd>
      <dt>You test</dt><dd>${e(c.success)}</dd>
      <dt>Trigger</dt><dd>${triggers[c.trigger]} · ${notices[c.notices]}</dd>
      <dt>Until</dt><dd>${at(v.expires)}</dd>
    </dl>
    ${v.issue?`<div class="rc-issue"><h3>Open since check ${v.issue.serial}</h3>
      <p>${e(v.issue.evidence.detail)}</p>
      <p>${sameIssue?'1 of 3 consecutive failures. ':''}Verify the repair and record your own test to resolve it.</p>
      ${sameIssue&&v.issue.note?`<p>Owner observation · ${e(v.issue.note)}</p>`:''}</div>`:''}
    ${v.last&&!sameIssue?`<div class="rc-last"><h3>Last check · ${at(v.last.at)}</h3>
      ${result(v.last,base,e)}
      ${v.failures?`<p>${v.failures} of 3 consecutive failures</p>`:''}</div>`:''}
    ${controls(v,path,e)}
    <p><a class="quiet" href="${path}/leads">Brief two leads</a> · Compare proposals for the same correction.</p>
    <p class="rc-meta">Checks read saved records or files on this host. Pausing checks leaves mission dispatch unchanged.</p>
    <details class="rc-live"><summary>Current mission</summary>${receipt(v.mission,base,e)}</details>
  </section>
  ${timeline(v,path,base,e)}</div>`;
}

export function responsibilityView(data,e) {
  const {project,base,item}=data;
  const mission=item?.mission;
  return `<div class="rc-studio">
    <div class="rc-head">
      <a href="${base}">← ${e(project.title)}</a>
      ${item?`<a href="${base}/responsibilities">All responsibilities</a><a href="${base}/missions/${e(mission.id)}">Open mission</a>`:`<a href="${base}/missions">Missions</a>`}
    </div>
    <h1>${item?e(mission.title):'Crew responsibilities'}</h1>
    ${item?.contract?active(data,e):`<div class="rc-columns">
      ${item?`<section><h2>Current mission</h2>${receipt(mission,base,e)}
        <p>This brief applies to the responsibility. It leaves the original mission intact.</p></section>`:listing(data,e)}
      ${create(data,e)}</div>`}
  </div>`;
}
