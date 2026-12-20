import { leads } from './checks.mjs';
import { choices } from './leads.mjs';
import { roleSkill } from '../role-skills.mjs';

const fields={brief:'Approved brief',checkpoint:'What you observed',correction:'One correction'};
import { at as when } from './page.mjs';
const stamp=v=>`<input type="hidden" name="stamp" value="${v.stamp}">`;
const options=(values,e,selected)=>Object.entries(values).map(([key,text])=>
  `<option value="${e(key)}"${key===selected?' selected':''}>${e(text)}</option>`).join('');

function material(words,e) {
  return `<dl class="rc-material">${Object.entries(fields).map(([key,label])=>
    `<dt>${label}</dt><dd>${e(words[key])}</dd>`).join('')}</dl>`;
}

export function leadMission(brief,base,e) {
  const link=base+'/missions/'+brief.origin+'/responsibility/leads/'+brief.id;
  return `<section class="rc-studio rc-lead-mission">
    <h2>Private brief · Check ${brief.check}</h2>
    ${!brief.current?'<p class="rc-issue">This brief is retired. Further requests need a fresh brief.</p>':''}
    ${material(brief.words,e)}
    <p>Both leads get these three fields independently with their role instructions. Each answer stays a proposal.</p>
    <a class="quiet" href="${link}">Open brief and compare replies</a>
  </section>`;
}

function starter({duty,root,next,view:v},e) {
  const other={...leads};
  delete other[v.lead];
  const alt=v.lead==='creative-director'?'qa-playtest-lead':'creative-director';
  return `<div class="rc-columns"><section class="rc-intent">
    <h2>${e(leads[v.lead])}</h2>
    <p class="rc-outcome">${e(v.brief)}</p>
    ${v.ready?`<p class="rc-badge">Check ${v.checkpoint} passed · ${when(v.time)}</p>
      <p>What did you notice when you played the build, watched the cut or read the report?</p>
      <p>Give a second lead the same starting point. Compare what they would do next. Leave private details out of all three fields.</p>`:
    `<p>Use an active responsibility with a recent successful check. Resolve open blockers before saving.</p>
      <p><a href="${duty}#status">Inspect the evidence →</a></p>`}
    ${v.history.length?`<h2>Saved briefs</h2>
      <ol class="rc-briefs">${v.history.map(b=>`<li><a href="${root}/${e(b.id)}">Check ${b.serial} · ${e(leads[b.other])}</a>
        <p class="rc-meta">${when(b.created)}${b.id===v.next&&v.ready?' · Current':' · Read only'}</p></li>`).join('')}</ol>
      <nav class="rc-nav" aria-label="More briefs">
        ${v.page>1?`<a href="${root}?page=${v.page-1}">← Newer briefs</a>`:''}
        ${v.more?`<a href="${root}?page=${v.page+1}">Older briefs →</a>`:''}
      </nav>`:''}
    </section>
    ${v.ready?`<section>
    <h2>Capture a handoff</h2>
    <form method="post" action="${root}">${stamp(v)}
      <input type="hidden" name="id" value="${next}">
      <label>Second lead<select name="other">${options(other,e,alt)}</select></label>
      <label>What you observed<textarea name="checkpoint" rows="3" maxlength="420" required placeholder="I heard the bell after the character turned away."></textarea></label>
      <label>One correction<textarea name="correction" rows="3" maxlength="360" required placeholder="Keep her facing us for two beats after the bell."></textarea></label>
      ${v.next&&v.ready?'<p class="rc-issue">This retires the earlier brief for this check and stops unsent requests. An earlier request may still be running.</p>':''}
      <label class="rc-tick"><input type="checkbox" name="approved" value="yes" required> I approve the brief, observation and correction for this private handoff.</label>
      <button class="action" name="action" value="save">Save private brief</button>
      <p class="rc-meta">Nothing goes to a model here. Rehearse first or request two real proposals after saving.</p>
    </form></section>`:''}
  </div>`;
}

function heading(role,base,e) {
  const method=roleSkill(role);
  return `<h3><a href="${base}/team/${e(role)}">${e(leads[role])}</a></h3>
    <p>${e(method.title)}</p>
    <details><summary>How to try this role</summary>
      <ol>${method.steps.map(step=>`<li>${e(step)}</li>`).join('')}</ol>
      <p>${e(method.check)}</p>
    </details>`;
}

function practice({target,base,view:v},e) {
  return `<section class="rc-rehearse" id="practice"><h2>Rehearse both roles</h2>
    <p>Write your own replies. For each one, name the moment, suggest a change that honors the correction and explain how to test it.</p>
    <form method="post" action="${target}">${stamp(v)}
      <div class="rc-pair">${v.entry.roles.map((role,i)=>`<div>
        ${heading(role,base,e)}
        <label>${e(leads[role])} rehearsal<textarea name="${i?'second':'first'}" rows="5" required maxlength="780"></textarea></label>
      </div>`).join('')}</div>
      <button class="quiet" name="action" value="practice">Save practice replies</button>
      <p class="rc-meta">Your rehearsal stays separate from any model replies. Save once per brief.</p>
    </form>
  </section>`;
}

