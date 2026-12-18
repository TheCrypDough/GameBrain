import { randomUUID } from 'node:crypto';
import { roleSearch } from './crew-search.mjs';
import { roleTerms } from './crew-vocabulary.mjs';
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
  ['Launch plan','marketing-audience-lead','audience-researcher','trailer-and-shorts-producer','store-copywriter','launch-producer']
];

const size = studioLeadership.length + specialistTeams.reduce((n,t)=>n+1+t.specialists.length,0);
const councils = 'Council of Judges Improvement Council independent review';
const hints = ['NPCs','Blender','Game engine','Voice','Research','Marketing'];

export function studioTeam(project, query, { scope, enabled, latest, history }, e) {
  const base='/studio/projects/'+project.id;
  const path=base+'/team';
  const searching=Boolean(query);
  const matches=roleSearch(query);
  const leads=new Set(handoffLeads.map(person=>person.id));
  const terms=role=>[roleTerms(role),role.team,role.focus].join(' ');
  const visible=role=>matches(terms(role));
  const auto=scope?.mode==='yolo';
  const activity=history.activity;
  function member(role) {
    const {id,name,focus}=role;
    const lead=leads.has(id);
    const info=activity.get(id);
    const signals=[info?.questions && info.questions+(info.questions===1?' question':' questions'),
      info?.guides && info.guides+(info.guides===1?' guide':' guides')].filter(Boolean);
    return `<li class="tr-member" data-person="${id}"${engineReference(role)?' data-research="engine"':deliveryReference(role)?' data-research="delivery"':''} data-terms="${e(terms(role))}">
      <div><a href="${path}/${id}">${e(name)}</a>
        ${signals.length?`<small>${e(signals.join(' · '))}</small>`:''}
        <p>${e(focus)}</p></div>
      <div class="tr-select" data-js hidden>
        ${lead?`<button type="button" data-lead aria-label="Make ${e(name)} the lead">Lead</button>`:''}
        <button type="button" data-add aria-label="Add ${e(name)}" aria-pressed="false">Add</button>
      </div></li>`;
  }
  const heads = studioLeadership.filter(visible);
  const groups = specialistTeams.map(({lead,name,specialists})=>{
    const roles=specialists.filter(visible);
    if (!roles.length && !visible(lead)) return '';
    return `<details class="tr-dept" data-group="${lead.id}"${searching?' open':''}>
      <summary><span>${e(name)}</span><span class="tr-count">${roles.length+1}</span></summary>
      <ul class="tr-members">${member(lead)}${roles.map(member).join('')}</ul></details>`;
  });
  const found=heads.length || groups.some(Boolean) || matches(councils);
  const choices=(title,ids,index)=>`<option value="${index}" data-ids="${ids.join(',')}">${e(title)}</option>`;
  const options=history.crews.map(({lead,members},i)=>choices('Recent '+(i+1)+' · '+findSpecialist(lead).name,
    [lead,...members],'recent-'+i));
  const suggest=lineups.map(([title,...ids],index)=>choices(title,ids,'idea-'+index));
  const recent=history.crews.map(({id,lead,members,state},i)=>`<li>
    <a href="${base}/missions/${id}">Recent ${i+1} · ${e(state)}</a>
    <p>${[lead,...members].map(key=>e(findSpecialist(key).name)).join(' → ')}</p></li>`).join('');

  return `<section class="tr-room" id="studio-team" data-limit="${guidedCrewLimit}">
    <header class="tr-head"><div>
      <a class="tr-back" href="${base}#conversation">← ${e(project.title)}</a>
      <h1>Studio team</h1>
      <p>${studioLeadership.length} project leads <span>·</span> ${specialistTeams.length} departments <span>·</span> ${size} roles</p>
    </div><nav aria-label="Project">
      <a href="${base}/canvas">Live Canvas</a>
      <a href="${base}/characters">Characters</a>
      <a href="${base}/tools">Find open source tools</a>
    </nav></header>
    <div class="tr-grid">
      <div class="tr-roster" id="team-directory">
        <form method="get" action="${path}" class="tr-search" role="search" id="team-search">
          <label for="team-query">Find a specialist, department or skill</label>
          <div><input name="q" type="search" id="team-query" value="${e(query)}" placeholder="Try cloth, NPCs or Poly Haven" maxlength="120" autocomplete="off">
          <button type="submit">Find</button></div>
          <div class="tr-hints">${hints.map(label=>`<a href="${path}?q=${encodeURIComponent(label)}" data-filter="${e(label)}">${e(label)}</a>`).join('')}
          <a href="${path}" data-filter="" id="team-clear"${searching?'':' hidden'}>Clear</a></div>
        </form>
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
            ${latest?`<a href="${base}/revisions/${e(latest.id)}/council">Review ${e(latest.label)}</a> · `:''}
            <a href="${base}#revisions">${latest?'Choose a revision':'Save a revision to start a review'}</a>
          </section>`:''}
          <p id="team-empty"${found?' hidden':''}>No specialists match. Try a craft or a shorter name.</p>
        </div>
      </div>
      <aside class="tr-desk" id="team-brief" aria-labelledby="brief-title">
        <div class="tr-top"><h2 id="brief-title">Your crew</h2>
          <a href="#team-question" data-js hidden>Write brief ↓</a></div>
        <noscript><p>Open any name to talk to that specialist. Enable JavaScript to brief a crew here.</p></noscript>
        <form id="team-compose" autocomplete="off" data-js hidden action="${base}/canvas" method="post">
          <input type="hidden" name="scopeId" value="${e(scope?.id??'')}">
          <input type="hidden" name="id" value="${randomUUID()}">
          <input type="hidden" name="askTeam" value="yes">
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
            <p>Here the crew plans a test without searching outside Studio.</p>
            <a id="team-study" target="_blank" rel="noopener" hidden>Investigate with sources ↗</a>
          </div>
          <label for="team-lead">Lead</label>
          <select id="team-lead" name="handoffLead">
            ${handoffLeads.map(role=>`<option value="${role.id}"${role.id==='project-lead'?' selected':''}>${e(role.name)}</option>`).join('')}
          </select>
          <div class="tr-order-title"><h3>Handoff order</h3><span id="team-size">0 of ${guidedCrewLimit}</span></div>
          <ol id="team-order"></ol>
          <p id="team-guide">Add two to six people. The lead assigns the work and each person sees the last reply.</p>
          <a href="#team-directory" class="tr-edit">Choose people</a>
          <label for="team-question">What should they figure out?</label>
          <textarea id="team-question" name="brief" required maxlength="${specialistMessageLimit}" rows="4"
            placeholder="What changes if the player waits? Give me a test I can try."></textarea>
          <label class="tr-split"><input type="checkbox" name="watchPlay" value="yes" id="team-split"> Separate film and player cues</label>
          <fieldset id="team-cues" disabled hidden>
            <legend>Keep these two moments distinct</legend>
            <label>Film cue<input name="filmCue" required maxlength="72" placeholder="At the second bell"></label>
            <label>Player action<input name="playCue" required maxlength="72" placeholder="Only when I turn"></label>
          </fieldset>
          <div id="team-people"></div>
          <p class="tr-disclosure">The brief and replies stay in the project conversation. Saved decisions and guides apply.</p>
          <div id="team-permission">${enabled?`<button id="team-send" type="submit" disabled>${auto?'Start crew now':'Draft mission'}</button>
            <small>${auto?'Scoped YOLO starts this planning mission immediately.':'Review the draft and approve it before anyone starts.'}</small>`:''}</div>
        </form>
        <p id="team-alert" role="status"></p>
        <div class="tr-setup" id="team-setup"${enabled?' hidden':''}>
          <p><a href="${base}/missions?agents=1#scope" target="_blank" rel="noopener">Configure specialist conversations ↗</a> to send this brief using a local text model.</p>
          <button type="button" id="team-check" data-js hidden>Check permissions again</button>
        </div>
        ${recent?`<details class="tr-recent"><summary>Previous handoffs</summary><ol>${recent}</ol>
          <small>Reuse an order above. Earlier briefs and replies stay with those missions.</small></details>`:''}
      </aside>
    </div>
    <script type="module" src="/team-room.js"></script>
  </section>`;
}
