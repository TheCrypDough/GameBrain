import { comparisonVerdicts } from '../revision-comparison.mjs';
import { retestResults } from '../workbench-store.mjs';
import { findSpecialist,specialistTeams,studioLeadership } from '../specialist-roster.mjs';
import { roleSkill } from '../role-skills.mjs';
import { voiceDraft } from '../voice-draft.mjs';
import { chooseMethod,methodOutcome,trialFields,trialReminder } from './method-view.mjs';
import { at } from '../responsibilities/page.mjs';
import { copyActions,copyPreview,gameReport } from './game-view.mjs';

const options=(values,e,selected)=>Object.entries(values).map(([key,label])=>
  `<option value="${e(key)}"${key===selected?' selected':''}>${e(label)}</option>`).join('');
const pick=(name,label,values,e)=>`<label>${label}<select name="${name}" required>
  <option value="">Choose…</option>${options(values,e)}</select></label>`;
const area=(name,label,max,hint='')=>`<label>${label}<textarea rows="3" name="${name}" required maxlength="${max}" placeholder="${hint}"></textarea></label>`;
const confirm=(name,text)=>`<label class="rc-tick"><input type="checkbox" name="${name}" required value="yes"> ${text}</label>`;
const feeling=game=>game?'Playability':'Pacing and impact';
const levels={1:'1 · Needs work',2:'2 · Uneven',3:'3 · Clear enough',4:'4 · Strong',5:'5 · Excellent'};
const ratings=(game,e)=>`<div class="rc-options">${pick('visual','Visuals',levels,e)}${pick('feel',feeling(game),levels,e)}</div>`;
const sourcePath=(s,base)=>base+'/revisions/'+s.revision;
const assetLink=s=>'/studio/library/assets/'+s.asset;
const safe=name=>name==='web'?'Build':name==='clip'?'Gameplay':'Cut';
const formStamp=v=>`<input type="hidden" name="stamp" value="${v.stamp}">`;

function index({listing:v,root,base},e){
  return `<h1>Revision rounds</h1>
    <div class="rc-columns rr-columns">
      <section class="rr-anchor"><h2>Focus on one change</h2>
        <p>Choose a version you tried. Protect one strength, describe up to three repeatable problems and decide which to tackle first.</p>
        ${v.sources.length?`<form method="get" action="${root}">
          <label>Starting version<select name="source">${v.sources.map(s=>`<option value="${e(s.key)}">${e(s.name)}</option>`).join('')}</select></label>
          <button class="action">Start a round</button>
        </form>`:'<p>Attach a web build or a private video to a revision first. For a game running in another engine, record gameplay on its revision and keep it pinned.</p>'}
        <a href="${base}#revisions">Open revisions →</a>
        <p class="rc-meta">Each round is private. A request can wait for you on this Studio host. It cannot launch an agent, replace a build or publish anything.</p>
      </section>
      <section><h2>Your rounds</h2>
        ${v.history.length?`<ol class="rr-history">${v.history.map(r=>`<li>
          <a href="${root}/${e(r.id)}">${e(r.intent)}</a><p class="rc-meta">${e(r.label)} ·
          ${r.attempts?r.attempts+' reviewed':r.ready?'Ready to try':'Request saved'} · ${at(r.created)}</p></li>`).join('')}</ol>`:
          '<p>Your first round will keep your scores, the original findings and any later comparisons together here.</p>'}
        <nav class="rc-nav" aria-label="Review pages">
          ${v.page>1?`<a href="${root}?page=${v.page-1}">← Newer</a>`:''}
          ${v.more?`<a href="${root}?page=${v.page+1}">Older →</a>`:''}
        </nav>
      </section>
    </div>`;
}

function preview(s,base,e,inline=true) {
  const path=sourcePath(s,base);
  const media=s.kind==='clip'?assetLink(s)+'/versions/'+s.version+'/preview':path+'/preview/media';
  return `<div class="rr-version"><h3>${safe(s.kind)} · ${e(s.label)}</h3>
    ${s.kind!=='web'&&inline?`<video class="review-video" controls playsinline preload="metadata" aria-label="${e(s.label)}" src="${media}">${s.caption?
      `<track kind="captions" src="${path}/preview/captions" srclang="${e(s.caption.language)}" label="${e(s.caption.label)}"${s.caption.burned?'':' default'}>`:''}</video>`:''}
    <nav class="rc-buttons">
    ${s.kind==='web'?`<a class="quiet" href="${path}/play" target="_blank" rel="noopener">Play version ↗</a>
      <a href="${path}/gameplay">Gameplay footage</a>`:s.kind==='clip'?
        `<a href="${assetLink(s)}#version-${s.version}">Recording in Library</a> · <a href="${base}/playtest-trailers/new/${s.version}">Make a trailer</a>`:
        `<a class="quiet" href="${path}/preview" target="_blank" rel="noopener">Watch version ↗</a>`}
    <a href="${base}/canvas?revision=${s.revision}">Open Canvas</a></nav>
    <p class="rc-meta">${s.kind==='web'?'Manifest':'File'} · SHA-256 <code title="${s.sha}">${s.sha.slice(0,12)}</code></p>
  </div>`;
}

