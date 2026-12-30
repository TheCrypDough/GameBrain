import {borrowNotice} from './borrow.mjs';
import {compareSaves} from './compare-work.mjs';

// Include the source only on an explicit save. This control never appears
// in a public player or in the exported content.
export function keepWithPiece(back,e){
  if(!back)return '';
  return `<div class="pp-remember" data-piece-origin>
    ${borrowNotice(back,e)}
    ${back.trial?'':`<a href="${e(back.link)}">← Production plan v${back.version}</a>`}
    ${back.piece?`<label><input type="checkbox" checked data-keep-piece value="${e(back.piece)}">Keep this save with the piece</label>`:
      '<small>The piece moved to a linked project. New saves here stay separate.</small>'}
  </div>`;
}

export function savedWork(view,e){
  const {work,selected,base}=view;
  if(!work?.rows.length&&!work?.older)return '';
  const home=base+'/'+selected.plan+'/'+selected.id;
  const [first,...others]=work.rows;
  const entry=row=>`<a class="pp-entry" data-piece-saved="${row.id}" href="${e(row.href)}">
    <div><strong>${e(row.title)}</strong><small>${row.label===row.title?'':e(row.label)+' · '}${e(row.detail)}</small></div>
    <span>Plan v${row.planVersion} · ${e(row.created.slice(0,16).replace('T',' '))} UTC</span>
    ${row.project!==view.active.id?'<small>Original project</small>':''}
  </a>
  <nav aria-label="${e(row.title)} tools" class="pp-quick">
    <a data-open-specialists href="${e(row.href)}#direction-crew">${row.kind==='scene'?'Direct a shot':row.kind==='level'?'Direct the level team':'Frame notes'} ↗</a>
    ${view.latest?`<button type="button" data-record-version="${row.id}" hidden>Record a test</button>`:''}
  </nav>`;
  return `<section class="pp-kept" id="piece-work" aria-labelledby="pp-resume">
    <div class="pp-between"><h3 id="pp-resume">${work.older?'Earlier saves':'Continue this piece'}</h3>
      ${work.older?`<a href="${home}#piece-work">Latest saves</a>`:''}</div>
    ${first?entry(first):'<p>No earlier saves.</p>'}
    ${others.length?`<details ${work.older?'open':''}><summary>More saved versions</summary>
      ${others.map(entry).join('')}</details>`:''}
    ${compareSaves(view,e)}
    ${work.before?`<a class="pp-more" href="${home}?before=${work.before}#piece-work">Earlier saves →</a>`:''}
  </section>`;
}
