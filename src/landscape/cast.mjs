import {playerFrom} from './player.mjs';

export function visitMenu(base,meetings,id,e){
  const link=`<a href="${base}/workspace?job=characters" target="_blank" rel="noopener">Write with the character team ↗</a>`;
  const help=`<a href="${base}/workspace/lineups?make=return" target="_blank" rel="noopener">Build a meeting with memory ↗</a>.
    Review the four steps, then connect the character and companion teams. Choose Try scene in Producer room when their replies are ready.
    For a conversation on its own, ${link}. Open Meet in 3D and save a visit.`;
  if(!meetings.length)return `<details class="ls-guest"><summary>Add a character to meet</summary><p>${help}</p></details>`;
  const rows=meetings.map(item=>{
    const {spec,version,workflow,output}=item;
    const path=base+'/workspace/'+workflow+'/output/'+output+'/meet?version='+item.id;
    const line=spec.graph.nodes.find(row=>row.id===spec.graph.start).line;
    return `<option value="${item.id}" data-open="${path}"${item.id===id?' selected':''}>${e(spec.graph.name)} · v${version} · ${e(line.slice(0,46))}</option>`;
  });
  return `<div class="ls-player">
    <label>Meet at the start
      <select data-ls-visit>
        <option value="">No one</option>
        ${rows.join('')}
      </select>
    </label>
    <p data-ls-visit-note hidden><a target="_blank" rel="noopener" data-ls-visit-edit>Review the visit ↗</a>
      · The browser game will include this character’s appearance, name, playable lines and behavior.
      The recipe, movie and native exports leave them out.</p>
    <details><summary>How to add a character</summary><p>${help}</p></details>
  </div>`;
}

export function castForLand(actors,p,selected){
  const ids=actors.page(p).rows.map(row=>row.id);
  if(selected&&!ids.includes(selected))ids.unshift(selected);
  return ids.map(id=>{
    const take=actors.open(p,id);
    return {name:take.name,version:take.version,player:playerFrom(take)};
  });
}

export function castMenu(base,cast,id,e){
  if(!cast.length)return `<p class="muted"><a href="${base}/actors" target="_blank" rel="noopener">Create a performer ↗</a> to explore in third person.</p>`;
  const rows=cast.map(({name,version,player})=>`<option value="${player.id}"${id===player.id?' selected':''}>${e(name)} · v${version}</option>`).join('');
  return `<div class="ls-player">
    <label>Play as
      <select data-ls-player>
        <option value="">First person</option>
        ${rows}
      </select>
    </label>
    <p>Choose a recent performance. To bring in an older take, open it in <a href="${base}/actors" target="_blank" rel="noopener">Performance Studio ↗</a>.</p>
    <p data-ls-player-note>Play outside to follow your actor. The browser game includes their appearance. You can include the player in the Godot export too.</p>
  </div>`;
}
