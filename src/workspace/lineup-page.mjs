import {editorContent} from './lineup-editors.mjs';
import {answerKinds} from './precise.mjs';
import {optionSummary} from './precise-page.mjs';
import {briefingDesk} from './crew-desk-page.mjs';
import {collaborationPage} from './crew-work-page.mjs';
import {assemble,crewBoard} from './staff-page.mjs';
import {historyContent} from './crew-history-page.mjs';
import {checkPage} from './check-page.mjs';
import {patternPage} from './pattern-page.mjs';
import {reviewHandoff} from './transfer-review-page.mjs';
import {collectedContent} from './collect-page.mjs';
import {producerContent} from './producer-page.mjs';
import {callContent} from './studio-call-page.mjs';
import {reviewContent} from './lead-reviews-page.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';
import {workflows} from './workflows.mjs';
import {briefLimit} from './suggest.mjs';
import {labels,stepLimit,firstPass} from './paths.mjs';
import {orderControls} from './order-page.mjs';

const number=n=>String(n).padStart(2,'0');
const path=(base,id)=>base+'/workspace/lineups?open='+id;
const draft=(base,id,position,from)=>base+'/workspace?stage='+id+'.'+position+(from?'&amp;from='+from:'');
const state={continue:'In progress',changes:'Needs changes',complete:'Completed'};
function assignment({key,work,response}){
  if(key.startsWith('@')){
    const id=key.slice(1),{purpose,check}=roleSkill(id);
    const rule=answerKinds[response];
    return {title:findSpecialist(id).name,solo:true,goal:rule?.goal??purpose,test:rule?.test??check,jobs:[[id,purpose]]};
  }
  return {...workflows.get(key),...work};
}

