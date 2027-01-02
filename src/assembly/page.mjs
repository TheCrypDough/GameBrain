import {randomUUID} from 'node:crypto';
import {draftSubject,draftReturn} from './draft-review.mjs';
import {quickPass} from '../content-shelf-page.mjs';

import {screenTime} from '../content-clock.mjs';

function history(path,{rows,before,more,held},e){
  const keep=held?'&amp;against='+held.id:'';
  const here=before?'='+before:'';
  const home=path+'/content',base=home+'/assembly';
  return `<article class="cs-home as-history">
    <header>
      <div><a class="back" href="${home}">← Content Studio</a><h1>Saved drafts</h1></div>
      <nav aria-label="Drafts"><a href="${home}/footage">Project footage</a><a href="${base}">New sequence →</a></nav>
    </header>
    <p>${rows.length?'Reopen any sequence. Saving your changes keeps both drafts.':
      'No drafts here yet. Add clips in Make a rough cut and choose Save draft.'}</p>
    ${held?`<div class="as-hold"><span>A · Draft ${held.number} · ${e(held.title)}</span>
      <a href="${base}?drafts${here}">Release A</a></div>`:''}
    <ol>${rows.map(row=>`<li>
      <a data-as-resume href="${base}?draft=${row.id}">
        <span>Draft ${row.number}</span><b dir="auto">${e(row.title)}</b>
        <small>${row.count} ${row.count===1?'shot':'shots'} · ${screenTime(row.duration)} · ${row.format==='portrait'?'9:16':'16:9'} · ${row.created.slice(0,10)}</small>
      </a>
      ${held?held.id===row.id?'<span class="as-held">A</span>':`<a class="as-from" data-as-compare href="${base}?pair=${held.id}.${row.id}">Compare with A</a>`:
        `<a class="as-from" data-as-hold href="${base}?drafts${here}&amp;against=${row.id}">Hold as A</a>`}
      ${row.also?`<a class="as-from" href="${base}?origin=${row.id}">Starting edit · ${row.earlier} + ${row.also}</a>`:''}
      ${row.earlier?`<a class="as-from" href="${base}?draft=${row.parent}">From draft ${row.earlier}</a>`:''}
    </li>`).join('')}</ol>
    <nav aria-label="Draft pages">
      ${before?`<a href="${base}?drafts${keep}">Latest drafts</a>`:''}
      ${more?`<a href="${base}?drafts=${rows.at(-1).number}${keep}">Earlier drafts →</a>`:''}
    </nav>
  </article>`;
}

function feedback(path,{at,post,subject,suggestions},e){
  const other=(token,name)=>token?`<a href="${e(path+draftReturn(subject,token))}">${name}</a>`:'';
  return `<section class="as-team" id="draft-team" aria-labelledby="as-replies" data-as-time="${at}">
    <h2 id="as-replies">Crew at ${(+at/1000).toFixed(3)} s</h2>
    ${post?`<nav aria-label="Discussion history">
      ${other(post.older,'← Earlier discussion')}${other(post.newer,'Later discussion →')}
      <a href="${path}/canvas">Canvas</a>
    </nav>
    <details><summary>${post.mission?'Question':'Your note'}</summary><p>${e(post.body)}</p></details>
    ${post.mission?`<p>${suggestions.length?'Try a starting point, then switch edits to judge the change.':'No completed replies yet.'}
      <a href="${path}/missions/${e(post.mission)}">Open assignment</a></p>`:''}
    <div class="as-replies">${suggestions.map(({author,body,trial,why,check})=>`<article>
      <h3>${e(author)}</h3>
      ${trial?`<button type="button" data-as-try="${trial.i}" data-ms="${trial.ms}">Try ${e(trial.label)}</button>
        <p>${e(why)}</p><p><b>Watch for</b> · ${e(check)}</p>`:`<p>${e(body)}</p>`}
    </article>`).join('')}</div>`:'<p>Ask the crew to suggest a starting point for this change.</p>'}
  </section>`;
}

