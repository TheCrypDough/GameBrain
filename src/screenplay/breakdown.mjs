import {assetCodes,kinds} from '../references/codes.mjs';
import {breakdownSubject} from './breakdown-review.mjs';

const roles=new Map(Object.values(kinds));

export function scriptBreakdown(register,p,script,notes){
  const codes=new Set();
  const scenes=script.scenes.map(({key,heading,body,notes:privateText})=>{
    const script=assetCodes(heading+'\n'+body);
    const privateCodes=notes?assetCodes(privateText):[];
    for(const hit of [...script,...privateCodes])codes.add(hit.code);
    return {key,heading,script,privateCodes};
  });
  const results=register.byCode(p,codes);
  const rows=new Map(),seen=new Map(),families=new Map();
  function record({code,revision},index,source){
    const match=results.get(code);
    const number=revision||match?.latest||0;
    const key=code+'@'+number;
    const family=code.split('-')[0];
    if(!seen.has(code))seen.set(code,new Set());
    if(!families.has(family))families.set(family,new Set());
    seen.get(code).add(number);
    families.get(family).add(code);
    if(!rows.has(key)){
      const asset=match?.versions.get(number);
      rows.set(key,{code,revision:number,role:roles.get(code.slice(0,2)),
        status:match?'version':'unknown',...asset,latest:match?.latest,uses:[]});
    }
    const row=rows.get(key);
    if(row.uses.at(-1)?.index!==index)row.uses.push({index});
    const usage=row.uses.at(-1);
    usage[source]=true;
    if(!revision)usage.follows=true;
  }
  scenes.forEach(({script,privateCodes},i)=>{
    for(const hit of script)record(hit,i,'page');
    for(const hit of privateCodes)record(hit,i,'note');
  });
  for(const row of rows.values()){
    row.revisions=seen.get(row.code).size;
    row.variants=families.get(row.code.split('-')[0]).size;
  }
  return {id:script.id,version:script.version,title:script.title,production:script.id===script.chosen,
    earlier:script.id!==script.latest,notes,rows:[...rows.values()],
    scenes:scenes.map(({key,heading,script,privateCodes})=>({key,heading,coded:!!(script.length+privateCodes.length)}))};
}

export function breakdownPage({breakdown:data,replies=[],url},root,e){
  const script=url+'?script='+data.id,register=root+'/content/register';
  const total=data.rows.length,ready=data.rows.filter(r=>r.status==='ready').length;
  const tagged=data.scenes.filter(s=>s.coded).length;
  const title=data.title+' · v'+data.version;
  const next=script+'&amp;breakdown='+(data.notes?'1':'notes');
  return `<article class="sc-breakdown" data-breakdown="${e(JSON.stringify(data))}">
    <div class="sb-back">
      <a data-to-script href="${script}">← ${e(title)}</a>
      <a data-to-register href="${register}" target="_blank" rel="noopener">Asset register ↗</a>
    </div>
    <header>
      <p>${data.production?'Production script':data.earlier?'Earlier draft':'Saved draft'} · Private</p>
      <h1>Script breakdown</h1>
      <p>Check the files behind each code. Confirm rights before use.</p>
      <div class="sb-tally">
        <span><b>${tagged}/${data.scenes.length}</b> scenes marked</span>
        <span><b>${ready}/${total}</b> pinned</span>
        <span><b>${total-ready}</b> need attention</span>
      </div>
    </header>
    <div class="sb-scope">
      <a class="quiet" href="${next}" data-toggle-notes>${data.notes?'Leave out private notes':'Include codes from private notes'}</a>
      <small>${data.notes?'Includes codes from direction notes. The notes themselves stay in the editor.':'Codes in private direction notes are excluded.'}</small>
    </div>
    ${total?`<details class="sb-team" id="asset-team" data-guide-clear>
      <summary>${replies.length?'Team replies · '+replies.length:'Ask the breakdown team'}</summary>
      <p>Get checks from the Asset Librarian, Continuity Editor and specialists for the most-used asset types.</p>
      <p>Share counts and types ${data.notes?'including marks from private notes':'from the page only'}. The script, names, codes and files stay here. Filters on this page do not narrow the counts.</p>
      <a class="quiet" href="${root}/canvas?studioWork=${breakdownSubject(data.id,data.notes)}">Review team draft →</a>
      ${replies.length?`<small>Latest replies for this version and view. Each check opens the current register results below.</small>
        ${replies.map(({author,body,action})=>`<section>
          <strong>${e(author)}</strong>
          <p dir="auto">${e(body)}</p>
          ${action?`<button type="button" class="quiet" data-team-check="${action.show}" data-type="${e(action.type||'')}">Show · ${e(action.label)}</button>`:''}
        </section>`).join('')}`:''}
    </details>`:''}
    <details class="sb-key" data-guide-clear${total?'':' open'}><summary>How to mark an asset</summary>
      <p>Find the code in your Asset register. For example, use WD01 for a costume, WD01-2 for its second variant and WD01-2 v1 to keep that variant’s first revision. A code without a version follows the latest revision.</p>
      <p>Use Private direction notes to keep codes off the script page. Save your version, then include private codes here. This list checks the words you marked. It cannot spot an unmarked prop or verify what appeared on camera.</p>
    </details>
    <div class="sb-filters">
      <label>Find an asset<input type="search" maxlength="100" placeholder="Code, name or scene"></label>
      <label>Type<select data-role><option value="">All types</option></select></label>
      <label>Show<select data-show>
        <option value="all">All mentions</option>
        <option value="attention">Needs attention</option>
        <option value="ready">Pinned</option>
        <option value="reuse">In several scenes</option>
        <option value="changes">Different variants or revisions</option>
        <option value="latest">Follows latest</option>
      </select></label>
      <button class="quiet" type="button" data-clear>Clear</button>
    </div>
    <p role="status"></p>
    <ol data-entries></ol>
    <button type="button" class="quiet" data-more hidden>Show more</button>
    <details data-uncoded${tagged===data.scenes.length?' hidden':''}>
      <summary>Scenes without codes · ${data.scenes.length-tagged}</summary>
      ${data.scenes.map(({key,coded,heading},i)=>coded?'':`<a href="${script}#scene-${key}">${i+1} · ${e(heading||'Untitled scene')}</a>`).join('')}
    </details>
  </article><script type="module" src="/screenplay/breakdown-client.mjs"></script>`;
}