export function lineupEditor(view,base,e){
  const {copy,kind,piece,targets,selected,idea,excerpt}=view;
  const steps=copy?.rows.map(row=>row.key)??view.team?.steps;
  const title=copy?.title??selected?.name??'';
  const source=selected?`<p>From <a href="${base}/production/${selected.plan}/${piece}">${e(selected.name)}</a>
    · ${e(labels[selected.kind])}. Only the request you write here goes into draft assignments.</p>`:'';
  return `<form class="ln-editor" method="post" data-ln-form
      data-ln-preset="${e(view.team?.key??'')}" data-ln-piece="${piece??''}" data-ln-targets="${e(JSON.stringify(targets??[]))}"
      data-ln-follow="${e(view.follow??'')}" data-ln-pair="${e(view.pair??'')}"
      data-ln-directions="${e(JSON.stringify(copy?.rows.map(row=>row.direction??'')??[]))}"
      data-ln-responses="${e(JSON.stringify(copy?.rows.map(row=>row.response??'')??[]))}"
      data-ln-steps="${e(JSON.stringify(steps??null))}">
    <div class="ln-intent">
      <p class="ws-kicker">${copy?'Fresh copy · original work stays in place':'Producer · private planning'}</p>
      <h2 id="ln-heading">${copy?'Reuse this lineup':'Who should work on this?'}</h2>${source}
      ${view.follow?`<div class="ln-origin" data-ln-origin>
        <a href="${base}/team/${e(view.follow)}">← ${e(findSpecialist(view.follow).name)}</a>
        <p class="ws-caption" data-ln-present role="status"></p>
        <button type="button" data-ln-track hidden>See their assignments ↓</button>
      </div>`:''}
      <details class="ln-rehearse ln-results" data-ln-results>
        <summary>Start with a result</summary>
        <label>Find a team
          <input type="search" autocomplete="off" data-ln-find placeholder="Anime, multiplayer, Unreal…">
        </label>
        <p class="ws-caption" role="status" data-ln-matches></p>
        <label>What do you want to do?
          <select data-ln-result></select>
        </label>
        <div data-ln-example hidden>
          <p class="ws-caption" data-ln-size></p>
          <ol data-ln-preview></ol>
          <p data-ln-outcome></p>
          <button type="button" data-ln-apply>Use this team</button>
          <p class="ws-caption">Replaces the order and format. Your request stays as written. Undo restores the previous order.</p>
        </div>
      </details>
      <details class="ln-rehearse ln-round" data-ln-round${view.pair?' open':''}>
        <summary>Draft, review, revise</summary>
        <p class="ws-caption">Start with a specialist and a second opinion. Use the suggested partner or choose anyone else.</p>
        <div class="ln-pair">
          <label>Who drafts it?
            <input type="search" autocomplete="off" data-round-find-writer placeholder="Search by role">
          </label>
          <select data-round-writer aria-label="Specialist writing the draft"></select>
          <label>Who reviews it?
            <input type="search" autocomplete="off" data-round-find-reviewer placeholder="Search by role">
          </label>
          <select data-round-reviewer aria-label="Specialist reviewing the draft"></select>
        </div>
        <p class="ws-caption" data-round-preview role="status"></p>
        <button type="button" data-round-use disabled>Use these three steps</button>
        <p class="ws-caption">Replaces the order and step directions. Your brief stays here. Undo restores the previous order.</p>
      </details>
      <div class="ln-picked" data-ln-picked hidden>
        <strong data-ln-goal></strong>
        <p data-ln-ask></p>
        <details><summary>How to check the result</summary><p data-ln-check-team></p></details>
      </div>
      <details class="ln-rehearse" data-ln-transfer>
        <summary>Move an order between devices</summary>
        <p class="ws-caption">Keep your request here. For a three-step draft and review, replacing the order adds editable starting directions. Previewing sends nothing. You can undo a change.</p>
        ${orderControls()}
        <a href="/studio/crew-planner.html" download>Get the offline planner ↓</a>
      </details>
      <label>What are you making?
        <select data-ln-kind>${Object.entries(labels).map(([key,name])=>`<option value="${key}"${kind===key?' selected':''}>${e(name)}</option>`).join('')}</select>
      </label>
      ${excerpt?`<div class="ln-excerpt"><label>Private idea
        <textarea data-ln-original rows="5" readonly dir="auto">${e(idea)}</textarea></label>
        <p class="ws-caption">Select up to ${briefLimit} characters to share, or write a shorter request below. Only your request goes to the teams you authorize.</p>
        <button type="button" data-ln-excerpt>Use selected words</button>
        <p role="status" data-ln-hint></p></div>`:''}
      <label>Request for the team
        <textarea dir="auto" rows="4" maxlength="${briefLimit}" required data-ln-brief placeholder="Describe what to make and what the audience should experience.">${e(copy?.brief??(excerpt?'':idea??''))}</textarea>
      </label>
      <p class="ws-caption" data-ln-capacity hidden></p>
      <p class="ws-caption" data-ln-council hidden>When your team has work to show, open Crew replies in Producer room. Choose details for the Council of Judges and Improvement Council to compare.</p>
      <details class="ln-match" data-ln-match hidden${idea&&!excerpt?' open':''}>
        <summary data-ln-match-title>Match teams</summary>
        <p class="ws-caption">Combine outcomes from your request. Matching stays on this device. You can change any step before saving.</p>
        <div data-ln-candidates></div>
        <p role="status" data-ln-match-count></p>
        <details><summary>Preview the order and leads</summary><ol data-ln-match-order></ol></details>
        <button type="button" data-ln-choose class="ws-run">Use this order</button>
        <p class="ws-caption">Replaces the order and format. Undo brings them back. No missions start.</p>
      </details>
      <label>Lineup name<input required dir="auto" maxlength="100" data-ln-title value="${e(title)}"></label>
      <p class="ws-caption">Try a starting order, then add a whole crew or just one person. You can do any step first.</p>
      <div class="ws-line"><button type="button" data-ln-suggest>Suggest steps</button>
        <button type="button" data-ln-undo disabled>Undo</button>
        <button type="button" data-ln-order>View steps ↓</button></div>
      <details class="ln-rehearse" data-ln-short hidden>
        <summary>Try a three-step start</summary>
        <h3 data-ln-project></h3>
        <ol data-ln-options></ol>
        <p data-ln-check></p>
        <button type="button" data-ln-use>Use these three steps</button>
        <p class="ws-caption">Replaces the order. Undo restores it. Your request stays as written.</p>
      </details>
      <p data-ln-info role="status">Loading your roster…</p>
      <button class="ws-main" data-ln-save disabled>Save lineup →</button>
      <p class="ws-caption">Each step opens as a draft. You choose what to share. Saving starts no missions.</p>
      <p role="alert" data-ln-error></p>
    </div>
    <div class="ln-order">
      <div class="ws-line ws-between"><h3 data-ln-heading tabindex="-1">Order of work</h3><span class="ws-caption" data-ln-total></span></div>
      <details class="ln-people ln-rehearse" data-ln-people hidden>
        <summary>Follow a specialist through the project</summary>
        <label>Planned team<select data-ln-who></select></label>
        <p class="ws-caption" data-ln-role></p>
        <div data-ln-duties class="ln-duties"></div>
      </details>
      <div class="ln-tools">
        <label>Find a workflow or a person
          <input type="search" data-ln-search autocomplete="off" placeholder="Anime, NPC, Unreal, fashion…">
        </label>
        <div class="ln-add"><select data-ln-add aria-label="Add to the lineup"></select>
          <button type="button" data-ln-insert disabled>Add</button></div>
        <span class="ws-caption" data-ln-count role="status"></span>
      </div>
      <p class="ws-caption" data-lb-help>Give a step its own focus, especially when the same person appears twice. The common brief still goes to every step.</p>
      <ol data-ln-list aria-label="Proposed order"></ol>
      <p class="ws-caption">Up to ${stepLimit} steps. Repeating a person or workflow gives them a new assignment.</p>
      <button type="button" data-ln-top>Back to the request ↑</button>
    </div>
  </form>`;
}

