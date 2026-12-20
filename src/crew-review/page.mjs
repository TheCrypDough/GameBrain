import { practice,reviewLabels,candidates,trialPrompts } from './choice.mjs';
import { roleSkill } from '../role-skills.mjs';
import { findSpecialist } from '../specialist-roster.mjs';
import { at } from '../responsibilities/page.mjs';

function index({root,listing:{tasks,stats,page,more}},e) {
  return `<h1>Check crew choices</h1>
    <p>Would you ask the same specialist as Studio? Make your choice first. Then check the reasoning together.</p>
    <div class="rc-columns cc-columns"><section>
      <h2>Practice on a sample</h2>
      <p>These short examples are private and repeatable. Try any of them without connecting a model.</p>
      <ol class="cc-list">${practice.map(p=>`<li><a href="${root}/${p.id}">${e(p.title)} →</a></li>`).join('')}</ol>
      <h2>Your results</h2>
      ${stats.total?`<p class="cc-total">${stats.both} of ${stats.total} matched both choices</p>
        <p>Method agreement · ${stats.method} of ${stats.total}<br>Review agreement · ${stats.depth} of ${stats.total}<br>
        Studio deferred to a person · ${stats.declined}</p>
        <p class="${stats.short?'rc-issue':'rc-last'}">On ${stats.short} of ${stats.total} tasks, Studio suggested a focused check where you expected full review.</p>
        <p class="rc-meta">Counts include your recorded judgments in this project. An agreement to defer counts as a method match.</p>`:
        '<p>Compare your choices on a completed task to start a record. Examples never count here.</p>'}
      <p class="rc-meta">This exercise never authorizes work, changes permissions, trains a model or sends messages.</p>
    </section>
    <section><h2>Completed tasks</h2>
      ${tasks.length?`<ol class="cc-list">${tasks.map(t=>`<li>
        <a href="${root}/${e(t.id)}">${e(t.title)} · Task ${t.position}</a>
        <p class="rc-meta">${e(t.action)} · ${at(t.at)} · ${t.rated?'Reviewed':'Choose a method'}</p>
      </li>`).join('')}</ol>`:'<p>Complete a task in this project to try a real comparison here.</p>'}
      <nav class="rc-nav" aria-label="Task pages">
        ${page>1?`<a href="${root}?page=${page-1}">← Newer</a>`:''}
        ${more?`<a href="${root}?page=${page+1}">Older →</a>`:''}
      </nav>
    </section></div>`;
}

const known={ollama:'Ollama','lm-studio':'LM Studio',omarchy:'Omarchy','codex-local':'Codex / Ollama',
  codex:'ChatGPT / Codex',claude:'Claude Code',antigravity:'Antigravity'};

function request(v,e) {
  return `<section class="cc-request">
    <h2>Task instructions</h2>
    <p class="cc-words">${e(v.words)}</p>
    <dl class="rc-facts">
      <dt>Action</dt><dd>${e(v.action)} · ${v.separate?'Single step':'Multiple steps'}</dd>
      <dt>Approval</dt><dd>${v.approved?'Mission-specific':'No separate decision recorded'}</dd>
      <dt>Text client</dt><dd>${Object.hasOwn(known,v.route)?known[v.route]:'Unconfirmed or other worker'}</dd>
      <dt>Context</dt><dd>${v.extra?'Additional or uncertain':'Basic project details only'}</dd>
    </dl>
    <p class="rc-meta">Studio looks for a craft in the instructions, then checks the task record for reasons to review closely. The actual answer and original role stay out of the recommendation.</p>
  </section>`;
}

