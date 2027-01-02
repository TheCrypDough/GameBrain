import {randomUUID} from 'node:crypto';
import {e,formatPostTime,layout} from '../studio-pages.mjs';
import {StudioError} from '../studio-fields.mjs';
import {findingLimits} from '../workbench-store.mjs';
import {results} from './checks.mjs';

function result(base,link,row){
  const {id,finding_id,task_id,advice}=row;
  const follow=finding_id?`<a href="${base}/workbench/${e(finding_id)}">Open Workbench finding →</a>`:
    row.result!=='reproduced'?'':`<details data-finding><summary>Send to Workbench</summary>
      <p>Your team can use the title, your observation above and what you expected on this version. Keep any private details out. The original comment and crew reply stay separate.</p>
      <form method="post" action="${link}/${e(id)}/finding">
        <label>Finding title<input name="title" required maxlength="${findingLimits.title}"></label>
        <label>What should happen instead?<textarea name="expected" required maxlength="${findingLimits.expected}" rows="2"></textarea></label>
        <button class="action">Create finding</button>
      </form>
    </details>`;
  return `<article id="result-${e(id)}" tabindex="-1">
    <div class="finish-stripe"><span>${results[row.result]}</span><span>${e(formatPostTime.format(new Date(row.created_at)))}</span></div>
    <p dir="auto" class="prose">${e(row.observed)}</p>
    ${advice?`<details><summary>Check from ${e(advice.author)}</summary><p dir="auto" class="prose">${e(advice.body)}</p>
      <a href="${base}/missions/${e(advice.mission)}">View crew discussion</a></details>`:
      `<p>${task_id?'Original suggestion unavailable':'My own check'}</p>`}
    ${follow}
  </article>`;
}

function record(base,link,{count,start,page,history}){
  if(!count)return '';
  return `<section id="previous"><h2>My checks · ${count}</h2>
    ${history.map(row=>result(base,link,row)).join('')}
    <div class="finish-line">
      ${page>1?`<a href="${link}?page=${page-1}#previous">Newer checks</a>`:''}
      <span>${start+1}–${start+history.length} of ${count}</span>
      ${start+history.length<count?`<a href="${link}?page=${page+1}#previous">Older checks</a>`:''}
      <a href="#try">Try another check ↑</a>
    </div></section>`;
}

function trial(link,methods){
  return `<form method="post" action="${link}" id="try">
    <input type="hidden" name="id" value="${randomUUID()}">
    ${methods.length?`<fieldset><legend>Which check did you try?</legend>
      <label><input type="radio" name="method" value="own" checked>My own check</label>
      <details open><summary>Recent crew suggestions · ${methods.length}</summary>
        ${methods.map(row=>`<label><input type="radio" name="method" value="${e(row.key)}">
          <span><strong>${e(row.author)}</strong><span dir="auto" class="prose">${e(row.body)}</span></span></label>`).join('')}
      </details>
    </fieldset>`:'<input type="hidden" name="method" value="own">'}
    <fieldset id="outcome"><legend>What happened?</legend>
      ${Object.entries(results).map(([id,label])=>`<label><input type="radio" name="result" value="${id}" required>${label}</label>`).join('')}
    </fieldset>
    <label>What I tried and saw<textarea name="observed" required rows="4" maxlength="${findingLimits.observed}"></textarea></label>
    <p>Private until you choose to make a finding. This saves a personal observation. It doesn’t approve the version.</p>
    <button class="action">Save check</button>
  </form>`;
}

export async function noteCheckRoute([,p,id,checkId],{query,store,request,response,formData,check,page,redirect}){
  const base='/studio/projects/'+p,link=base+'/checks/'+id;
  if(request.method==='POST'&&!query.size){
    const fields=await formData(request,24*1024,checkId?['title','expected']:['id','method','result','observed']);
    check();
    if(checkId)return redirect(response,base+'/workbench/'+store.noteChecks.openFinding(p,id,checkId,fields));
    const saved=store.noteChecks.save(p,id,fields);
    return redirect(response,link+'?show='+saved+'#result-'+saved);
  }
  if(request.method!=='GET'||checkId)throw new StudioError('Choose a check on the original note.',405);
  const show=query.get('show')??undefined;
  if(query.size>1||query.size===1&&show===undefined&&!/^[1-9]\d*$/u.test(query.get('page')??''))
    throw new StudioError('Choose a saved check or a page of checks.');
  const project=store.project(p);
  const state=store.noteChecks.get(p,id,{page:Number(query.get('page')??1),show});
  const {note,methods,count}=state;
  const source={web:'Game',preview:'Film',clip:'Gameplay clip'}[note.source];
  const action=note.source==='web'?'Play original':'Reopen footage';
  return page(response,layout('Check this note',`<article class="finish-desk" data-note-check>
    <header><a href="${base}/finish?revision=${e(note.revision_id)}">← Finish &amp; share · ${e(project.title)}</a>
      <h1>Check this note</h1></header>
    <div class="finish-grid"><aside>
      <div class="finish-stripe"><span>${source}</span>${note.position_ms===null?'':`<span>Marked at ${(note.position_ms/1000).toFixed(3)} s</span>`}</div>
      <h3>${e(note.label)}</h3>
      <p dir="auto" class="prose">${e(note.body)}</p>
      <div class="finish-line"><a class="action" data-original target="_blank" rel="noopener noreferrer" href="${base}/canvas?note=${e(id)}">${action} ↗</a>
        ${count?`<a href="#previous">My checks · ${count}</a>`:''}</div>
      <p>The original opens in another tab. Repeat the action or replay the moment. Come back here to write down what you saw.</p>
      <a href="${base}/canvas?studioWork=retest.${e(id)}">Plan a retest with the crew</a>
    </aside>
    <section>${trial(link,methods)}${record(base,link,state)}</section></div>
  </article>`,'studio'));
}