function problem(n,items,e){
  const picker=items.length?`<label>Use a finding on this version<select name="finding${n}">
    <option value="">Write a new problem</option>${items.map(v=>`<option value="${e(v.id)}">${e(v.title)}${v.image?' · Screenshot':''}${v.frame_ms==null?'':' · '+(v.frame_ms/1000).toFixed(2)+' s'}</option>`).join('')}</select></label>
    <p class="rc-meta">Leave the fields below empty when you select a finding.</p>`:'';
  const inputs=`${picker}
    <label>Short title<input name="title${n}" maxlength="90" placeholder="Lost the signal"></label>
    <label>How to repeat it and what happened<textarea name="observed${n}" rows="3" maxlength="1300" placeholder="Turn left after the bell. The light disappears."></textarea></label>
    <label>What should happen instead?<textarea name="expected${n}" rows="2" maxlength="400" placeholder="I can still see the reflection."></textarea></label>`;
  return n===1?`<h3>First problem</h3>${inputs}`:`<details><summary>Add problem ${n}</summary>${inputs}</details>`;
}

function begin({root,base,start:v,next,game,voice,capture},e,captureForm){
  const s=v.source;
  return `<h1>What would you improve?</h1>
    <form method="post" action="${root}" class="rc-columns rr-columns rr-start">
      <section class="rr-anchor">
        ${preview(s,base,e)}
        <input type="hidden" name="id" value="${next}">
        <input type="hidden" name="source" value="${s.key}">${formStamp(v)}
        ${area('intent','What do you want your audience to experience?',450,game?'Find the lighthouse on the first crossing.':'Feel the danger before the turn.')}
        ${voice?voiceDraft('intent'):''}
        ${area('strength','One strength to protect',300,'Keep the quiet moment just before the bell.')}
        <h3>Rate this version</h3>${ratings(game,e)}
      </section>
      <section><h2>Where does it break down?</h2>
        <p>Use saved findings or add up to three problems. Each new one goes into Workbench with this version.</p>
        ${capture?'<p><a href="#capture-finding">Capture a frame first ↓</a> · Save it before filling in this form.</p>':''}
        ${[1,2,3].map(n=>problem(n,v.findings,e)).join('')}
        ${confirm('confirm','I tried this version and want to save these observations privately.')}
        <button class="action">Save request</button>
        <p class="rc-meta">This records intent. Pick the change after you save.</p>
      </section>
    </form>
    ${capture?captureForm(s.revision,s.version):''}`;
}

function issue(problem,base,e) {
  const path=base+'/workbench/'+problem.id;
  return `<div class="rr-issue">
    <a href="${path}">${e(problem.title)} →</a>
    ${problem.image?`<a class="rr-frame" href="${path}/image"><img src="${path}/image" loading="lazy" alt="Saved view for ${e(problem.title)}"></a>`:''}
    ${problem.frame_ms!=null?`<a href="${base}/canvas?finding=${problem.id}">Reopen at ${(problem.frame_ms/1000).toFixed(3)} s</a>`:''}
    <p>${e(problem.observed)}</p><p><b>Expected</b> · ${e(problem.expected)}</p>
  </div>`;
}

function register({current:v,game,methods},e,path) {
  const teams=[{name:'Leadership',specialists:studioLeadership},...specialistTeams];
  const lead=game?'game-systems-lead':'cinematics-editorial-lead';
  return `<section class="rr-next"><h2>Choose the first change</h2>
    ${chooseMethod({methods},path,e)}
    <form method="post" action="${path}">${formStamp(v)}
      <label>Start with<select name="primary">
      ${v.issues.map(i=>`<option value="${i.id}">${e(i.title)}</option>`).join('')}</select></label>
      ${methods?.selected?trialFields(methods.selected,e):`<label>Who would you ask?<select name="role">
        ${teams.map(t=>`<optgroup label="${e(t.name)}">${[...(t.lead?[t.lead]:[]),...t.specialists].map(r=>
          `<option value="${r.id}"${r.id===lead?' selected':''}>${e(r.name)}</option>`).join('')}</optgroup>`).join('')}
      </select></label>`}
      ${area('change','One change to try',380,'Leave the reflection visible a little longer.')}
      ${area('test','How will you check it?',360,'Repeat the turn. Can a newcomer find the light?')}
      ${confirm('ready','Mark this change ready for a private test. I will review any task or build separately.')}
      <button class="action" name="action" value="ready">Mark ready</button>
    </form>
  </section>`;
}

