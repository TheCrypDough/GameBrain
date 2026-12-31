import {studyPreview} from './bloodshot/craft-page.mjs';
import {studyTerms} from './bloodshot/craft.mjs';
import { crewMenu } from './team-jobs.mjs';
import { randomUUID } from 'node:crypto';
import { teamModelPanel } from './subscriptions/page.mjs';
import { councilSkillIds, roleSkill } from './role-skills.mjs';
import { practicePage } from './skill-practice.mjs';
import { roleSearch } from './crew-search.mjs';
import { roleAliases, roleTerms } from './crew-vocabulary.mjs';
import { guidedCrewLimit, handoffLeads } from './creative-guide.mjs';
import { specialistMessageLimit } from './specialist-conversations.mjs';
import { deliveryReference } from './delivery-research.mjs';
import { engineReference, findSpecialist, specialistTeams, studioLeadership } from './specialist-roster.mjs';

// These are starting orders the creator can change. No task is drafted
// until the creator sends the brief to the existing Canvas handoff route.
export const lineups = [
  ['First game loop','game-systems-lead','gameplay-designer','controls-designer','level-designer','player-researcher'],
  ['Short film','cinematics-editorial-lead','screenwriter','storyboard-artist','blender-camera-and-shots-specialist','editor','score-composer'],
  ['Playable scene','creative-director','storyboard-artist','gameplay-designer','sound-effects-designer','editor'],
  ['Living character','narrative-worlds-lead','npc-writer','dialogue-specialist','voice-specialist','npc-behavior-engineer','animator'],
  ['Engine problem','engineering-lead','documentation-researcher','forum-researcher','reddit-researcher','open-source-scout','custom-engine-specialist','workarounds-and-fixes-specialist'],
  ['Platform or film delivery','release-distribution-lead','documentation-researcher','forum-researcher','reddit-researcher','open-source-scout','steam-release-specialist','workarounds-and-fixes-specialist'],
  ['Bloodshot frame review','cinematics-editorial-lead','editor','continuity-editor','sound-effects-designer','playable-film-assembly-specialist','film-delivery-specialist'],
  ['Launch plan','marketing-audience-lead','audience-researcher','trailer-and-shorts-producer','store-copywriter','launch-producer']
];

const examples = {
  'First game loop': 'A courier can ring a bell or stay quiet. What changes on the first tap? Give me one rule, a visible response and a test a new player can try.',
  'Short film': 'The ferry leaves with one passenger missing. How can a single shot and an offscreen sound reveal who stayed behind without dialogue? Give me a cut point.',
  'Playable scene': 'Everyone hears the radio say “wait” as control returns. The radio stays on. What extra detail can I discover only by looking behind me? How do we test what happens if I keep looking ahead?',
  'Living character': 'A dock worker recognizes the missing passenger. What will they hide? Give me a short line, how to perform it and one gesture that changes if I ask again.',
  'Engine problem': 'A single button press opens a door twice after a scene change. Which two events should I log? Suggest a minimal reproduction and one reversible change.',
  'Platform or film delivery': 'The bell lands late on the target device. How can we separate an export issue from playback? Give me one comparison and one check for side effects.',
  'Bloodshot frame review': 'At 24 fps the third shot starts at cut frame 120 and the player takes control after frame 155. What should we check in the picture, sound and first input? Include a skip test. Work from these timings alone.',
  'Launch plan': 'Our hook is a rescue where you must slow down to save someone. Who would care, which five seconds prove it and how should we measure interest?'
};

const size = studioLeadership.length + specialistTeams.reduce((n,t)=>n+1+t.specialists.length,0);
const councils = 'Council of Judges Improvement Council independent review';
const hints = ['NPCs','Blender','Bloodshot','Game engine','Voice','Research','Marketing'];

