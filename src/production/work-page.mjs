import {roleNames} from '../quest/costume.mjs';
import {borrowNotice} from './borrow.mjs';
import {compareSaves} from './compare-work.mjs';

// Include the source only on an explicit save. This control never appears
// in a public player or in the exported content.
function recastPrompt({kind,take,name,version},link,e){
  const film=kind==='scene';
  const parts=film?[['a','A · Lead'],['b','B · Partner']]:Object.entries(roleNames);
  return `<section class="pp-role" data-recast="${take}">
    <div><strong>Try ${e(name)} · v${version}</strong> <a href="${e(link)}/cast?take=${take}">Change take →</a></div>
    <p>${film?'The shots and dialogue stay with each role. Check the new actor against them.':
      'The role keeps its abilities and choices. Try the new appearance in the game.'}</p>
    <div${film?'':' class="pp-cast-roles"'}>${parts.map(([id,label])=>`<button type="button" data-recast-role="${id}">
        ${film?'':'<canvas width="180" height="232" hidden aria-hidden="true"></canvas>'}${label}</button>`).join('')}
      <button type="button" data-recast-undo hidden>Undo casting</button>
    </div>
    <p data-recast-message role="status"></p>
  </section>`;
}

export function keepWithPiece(back,e){
  if(!back)return '';
  return `<div class="pp-remember" data-piece-origin>
    ${back.recast?recastPrompt(back.recast,back.link,e):''}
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
    <a data-open-specialists href="${e(row.href)}#direction-crew">${row.kind==='rules'?'Review a move':row.kind==='scene'?'Direct a shot':row.kind==='level'?'Direct the level team':row.kind==='landscape'?'Direct the landscape team':'Frame notes'} ↗</a>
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
