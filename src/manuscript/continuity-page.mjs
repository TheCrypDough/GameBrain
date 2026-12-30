import {kinds,media,maxLinked} from './continuity.mjs';
import {challengePanel,creditLine} from './challenge-page.mjs';

const entry=(url,id)=>url+'?ref='+id+'#reference';
const pick=(url,id)=>url+'?after='+id+'#reference';
const title=(x,e)=>e(x.name)+' · v'+x.version;
const caption=x=>kinds[x.kind][0]+' · '+media[x.medium];

function shelf({url,items,row,active,openSetups},e){
  const setups=new Set(openSetups.map(x=>x.pick));
  const flagged=active.filter(r=>r.issue).length;
  return `<aside class="ct-shelf" aria-label="References">
    <div class="ms-line"><strong>My references</strong><a href="${url}#reference">+ New</a></div>
    ${items.length?`<label class="ct-search">Find a name, topic or line<input type="search" data-ct-search autocomplete="off"></label>
    <label>Show<select data-ct-filter>
      <option value="">All · ${items.length}</option>
      <option value="active">In use · ${active.length}</option>
      <option value="review">Check again · ${flagged}</option>
      <option value="open">Clues with open formats · ${setups.size}</option>
      <option value="draft">Unselected drafts</option>
      ${Object.entries(kinds).map(([id,[label]])=>`<option value="${id}">${label}</option>`).join('')}
    </select></label>
    <ol data-ct-list>${items.map(x=>{
      const live=x.used,pending=!live||x.id!==live.id;
      const flags=[x.kind,live&&'active',live?.issue&&'review',setups.has(live?.pick)&&'open',pending&&'draft'].filter(Boolean);
      return `<li data-ct-types="${flags.join(' ')}">
        <a href="${entry(url,x.id)}"${row?.thread===x.thread?' aria-current="page"':''}>
          <strong>${e(x.name)}</strong><small>${caption(x)}</small>
          <span>${live?'In use v'+live.version:''}${pending?(live?' · ':'')+'Draft v'+x.version:''}</span>
          ${live?.issue?'<b>Check again</b>':setups.has(live?.pick)?'<b>Check open formats</b>':''}
          <span hidden>${e(x.guidance+' '+(live?live.name+' '+live.guidance:''))}</span>
        </a></li>`;
    }).join('')}</ol><p hidden data-ct-empty>No matches. Try a different filter.</p>`:
      '<p>Begin with one person. Record what they know or the way they speak. Follow it to a clue, a choice or a later discovery.</p>'}
  </aside>`;
}
function linkedReview(v,canUse,e){
  const {row,url,base,used,effects}=v;
  if(!effects.length)return '';
  const together=canUse&&effects.some(x=>!x.block);
  const names=new Map([[used.pick,row.name],...effects.map(x=>[x.pick,x.name])]);
  return `<section class="ct-effect" data-ct-impact>
    <h3>Follow the change · ${effects.length} linked</h3>
    <p>${together?'Check each link you want to keep. Edit the wording if needed. Following links unlock in story order.':'Replacing or withdrawing the source pauses linked guidance until you review it.'}</p>
    <div ${together?`data-ct-together="${v.batch}" data-limit="${maxLinked}" data-was="${caption(used)} · v${used.version}" data-next="${caption(row)} · v${row.version}"`:''}>
      <ol>${effects.map(x=>`<li data-ct-link="${x.pick}" data-after="${x.follows}" data-was="${caption(x)} · v${x.version}" data-next="${caption(x)} · v${x.version+1}">
        <small>${caption(x)} · After ${e(names.get(x.follows))}</small>
        <a class="ct-name" data-name="${e(x.name)}" href="${entry(url,x.id)}" target="_blank" rel="noopener">${title(x,e)} ↗</a>
        <p dir="auto">${e(x.guidance)}</p>
        ${x.revision?`<a href="${base}/${x.revision}#words-${x.start}-${x.end}" target="_blank" rel="noopener">Check the pinned passage ↗</a>`:''}
        ${canUse&&x.block?`<p class="ct-warn">${e(x.block)} <a href="${entry(url,x.latest)}" target="_blank" rel="noopener">Review separately ↗</a></p>`:
          together?`<label class="ct-include"><input type="checkbox" data-ct-include disabled>
            <span>Keep this link · v${x.version+1}</span></label>
          <label data-ct-line-editor hidden>New guidance for ${e(x.name)}
            <textarea data-ct-line-text rows="2" dir="auto" maxlength="280" required>${e(x.guidance)}</textarea></label>`:''}
      </li>`).join('')}</ol>
      ${together?`<p>Each selected link gets a new version. Its medium, pinned passage and private notes stay with it. Unchecked links pause. Chapters, films and games stay as they are.</p>
        <details data-ct-clear hidden><summary>Discard linked edits</summary><p>This clears the unsaved wording and checks above. Saved versions stay intact.</p>
          <button type="button" class="quiet" data-ct-reset>Clear this linked review</button>
        </details>
        <p role="status" data-ct-progress></p>
        <button type="button" data-ct-check class="quiet" disabled>Review changes together</button>
        <div class="ct-confirm" data-ct-confirm hidden>
          <h3 tabindex="-1">Review your changes</h3>
          <p>Only the guidance changes. You’ll choose which versions to send when you invite the team.</p>
          <div data-ct-summary></div>
          <p data-ct-paused></p>
          <button type="button" class="action" data-ct-apply disabled></button>
        </div>`:''}
    </div>
  </section>`;
}

