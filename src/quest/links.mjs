// Private links only. Neither project history nor the original source lines
// are included in an exported game.
export function gameLinks(root,rows,e,current){
  if(!rows?.length)return '';
  function item(row){
    const href=root+'/levels/'+row.id+'#quest-opening';
    const count=row.changes.length;
    return `<li>
      <a href="${href}" data-quest-use="${row.id}"><bdi>${e(row.title)}</bdi> · v${row.version} ↗</a>
      <span>Take ${row.scene}${current!==undefined&&current!==row.review?' · Earlier approval':''}${row.build?' · Saved build':''}</span>
      ${count?`<details><summary>${count} game-specific ${count===1?'line':'lines'}</summary>
        ${row.changes.map(line=>`<div><strong>${e(line.name)}</strong>
          <p>Scene · <bdi>${e(line.before)}</bdi></p><p>Quest · <bdi>${e(line.after)}</bdi></p></div>`).join('')}
      </details>`:'<small>Choices and consequences match the take</small>'}
    </li>`;
  }
  const active=rows.filter(r=>r.latest),earlier=rows.filter(r=>!r.latest);
  return `<div class="quest-uses">
    <strong>RPG quests</strong>
    ${active.length?`<ul>${active.map(item).join('')}</ul>`:''}
    ${earlier.length?`<details><summary>Earlier quest versions · ${earlier.length}</summary><ul>${earlier.map(item).join('')}</ul></details>`:''}
  </div>`;
}
