import {playerFrom} from './player.mjs';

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
    <p data-ls-player-note>Play outside to follow your actor. The saved browser game includes their appearance. Camera shots and terrain files stay separate.</p>
  </div>`;
}