function rowView(lineup,row,base,e,active){
  const {work,position}=row,info=assignment(row);
  const people=info.solo?answerKinds[row.response]?.label??'Individual assignment':findSpecialist(info.lead).name+' · '+info.jobs.length+' contributors';
  const options=lineup.rows.slice(0,position-1).filter(r=>r.work).reverse();
  const start=draft(base,lineup.id,position,options[0]?.work.id);
  const stateLabel=state[work?.decision]??(work?.mission?'Mission created':work?'Ready to ask':'To prepare');
  return `<li class="ln-item" id="team-step-${position}" data-ln-row="${position}"${active?' data-ln-current':''}>
    <span class="ws-counter">${number(position)}</span>
    <div class="ln-description">
      <div class="ws-line ws-between"><h3>${e(info.title)}</h3>
        <span class="ln-state" data-ln-state="${work?.decision??''}">${stateLabel}</span></div>
      <p class="ws-caption">${e(people)}</p>
      <p>${e(info.goal)}</p>
      ${row.direction?`<p class="ws-pre" dir="auto" data-lb-current><strong>Original direction</strong> · ${e(row.direction)}</p>`:''}
      <details><summary>${info.solo?'View profile and check':'Assignments and check'}</summary>
        ${info.jobs.map(([id,job])=>`<p><a href="${base}/team/${id}">${e(findSpecialist(id).name)}</a>${info.solo?'':' · '+e(job)}</p>`).join('')}
        <p><strong>Check the result</strong> · ${e(info.test)}</p>
      </details>
      <div class="ws-line">
        <a class="${active?'ws-main':'ws-run'}" data-ln-start href="${work?base+'/workspace/'+work.id:start}">${work?'Open workflow '+number(work.version):'Prepare this step'} →</a>
        ${work?.mission?`<a href="${base}/missions/${work.mission}">View mission</a>`:''}
        ${work?`<a href="${base}/workspace/${work.id}#creator-decision">Record a result</a>`:''}
      </div>
      ${options.length||work?`<details class="ln-sources"><summary>${work?'Start a fresh version':'Choose the previous team'}</summary>
        <p class="ws-caption">${work?'The earlier workflow stays saved. ':''}Only fields you select travel to the next team.</p>
        <div class="ws-line"><a href="${draft(base,lineup.id,position)}">Use just the brief</a>
          ${options.map(o=>`<a href="${draft(base,lineup.id,position,o.work.id)}">From ${number(o.position)} · ${e(assignment(o).title)}</a>`).join('')}</div>
      </details>`:''}
    </div>
  </li>`;
}

function current(entry,base,e,parent){
  const {id,rows,source,piece}=entry;
  const pass=firstPass(entry.kind,entry.brief);
  const rehearsal=pass&&rows.length===pass.steps.length&&rows.every((row,i)=>row.key===pass.steps[i]);
  const complete=rows.filter(r=>r.work?.decision==='complete').length;
  const active=rows.find(r=>r.work?.decision==='changes')??rows.find(r=>r.work?.decision!=='complete');
  const count=new Set(rows.flatMap(row=>{
    const {lead,jobs}=assignment(row);
    return [lead,...jobs.map(([id])=>id)].filter(Boolean);
  })).size;
  return `<section class="ln-view">
    <a href="${base}/workspace/lineups">← Team lineups</a>
    ${parent?`<a href="?crew=${parent.id}">All departments · ${e(parent.title)}</a>`:''}
    ${source?`<a href="${base}/production/${source.plan}/${piece}">Production plan · ${e(source.name)}</a>`:''}
    <div class="ws-top">
      <p class="ws-kicker">${e(labels[entry.kind])} · ${count} people</p>
      <h1 dir="auto">${e(entry.title)}</h1><p class="ws-pre" dir="auto">${e(entry.brief)}</p>
      ${optionSummary(entry.options,e)}
      <div class="ws-line">
        <a class="ws-main" data-ln-producer href="${base}/workspace/lineups?room=${id}">Producer room →</a>
        <a class="ws-run" data-ln-editors href="?editors=${id}">Open editors</a>
        ${rows.some(r=>r.work?.mission)?`<a class="ws-run" href="?replies=${id}">Crew replies</a> <a href="?checks=${id}">My checks</a>`:''}
        <span data-ln-completed>${complete} of ${rows.length} completed</span>
        ${active?`<a href="#team-step-${active.position}">Next up · ${e(assignment(active).title)}</a>`:'<span>All results recorded</span>'}
        <a href="${base}/workspace/lineups?copy=${id}">Make a fresh copy</a>
      </div>
      ${rehearsal?`<p class="ln-check" data-ln-proof><strong>${e(pass.title)}</strong> ${e(pass.check)}</p>`:''}
      <p class="ws-caption">Work in any order. Your saved decisions set progress. Drafting, running and publishing are separate.</p>
    </div>
    <ol aria-label="Lineup">${rows.map(row=>rowView(entry,row,base,e,row===active)).join('')}</ol>
  </section>`;
}

