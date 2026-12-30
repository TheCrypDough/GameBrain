import {randomUUID} from 'node:crypto';
import {caption,formats,guideFor,mediaFor,stages,verdicts} from '../production/plan.mjs';
import {ideaProduction,sharedRule} from '../production/opening.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {levelDoor} from '../workspace/opening-crew.mjs';

// Open a private editor with the project that actually owns the work.
// Only select a genre from a shared pitch when it fits a single game.
function editor(row,media,vision){
  switch(row.kind){
    case 'book':return ['/manuscript','Manuscript'];
    case 'series':return ['/manuscript/screenplays','Screenplays'];
    case 'film':return ['/film-stage','Film stage'];
    case 'animation':return ['/cels','Cel Studio'];
    case 'feature':return ['/actors','Performance Studio'];
    case 'stopmotion':return ['/content/frames/animate','Light table'];
    case 'interactive':return media==='film'?['/content/playable-film','Playable film']:['/story-lab','Story lab'];
    case 'mmo':return media==='game'?['/harbor','Shared world']:['/content/terrain','Build terrain'];
    case 'vr':case 'ar':return ['/landscape','Landscape'];
    case 'game':return levelDoor([row.name,row.action,vision].join('. '))??['/levels','Level Studio'];
    case 'ad':case 'trailer':case 'short':return ['/content/recordings','Edit recordings'];
    default:return ['/content','Content Studio'];
  }
}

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

export function productionHome({path,project,idea,productionPlan,media},e){
  const saved=productionPlan;
  const rows=saved?.outputs??ideaProduction(idea)?.outputs;
  if(!rows?.length)return {heading:media,html:''};
  const vision=rows.filter(r=>r.kind==='game').length===1?saved?.vision??idea?.body??'':'';
  const rule=sharedRule(saved);
  const kinds=[...new Set(rows.map(r=>formats[r.kind]))];
  const heading=kinds.slice(0,4).join(' · ')+(kinds.length>4?' + '+(kinds.length-4):'');
  const items=rows.map((row,i)=>{
    const detail=saved?path+'/production/'+saved.id+'/'+row.id:path+'/idea';
    const target=row.project?'/studio/projects/'+row.project:path;
    const [url,label]=editor(row,row.project?mediaFor(row.kind):project.media,vision);
    const team=target+'/workspace/lineups?'+(saved&&!row.project?'piece='+row.id:'kind='+row.kind);
    const {crew,first,checks}=guideFor(row);
    const hint=row.last?stages[row.last.stage]+' · '+verdicts[row.last.result]:caption(row);
    const who=(i+1)+' · '+row.name;
    return `<li class="pj-piece" data-piece="${row.kind}" data-kind="${mediaFor(row.kind)}">
      <div><h3>${e(row.name)}</h3><small>${e(hint)}</small></div>
      <div class="pj-links">
        <a href="${e(target+url)}" aria-label="${e(label+' for '+who)}">${e(label)} <span aria-hidden="true">↗</span></a>
        <a href="${e(team)}" aria-label="${e('Plan crew for '+who)}">Plan crew</a>
        ${row.project?`<a href="${target}" aria-label="${e('Linked project for '+who)}">Linked project</a>`:''}
      </div>
      <details><summary aria-label="${e('First steps for '+who)}">First steps</summary>
        <p>${e(row.action||first)}</p>
        <p><strong>Suggested crew</strong> · ${e(crew.map(id=>findSpecialist(id).name).join(' → '))}</p>
        <p><strong>Check</strong> · ${e(row.test||checks[0])}</p>
        ${row.project?'<p>Editors and crew open in the linked project. Your brief and files stay here.</p>':''}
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