function plan(data,path,e){
  const {current:v,base,ask}=data;
  const {role,primary}=v.plan;
  const person=findSpecialist(role);
  const method=roleSkill(role);
  const question=base+'/team/'+role;
  const finding=base+'/workbench/'+primary;
  return `<section class="rr-next">
    <h2>Ready to try</h2>
    <p class="rc-outcome">${e(v.plan.change)}</p>
    <p><b>Check</b> · ${e(v.plan.test)}</p>
    <p><a href="${finding}">First problem · ${e(v.issues.find(i=>i.id===primary).title)}</a></p>
    <details class="rr-role"><summary>${e(person.name)} · ${e(method.title)}</summary>
      <p>${e(method.steps[0])}</p><p>${e(method.check)}</p>
      ${ask?`<p>Open an editable question with the change, protected strength and test. The usual project context and model settings apply if you send it.</p>
        <a class="quiet" href="${question}?round=${v.id}#ask-specialist">Draft a question</a>`:
        `<a href="${question}">Study the specialist’s method</a>`}
    </details>
    ${trialReminder(data.methods,e)}
    ${data.copy?copyActions(data,path,e):'<p class="rc-meta">Your request stays here until you take action. Create a separate version to keep the original available.</p>'}
    ${v.candidates.length?`<form method="get" action="${path}">
      <label>Later version<select name="candidate">${v.candidates.map(c=>`<option value="${c.key}"${c.revision===data.copy?.task?.revision?' selected':''}>${e(c.name)}</option>`).join('')}</select></label>
      <button class="action">Compare versions</button>
    </form>`:`<p>Attach a later ${v.source.kind==='clip'?'gameplay recording':v.source.kind==='web'?'browser build':'video preview'} to compare it here.</p>
      <a class="quiet" href="${base}#revisions">Open revisions</a>`}
  </section>`;
}

function bars(before,after,game) {
  return `<div class="rr-scores">${[['visual','Visuals'],['feel',feeling(game)]].map(([name,label])=>
    `<div><b>${label}</b>
      <p>${before[name]} / 5${after?' → '+after[name]+' / 5':''}</p>
      <meter aria-label="${label} before" min="0" max="5" value="${before[name]}"></meter>
      ${after?`<meter aria-label="${label} after" min="0" max="5" value="${after[name]}"></meter>`:''}
    </div>`).join('')}</div>`;
}


function stage(data,e,player) {
  const {current:v,screens}=data;
  if(v.source.kind==='web'){
    if (!screens) return '';
    return `<div class="rr-stage" hidden>
      <p>Run one build at a time. Switching restarts the game and keeps your notes.</p>
      <div class="rc-buttons">${screens.map((s,i)=>`<button type="button" class="quiet" aria-pressed="false"
        data-rr-side="${i?'Candidate':'Original'}" data-rr-label="${e(s.label)}">Try ${i?'candidate':'original'}
        <template>${player(s,i?'Candidate':'Original')}</template></button>`).join('')}
        <button type="button" class="quiet" data-rr-stop disabled>Stop preview</button>
      </div>
      <p class="rc-meta" aria-live="polite"></p>
      <div data-rr-screen></div>
    </div>`;
  }
  return `<div class="rr-match" hidden>
    <div class="rc-buttons">
      <button class="quiet" type="button" data-rr-time="0">Use original time</button>
      <button class="quiet" type="button" data-rr-time="1">Use candidate time</button>
    </div>
    <p aria-live="polite" class="rc-meta">Pause both at the same time to compare framing and timing.</p>
  </div>`;
}

