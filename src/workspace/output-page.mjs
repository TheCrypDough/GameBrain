import {footageLinks} from './trailer-use.mjs';
import {cardDeck} from './card-page.mjs';
import {sheetFields,sheetView} from './sheet-page.mjs';
import {characterRoom} from './dialogue.mjs';
import {fieldList} from './contribution.mjs';
import {editionFor} from './workbench.mjs';

function destination(base,{kind,entity,version}){
  if(kind==='trailer')return base+'/workspace/'+entity+'/make';
  if(kind==='design')return base+'/game-design/'+version;
  if(kind==='board')return base+'/content/storyboards/'+entity+'/'+version;
  if(kind==='fiction')return base+'/manuscript/'+entity;
  return base+'/characters/'+entity+'/studio';
}

const job=(base,item)=>base+'/workspace/'+item.workflow+'/output/'+item.id;
export function makeLink({project,details},base){
  const edition=editionFor(project,details.entry);
  if(!edition)return '';
  return `<a class="ws-run" data-make href="${base}/workspace/${details.entry.id}/make">${edition.title} editor →</a>`;
}

export function outputHistory(view,base,e){
  const {outputs,details}=view;
  if(!outputs?.items.length)return '';
  const {items,before}=outputs;
  return `<section id="outputs" class="ws-saved">
    <div class="ws-line ws-between"><h2>Created here</h2>
    ${editionFor(view.project,details.entry)?`<a href="${base}/workspace/${details.entry.id}/make">${details.entry.plan.key==='trailer'?'Edit latest cards':'Make another'}</a>`:'<a href="'+base+'/workspace/'+details.entry.id+'/sheet">Edit sheet</a>'}</div>
    <ol>${items.map(item=>`<li>
      <a href="${job(base,item)}">${item.kind==='sheet'?'Sheet · ':''}${e(item.title)} · v${item.version}</a>
      <span>${e(item.created_at.slice(0,16).replace('T',' '))} UTC</span>
    </li>`).join('')}</ol>
    ${before?`<a href="${base}/workspace/${details.entry.id}?before=${before}#outputs">Earlier work</a>`:''}
    ${view.before?`<a href="${base}/workspace/${details.entry.id}#outputs">Latest work</a>`:''}
  </section>`;
}

function control(field,value,e){
  const {key,label,rows,max,optional,options,choices,hint,heading}=field;
  const caption=`<span>${e(label)}${optional&&!choices?' <small>Optional</small>':''}</span>`;
  const attrs=`${hint?'aria-describedby="help-'+key+'" ':''}name="${key}" id="write-${key}"${optional?'':' required'}`;
  if(choices)return `<details class="ws-types"><summary>${e(label)} · optional</summary>
    <div class="ws-line">${Object.entries(choices).map(([id,name])=>`<label>
      <input type="checkbox" name="${key}" value="${id}"${value?.includes(id)?' checked':''}>${e(name)}</label>`).join('')}</div>
  </details>`;
  const input=options?`<select ${attrs}>${field.prompt?`<option value="">${e(field.prompt)}</option>`:''}${Object.entries(options).map(([id,name])=>
    `<option value="${id}"${id===value?' selected':''}>${e(name)}</option>`).join('')}</select>`:
    rows===1?`<input dir="auto" ${attrs} maxlength="${max}" value="${e(value)}">`:
      `<textarea dir="auto" ${attrs} rows="${rows}" maxlength="${max}">${e(value)}</textarea>`;
  return `${heading?`<h3>${e(heading)}</h3>`:''}
    <div class="ws-write" data-field="${key}">
      <label for="write-${key}">${caption}</label>
      ${hint?`<p id="help-${key}">${e(hint)}</p>`:''}
      ${input}
      <div class="ws-line ws-between">
        <small data-credit></small>
        <button type="button" data-revert hidden>Undo insert</button>
      </div>
    </div>`;
}

function proposals(editor,e){
  const {edition,source}=editor;
  if(!source.length)return `<p>No specialist drafts yet. Write your own version now or ask the crew from the workflow.</p>`;
  const labels=Object.fromEntries(edition.fields.map(f=>[f.key,f.label]));
  const display=(key,value)=>edition.fields.find(f=>f.key===key)?.options?.[value]??value;
  for(const [key,name] of Object.entries({setup:'opening',turn:'turn',payoff:'consequence'})){
    labels[key]=name+' image';
    labels[key+'Cut']=name+' cut';
  }
  return `${source.length>1?`<label>Compare a crew run<select data-desk-run>${source.map((t,i)=>
    `<option value="${i}">${i===0?'Latest':'Earlier '+i} · ${e(t.title)}</option>`).join('')}</select></label>`:''}
    <p>Fill empty fields or choose a single suggestion. Choosing a filled field replaces it. You can undo the insert.</p>
    ${source.map((group,i)=>{
      const mapped=group.rows.filter(row=>Object.keys(row.values).length);
      const order=edition.order??Object.keys(edition.map);
      const sequence=mapped.slice().sort((a,b)=>order.indexOf(a.shape)-order.indexOf(b.shape)).map(row=>row.id);
      return `<div data-desk-group="${i}"${i?' hidden':''}>
        ${sequence.length?`<button disabled type="button" data-fill="${sequence.join(',')}">Fill empty fields</button>`:''}
        ${group.rows.map(({id,specialist,values,shape,fields,exact,held,fixed})=>{
          const has=Object.keys(values).length;
          return `<details data-proposal="${id}" data-specialist="${e(specialist)}"${has?' open':''}>
            <summary>${e(specialist)}</summary>
            ${Object.entries(values).map(([k,v])=>`<div class="ws-suggestion">
              ${fixed?.includes(k)?'<span class="ws-kicker">Includes creator wording</span>':''}<p dir="auto" class="ws-pre">${e(display(k,v))}</p>
              <button disabled type="button" data-offer="${k}" data-value="${e(v)}">Use for ${e(labels[k])}</button>
            </div>`).join('')}
            ${exact?`<div class="ws-suggestion" data-proposal="${exact.id}" data-specialist="${e(exact.specialist)}">
              <h4>Council wording</h4>
              <p>Compare before inserting. The original proposal may need editing to fit.</p>
              ${Object.entries(exact.values).map(([k,v])=>`<p dir="auto" class="ws-pre">${e(v)}</p>
                <button disabled type="button" data-exact data-offer="${k}" data-value="${e(v)}">Use council wording for ${e(labels[k])}</button>`).join('')}
            </div>`:''}
            <details><summary>${has?'Original and checks':'Read draft'}</summary>
              ${fieldList(shape).map(([k,label])=>`<p class="ws-pre" dir="auto"><strong>${e(label)}${held?.includes(k)?' · Fixed by creator':''}</strong> · ${e(fields[k])}</p>`).join('')}
            </details>
          </details>`;
        }).join('')}
      </div>`;
    }).join('')}`;
}

