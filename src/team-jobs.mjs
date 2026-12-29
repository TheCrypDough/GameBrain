import {gzipSync} from 'node:zlib';
import {specialistTeams,studioLeadership} from './specialist-roster.mjs';
import {workflows} from './workspace/workflows.mjs';
import {suggestConnections} from './workspace/connections/suggest.mjs';

// Only published role IDs and stock job descriptions belong in the
// stand-alone planner. Keep the live project and roster searches local.
// Every role is already present in this same document. Encode indexes
// into the sorted set of stable IDs, independent of the page's locale.
const people=[...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])];
const focus=new Map(people.map(p=>[p.id,p.focus]));
const roles=[...focus.keys()].sort();
function role(id){
  const index=roles.indexOf(id);
  if(index<0)throw Error('Unknown workflow role '+id);
  return index;
}
// An engine's assignment often repeats the role description in this same
// document. Only omit exact matches. The reader recovers them by role ID.
const rows=[...workflows.values()].map(plan=>{
  const {key,title,group,terms,lead,goal,test,jobs}=plan;
  // Store the source position and field label together with its recipient.
  // A position is local to this stock crew, independent of the sorted roster.
  const links=new Map(suggestConnections(plan).map(row=>[row.id,row.read]));
  return [key,title,group,terms,role(lead),goal,test,jobs.map(([id,text])=>[
    role(id),focus.get(id)===text?null:text,
    ...(links.get(id)??[]).map(({from,label})=>[jobs.findIndex(([source])=>source===from),label])
  ])];
});
// Smaller deflate buffers let these short assignments use local Huffman
// trees. Preserve the exact catalog and the browser's standard gzip reader.
const data=gzipSync(JSON.stringify(rows),{level:9,memLevel:6}).toString('base64');

export function crewMenu(base){
  return `<details id="team-jobs" data-js hidden data-jobs="${data}">
    <summary>Find a workflow <span id="team-job-count">${rows.length}</span></summary>
    <p id="team-job-status" role="status">Loading workflows…</p>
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
        <p class="tr-job-caption">Select an incoming field to see who supplies it. These are suggestions for the standard team.</p>
        <ol id="team-job-order"></ol>
        <b>Review</b><p id="team-job-test"></p>
        <div class="tr-pick">
          <button type="button" id="team-job-use">Use this team</button>
          ${base?`<a data-base="${base}/workspace?job=" id="team-job-open" target="_blank" rel="noopener">Open workflow ↗</a>`:''}
        </div>
        <p class="tr-job-caption">Replaces the lead and order. Edit either.${base?' Open the workflow to draft tasks in a new tab. Nothing is sent.':' Save a lineup for Studio.'}</p>
      </article>
    </div>
  </details>`.replace(/\n\s*/gu,'');
}