function changeLog(v,e){
  if(!v.change.length)return '';
  return `<section class="ct-confirm" id="linked-history" tabindex="-1">
    <p class="ms-kicker">Decision history · ${v.change[0].created.slice(0,16).replace('T',' ')} UTC</p>
    <h3>Used together · ${v.change.length} references</h3>
    <p>This is a record of your selections at the time. Later revisions stay separate.</p>
    ${v.change.map(x=>`<div class="ct-diff">
      <div><a href="${entry(v.url,x.previous)}">${e(x.earlier)} · v${x.was}</a><p dir="auto">${e(x.before)}</p></div>
      <div><a href="${entry(v.url,x.id)}">${title(x,e)}</a><p dir="auto">${e(x.guidance)}</p></div>
    </div>`).join('')}
  </section>`;
}

function trail(view,e){
  const {url,used,row,before,latest,source,history,decisions}=view;
  const canUse=latest.id===row.id&&used?.id!==row.id&&!row.issue;
  const inUse=used?.id===row.id;
  return `<div class="ct-detail">
    <div class="ms-line">
      <span class="ms-kicker">${caption(row)} · v${row.version}</span>
      <span class="ct-state">${inUse?'In use':latest.id===row.id?'Draft':'Earlier version'}</span>
    </div>
    <h2>${e(row.name)}</h2>
    <p class="ct-words" dir="auto">${e(row.guidance)}</p>
    ${creditLine(view,view.root,e)}
    ${source?`<figure>
      <blockquote dir="auto">${e(source.sample)}</blockquote>
      <figcaption><a href="${view.base}/${row.revision}#words-${row.start}-${row.end}">${e(source.title)} · v${source.version} · Line ${source.line}</a>
      · ${row.approval?'From an approval':'From a draft'}</figcaption></figure>`:''}
    ${row.private_note?`<details class="ct-private"><summary>Private notes · never sent to writers</summary>
      <p dir="auto">${e(row.private_note)}</p></details>`:''}
    ${before?`<div class="ct-before"><span>Follows</span>
      <a href="${entry(url,before.id)}">${title(before,e)}</a>
      <p dir="auto">${e(before.guidance)}</p>
      ${before.replacement&&before.replacement.id!==before.id?
        `<a href="${entry(url,before.replacement.id)}">See current v${before.replacement.version}</a>`:''}</div>`:''}
    ${row.issue?`<p class="ct-warn" data-ct-warning>${row.issue} Review the source and save a new draft. This version stays out of new requests.</p>`:''}
    ${used&&!inUse?`<div class="ct-used"><a href="${entry(url,used.id)}">In use · ${title(used,e)}</a>
      <p dir="auto">${e(used.guidance)}</p>${used.issue?`<b>${used.issue}</b>`:''}</div>`:''}
    ${latest.id!==row.id?`<a href="${entry(url,latest.id)}">Open latest draft · v${latest.version}</a>`:''}
    <div class="ms-line ct-actions"><a data-ct-trace href="${url}?ref=${row.id}&amp;trace=1" target="_blank" rel="noopener">Follow the consequences ↗</a></div>
    ${linkedReview(view,canUse,e)}
    <div class="ms-line ct-actions" data-ct-single>
      ${canUse?`<button type="button" class="action" data-ct-decide="use">${used?'Replace v'+used.version+' with v'+row.version:'Use as guidance'}</button>`:''}
      ${inUse&&!row.issue?`<a href="${pick(url,used.pick)}">${row.kind==='setup'?'Add a payoff':row.kind==='question'?'Plan an answer':'Follow this with a new note'}</a>`:''}
      ${inUse?'<button type="button" class="quiet" data-ct-decide="withdraw">Withdraw guidance</button>':''}
    </div>
    ${canUse?'<p data-ct-explain>Using a version makes it available for selection. You choose what to send each time. The chapter, story bible and adaptations stay unchanged.</p>':''}
    ${changeLog(view,e)}
    <details class="ct-history"><summary>Versions and decisions · ${history.length}</summary>
      <ol>${history.map(x=>`<li><a href="${entry(url,x.id)}">${title(x,e)}</a> · ${x.created.slice(0,10)}${x.credited?' · Specialist suggestion':''}</li>`).join('')}</ol>
      ${decisions.length?`<h3>Decisions</h3><ol>${decisions.map(x=>`<li>${x.action==='use'?'Selected':'Withdrew'}
        <a href="${entry(url,x.id)}">v${x.version}</a> · ${x.created.slice(0,16).replace('T',' ')} UTC</li>`).join('')}</ol>`:''}
    </details>
  </div>`;
}