function saved({output},base,path,e){
  const {edition,kind,fields,links}=output;
  return `<section class="ws-top">
    <span class="ws-kicker">Saved in project · v${output.version}</span><h1>${e(output.title)}</h1>
    <div class="ws-line">
      <a class="ws-main" data-open-native href="${destination(base,output)}">${edition.destination} →</a>
      <a class="ws-run" href="${path}#outputs">Back to workflow</a>
      ${kind==='characters'?`<a class="ws-run" data-visit-game href="${path}/output/${output.id}/meet">Meet in 3D →</a>
        ${fields.choice?.trim()&&fields.return?.trim()?`<a class="ws-run" data-movie-character href="${base}/film-stage?conversation=${output.id}">Meet in a playable film →</a>`:''}
        <a href="${base}/characters">Edit current card</a>`:''}
    </div>
    <p>This copy stays as saved. ${kind==='characters'?'Character studio uses the latest card. ':''}Only unchanged inserts link back to crew drafts. Later edits happen in the project editor.</p>
  </section>
  ${kind==='trailer'?footageLinks(output,base,e)+cardDeck(e,fields):''}
  ${kind==='characters'?characterRoom(output,path,e):''}
  <dl class="ws-output">${edition.fields.map(({key,label,options,choices,heading})=>{
    const value=fields[key],link=links[key];
    const show=choices?value.map(id=>choices[id]).join(', '):options?options[value]:value;
    return show?`<div><dt>${heading?e(heading)+' · ':''}${e(label)}</dt>
      <dd class="ws-pre" dir="auto">${e(show)}</dd>
      ${link?`<dd><a href="${base}/missions/${link.mission}#task-${link.id}">${e(link.name)} ↗</a></dd>`:''}
    </div>`:'';
  }).join('')}</dl>`;
}

export function outputContent(view,base,e){
  const path=base+'/workspace/'+view.details.entry.id;
  if(view.output?.kind==='sheet')return sheetView(view.output,base,path,e);
  if(view.output)return saved(view,base,path,e);
  const {editor,details}=view;
  const {edition,previous,initial,source}=editor;
  const {plan,version}=details.entry;
  return `<div class="ws-top">
    <a href="${path}">← ${e(plan.title)}</a>
    <span class="ws-kicker">Workflow ${version} · Private</span>
    <h1>${edition.title}</h1><p>${edition.intro}</p>
    ${editor.prior?`<p>Editing a copy of <a target="_blank" rel="noopener" href="${path}/output/${editor.prior}">${editor.kind==='trailer'?'cards':'sheet'} v${previous} ↗</a>. Review and save the next version here.</p>`:previous?`<p>Starting from <a target="_blank" rel="noopener" href="${base}/game-design/${previous}">game design v${previous} ↗</a>. Its fields stay in place until you change them.</p>`:''}
    <div class="ws-line">
      <a class="ws-run" href="#fields">${source.length?'Write my own':'Start writing'}</a>
      <button type="button" data-next-missing hidden>Next empty field</button>
      ${source.length?`<a href="#options">Review drafts (${source.reduce((n,t)=>n+t.rows.length,0)})</a>`:''}
      <a href="#finish">Save options</a>
      <span class="ws-kicker" data-progress>${edition.sheet?'Opening sheet…':''}</span>
    </div>
  </div>
  <div class="ws-desk${source.length?'':' ws-manual'}" data-desk>
    <section id="options" class="${source.length?'':'ws-empty-options'}">
      <h2>Working from</h2>
      ${plan.brief?`<details><summary>Your brief</summary><p dir="auto" class="ws-pre">${e(plan.brief)}</p></details>`:''}
      ${proposals(editor,e)}
      <p role="status" data-inserted></p>
      ${source.length?'<a href="#fields">Review fields</a>':''}
    </section>
    <form method="post" data-write="${previous}" id="fields">
      ${editor.kind==='trailer'?cardDeck(e,initial,editor.links):''}
      ${edition.sheet?sheetFields(editor,e,control):edition.fields.map(field=>control(field,initial[field.key]??field.initial??'',e)).join('')}
      <div class="ws-finish" id="finish">
        ${editor.kind==='trailer'?'<a href="#compare">Check both openings ↑</a>':''}
        <p>${edition.consequence}</p>
        <div class="ws-line">
          <button type="submit" class="ws-main"${edition.sheet?' disabled':''}>${edition.action} →</button>
          <button type="button" data-detach hidden>Remove draft links</button>
        </div>
        <p role="alert" data-write-error></p>
      </div>
    </form>
  </div>`;
}
