import {gzipSync} from 'node:zlib';
import {workflows} from './workspace/workflows.mjs';

// Only published role IDs and stock job descriptions belong in the
// stand-alone planner. Keep the live project and roster searches local.
const rows=[...workflows.values()].map(({key,title,group,terms,lead,goal,test,jobs})=>
  [key,title,group,terms,lead,goal,test,jobs]);
const data=gzipSync(JSON.stringify(rows),{level:9}).toString('base64');

export function crewMenu(base){
  return `<details id="team-jobs" data-js hidden data-jobs="${data}">
    <summary>Find a workflow <span id="team-job-count">${rows.length}</span></summary>
    <p id="team-job-status" role="status">Opening the workflow list…</p>
    <div id="team-job-menu" hidden>
      <div class="tr-pick">
        <label>Filter by role
          <select id="team-job-person"><option value="">All roles</option></select>
        </label>
        <label>Search workflows
          <input type="search" id="team-job-query" placeholder="Try anime, crafting or Steam" maxlength="120" autocomplete="off">
        </label>
      </div>
      <label>Workflow <select id="team-job-list"></select></label>
      <article id="team-job-body" hidden>
        <h3 id="team-job-title"></h3>
        <p id="team-job-goal"></p>
        <ol id="team-job-order"></ol>
        <b>How to check the work</b><p id="team-job-test"></p>
        <div class="tr-pick">
          <button type="button" id="team-job-use">Use this team</button>
          ${base?`<a data-base="${base}/workspace?job=" id="team-job-open" target="_blank" rel="noopener">Open workflow ↗</a>`:''}
        </div>
        <p class="tr-job-caption">Choosing a team replaces the lead and order. You can edit both.${base?' Open the workflow to draft tasks in a new tab. Nothing is sent.':' Save a lineup to bring these roles into Studio.'}</p>
      </article>
    </div>
  </details>`;
}