function alternateName({first,last,key}){
  if(!first)return 'Stop at B’s ending';
  const span=first===last?'shot '+first:'shots '+first+'–'+last;
  return key==='end'?'B ending · '+span:'B '+span;
}
function combine(base,pair,choices,b,e){
  const when=n=>(n/1000).toFixed(3)+' s';
  return `<form method="get" action="${base}" target="_blank" rel="noopener" class="as-combine" data-as-combine>
    <input type="hidden" name="pair" value="${pair}">
    <details>
      <summary>Combine drafts · <span data-as-howmany>Keep A</span></summary>
      <p>Start with A and its frame format. Choose complete shots from B. Other moments stay in place. Try the result before saving.</p>
      ${choices.map(item=>`<label>
        <input type="checkbox" name="take" value="${item.key}" data-as-take>
        <span><b>${alternateName(item)}</b> · ${when(item.start)}${item.first?' – '+when(item.end):''}
        ${item.first?`<small>${e(b.shots[item.first-1].title)}${item.last>item.first?' and '+(item.last-item.first)+' more':''}</small>`:''}</span>
      </label>`).join('')}
      <div class="cs-actions">
        <button class="action" type="submit" data-as-combined disabled>Try combined edit ↗</button>
        <button class="quiet" type="button" data-as-reset>Clear</button>
      </div>
    </details>
  </form>`;
}
function comparison(path,{sides,changes,discussed,team,choices},e){
  const base=path+'/content/assembly';
  const [a,b]=sides;
  const pair=a.id+'.'+b.id;
  const current=team?.at??String(changes[0]?.start);
  const ask=at=>path+'/canvas?studioWork='+draftSubject(pair,at);
  const read=at=>path+draftReturn(draftSubject(pair,at));
  const seconds=ms=>(ms/1000).toFixed(3)+' s';
  const details=(side,n)=>'Shot '+n+' · '+side.shots[n-1].title;
  const difference=b.duration-a.duration;
  return `<article class="cs-home as-pair" data-as-pair>
    <header>
      <div><a class="back" href="${base}?drafts">← Saved drafts</a><h1>Compare drafts</h1></div>
      <nav aria-label="Choose an edit">
        ${sides.map((side,i)=>`<a href="${base}?draft=${side.id}">Edit ${i?'B':'A'} · Draft ${side.number} →</a>`).join('')}
      </nav>
    </header>
    <div class="as-sides" role="group" aria-label="Show version">
      ${sides.map((side,i)=>`<button type="button" class="quiet" data-as-view="${i}" aria-pressed="${!i}">
        <span>${i?'B':'A'} · Draft ${side.number} · ${side.format==='portrait'?'9:16':'16:9'}</span>
        <b dir="auto">${e(side.title)}</b><span>${side.count} ${side.count===1?'shot':'shots'} · ${seconds(side.duration)}</span>
      </button>`).join('')}
    </div>
    <div class="as-split">
      <section class="as-pair-tools" aria-label="Edit differences">
        <h2>${difference?'B runs '+seconds(Math.abs(difference))+(difference>0?' longer':' shorter'):'Same running time'}</h2>
        ${a.format!==b.format?'<p>Frame format changed. Both previews show the source picture.</p>':''}
        ${changes.length?`<label>Jump to a change
          <select data-as-changes>${changes.map(({start,reason},i)=>`<option value="${start}"${current===String(start)?' selected':''}
            data-ask="${ask(start)}"${discussed.has(String(start))?` data-post="${e(read(start))}"`:''}>${i+1} · ${seconds(start)} · ${reason}${discussed.has(String(start))?' · Discussed':''}</option>`).join('')}</select>
        </label>
        <div class="cs-actions">
          <button class="quiet" type="button" data-as-jump>At change</button>
          <button class="quiet" type="button" data-as-lead>1 s earlier</button>
        </div>
        <nav class="as-review" aria-label="Discuss this change">
          <a href="${ask(current)}" data-as-ask>Ask the crew</a>
          <a href="${e(read(current))}" data-as-discussion${discussed.has(current)?'':' hidden'}>Latest discussion</a>
        </nav>`:'<p>Same source versions, timing, shot boundaries and take decisions.</p>'}
        <p role="status" data-as-where></p>
        <small>Switch between A and B at the same time. This is a silent preview. Source files and edits stay intact.</small>
      </section>
      <div class="as-watches">
        ${sides.map((side,i)=>`<div data-as-watch="${i}" ${i?'hidden':''}>${quickPass(side.shots,side.duration,e)}</div>`).join('')}
      </div>
    </div>
    ${choices.length?combine(base,pair,choices,b,e):''}
    ${team?feedback(path,team,e):''}
    ${changes.length?`<details class="as-deltas">
      <summary>What changed · ${changes.length} ${changes.length===1?'section':'sections'}</summary>
      <ol>${changes.map(({start,end,a:left,b:right,reason},i)=>`<li>
        <button class="quiet" type="button" data-as-go="${i}">${seconds(start)} – ${seconds(end)} · ${reason}</button>
        <span>A · ${left?e(details(a,left)):'Ended'}</span>
        <span>B · ${right?e(details(b,right)):'Ended'}</span>
      </li>`).join('')}</ol>
    </details>`:''}
  </article><script type="module" src="/assembly/draft-pair.js"></script>`;
}