export function lineupsContent(view,base,e){
  if(view.editors)return editorContent(view.editors,base,e);
  if(view.archive)return historyContent(view.archive,e);
  if(view.assemble)return assemble(view.assemble,base,e);
  if(view.call)return callContent(view.call,base,e);
  if(view.reviews)return reviewContent(view.reviews,base,e);
  if(view.briefing)return briefingDesk(view.briefing,base,e);
  if(view.connect)return collaborationPage(view.connect,base,e);
  if(view.crew)return crewBoard(view.crew,base,e,view.links,view.progress);
  if(view.handoff)return reviewHandoff(view.handoff,base,e);
  if(view.patterns)return patternPage(view.patterns,e);
  if(view.checks)return checkPage(view.checks,base,e);
  if(view.collected)return collectedContent(view.collected,base,e);
  if(view.desk)return producerContent(view.desk,base,e);
  const {entry,history,piece,before}=view;
  if(entry)return current(entry,base,e,view.crewParent);
  const home=base+'/workspace/lineups',filter=piece?'?piece='+piece:'';
  return `<div class="ln-view">
    ${view.idea?`<a href="${base}/idea">← My idea</a>`:`<a href="${base}/workspace">← Workspace</a>`}
    <h1>Team lineups</h1>
    <p><a data-wp-list href="?patterns=1">My workflows →</a> Reuse steps and handoffs with a new brief.</p>
    ${view.crews?`<div class="ws-line"><a class="ws-run" href="?staff=1">Assemble a crew from a list →</a>
      <a href="?crews=1">All saved crews</a>
      ${view.crews.map(crew=>`<a href="?crew=${crew.id}">${e(crew.title)}</a>`).join('')}</div>`:''}
    ${history?.items.length?`<section class="ws-history">
      <h2>${piece?'Saved for this piece':'Saved lineups'}</h2>
      <ol>${history.items.map(r=>`<li><a href="${path(base,r.id)}"><span class="ws-counter">${number(r.version)}</span>
        <span dir="auto">${e(r.title)}</span><span class="ws-state">${r.count} steps</span></a></li>`).join('')}</ol>
      <div class="ws-line">${before?`<a href="${home}${filter}">Latest</a>`:''}
        ${history.before?`<a href="${home}${filter}${piece?'&amp;':'?'}before=${history.before}">Earlier lineups</a>`:''}</div>
      </section>`:''}
    ${lineupEditor(view,base,e)}
  </div>`;
}

export function stageBar({lineup,position,stage,details},base,e){
  if(!lineup)return '';
  const next=lineup.rows[position],here=lineup.rows[position-1];
  const latest=here.work?.id,stale=details&&latest!==details.entry.id;
  const url=next&&(next.work?base+'/workspace/'+next.work.id:draft(base,lineup.id,next.position,latest));
  return `<nav class="ln-bar ws-line" aria-label="Team lineup">
    <a href="${path(base,lineup.id)}#team-step-${position}">← ${e(lineup.title)}</a>
    <a href="${base}/workspace/lineups?editors=${lineup.id}#editor-step-${position}">Lineup editors</a>
    <span>Step ${position} of ${lineup.rows.length} · ${e(assignment(here).title)}</span>
    ${stage?`<span data-ln-stage="${e(JSON.stringify(stage))}">Private draft${latest?' · new version':''}</span>`:
      stale?`<a href="${base}/workspace/${latest}">View current version</a>`:
      next?`<a data-ln-next href="${url}">Next · ${e(assignment(next).title)} →</a>`:''}
  </nav>`;
}