function comparing(data,path,e){
  const {base,game,current:v,player}=data;
  return `<h1>Did the change work?</h1>
    <p class="rc-outcome">${e(v.plan.test)}</p>
    <p><b>Keep</b> · ${e(v.strength)}</p>
    ${v.source.sha===v.target.sha&&v.source.caption?.sha256!==v.target.caption?.sha256?'<p>Only captions changed. Watch each cut on mute as well.</p>':''}
    <div class="rc-columns rr-columns rr-versions">
      <section><h2>Original</h2>${preview(v.source,base,e)}</section>
      <section><h2>Candidate</h2>${preview(v.target,base,e)}</section>
    </div>
    ${stage(data,e,player)}
    ${gameReport(data,e)}
    <script type="module" src="/review-rounds/player.js"></script>
    <form class="rc-columns rr-columns rr-retest" method="post" action="${path}">
      ${formStamp(v)}<input type="hidden" name="candidate" value="${v.target.key}">
      <section>
        <h2>Repeat each check</h2>
        ${v.issues.map((item,i)=>`<div class="rr-each">
          ${issue(item,base,e)}
          ${pick('result'+(i+1),'Retest · '+e(item.title),retestResults,e)}
          ${area('note'+(i+1),'What happened this time?',500)}
        </div>`).join('')}
      </section>
      <section><h2>Judge the new version</h2>
        ${ratings(game,e)}
        ${pick('kept','Did it preserve the strength?',{yes:'Yes',no:'No',unclear:'Unsure'},e)}
        ${pick('verdict','Which version works better?',comparisonVerdicts,e)}
        ${area('notes','Why this choice?',1200)}
        ${confirm('confirm','I tried both versions. Record this preference and my individual retests in Workbench.')}
        <button class="action" name="action" value="compare">Save review</button>
        <p class="rc-meta">This records one comparison. It leaves both versions and the release decision unchanged.</p>
        <a href="${path}">Back to this round</a>
      </section>
    </form>`;
}

function outcome(data,t,e) {
  const {current:v,base,game}=data;
  return `<section class="rr-outcome" id="review-${t.comparison}">
    <div class="rc-columns"><div>
      <p class="rc-badge">${e(comparisonVerdicts[t.verdict])} · ${at(t.at)}</p>
      <h2>${e(t.source.label)}</h2>
      ${bars(v.before,t.after,game)}
      <p>Strength preserved · ${{yes:'Yes',no:'No',unclear:'Unsure'}[t.kept]}</p>
      <p>${e(t.notes)}</p>
      <p class="rc-meta">${t.qualifies?'Every check passed, the strength survived and at least one score improved without a drop.':
        'Check all problems, both scores, your preference and the protected strength before reusing this approach.'}</p>
      <a href="${base}/comparisons/${t.comparison}">Open version comparison →</a>
      ${methodOutcome(data,t,e)}
    </div><div>
      ${t.issues.map((r,i)=>`<p><a href="${base}/workbench/${r.id}">${e(v.issues[i].title)}</a> ·
        <b>${e(retestResults[r.result])}</b><br>${e(r.notes)}</p>`).join('')}
      ${preview(t.source,base,e,false)}
    </div></div>
  </section>`;
}

function saved(data,e){
  const {root,base,game,current:v}=data;
  const path=root+'/'+v.id;
  if(data.offer)return copyPreview(data,e);
  if(v.target)return comparing(data,path,e);
  return `${v.intent.length<=100?`<h1>${e(v.intent)}</h1>`:`<h1>Review · ${e(v.source.label)}</h1><p class="rc-outcome">${e(v.intent)}</p>`}
    ${!v.available?'<p class="rc-issue">Restore the exact version and its project pin before starting a comparison.</p>':''}
    <div class="rc-columns rr-columns">
      <section class="rr-anchor">
        <h2>${v.plan?'Original version':'Request saved'}</h2>
        <p class="rc-meta">${at(v.created)}</p>
        <p><b>Protect</b> · ${e(v.strength)}</p>
        ${bars(v.before,null,game)}
        ${v.available?preview(v.source,base,e,!v.attempts.length):''}
        <details><summary>Original findings · ${v.issues.length}</summary>
          ${v.issues.map(i=>issue(i,base,e)).join('')}
        </details>
      </section>
      ${!v.available?'':v.plan?plan(data,path,e):register(data,e,path)}
    </div>
    ${v.attempts.map(t=>outcome(data,t,e)).join('')}`;
}

export function roundView(data,e,captureForm,player) {
  const {base,root,project,listing,start}=data;
  const view={...data,player,game:project.media==='game'};
  return `<div class="rc-studio rr-desk">
    <nav class="rc-head"><a href="${base}/workbench">← Workbench</a>
      ${listing?'':`<a href="${root}">Revision rounds</a>`}<a href="${base}">${e(project.title)}</a></nav>
    ${listing?index(view,e):start?begin(view,e,captureForm):saved(view,e)}
  </div>`;
}