function selection({root,item:v,filterHash},e) {
  const options=Object.entries(Object.groupBy(candidates,r=>r.team)).map(([name,roles])=>
      `<optgroup label="${e(name)}">${roles.map(r=>
        `<option value="${e(r.id)}">${e(r.name)} · ${e(roleSkill(r.id).title)}</option>`).join('')}</optgroup>`).join('');
  return `<section class="cc-vote"><h2>Make your call</h2>
    <form method="post" action="${root}/${v.id}">
      <input type="hidden" name="stamp" value="${v.stamp}">
      <label hidden>Find a role or method<input type="search" placeholder="Try dialogue or camera" maxlength="75" autocomplete="off"></label>
      <p class="rc-meta" role="status"></p>
      <label>Who would you ask?
        <select name="role" required><option value="">Choose a specialist or defer</option>
          <option value="none">No single method · Ask a person</option>${options}
        </select>
      </label>
      <p class="cc-chosen"></p>
      <fieldset><legend>Which review would you require?</legend>
        <label><input type="radio" name="depth" value="focused" required>
          <span><b>Focused check</b><br>Read one suggestion and test its claim.</span></label>
        <label><input type="radio" name="depth" value="full" required>
          <span><b>Full review</b><br>Inspect the context, permissions, dependencies and evidence. Choose this when unsure.</span></label>
      </fieldset>
      ${v.tutorial?'<p class="rc-meta">Practice only. No choice is saved.</p>':`
        <label>Why this method and review?<textarea name="why" required rows="3" maxlength="480"></textarea></label>
        <label class="rc-tick"><input type="checkbox" name="confirm" value="yes" required> Record these as my expected choices for this task. This review can be saved once.</label>`}
      <button class="action">${v.tutorial?'Compare choices':'Save and compare'}</button>
    </form>
    ${filterHash?`<script defer integrity="${e(filterHash)}" src="/crew-review/filter.js"></script>`:''}
  </section>`;
}

const answers={yes:'Yes',no:'No',unknown:'Unsure'};
function method(id,pin,base,e) {
  const role=id&&findSpecialist(id);
  if (!role)return pin?e(pin.id)+' · v'+e(pin.version):'No single method · Ask a person';
  return `<a href="${base}/team/${e(id)}">${e(role.name)}</a> · v${e(pin.version)}`;
}
function result({base,root,item:v},e) {
  const c=v.comparison;
  const a=c.advice;
  const skill=a.role&&roleSkill(a.role);
  return `<section class="cc-finding">
    <h2>${c.short?'You asked for closer review':c.methodAgrees&&c.depthAgrees?'Both choices agree':'Your choices differ'}</h2>
    <div class="rc-last"><h3>Your choice</h3>
      <p>${method(c.role,c.pin,base,e)}<br>${reviewLabels[c.depth]}</p>
      ${c.reason?`<p>${e(c.reason)}</p>`:''}
    </div>
    <h3>Studio’s suggestion</h3>
    <p>${method(a.role,a.method,base,e)}<br>${reviewLabels[a.path]}</p>
    <p>${e(a.why)}</p>
    ${skill&&skill.pin.sha256===a.method.sha256?`<details><summary>Try this method · ${e(skill.title)}</summary>
      <p>${e(skill.when)}</p><p>${e(skill.check)}</p></details>`:''}
    <p>${a.path==='full'?'Any yes or uncertainty calls for a full review.':'All seven checks came back clear. If anything feels uncertain, use a full review.'}</p>
    <details class="cc-checks" open><summary>Seven review questions</summary>
      <ol>${Object.entries(trialPrompts).map(([key,label])=>{
        const check=a.checks[key];
        return `<li><b>${label}</b><br><span data-cc-answer="${check.answer}">${answers[check.answer]}</span> · ${e(check.reason)}</li>`;
      }).join('')}</ol></details>
    ${v.tutorial?`<p><a href="${root}/${v.id}">Try again</a> · Practice stays out of your totals.</p>`:
      `<p>Originally assigned to ${e(c.actual)}. <a href="${base}/missions/${e(v.mission)}#task-${e(v.id)}">Read the report</a></p>`}
    <p class="rc-meta">This comparison uses local rules v${a.rules}. Your original work and approval settings are unchanged.</p>
    <a class="quiet" href="${root}">Review another task</a>
  </section>`;
}

export function crewReviewView(data,e) {
  const {root,base,item}=data;
  return `<div class="rc-studio cc-study">
    <nav class="rc-head"><a href="${base}/missions">← Missions</a>
      ${item?`<a href="${root}">Check crew choices</a>`:''}
      <a href="${base}/team">Studio team</a></nav>
    ${item?`<h1>${item.tutorial?'Practice · '+e(item.title):'Review a past task'}</h1>
      <div class="rc-columns cc-columns">${request(item,e)}${item.comparison?result(data,e):selection(data,e)}</div>`:index(data,e)}
  </div>`;
}
