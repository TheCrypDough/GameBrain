import {findSpecialist} from '../specialist-roster.mjs';
import {briefTerms,roleAliases} from '../crew-vocabulary.mjs';
import {connectedPlans} from './crew-work-page.mjs';
import {crewStatus,teamStatus,assignmentStatus} from './crew-history-page.mjs';
import {departments} from './staff-store.mjs';
import {promised} from './deliverable.mjs';
import {craftId} from './crafts/index.mjs';
import {briefLimit} from './suggest.mjs';
import {sharedQuestion,optionSummary} from './precise-page.mjs';

const councils=[
  {id:'judges',name:'Council of Judges',focus:'Compare selected answers against your goal and flag disagreements.'},
  {id:'improvement',name:'Improvement Council',focus:'Suggest a focused revision for a judgment you choose.'}
];

function seat(role,leader,base,e){
  const {id,name,focus}=role,craft=craftId(id);
  return `<div class="sc-seat" data-seat="${id}" data-alias="${craft?e(roleAliases(role)):''}">
    <label><input type="checkbox" value="${id}"><span><b>${e(name)}</b>${leader?' · lead':''}
      <small>${e(focus)}</small></span></label>
    ${craft?`<div class="sc-craft"><small>${e(promised(craft))}</small>
      <a href="${base}/team/${id}" target="_blank" rel="noopener" aria-label="Open ${e(name)} skills in a new tab">Skills ↗</a></div>`:''}
    <small data-sc-reason hidden></small></div>`;
}

function section({name,people,lead},base,e,review=false){
  return `<details class="sc-section" data-sc-group="${e(name)}"${review?' data-sc-review':''}>
    <summary><span>${e(name)}</span><span data-sc-count>0 / ${people.length}</span></summary>
    ${review?'':`<div class="ws-line"><button type="button" data-sc-all>Include everyone</button>
      <button type="button" data-sc-none>Clear department</button></div>`}
    ${people.map(role=>seat(role,role.id===lead,base,e)).join('')}
  </details>`;
}

const home=base=>`<a href="${base}/workspace/lineups">← Team lineups</a>`;
export function assemble({copy,solo},base,e){
  const ids=copy?[...copy.parts.flatMap(part=>part.steps.map(key=>key.slice(1))),...copy.reviews]:[];
  return `<form class="sc-desk" data-sc-form data-sc-terms="${e(JSON.stringify(briefTerms))}"
    data-sc-people="${e(JSON.stringify(ids))}" autocomplete="off">
    <div class="ws-line ws-between">${home(base)}<a href="${base}/workspace?meeting=1">Meet the leads →</a></div>
    <h1>${solo?'Ask a crew':copy?'Restaff this crew':'Assemble a crew'}</h1>
    <p>${solo?'Choose people for a fresh opinion. The original specialist is selected. Check the brief and options before sharing. Prior replies, corrections and handoff notes stay behind.':copy?'This makes a separate crew. The original keeps all its assignments.':
      'Start with a list of skills or pick people by department. Each person gets an independent assignment.'}</p>
    <div class="sc-intake">
      <div class="sc-column">
        <label>Roles and skills
          <textarea rows="6" data-sc-list maxlength="24000" spellcheck="false"
            placeholder="NPCs and dialogue&#10;Anime, clothing, lighting&#10;Blender shots and camera&#10;Testing and QA"></textarea></label>
        <div class="ws-line"><button type="button" data-sc-match>Match my list</button>
          <button type="button" data-sc-reset>Clear list and crew</button></div>
        <p class="ws-caption">Only this tab reads your list. Matching replaces the selection. Put exclusions on their own line, such as “No voice”.</p>
      </div>
      <div class="sc-column">
        <label>Crew name<input data-sc-title required maxlength="52" value="${e(copy?.title??'')}" placeholder="Opening sequence"></label>
        <label>Shared brief<textarea data-sc-brief rows="4" required maxlength="${briefLimit}"
          placeholder="What should this crew make? Include a constraint and what success looks like.">${e(copy?.brief??'')}</textarea></label>
        ${sharedQuestion('data-sc-task',copy?.options,e,!!copy?.options)}
        <p class="ws-caption">The Producer can share this brief with the people you choose. Saving creates private lineups. No agents run yet.</p>
      </div>
    </div>
    <div role="alert" data-sc-error></div>
    <div class="sc-strip">
      <div role="status" data-sc-total></div>
      <button type="submit" class="ws-main" data-sc-save disabled>Save crew</button>
    </div>
    <details data-sc-check hidden><summary data-sc-label></summary>
      <p class="ws-caption">Check partial matches too. You can fill gaps by hand below.</p>
      <ol class="sc-rows" data-sc-rows></ol>
    </details>
    <details data-sc-options hidden><summary data-sc-heading></summary>
      <p class="ws-caption">These jobs often go together. Add only the ones you need.</p>
      <div data-sc-extras></div>
      <button type="button" data-sc-more hidden></button>
    </details>
    <div class="sc-find">
      <label>Find a job, skill or department<input type="search" data-sc-search placeholder="Camera, NPCs, Unreal…"></label>
      <label>Show<select data-sc-filter><option value="all">Full roster</option><option value="picked">Selected</option>
        <option value="other">Still available</option></select></label>
    </div>
    <p data-sc-empty hidden>Nothing fits these filters. Clear the search or show the full roster.</p>
    <div class="sc-groups">
      ${departments.map(group=>section(group,base,e)).join('')}
      ${section({name:'Review councils',people:councils},base,e,true)}
    </div>
    <p class="ws-caption">Leads have their own jobs. Select them to include their proposals. Review councils join later, when you have replies to compare.</p>
  </form>`;
}

