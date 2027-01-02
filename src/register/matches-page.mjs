import {randomUUID} from 'node:crypto';
import {kinds} from './store.mjs';
import {comparisonTools} from './takes-page.mjs';
import {readView,viewLabel} from './look.mjs';
import {intents} from './matches.mjs';
import {keeperPage} from './keeper-page.mjs';
import {invite,overview,progress} from './progress.mjs';

const option=(id,label,choice,e)=>`<option value="${e(id)}"${id===choice?' selected':''}>${e(label)}</option>`;
const boardPath=(root,b)=>root+'/content/storyboards/'+b.id+'/'+b.version;
const setLink=(root,id)=>root+'/content/references/'+id+'#review';
const inputs=values=>Object.entries(values).map(([name,v])=>`<input type="hidden" name="${name}" value="${v}">`).join('');
const target=(base,shot)=>base+'/content/references?board='+shot.board+'&amp;version='+shot.version+'&amp;shot='+shot.id;
const slot=(view,s)=>({board:view.board.id,version:view.board.version,id:s.shot.id});
const sequence=(n,e)=>'Shot '+n.number+' · '+e(n.shot.title);
const picks=selection=>'?'+selection.map(s=>'set='+s).join('&amp;');
function asset(view,{entry:r,item},e){
  const f=item.file;
  const url=f?.pinned&&view.available&&f.preview?.startsWith('image/')?
    `/studio/library/assets/${f.asset}/versions/${f.id}/preview`:'';
  return `<div class="mc-asset">
    ${url?`<img src="${url}" alt="${e(r.name+' · '+r.state)}" loading="lazy">`:`<b>${e(kinds[r.role][1])}</b>`}
    <div><a href="${view.root}/content/register/${r.id}#selected">${r.code} · v${r.revision}</a>
      <h4 dir="auto">${e(r.name)} · ${e(r.state)}</h4>
      <p dir="auto">${e(item.cue)||'No cue.'}</p>
      ${!f?.pinned?'<strong class="mc-warn">Original pin missing</strong>':''}
    </div></div>`;
}
function choice(view,s,e){
  const shot=slot(view,s);
  const chosen=s.set?.id??'';
  const planned=chosen&&chosen!==s.take?.reference_id;
  return `<li>
    <div><a href="${boardPath(view.root,view.board)}#shot-${s.shot.id}">${sequence(s,e)}</a>
      <small>${s.take?'Placed '+s.take.slate+(planned?' · Comparing another plan':''):chosen?'Reference plan only':'Choose a set'}</small>
    </div>
    ${s.available.length?`<select name="set" aria-label="References for shot ${s.number}">
      ${option('','No set selected',chosen,e)}
      ${s.available.map((item,i)=>option(item.id,(s.take?.reference_id===item.id?'Placed · ':'')+
        'Set '+(s.available.length-i)+' · '+item.title+' · v'+item.version+' / board v'+item.board_version,chosen,e)).join('')}</select>`:
      '<input type="hidden" name="set" value=""><small>No saved set yet</small>'}
    <div class="mc-links">
      <a href="${chosen?setLink(view.root,chosen):target(view.root,shot)}">${chosen?'Review set':'Add references'}</a>
      <a href="${view.root}/content/takes/${shot.board}/${shot.version}/${shot.id}">Takes →</a>
    </div>
    ${s.checks.length?`<ul class="mc-warn">${s.checks.map(text=>'<li>'+e(text)+'</li>').join('')}</ul>`:''}
  </li>`;
}
const ready=s=>s.shot.video&&!s.missingPin;
function footage(view,e){
  if(!view.available)return '';
  const clips=view.shots.filter(ready);
  if(clips.length<2)return '';
  const options=clips.map(({shot,number})=>{
    const {id,asset_id,start,end}=shot.video;
    return `<option value="${number}" data-clip="/studio/library/assets/${e(asset_id)}/versions/${e(id)}/preview"
      data-start="${start}" data-end="${end}">${number} · ${e(shot.title)}</option>`;
  }).join('');
  return `<link rel="stylesheet" href="/register/takes.css">
    <dialog class="tk mc-screen" data-footage aria-labelledby="footage-heading">
      <div class="tk-monitors">
        <div class="mc-bar">
          <h2 id="footage-heading">Check footage · v${view.board.version}</h2>
          <button class="quiet" type="button" data-close>Close</button>
        </div>
        <div data-crew-cue class="mc-cue" hidden>
          <div aria-live="polite"><b></b><span></span></div>
          <button class="quiet" type="button" data-next-cue>Next check</button>
        </div>
        ${comparisonTools()}
        <div class="tk-grid" data-sides="2">
          ${['A','B'].map((letter,i)=>`<section class="tk-screen" data-side="${i}">
            <label><b>${letter}</b><select aria-label="Shot ${letter}">${options}</select></label>
            <div class="tk-picture"></div>
            <div class="mc-time tk-line">
              <input data-time aria-label="Shot ${letter} time in trim" type="range" min="0" max="1" value="0" step="1" disabled>
              <output aria-live="off"></output>
            </div>
          </section>`).join('')}
          <div data-focus-area hidden role="group" aria-label="Zoomed view. Use the arrow keys to move."></div>
        </div>
        <div class="mc-bar mc-boundary">
          <button type="button" class="quiet" data-boundary aria-label="End of A and start of B">End A · Start B</button>
          <button type="button" class="action" data-stamp hidden>Attach view</button>
        </div>
        <small role="status" data-ready></small>
        <small>Times start at each trim. Light and framing also affect Difference.</small>
      </div>
    </dialog>`;
}

