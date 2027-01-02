import {randomUUID} from 'node:crypto';
import {caption,formats,guideFor,mediaFor,suggestOutputs,verdicts} from '../production/plan.mjs';
import {pieceChoices} from '../production/starters.mjs';
import {ideaProduction,sharedRule} from '../production/opening.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {editorFor,stagesFor,suggestStep} from '../production/steps.mjs';

export function privateName({path,project,workingTitle},e){
  const name=workingTitle?.value;
  return `<details class="pj-name">
    <summary>${name?'Edit working title':'Name this project'}</summary>
    <form action="${path}/production/name" method="post">
      <input type="hidden" name="request" value="${randomUUID()}"><input type="hidden" name="prior" value="${e(workingTitle?.id??'')}">
      <label for="pj-title">Private working title</label>
      <input type="text" id="pj-title" name="title" maxlength="120" value="${e(name??'')}" aria-describedby="pj-title-help">
      <p id="pj-title-help">Shown at home and on your Studio floor. The release title stays “${e(project.title)}”.${name?' Clear this field to use the original title.':''}</p>
      <button class="quiet">Save working title</button>
    </form></details>`;
}

const editors={scene:'Film stage',landscape:'Landscape',drawing:'Cel Studio',level:'Level Studio'};
export function productionHome({path,project,idea,productionPlan,pieceSaves,media},e){
  const saved=productionPlan;
  let rows=saved?.outputs??ideaProduction(idea)?.outputs;
  if(!rows&&idea?.body&&!idea.direction&&!idea.intro_mission){
    const [piece]=suggestOutputs(idea.body,'content');
    if(piece&&piece.kind!=='other')rows=[piece];
  }
  if(!rows?.length)return {heading:media,html:''};
  const vision=rows.filter(r=>r.kind==='game').length===1?saved?.vision??idea?.body??'':'';
  const rule=sharedRule(saved);
  const kinds=[...new Set(rows.map(r=>formats[r.kind]))];
  const heading=kinds.slice(0,4).join(' · ')+(kinds.length>4?' + '+(kinds.length-4):'');
  const items=rows.map((row,i)=>{
    const detail=saved?path+'/production/'+saved.id+'/'+row.id:path+'/idea';
    const target=row.project?'/studio/projects/'+row.project:path;
    const [url,label]=editorFor(row,row.project?mediaFor(row.kind):project.media,vision);
    const latest=saved&&pieceSaves?.get(row.id);
    const visual=row.kind!=='book'&&row.kind!=='other';
    const resume=latest?'Resume in '+editors[latest.kind]:label;
    const destination=latest?.href??target+url;
    const fromPitch=idea&&(saved||rows.length===1&&!idea.intro_mission);
    const preview=!latest&&visual&&(saved||fromPitch);
    const setup=preview&&!fromPitch?pieceChoices(saved,row)[0]:null;
    const start=setup?target+setup.path:path+'/idea'+(saved?'#make-'+row.id:'');
    const action=setup?'Try '+setup.label:'Preview from pitch';
    const team=target+'/workspace/lineups?'+(saved&&!row.project?'piece='+row.id:'kind='+row.kind);
    const {crew,first,checks}=guideFor(row);
    const step=saved&&suggestStep(row);
    const hint=row.last?stagesFor(row.kind)[row.last.stage]+' · '+verdicts[row.last.result]:saved&&row.name===formats[row.kind]?
      row.target||row.channel||row.tool||'No tests recorded':caption(row);
    const who=(i+1)+' · '+row.name;
    return `<li class="pj-piece" data-piece="${row.kind}" data-kind="${mediaFor(row.kind)}">
      <div><h3>${e(row.name)}</h3>
        ${latest?`<span class="pj-last">${e(latest.title)} · ${e(latest.label)} · ${e(latest.detail)}</span>`:''}
        <small>${e(hint)}</small></div>
      <div class="pj-links">
        <a href="${e(destination)}" aria-label="${e(resume+' for '+who)}">${e(resume)} <span aria-hidden="true">↗</span></a>
        <a href="${e(team)}" aria-label="${e('Plan crew for '+who)}">Plan crew</a>
        ${step?`<a class="pj-try" href="${e(detail+step.href)}" aria-label="${e(step.action+' '+step.label+' for '+who)}">${step.action} · ${step.label} →</a>`:''}
        ${preview?`<a href="${e(start)}" data-pj-preview aria-label="${e(action+' for '+who)}">${e(action)}</a>`:''}
        ${row.project?`<a href="${target}" aria-label="${e('Linked project for '+who)}">Linked project</a>`:''}
      </div>
      <details><summary aria-label="${e('First steps for '+who)}">First steps</summary>
        <p>${e(row.action||first)}</p>
        <p><strong>Suggested crew</strong> · ${e(crew.map(id=>findSpecialist(id).name).join(' → '))}</p>
        <p><strong>Check</strong> · ${e(row.test||checks[0])}</p>
        ${row.project?'<p>Editors and crew open in the linked project. Your brief and files stay here.</p>':''}
        ${latest?`<a href="${e(target+url)}">Open ${e(label)} separately →</a>`:''}
        <a href="${e(detail)}">${saved?'Open plan and test log':'Review this idea'} →</a>
      </details>
    </li>`;
  });
  return {heading,html:`<section class="pj-pieces" id="pieces" aria-labelledby="pj-pieces">
    <header><h2 id="pj-pieces">${saved?'Your production':'Suggested formats'}</h2>
      <a href="${path}/production${saved?'/'+saved.id+'/'+rows[0].id+'/edit':''}">${saved?'Edit plan · v'+saved.version:'Choose formats'} →</a></header>
    ${rule?`<p><strong>${items.length>1?'Shared rule':'Keep in mind'}</strong> · ${e(rule.body)}</p>`:''}
    <ul>${items.slice(0,4).join('')}</ul>
    ${items.length>4?`<details><summary>Show ${items.length-4} more</summary><ul>${items.slice(4).join('')}</ul></details>`:''}
  </section>`};
}