function lineupControls(portable) {
  return `<details class="tr-files" id="team-files"${portable?' open':''}>
    <summary>Save or load a lineup</summary>
    <p id="team-file-summary">One lead and two to six people in order. Only the roles go into the file.</p>
    <button type="button" id="team-file-save" aria-describedby="team-file-summary" disabled>Save lineup</button>
    <label for="team-file-open">Open a lineup file</label>
    <input type="file" accept=".json,application/json" id="team-file-open">
    <p id="team-file-message" role="status"></p>
    <ol id="team-file-preview"></ol>
    <button type="button" id="team-file-use" hidden>Use lineup</button>
    ${portable?'<p>In a project, open <strong>Team → Save or load a lineup</strong> to brief your crew.</p>':
      '<p>Loading a lineup leaves the brief and any film or player cues in place.</p>'}
  </details>`;
}

// These are the installed methods, independent of any private guide or team
// history. Only show examples in the interface, never in a model request.
function methodPreview(id, e, seat = '', base = '') {
  const { title, when, steps, fixedCues, example, check, firstChecks, relatedChecks, handoff } = roleSkill(id);
  const label = seat || 'Skill';
  return `<details class="tr-method"${seat?` data-seat="${id}"`:''}><summary>${e(label)} · ${e(title)}</summary>
    <p>${e(when.replace(/^Use when /u,'Ask when '))}</p>
    ${practicePage(id,e)}
    <dl><dt>Method</dt><dd>${e(steps.join(' '))}</dd>
      ${fixedCues ? `<dt>Fixed film and play cues</dt><dd>${e(fixedCues)}</dd>` : ''}
      <dt>Example</dt><dd>${e(example)}</dd>
      <dt>Review</dt><dd>${e(check)}</dd>
      ${[firstChecks, relatedChecks].filter(Boolean).map(method=>
        `<dt>${method.steps?'Another situation':'Two ways to start'}</dt>
        <dd>${e(method.scope)}${method.steps?`<p>${e(method.steps.join(' '))}</p>`:''}<ul>${method.options.map(({title,test})=>
            `<li><b>${e(title)}</b> · ${e(test)}</li>`).join('')}</ul></dd>`).join('')}
      <dt>Handoff</dt><dd>${e(handoff)}</dd></dl>
    ${studyPreview(id,e,base)}
  </details>`;
}

export function offlineTeam(e,orders='') {
  return renderTeam(null, '', { history: { activity: new Map(), crews: [] },orders }, e);
}

export function studioTeam(project, query, context, e) {
  return renderTeam(project, query, context, e);
}

