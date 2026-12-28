import {promoFormats,promoFraming} from '../promo.mjs';

export function footageLinks({id,footage},base,e){
  const {cuts=[],gameplay=[]}=footage??{};
  const row=(kind,url,title,seconds)=>`<li>
    <a href="${base}${e(url)}?cards=${id}#saved-cards">${kind} · ${e(title)} →</a>
    <small>${Number(seconds).toFixed(2)} s</small></li>`;
  return `<details class="ws-use-cards"${cuts.length+gameplay.length?' open':''}>
    <summary>Try these cards on a video</summary>
    ${cuts.length+gameplay.length?`<p>Choose recent footage. In the editor, try opening A or B against the same moment.</p>
      <ul>
        ${cuts.map(v=>row('Film','/content/cuts/'+v.cut_id+'/trailers/'+v.id,v.title,v.durationSeconds)).join('')}
        ${gameplay.map(v=>row('Gameplay','/playtest-trailers/new/'+v.version_id,v.title,v.duration)).join('')}
      </ul>`:'<p>Render a finished cut or pin a gameplay recording first. Return to this version to add the cards.</p>'}
    <div class="ws-line"><a href="${base}/content">Open cuts</a><a href="${base}">Open project</a></div>
  </details>`;
}

export function trailerPicker(project,cards,e){
  const base='/studio/projects/'+project.id+'/workspace';
  const write=`<a href="${base}?job=trailer" rel="noopener" target="_blank">Write with the trailer crew ↗</a>`;
  if(!cards?.rows.length)return `<p class="pt-note">${write}</p>`;
  const options=cards.rows.map(row=>{
    const screen=promoFormats[row.format]+' · '+row.palette+' · '+promoFraming[row.framing]+
      (row.framing==='fill'?' '+row.focus+'%':'');
    return `<option value="${row.id}" data-setup="${e(JSON.stringify({...row,screen}))}">${e(row.title)} · v${row.version} · ${e(row.created_at.slice(0,16).replace('T',' '))} UTC</option>`;
  }).join('');
  return `<details id="saved-cards" class="pt-saved" data-shared-trailer="${base}"${cards.selected?' open':''}>
    <summary>Try saved trailer cards</summary>
    <div hidden data-try-cards>
      <label>Version<select data-card-package>${options}</select></label>
      <div class="pt-copy-options">
        <button type="button" class="quiet" data-take="hook"><b>Try A</b><span dir="auto"></span></button>
        <button type="button" class="quiet" data-take="other"><b>Try B</b><span dir="auto"></span></button>
      </div>
      <p data-card-summary></p>
      <label class="pt-line-choice"><input type="checkbox" data-opening-only>
        Change just the opening line</label>
      <small>Trying a line switches to manual copy. Your trim, credit, footage and sound stay in place.</small>
      <div class="ws-line"><button class="quiet" type="button" data-untry hidden>Undo last try</button>
        <a data-see-cards rel="noopener" target="_blank">See this version ↗</a></div>
      <small role="status" data-tried></small>
    </div>
    ${write}
  </details>`;
}