function comparison(view,c,e){
  const {code,reason,from,to,previous,group,history}=c;
  const last=history[0],root=view.root;
  const playable=view.available&&ready(from)&&ready(to);
  const watch=playable&&readView(last?.watch)?last.watch:'';
  const replay=row=>{
    const moment=readView(row.watch);
    if(!moment)return '';
    return `<div class="mc-links mc-watch"><span>${e(viewLabel(moment))}</span>
      ${playable?`<button class="quiet" type="button" data-recall="${e(row.watch)}">Reopen view</button>`:
        '<small>Check both project pins to reopen this view.</small>'}</div>`;
  };
  const crew=row=>`<section class="mc-consult" data-crew="${row.id}" aria-label="Review decision ${row.revision}">
    <div class="mc-links">
      <a href="${root}/canvas?studioWork=continuity.${row.id}">Ask the crew →</a>
      <button type="button" class="quiet" data-responses aria-expanded="false">Show replies</button>
      <a href="${root}/decisions?shot=match.${row.id}">Directing rule →</a>
    </div>
    <div data-advice hidden aria-live="polite"></div>
  </section>`;
  const repair=target(root,slot(view,to))+'&amp;copy='+to.set.id+'&amp;restore='+from.set.id+'&amp;family='+code+'#ref-work';
  const pair=(s,rows)=>`<section><a href="${setLink(root,s.set.id)}">${sequence(s,e)}</a>
    <small>${s.take?.reference_id===s.set.id?s.take.slate:'Plan'} · Set v${s.set.version}</small>
    ${rows.map(r=>asset(view,r,e)).join('')}</section>`;
  return `<article class="mc-change" id="match-${to.number}-${code}">
    <div class="mc-bar"><h3>${code} · ${reason}</h3><strong data-result="${last?.intent||'open'}">${last?intents[last.intent]:'To review'}</strong></div>
    <div class="mc-pair">${pair(from,previous)}${pair(to,group)}</div>
    <div class="mc-links">
      ${playable?`<button class="quiet" type="button" data-check-footage="${from.number},${to.number}">Check footage · ${from.number} → ${to.number}</button>`:''}
      ${c.repair?`<a href="${repair}" data-repair>Try the earlier reference in shot ${to.number} →</a>`:
        '<span>Review the set to check missing or multiple files before replacing a reference.</span>'}
      <a href="${root}/content/takes/${view.board.id}/${view.board.version}/${to.shot.id}">Compare takes</a>
    </div>
    ${last?`<p id="decision-${last.id}" class="mc-note" dir="auto">${e(last.reason)}</p>${replay(last)}${crew(last)}`:''}
    <details data-mc-form ${last?'':'open'}><summary>${last?'Update decision':'Was this intentional?'}</summary>
      <form method="post" action="${view.path}">
        ${inputs({request:randomUUID(),prior:last?.id||'',earlier:from.set.id,later:to.set.id,asset:code,picks:view.picks.join(',')})}
        <label>Decision<select name="intent">${Object.entries(intents).map(([k,v])=>option(k,v,last?.intent??'check',e)).join('')}</select></label>
        <label>Reason<textarea name="reason" rows="2" maxlength="400" required placeholder="The storm starts here. The hem should be wet.">${e(last?.reason||'')}</textarea></label>
        ${playable?`<div class="mc-watch" data-draft-view${watch?'':' hidden'}>
          <input type="hidden" name="watch" value="${e(watch)}">
          <span data-attachment role="status">${watch?e(viewLabel(readView(watch))):''}</span>
          <div class="mc-links">
            <button class="quiet" type="button" data-review-draft>Review</button>
            <button class="quiet" type="button" data-copy-times>Add times to reason</button>
            <button class="quiet" type="button" data-detach>Remove view</button>
          </div>
        </div>`:''}
        <button class="quiet" type="submit">Save decision</button><output role="status"></output>
      </form></details>
    ${history.length>1?`<details><summary>Earlier decisions · ${history.length-1}</summary><ol>
      ${history.slice(1).map(row=>`<li class="mc-note" id="decision-${row.id}">${row.saved.slice(0,10)} · ${intents[row.intent]}<p dir="auto">${e(row.reason)}</p>${replay(row)}${crew(row)}</li>`).join('')}</ol></details>`:''}
  </article>`;
}
function appearances(view,e){
  const order=new Map();
  for(const s of view.shots)for(const [family,rows] of s.groups){
    if(!order.has(family))order.set(family,[]);
    order.get(family).push({s,rows});
  }
  if(!order.size)return '<p>Use a registered costume, character, place or prop in two saved sets to see where it changes.</p>';
  const anchors=new Set(view.changes.map(c=>c.to.number+'-'+c.code));
  return `<section class="mc-track" aria-label="Asset appearances">
    ${Array.from(order,([code,items])=>`<div><b>${code} · ${e(items[0].rows[0].entry.name)}</b><div class="mc-strip">
      ${items.map(({s,rows})=>{
        const change=anchors.has(s.number+'-'+code);
        return `<a ${change?'data-change ':''}href="${change?'#match-'+s.number+'-'+code:setLink(view.root,s.set.id)}">
          <small>Shot ${s.number}${change?' · Changed':''}</small>${rows.map(r=>e(r.entry.state)+' v'+r.entry.revision).join(', ')}</a>`;
      }).join('')}</div></div>`).join('')}
  </section>`;
}
function inspect(view,e){
  const {root,board:b,latest,shots,changes,history}=view;
  const selected=shots.filter(s=>s.set).length;
  const open=changes.filter(c=>!c.history.length||c.history[0].intent==='check').length;
  const fixes=changes.filter(c=>c.history[0]?.intent==='fix').length;
  const issues=shots.filter(s=>s.checks.length).length;
  const previous=new Map();
  for(const note of history)if(!previous.has(note.picks))previous.set(note.picks,note);
  return `<h1>Match shots</h1>
    <div class="mc-links"><a href="${boardPath(root,b)}">${e(b.title)} · Board v${b.version}</a>
      ${latest!==b.version?`<a href="${view.base}/${b.id}/${latest}">Latest board · v${latest} →</a>`:''}
      <a href="${view.base}">All boards</a></div>
    ${progress(view,e)}
    ${footage(view,e)}
    ${invite(view,e)}
    <h2>Continuity</h2>
    <p>Compare planned references in story order. Check the footage yourself. One change can be a clue, another a mistake.</p>
    <div class="mc-tally" data-selection><span><b>${selected}/${shots.length}</b> sets</span><span><b>${open}</b> to review</span>
      <span><b>${fixes}</b> to repair</span><span><b>${issues}</b> shot${issues===1?'':'s'} with checks</span></div>
    <details id="sources"${selected<shots.length||issues||!changes.length?' open':''}><summary>Choose a set for each shot</summary>
      <p>Start with the placed take’s references or the only current set for this shot. Choose a different set to try another plan.</p>
      ${shots.length?`<form method="get" action="${view.path}"><ol class="mc-picks">
      ${shots.map(s=>choice(view,s,e)).join('')}</ol>
      <div class="mc-links"><button class="action">Compare selected sets</button>
        <a href="${view.path}">Reset selection</a></div></form>`:`<a href="${boardPath(root,b)}">Add a shot to the board →</a>`}
    </details>
    <p hidden class="mc-warn" data-stale>Changed selection. Compare selected sets before deciding. To save pending notes, return each selector to its original set.</p>
    <div data-mc-results>
      ${appearances(view,e)}
      ${changes.length?`<h2>Changes to check · ${changes.length}</h2>
        <p>Each decision applies to this pair of reference sets on this board version. A decision never replaces a clip or approves a release.</p>
        ${changes.map(c=>comparison(view,c,e)).join('')}`:
        selected?' <p>No changes between repeated registered assets in this selection. Unregistered items and the contents of the actual footage still need a check.</p>':''}
    </div>
    <div data-mc-history>${previous.size?`<details><summary>Comparisons with decisions · ${previous.size}</summary><ol>
      ${Array.from(previous.values(),note=>`<li><a href="${view.path}${picks(JSON.parse(note.picks))}#decision-${note.id}">${note.asset} · ${intents[note.intent]} · ${note.saved.slice(0,10)}</a>
        <span dir="auto">${e(note.reason)}</span></li>`).join('')}</ol></details>`:''}</div>`;
}

export function matchPage(view,e){
  if(view.screening)return keeperPage(view,e);
  const {root,project,boards}=view;
  return `<link rel="stylesheet" href="/register/matches.css">
    <section class="mc" data-shot-matches>
      <nav class="mc-links"><a href="${root}/content">← ${e(project.title)} · Content Studio</a>
        <a href="${root}/content/register">Asset register</a><a href="${root}/content/takes">Take log</a>
        <a href="${root}/content/storyboards">Storyboards</a></nav>
      ${boards?overview(view,e):inspect(view,e)}
      <script type="module" src="/register/matches.js"></script>
    </section>`;
}