function renderTeam(project, query, { scope, enabled, latest, history, clients, orders }, e) {
  const portable=project===null;
  const base=portable?'':'/studio/projects/'+project.id;
  const path=portable?'#team-directory':base+'/team';
  const searching=Boolean(query);
  const matches=roleSearch(query);
  const keywords=role=>[roleTerms(role),role.team].join(' ');
  const terms=role=>[keywords(role),role.focus,roleSkill(role.id).title,roleSkill(role.id).practiceTitle,studyTerms(role.id)].join(' ');
  const visible=role=>matches(terms(role));
  const auto=scope?.mode==='yolo';
  const activity=history.activity;
  function member(role) {
    const {id,name,focus}=role;
    const info=activity.get(id);
    const aliases=[roleAliases(role),studyTerms(id)].filter(Boolean).join(' ');
    const signals=[info?.questions && info.questions+(info.questions===1?' question':' questions'),
      info?.guides && info.guides+(info.guides===1?' guide':' guides')].filter(Boolean);
    return `<li data-person="${id}"${engineReference(role)?' data-research="engine"':deliveryReference(role)?' data-research="delivery"':''}${aliases?` data-terms="${e(aliases)}"`:''}>
      <div>${portable?`<b>${e(name)}</b>`:`<a data-name href="${path}/${id}">${e(name)}</a>`}
        ${portable?'':`<small data-service-for="${id}"${clients?.[id]?'':' hidden'}>${e(clients?.[id]?.service??'')}</small>`}${signals.length?`<small>${e(signals.join(' · '))}</small>`:''}
        ${info?.assignments?`<a href="${path}/${id}#crew-work" class="tr-project-jobs">${info.completed} of ${info.assignments} assignment${info.assignments===1?'':'s'} complete →</a>`:''}<p>${e(focus)}</p>${methodPreview(id,e,'',base)}</div></li>`;
  }
  const assigned=portable?[]:[...activity].filter(([id,row])=>row.assignments&&findSpecialist(id))
    .sort(([,a],[,b])=>b.recent-a.recent);
  const heads = studioLeadership.filter(visible);
  const groups = specialistTeams.map(({lead,name,specialists})=>{
    const roles=specialists.filter(visible);
    if (!roles.length && !visible(lead)) return '';
    return `<details class="tr-dept" data-group="${lead.id}"${searching?' open':''}>
      <summary><span>${e(name)}</span><span class="tr-count">${roles.length+1}</span></summary>
      <ul class="tr-members">${member(lead)}${roles.map(member).join('')}</ul></details>`;
  });
  const found=heads.length || groups.some(Boolean) || matches(councils);
  const choices=(title,ids,index)=>`<option value="${index}" data-ids="${ids.join(',')}"${examples[title]?` data-example="${e(examples[title])}"`:''}>${e(title)}</option>`;
  const options=history.crews.map(({lead,members},i)=>choices('Recent '+(i+1)+' · '+findSpecialist(lead).name,
    [lead,...members],'recent-'+i));
  const suggest=lineups.map(([title,...ids],index)=>choices(title,ids,'idea-'+index));
  const recent=history.crews.map(({id,lead,members,state},i)=>`<li>
    <a href="${base}/missions/${id}">Recent ${i+1} · ${e(state)}</a>
    <p>${[lead,...members].map(key=>e(findSpecialist(key).name)).join(' → ')}</p></li>`).join('');

  return `<section class="tr-room" id="studio-team" data-limit="${guidedCrewLimit}">
    <header class="tr-head"><div>
      ${portable?`<p class="cp-brand"><span aria-hidden="true"></span>GameBrain</p>
      <h1>Crew planner</h1>`:`<a class="tr-back" href="${base}#conversation">← ${e(project.title)}</a>
      <h1>Studio team</h1>`}
      <p>${studioLeadership.length} project leads <span>·</span> ${specialistTeams.length} departments <span>·</span> ${size} roles</p>
    </div>${portable?`<div class="cp-intro"><h2>Plan work offline</h2>
      <p>Take a production order to Studio or plan one handoff with a smaller crew.</p></div>`:`<nav aria-label="Project">
      <a href="${base}/workspace/lineups?staff=1">Assemble a crew</a>
      <a href="${base}/canvas">Live Canvas</a>
      <a href="${base}/providers">Providers &amp; models</a>
      <a href="${base}/characters">Live characters</a>
      <a href="${base}/tools">Find open source tools</a>
      <a href="/studio/crew-planner.html" download>Download offline planner ↓</a>
    </nav>`}</header>
    <div class="tr-grid">
      <div class="tr-roster" id="team-directory">
        <form method="get" action="${path}" class="tr-search" role="search" id="team-search">
          <label for="team-query">Find a specialist, department or skill</label>
          <div><input name="q" type="search" id="team-query" value="${e(query)}" placeholder="Try cloth, NPCs or Poly Haven" maxlength="120" autocomplete="off">
          <button type="submit">Find</button></div>
          <label class="tr-deep" hidden data-js><input type="checkbox" id="team-deep"> Search methods and examples</label>
          <div class="tr-hints">${hints.map(label=>`<a href="${portable?path:path+'?q='+encodeURIComponent(label)}" data-filter="${e(label)}">${e(label)}</a>`).join('')}
          <a href="${path}" data-filter="" id="team-clear"${searching?'':' hidden'}>Clear</a></div>
        </form>
        ${portable?orders:''}${crewMenu(base)}${!assigned.length?'':`
        <details id="team-work">
          <summary>Project assignments · ${assigned.length} ${assigned.length===1?'person':'people'}</summary>
          <p>Open a specialist’s work to see what they received and passed on. Newest assignments first.</p>
          <ul>${assigned.map(([id,row])=>`<li><a data-work-person="${e(id)}" href="${path}/${e(id)}#crew-work">
            <strong>${e(findSpecialist(id).name)}</strong><span>${row.completed} of ${row.assignments} complete</span>
          </a></li>`).join('')}</ul>
        </details>`}
        <details id="team-compare" data-js hidden>
          <summary>Compare two roles</summary>
          <p>Compare any two roles. Your crew stays as it is.</p>
          <label for="team-problem">Compare by problem</label>
          <select id="team-problem" autocomplete="off"><option value="" disabled>Custom pair</option></select>
          <div class="tr-pair">${['First role','Second role'].map(label=>`<section><label>${label}
            <select autocomplete="off"></select></label><p class="tr-task" aria-live="polite" hidden></p><details class="tr-work"><summary>Handoff and practice</summary><div class="tr-reference" aria-live="polite"></div></details><button type="button" hidden>Add to crew</button></section>`).join('')}</div>
        </details>
        <div class="tr-bar">
          <p id="team-count" role="status"></p>
          <a class="tr-jump" href="#team-brief" id="team-jump" data-js hidden>Choose a starting team</a>
        </div>
        <div id="team-groups" data-filtered="${searching}">
          ${heads.length?`<section class="tr-heads"><h2>Project leadership</h2><ul class="tr-members">${heads.map(member).join('')}</ul></section>`:''}
          <h2 class="tr-groups-title"${groups.some(Boolean)?'':' hidden'}>Departments</h2>
          ${groups.join('')}
          ${matches(councils)?`<section class="tr-councils" data-terms="${councils}">
            <h2>Review councils</h2>
            <p>The Council of Judges checks a revision independently. The Improvement Council compares their findings and proposes a retest.</p>
            ${methodPreview(councilSkillIds.experience,e,'Audience Experience Judge')}
            ${methodPreview(councilSkillIds.evidence,e,'Production Evidence Judge')}
            ${methodPreview(councilSkillIds.improvement,e,'Improvement Council')}
            ${latest?`<a href="${base}/revisions/${e(latest.id)}/council">Review ${e(latest.label)}</a> · `:''}
            ${portable?'':`<a href="${base}#revisions">${latest?'Choose a revision':'Save a revision to start a review'}</a>`}
          </section>`:''}
          <p id="team-empty"${found?' hidden':''}>No specialists match. Try a craft or a shorter name.</p>
        </div>
      </div>
      <aside class="tr-desk" id="team-brief" aria-labelledby="brief-title">
        <div class="tr-top"><h2 id="brief-title">${portable?'Single handoff':'Your crew'}</h2>
          ${portable?'<a href="#team-files" id="team-save-jump" data-js hidden>Save or load ↓</a>':'<a href="#team-question" data-js hidden>Write brief ↓</a>'}</div>
        ${portable?`<noscript><p>Enable JavaScript to search and assemble your crew offline.</p></noscript>
        <div id="team-compose" data-js hidden>`:`<noscript><p>Open any name to talk to that specialist. Enable JavaScript to brief a crew here.</p></noscript>
        <form id="team-compose" autocomplete="off" data-js hidden action="${base}/canvas" method="post">
          <input type="hidden" name="scopeId" value="${e(scope?.id??'')}">
          <input type="hidden" name="id" value="${randomUUID()}">
          <input type="hidden" name="askTeam" value="yes">`}
          <label for="team-preset">Start with a team</label>
          <div class="tr-seed">
            <select id="team-preset">
              <option value="">Choose a lineup</option>
              ${options.length?`<optgroup label="This project">${options.join('')}</optgroup>`:''}
              <optgroup label="Starting teams">${suggest.join('')}</optgroup>
            </select><button type="button" id="team-load" disabled>Use</button>
          </div>
          <div id="team-engine" hidden>
            <label for="team-platform">Choose your research specialist</label>
            <select id="team-platform"><option value="">Choose a specialist</option></select>
            ${portable?'<p>Select the person who will interpret the research.</p>':`<p>Here the crew plans a test without searching outside Studio.</p>
            <a id="team-study" target="_blank" rel="noopener" hidden>Investigate with sources ↗</a>`}
          </div>
          <div class="tr-example" id="team-example" hidden>
            <h3>A starting question</h3><p id="team-sample"></p>
            ${portable?'':'<button type="button" id="team-example-add">Use this question</button>'}
          </div>
          <label for="team-lead">Lead</label>
          <select id="team-lead" name="handoffLead">
            ${handoffLeads.map(role=>`<option value="${role.id}"${role.id==='project-lead'?' selected':''}>${e(role.name)}</option>`).join('')}
          </select>
          <div class="tr-order-title"><h3>Handoff order</h3><span id="team-size">0 of ${guidedCrewLimit}</span></div>
          <ol id="team-order"></ol>
          <p id="team-guide">Add two to six people. The lead assigns the work and each person sees the last reply.</p>
          <a href="#team-directory" class="tr-edit">Choose people ↑</a>
          <div id="team-people"></div>
          <details id="team-tour" class="tr-tour" hidden>
            <summary>Follow a handoff</summary>
            <label for="team-who">Whose turn?</label>
            <select id="team-who"></select>
            <div aria-live="polite" aria-atomic="true">
              <p id="team-receive"></p>
              <p id="team-contribute"></p>
              <p id="team-give"></p>
            </div>
            <div class="tr-tour-steps">
              <button type="button" id="team-prev">← Back</button>
              <button type="button" id="team-next">Next step →</button>
            </div>
            <small>Example only. The lead assigns the work from your own brief in Studio.</small>
          </details>
          ${lineupControls(portable)}
          ${portable?'</div>':`<label for="team-question">What should they figure out?</label>
          <textarea id="team-question" name="brief" required maxlength="${specialistMessageLimit}" rows="4"
            placeholder="What changes if the player waits? Give me a test I can try."></textarea>
          <label class="tr-split"><input type="checkbox" name="watchPlay" value="yes" id="team-split"> Separate film and player cues</label>
          <fieldset id="team-cues" disabled hidden>
            <legend>Keep these two moments distinct</legend>
            <label>Film cue<input name="filmCue" required maxlength="72" placeholder="At the second bell"></label>
            <label>Player action<input name="playCue" required maxlength="72" placeholder="Only when I look behind me"></label>
          </fieldset>
          ${teamModelPanel(clients,base,e)}
          <p class="tr-disclosure">The project records the brief and replies. Saved decisions and guides apply${clients?', including for roles with subscription models':''}.</p>
          <div id="team-permission">${enabled?`<button id="team-send" type="submit" disabled>${auto?'Start crew now':'Draft mission'}</button>
            <small>${auto?'Scoped YOLO starts this planning mission immediately.':'Review the draft and approve it before anyone starts.'}</small>`:''}</div>
        </form>`}
        <p id="team-alert" role="status"></p>
        ${portable?'':`<div class="tr-setup" id="team-setup"${enabled?' hidden':''}>
          <p><a href="${base}/missions?agents=1#scope" target="_blank" rel="noopener">Configure specialist conversations ↗</a> to send this brief using the assigned text models.</p>
          <button type="button" id="team-check" data-js hidden>Check permissions again</button>
        </div>`}
        ${recent?`<details class="tr-recent"><summary>Previous handoffs</summary><ol>${recent}</ol>
          <small>Reuse an order above. Earlier briefs and replies stay with those missions.</small></details>`:''}
      </aside>
    </div>
    ${portable?'':'<script type="module" src="/team-room.js"></script>'}
  </section>`;
}
