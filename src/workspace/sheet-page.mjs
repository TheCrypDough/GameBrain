const outputURL=(base,item)=>base+'/workspace/'+item.workflow+'/output/'+item.id;

export function sheetShelf(view,base,e){
  const {items,before}=view.sheets;
  return `<section class="ws-history"><div class="ws-line ws-between">
    <h1>Production sheets</h1><a href="${base}/workspace">← Workspace</a></div>
    <p class="ws-caption">Latest working document for each assignment. Open a version to compare, edit or export it.</p>
    ${items.length?`<ol>${items.map(item=>`<li><a href="${outputURL(base,item)}">
      <span class="ws-counter">v${item.version}</span><span dir="auto">${e(item.title)}</span>
      <span class="ws-state">${e(item.created_at.slice(0,10))}</span></a></li>`).join('')}</ol>`:
      `<p>Save a workflow or individual assignment and choose <strong>Production sheet</strong>. Add your own work or use exact specialist proposals.</p>`}
    <div class="ws-line">
      ${view.before?`<a href="${base}/workspace/sheets">Latest</a>`:''}
      ${before?`<a href="?before=${before}">Earlier sheets →</a>`:''}
    </div></section>`;
}

export function sheetFields(editor,e,render){
  const {edition,initial,links}=editor;
  const control=field=>render(field,initial[field.key]??field.initial??'',e);
  return `<div data-sheet-credits="${e(JSON.stringify(links))}"></div>
    ${edition.fields.slice(0,2).map(control).join('')}
    <div class="ws-line">
      <button type="button" data-sheet-expand disabled>Expand all</button>
      <button type="button" data-sheet-fold disabled>Fold all</button>
    </div>
    ${edition.sections.map(({name,fields,job},i)=>`<details class="sh-role" data-sheet-role${i===0?' open':''}>
      <summary>${e(name)}<small data-sheet-count></small></summary>
      <p class="ws-caption ws-pre" dir="auto">${e(job)}</p>
      ${fields.map(control).join('')}
    </details>`).join('')}`;
}

function changes(output,path,e){
  const {fields,previous,sheet,links}=output;
  if(!previous)return '';
  const inputs=[{key:'title',label:'Sheet title'},{key:'purpose',label:'Direction'},
    ...sheet.sections.flatMap(section=>section.fields.map(f=>({...f,label:section.name+' · '+f.label})))];
  const changed=inputs.filter(({key})=>fields[key]!==previous.fields[key]||links[key]?.id!==previous.links[key]?.id);
  const column=(title,value,credit)=>`<div><span class="ws-caption">${title}${credit?' · '+e(credit.name):''}</span>
    <p class="ws-pre" dir="auto">${value?e(value):'—'}</p></div>`;
  return `<details class="sh-compare">
    <summary>Compare with v${output.version-1} · ${changed.length} changed</summary>
    <a href="${path}/output/${previous.id}">Open previous version</a>
    ${changed.map(({key,label})=>`<h3>${e(label)}</h3><div class="sh-pair">
      ${column('Earlier',previous.fields[key],previous.links[key])}
      ${column('This version',fields[key],links[key])}</div>`).join('')}
  </details>`;
}

export function sheetView(output,base,path,e){
  const {title,version,links,fields,sheet}=output,here=outputURL(base,output);
  return `<section class="ws-top">
    <p class="ws-kicker">Production sheet · v${version} · Private</p>
    <h1 dir="auto">${e(title)}</h1>
    ${fields.purpose?`<p class="ws-pre" dir="auto">${e(fields.purpose)}</p>`:''}
    <div class="ws-line">
      ${output.latest===output.id?`<a href="${path}/sheet" class="ws-main">Edit next version →</a>`:
        `<a href="${path}/output/${output.latest}" class="ws-main">Open latest version →</a>`}
      <a href="${here}/brief" class="ws-run">Brief another team →</a>
      <a href="${here}/md" download class="ws-run">Markdown</a>
      <a href="${here}/json" download class="ws-run">JSON</a>
      <a href="${base}/workspace/sheets">Production sheets</a>
      <a href="${path}#outputs">Workflow history</a>
    </div>
    <p class="ws-caption">Exports include your saved text and contributor names. Original mission links stay in Studio.</p>
  </section>
  ${changes(output,path,e)}
  ${sheet.sections.filter(s=>s.fields.some(f=>fields[f.key])).map(section=>`<section class="sh-section">
    <h2><a href="${base}/team/${section.role}">${e(section.name)}</a></h2>
    <dl class="ws-output">${section.fields.filter(f=>fields[f.key]).map(({key,label})=>{
      const link=links[key];
      return `<div><dt>${e(label)}</dt><dd class="ws-pre" dir="auto">${e(fields[key])}</dd>
        <dd><button type="button" data-sc-source="${e(key)}" aria-label="Try on screen · ${e(label)}">Try on screen</button></dd>
        ${link?`<dd><a href="${base}/missions/${link.mission}#task-${link.id}">${e(link.name)} ↗</a></dd>`:''}</div>`;
    }).join('')}</dl>
  </section>`).join('')}`;
}