export function crewBoard(crew,base,e,links,progress){
  const {id,parts,reviews,brief,title}=crew;
  const size=parts.reduce((n,part)=>n+part.steps.length,0);
  const homePath=base+'/workspace/lineups';
  return `<section class="sc-desk">
    <div class="ws-line ws-between">${home(base)}<a href="?crews=1">Saved crews</a><a href="?staff=${id}">Restaff a copy →</a></div>
    <div><p class="ws-kicker">Saved crew · ${size} individual ${size===1?'assignment':'assignments'}</p>
      <h1 dir="auto">${e(title)}</h1></div>
    <p class="sc-brief" dir="auto">${e(brief)}</p>
    ${optionSummary(crew.options,e)}
    ${crew.study?`<a class="ws-line" href="${base}/workspace/${crew.study.source}/${crew.study.editor}?pair=${id}">Open both versions in the editor →</a>`:''}
    ${crewStatus(crew,progress,base)}
    ${connectedPlans(crew,links,base,e)}
    <p>Use Studio call to ask people across departments for independent proposals. Plan a collaboration for connected work. In Crew desk, compare their replies and bring the parts you choose to a lead.</p>
    ${reviews.length?`<p class="sc-tip">Review plan · ${councils.filter(c=>reviews.includes(c.id)).map(c=>c.name).join(' + ')}.
      In Crew replies, select the answers to judge. You can ask for improvements after a judgment.</p>`:''}
    <div class="sc-parts">${parts.map(({id,department,steps},index)=>`<article>
      <h2>${e(department)} <span>${steps.length}</span></h2>
      ${teamStatus(progress.groups[index])}
      <details><summary>Individual assignments</summary>
        <ol>${steps.map((k,i)=>`<li><a href="${homePath}?open=${id}#team-step-${i+1}">${e(findSpecialist(k.slice(1)).name)}</a>
          <small>${crew.options?'Compare both options, explain the trade-off and suggest a test.':e(promised(craftId(k.slice(1))))}</small>${assignmentStatus(progress.groups[index],i,base)}</li>`).join('')}</ol></details>
      <div class="ws-line"><a href="?room=${id}" class="ws-run">Producer room</a>
        <a href="?open=${id}">Lineup</a><a href="?replies=${id}">Crew replies</a></div>
    </article>`).join('')}</div>
  </section>`;
}