function composer(view,e){
  const {catalog,row,source,active,seed,after,chain,next}=view;
  const anchor=source?{revision:row.revision,approval:row.approval,start:row.start,end:row.end,
    ...source,text:source.sample}:seed;
  const linked=active.find(x=>x.pick===after);
  const kind=row?.kind??view.topic??(linked?.kind==='setup'||linked?.kind==='question'?'payoff':linked?'beat':'voice');
  const medium=row?.medium??view.target??linked?.medium??'all';
  const follows=row?.follows??after;
  const prior=active.filter(x=>!x.issue&&!chain?.has(x.pick));
  const old=follows&&!prior.some(x=>x.pick===follows);
  return `<form method="post" class="ct-form" data-ct-edit data-id="${next}" data-parent="${row?.id??''}">
    <h2>${row?'Revise this reference':kind==='payoff'?'Plan the payoff':kind==='mystery'?'Leave a question open':kind==='question'?'Track a question':'New reference'}</h2>
    <div class="ct-pair">
      <label>Topic<select name="kind">
        ${Object.entries(kinds).map(([id,[label,prompt]])=>`<option value="${id}" data-hint="${e(prompt)}"${id===kind?' selected':''}>${label}</option>`).join('')}
      </select></label>
      <label>Where does it apply?<select name="medium">
        ${Object.entries(media).map(([id,label])=>`<option value="${id}"${id===medium?' selected':''}>${label}</option>`).join('')}
      </select></label>
    </div>
    <p data-ct-scope>Only Book and Shared references can go to the writing room. Film and Game stay here for planning.</p>
    <label>Name<input name="name" required maxlength="70" value="${e(row?.name??'')}" placeholder="Character, object or moment"></label>
    <label>Guidance <span data-ct-hint>${e(kinds[kind][1])}</span>
      <textarea rows="3" required maxlength="280" name="guidance" dir="auto">${e(row?.guidance??(view.topic==='question'&&seed?.text.length<=280?seed.text:''))}</textarea></label>
    ${view.connection?'<p data-ct-trying role="status"></p><button type="button" class="quiet" data-ct-undo hidden>Undo suggested direction</button>':''}
    <label>Follows an earlier reference <small>Optional</small>
      <select name="follows">
        ${old?'<option value="outdated" selected disabled>Choose a replacement or remove the link</option>':''}
        <option value="">No earlier reference</option>
        ${prior.map(x=>`<option value="${x.pick}" data-medium="${x.medium}" data-guide="${e(x.guidance)}"${follows===x.pick?' selected':''}>${kinds[x.kind][0]} · ${title(x,e)}</option>`).join('')}
      </select>
    </label><p data-ct-earlier></p>
    <section class="ct-anchor">
      <strong>Passage <small>Optional · up to 300 characters</small></strong>
      <div data-ct-quote data-anchor="${e(JSON.stringify(anchor))}"${anchor?'':' hidden'}>
        <blockquote dir="auto" data-ct-sample></blockquote>
        <div class="ms-line"><span data-ct-line></span>
          <button type="button" class="quiet" data-ct-remove>Remove passage</button>
        </div>
      </div>
      ${catalog.length?`<details data-ct-library><summary>Choose words from a chapter</summary>
        <label>Chapter version<select data-ct-chapter><option value="">Select a version</option>
        ${catalog.flat().map(x=>`<option value="${x.id}">${e(x.title)} · v${x.version}</option>`).join('')}</select></label>
        <p data-ct-prompt role="status"></p>
        <label data-ct-reader hidden>Highlight the exact words
          <textarea dir="auto" rows="6" readonly data-ct-body></textarea></label>
        <button type="button" class="quiet" data-ct-use disabled>Use highlighted words</button>
      </details>`:'<p>You can add a source after saving a chapter.</p>'}
    </section>
    <label>Private notes <small>Never sent to writers</small>
      <textarea rows="2" name="note" dir="auto" maxlength="1800">${e(row?.private_note??'')}</textarea></label>
    <div class="ms-line">
      <button class="action" type="submit" data-ct-save>Save draft</button>
      <span>Saving keeps your current guidance in place.</span>
    </div>
  </form>`;
}
export function continuityPage({root,base,project,continuity:v},e){
  const {row,latest,choice,prior,review,used,url}=v;
  const pick=row?{id:choice,prior,review,reference:row.id}:null;
  const revise=row?.id===latest?.id;
  return `<div class="ms ct" data-ct data-endpoint="${url}" data-decision="${e(JSON.stringify(pick))}">
    <nav aria-label="Continuity"><a href="${base}">← Manuscript</a>
      <a href="${base}/find" target="_blank" rel="noopener">Find in this story ↗</a>
      <a href="${url}?promises=1">Questions and payoffs</a><a href="${base}/map">Chapter map</a><a href="${root}/bible">Story bible</a>
      <a href="${root}">${e(project.title)}</a></nav>
    <div class="ct-top"><div><p class="ms-kicker">Writer’s desk</p><h1>Continuity</h1></div>
      <p>Keep a voice consistent or follow a clue to its payoff. Choose what guidance to share with the team each time.</p></div>
    <div class="ct-work">
      ${shelf(v,e)}
      <section class="ct-main" id="reference" aria-label="Reference">
        ${row?trail({...v,base,root},e):''}
        ${challengePanel(v,root,e)}
        ${!row?composer(v,e):revise?`<details class="ct-revise" data-ct-revise${row.issue?' open':''}>
          <summary>${used?.id===row.id?'Try a revision':'Edit in a new draft'}</summary>${composer(v,e)}</details>`:''}
        <p role="status" tabindex="-1" data-ct-status></p>
      </section>
    </div>
  </div><script type="module" src="/manuscript/continuity-client.mjs"></script>`;
}
