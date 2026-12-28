import {crewPanel} from '../figure/crew-page.mjs';
import {settings} from './party-roles.mjs';

export function pickQuest({project,base,menu,next},e){
  const {rows,workflow,before}=menu;
  const path=base+'/work/'+workflow;
  return `<div class="pq"><a href="/studio/projects/${project.id}/workspace/${workflow}">← Shared world workflow</a>
    <h1>Choose a quest for the party</h1>
    <div class="pq-lobby"><section><h2>Use a saved quest</h2>
      ${rows.map(r=>`<a class="pq-round" href="${base}/quest/${r.id}?from=${workflow}">
        <strong>${e(r.title)}</strong> <span>v${r.version} →</span></a>`).join('')||
        '<p>No RPG quest saved yet. You can start from the editable map.</p>'}
      ${before?`<a href="${path}/${before}">Older quests →</a>`:''}
    </section><section><h2>Start with an editable map</h2>
      <p>Save a new private quest with seven places, two classes and a choice between two communities. Bring your online team’s rules into its lobby.</p>
      <form action="${path}" method="post"><input type="hidden" name="key" value="${next}">
        <button class="pq-main" type="submit">Save a new quest and set up play</button></form>
    </section></div>
  </div>`;
}
export function controls({crew},e){
  const offers=crew?.runs.flatMap(r=>r.people.flatMap(p=>p.settings))??[];
  return `<div data-pq-options="${e(JSON.stringify(offers))}">
    <input type="hidden" name="sources" value="[]">
    <input type="hidden" name="workflow" value="${crew?.id??''}">
    <div class="pq-fields">
    ${Object.entries(settings).filter(([k])=>k!=='size').map(([key,[label,values]])=>`
      <label>${label}<select name="${key}">${values.map(v=>`<option value="${v}">${v}</option>`).join('')}</select></label>`).join('')}
    </div>
    <p class="pq-read" aria-live="polite" data-pq-summary></p>
  </div>`;
}
export function teamOptions({project,crew},e){
  const root='/studio/projects/'+project.id;
  return `<section class="pq-options">
    ${crew?crewPanel(crew,null,root,e,{object:'party',back:'See rules'})||
      `<a href="${root}/workspace/${crew.id}">Open the team to request party settings →</a>`:
      `<a href="${root}/workspace?job=online">Ask the online team for rules →</a>`}
  </section>`;
}
export function guide({rules,workflow,credits},root,e){
  const names=new Map(credits.map(c=>[c.control,c.name]));
  const {probe}=rules;
  const focus={
    Trade:'Pass one supply. Check that one bag goes down and the other goes up by the same amount.',
    Ballot:rules.size===3?'Vote two against one. Confirm the majority choice appears in every window.':
      'Split the votes. Before the final vote, check who will decide a tie. Confirm the outcome in every window.',
    Rewards:'Collect a reward. Leave the town and return. The reward must stay collected and the XP must be unchanged.'
  }[probe];
  return `<details class="pq-about" data-pq-rules><summary>Rehearsal · ${e(probe)}</summary>
    <p>${focus}</p>
    <dl>${Object.entries(settings).map(([key,[label]])=>`<div class="pq-round"><dt>${label}</dt>
      <dd>${e(String(rules[key]))} ${names.has(key)?' · '+e(names.get(key)):''}</dd></div>`).join('')}</dl>
    ${workflow?`<a href="${root}/workspace/${workflow}">Reopen the team →</a>`:''}
  </details>`;
}