function run({target,view:v,base,available,dispatch},e,modelName) {
  const work=v.mission;
  const routes=v.frozen??v.settings?.plans;
  const auto=v.settings?.mode==='yolo';
  if (!work&&!v.entry.current) return '';
  return `<section class="rc-lead-send">
    <h2>${work?'Two-lead mission':'Ask both leads'}</h2>
    ${routes?routes.map(({role,method,model},i)=>`<p>
      <a href="${base}/team/${e(role)}">${e(leads[role])}</a> · v${e(method.version)}<br>
      ${model?e(modelName(model)):'Studio default (local)'}
      ${!work&&dispatch&&!available[i]?' · Unavailable':''}</p>`).join(''):''}
    ${work?`<p>${v.team?'Both replies are below.':'Open this mission to check approval, progress or a failed delivery.'}</p>
      <p><a class="quiet" href="${base}/missions/${work}">Open two-lead mission</a></p>`:
      !dispatch?'<p>Dispatch is held on this host. You can rehearse and review here without an account.</p>':
      !routes?`<p>Allow planning by named specialists in <a href="${base}/missions#scope">Missions</a> to request model replies.</p>`:
      !available.every(Boolean)?`<p>Set up a <a href="${base}/providers">connection</a> and choose an available model for each lead.</p>`:
      `<form method="post" action="${target}">${stamp(v)}
        <p>Each lead sees these three fields with their own role instructions, without the other reply, attachments or project history. Saved guides stay private.</p>
        <p>${auto?'Scoped YOLO will queue both requests now.':'Review the draft mission before either request runs.'} Subscription limits, data handling and any extra usage apply.</p>
        <label class="rc-tick"><input type="checkbox" name="allow" required value="yes"> I allow both leads to use these three fields with the listed models.</label>
        <button class="action" name="action" value="draft">${auto?'Queue both requests':'Prepare mission for review'}</button>
      </form>`}
  </section>`;
}

const questions={repeated:'Does it repeat the mistake?',invented:'Does it invent a change?',test:'Can you test it?'};

function column(role,line,index,decision,open,e) {
  return `<div class="rc-response"><h3>${e(leads[role])}</h3>
    <p class="rc-quote">${e(line)}</p>
    ${decision?`<strong>${decision.usable?'Ready to try':'Needs another pass'}</strong>
      <ul>${Object.keys(questions).map(key=>`<li>${choices[key][decision[key]]}</li>`).join('')}</ul>`:
      open?Object.entries(questions).map(([key,title])=>`<label>${title}
        <select name="${index?'b':'a'}${key}" required aria-label="${e(leads[role])} · ${title}">
          <option value="">Choose…</option>${options(choices[key],e)}
        </select></label>`).join(''):''}
  </div>`;
}

function compare({view:v,target},source,e) {
  const reply=v[source];
  if (!reply) return '';
  const {lines,review}=reply;
  const edit=v.entry.current&&!review;
  return `<section class="rc-compare" id="${source}">
    <h2>${source==='exercise'?'Practice replies · written by you':'Agent replies · independent proposals'}</h2>
    <p>Read each against the same correction. A suggested change should be clearly labeled. A made-up result is a reason to pause.</p>
    ${edit?`<form action="${target}" method="post">${stamp(v)}<input type="hidden" name="source" value="${source}">`:''}
    <div class="rc-pair">${v.entry.roles.map((role,i)=>column(role,lines[i],i,review?.decisions[i],edit,e)).join('')}</div>
    ${edit?`<label>What would you keep or change?<textarea rows="3" name="note" maxlength="500" required></textarea></label>
      <p class="rc-meta">Each set of replies gets one review. Your note is private and leaves the approved story and mission unchanged.</p>
      <button class="action" name="action" value="assess">Save ${source==='team'?'agent':'practice'} review</button>
    </form>`:review?`<div class="rc-last"><h3>Your review · ${when(review.created)}</h3>
      <p>${e(review.note)}</p><p class="rc-meta">No story or project changes applied.</p></div>`:''}
  </section>`;
}

export function leadView(data,e,modelName) {
  const {view:v,base,duty,root}=data;
  const {entry}=v;
  return `<div class="rc-studio rc-duo">
    <nav class="rc-head"><a href="${duty}">← ${e(v.title)}</a>
      ${entry?`<a href="${root}">All briefs</a>`:''}
      <a href="${base}/responsibilities">All responsibilities</a>
    </nav>
    <h1>${entry?'One brief, two perspectives':'Brief two leads'}</h1>
    ${!entry?starter(data,e):`
      ${entry.current?'':`<p class="rc-issue">This brief is read only. Your checkpoint, instructions or responsibility changed.
        <a href="${root}">Open the latest check</a></p>`}
      <div class="rc-columns"><section class="rc-intent">
        <h2>Check ${entry.check} · ${when(entry.created)}</h2>
        ${material(entry.words,e)}
        <nav class="rc-nav">
          ${v.team?'<a href="#team">Compare agent replies ↓</a>':''}
          ${v.exercise?'<a href="#exercise">Compare practice replies ↓</a>':
            entry.current?'<a href="#practice">Rehearse both roles ↓</a>':''}
        </nav>
      </section>${run(data,e,modelName)}</div>
      ${compare(data,'team',e)}
      ${compare(data,'exercise',e)}
      ${!v.exercise&&entry.current?practice(data,e):''}`}
  </div>`;
}
