function card({mission,credits,rules,stamp,error},base,current,e){
  const href=base+'/missions/'+mission;
  if(error)return `<p>${e(error)} <a href="${href}" target="_blank" rel="noopener">Review the answers ↗</a></p>`;
  const [material,part,finished]=rules.stock;
  const [,refine,finish,recycle]=rules.moves;
  return `<article class="sy-proposal" data-sy-proposal="${stamp}">
    <div class="sy-line sy-spread"><div>
      <span class="sy-eyebrow" data-sy-credit>${current?'Starting proposal':'Team proposal'}</span>
      <h3 dir="auto">${e(rules.title)}</h3>
    </div>
    <button data-sy-try="${e(JSON.stringify(rules))}">Try crew rules</button></div>
    <p>${refine.pay[0]} ${e(material.name)} → 1 ${e(part.name)} + ${refine.xp} XP.
      ${finish.pay[1]} ${e(part.name)} → 1 ${e(finished.name)} at ${finish.gate} XP.
      Goal of ${rules.goal.items[2]} ${e(finished.name)}.</p>
    ${recycle.gain[0]>=refine.pay[0]?`<p class="sy-warning">Check recycling. Its return covers the full material cost or more while refining earns XP.</p>`:''}
    <details>
      <summary>Review the four assignments</summary>
      <p>The game rejects a full bag or missing items without changing inventory. XP unlocks actions and is never spent. Check any written advice against the playable rules.</p>
      <div class="sy-authors">${credits.map(({specialist,id,items})=>`<section>
        <a href="${href}#task-${id}" target="_blank" rel="noopener">${e(specialist)} ↗</a>
        ${items.map(({label,value,creator})=>`<p>${e(label)}${creator?' · Creator':''} <strong dir="auto">${e(value)}</strong></p>`).join('')}
      </section>`).join('')}</div>
    </details>
  </article>`;
}
export function proposals(base,crew,saved,e){
  if(!crew)return '';
  const source=saved?.origin;
  const other=crew.playable.filter(r=>!source||r.stamp!==source.stamp);
  const list=source?[source,...other]:other;
  return `<div class="sy-proposals">
    ${list.length?`<div class="sy-line sy-spread">
      <p>Each proposal starts a separate playtest. Save to keep your edits.</p>
      <button data-sy="detach" hidden>Start a copy without credit</button></div>
      ${card(list[0],base,!!source,e)}
      ${list.length>1?`<details><summary>Other team runs · ${list.length-1}</summary>
        ${list.slice(1).map(item=>card(item,base,false,e)).join('')}</details>`:''}`:
      `<p>To play a team proposal, send all four standard assignments together from <a href="${base}/workspace/${crew.id}">Balance crafting and progression</a>. Individual drafts and custom work stay available for reference.</p>`}
  </div>`;
}