export function assemblyPage(path,model,e,formats){
  if(model.comparison)return comparison(path,model.comparison,e);
  if(model.history)return history(path,model.history,e);
  const files=model.files.map(v=>`<option data-size="${v.size}" data-title="${e(v.title)}"
    data-media="/studio/library/assets/${e(v.asset_id)}/versions/${e(v.id)}/preview"
    value="${e(v.id)}"${model.first===v.id?' selected':''}>${e(v.title)} · ${e(v.label)}</option>`).join('');
  const back=`<header>
    <div><a class="back" href="${path}/content">← Content Studio</a><h1>Make a rough cut</h1></div>
    <nav aria-label="Rough cut"><a href="${path}/content/assembly?drafts" target="_blank" rel="noopener">Saved drafts ↗</a><a href="${path}/content/footage" target="_blank" rel="noopener">Find footage ↗</a><a href="/studio/library">Library</a><a href="${path}/workspace?job=cut">Plan with the editor ↗</a></nav>
  </header>`;
  if(!files)return `<article class="cs-home">${back}
    <section class="cs-path">
      <h2>Start with footage</h2>
      <p>Pin an MP4 or WebM video to this project in the Library. You can use different moments of the same take.</p>
      <a class="action" href="/studio/library">Open Library →</a>
      <a class="cs-link" href="${path}/content/storyboards">Storyboard first</a>
    </section>
  </article>`;
  return `<article class="cs-home" data-as-room${model.combined?` data-combined="${e(model.combined.origin)}"`:''} data-draft-request="${randomUUID()}"${model.saved?` data-parent="${model.saved.id}"`:''}${model.first?' data-whole':''}${model.draft?` data-selection="${e(JSON.stringify(model.draft))}" data-logged="${e(JSON.stringify(model.labels))}"`:''} data-limits="${e(JSON.stringify(model.limits))}" data-request="${randomUUID()}" data-home="${path}/content">
    ${back}
    <fieldset class="as-desk" data-as-desk>
      <legend>Assemble pinned clips</legend>
      <div class="as-grid">
        <section class="as-left">
          <div data-as-source>
            <label>Pinned video<select data-as-file>${files}</select></label>
            <video data-as-movie preload="metadata" aria-label="Original video, including any source audio" controls playsinline></video>
            <p class="as-clock"><output data-as-current></output><span data-as-duration></span></p>
            <div class="as-marks">
              <label>In · seconds<input type="number" min="0" step="0.001" inputmode="decimal" data-as-start disabled></label>
              <label>Out · seconds<input type="number" min="0.1" step="0.001" inputmode="decimal" data-as-end disabled></label>
              <button type="button" class="quiet" data-as-in disabled>Start here</button>
              <button type="button" class="quiet" data-as-out disabled>End here</button>
            </div>
            <div class="cs-actions">
              <button type="button" class="quiet" data-as-all disabled>Whole clip</button>
              <button type="button" class="quiet" data-as-check disabled>Play trim</button>
              <button type="button" class="action" data-as-add disabled>Add shot</button>
              <button type="button" class="quiet" data-as-cancel hidden>Cancel edit</button>
            </div>
            <p role="status" data-as-tip></p>
            <button class="quiet" type="button" data-as-retry hidden>Check video again</button>
          </div>
          <div data-as-pass hidden>
            <button class="quiet" type="button" data-as-back>← Back to trimming</button>
            ${quickPass([],1,e)}
            <p class="cs-caption">Picture only. Check pacing here. The cut editor keeps the original sound available.</p>
          </div>
        </section>
        <section class="as-edit">
          ${model.combined?`<p data-as-opened>Unsaved edit · Draft ${model.saved.number} with
            ${model.combined.use.map(alternateName).join(', ')} from draft ${model.combined.other}.
            <a href="${path}/content/assembly?pair=${model.combined.pair}" target="_blank" rel="noopener">Original comparison ↗</a></p>`:
            model.saved?`<p data-as-opened>Draft ${model.saved.number}${model.saved.earlier?` · <a href="${path}/content/assembly?draft=${model.saved.parent}" target="_blank" rel="noopener">From draft ${model.saved.earlier} ↗</a> · <a href="${path}/content/assembly?pair=${model.saved.parent}.${model.saved.id}" target="_blank" rel="noopener">Compare drafts ↗</a>`:''}</p>`:model.draft?'<p>From Project footage · Edit, move or remove a shot before saving.</p>':''}
          ${!model.combined&&model.saved?.also?`<nav class="as-origin" aria-label="Combined from">
            <a target="_blank" rel="noopener" href="${path}/content/assembly?draft=${model.saved.alternate}">Other draft ${model.saved.also} ↗</a>
            <a target="_blank" rel="noopener" href="${path}/content/assembly?pair=${model.saved.parent}.${model.saved.alternate}">Original comparison ↗</a>
            <a target="_blank" rel="noopener" data-as-original href="${path}/content/assembly?origin=${model.saved.id}">Starting edit ↗</a>
          </nav>`:''}
          <div class="as-heading"><h2>Sequence</h2><output data-as-count></output></div>
          <p data-as-empty>${model.first&&!model.draft?'Your whole shot is selected. Trim it or add it to start the cut.':'Choose the part of the video you want, then add your first shot. The initial selection is up to three seconds.'}</p>
          <details hidden data-as-repeats class="as-repeats">
            <summary data-as-repeat-count></summary>
            <p>Watch both appearances. Keep an intentional repeat or try a change. Undo brings back the exact trim and take link.</p>
            <ul data-as-matches></ul>
          </details>
          <ol data-as-order aria-label="Ordered shots"></ol>
          <div class="cs-actions">
            <button type="button" class="quiet" data-as-review disabled>Watch sequence</button>
            <button type="button" class="quiet" data-as-undo disabled>Undo</button>
          </div>
          <div class="as-save">
            <label>Cut title<input type="text" maxlength="100" autocomplete="off" data-as-title value="${e(model.saved?.title??'')}"></label>
            <label>Frame format<select data-as-format>${formats}</select></label>
            <div class="cs-actions">
              <button type="button" class="quiet" data-as-draft disabled>${model.saved?'Save new draft':'Save draft'}</button>
              <button type="button" class="action" data-as-save disabled>Create cut</button>
            </div>
            <p>${model.saved?'Save changes as a new draft to keep this version.':'Save a draft to resume later on any signed-in device.'} Create cut opens a separate timeline.</p>
          </div>
        </section>
      </div>
    </fieldset>
    <p data-as-status role="status"></p>
  </article><script type="module" src="/assembly/desk.mjs"></script>`;
}
