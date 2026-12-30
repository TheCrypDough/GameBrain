import {knowledgePanel} from './knowledge-page.mjs';
import {writingRoom} from './writer-page.mjs';
import {media} from './continuity.mjs';

const title=(item,e)=>e(item.title)+' · v'+item.version+' · '+media[item.medium];
export function outlinePage({outline,base,root,project},e){
  const {current,compare,options,versions,reading}=outline;
  const {url,catalog}=options;
  const saved=current&&current.id===current.latest;
  const selected=current?.steps.filter(x=>x.revision).length;
  const groups=Map.groupBy(versions,x=>x.thread);
  const labels=new Map([...new Set(versions.toReversed().map(item=>item.thread))].map((thread,i)=>[thread,i+1]));
  const name=v=>'#'+labels.get(v.thread)+' · '+title(v,e);
  const open=item=>url+'?plan='+item.id;
  const actions=item=>`<option value="${item.id}"${item.id===compare?.id?' selected':''}>${name(item)}</option>`;
  const config=JSON.stringify({...options,current,compare});
  return `<div class="ms ol" data-outline="${e(config)}">
    <nav aria-label="Story plan"><a href="${base}">← Manuscript</a>
      <a href="${base}/find" target="_blank" rel="noopener">Find in this story ↗</a>
      <a href="${base}/continuity">Continuity</a><a href="${base}/map">Chapter map</a>
      <a href="${root}/story-lab">Story lab</a><a href="${root}">${e(project.title)}</a></nav>
    <div class="ms-heading"><strong>Outlines</strong>
      <span>${groups.size?groups.size+' saved direction'+(groups.size===1?'':'s'):'Private planning'}</span></div>
    <div class="ms-line ol-shelf">
      ${versions.length?`<label>Open an outline
        <select data-ol-open><option value="">New outline</option>
          ${[...groups.values()].map(group=>`<optgroup label="${e(group[0].title)}">
            ${group.map(v=>`<option value="${open(v)}"${v.id===current?.id?' selected':''}>${name(v)} · ${v.count} beats</option>`).join('')}</optgroup>`).join('')}
        </select></label>`:''}
      ${current?`<a href="${url}">Start fresh</a>
        ${versions.length>1?`<label>Compare with
          <select data-ol-compare><option value="">Choose a version</option>
            ${versions.filter(v=>v.id!==current.id).map(v=>actions(v)).join('')}
          </select></label>`:''}
        ${current.parent?`<a href="${open(current)}&amp;against=${current.parent}">Compare with original</a>`:''}`:''}
    </div>
    <h1>${current?e(current.title):'What happens first?'}</h1>
    <p>${current?`Version ${current.version} · ${media[current.medium]}. Editing keeps the original. Only you decide what belongs in the story.`:
      'Build an order from short story beats, saved chapters or both. Start with a moment that changes something.'}</p>
    ${reading?`<p class="ol-attribution">Beats ${reading.first}–${reading.first+reading.count-1} follow the order suggested by ${e(reading.reader)}.
      <a data-ol-discussion href="${url}?plan=${current.parent}#writing-room=${reading.mission}/${reading.seat}" target="_blank" rel="noopener">Read that proposal ↗</a></p>`:''}
    ${current&&!saved?`<p class="ol-alert">Earlier version · <a href="${url}?plan=${current.latest}">Open the latest</a> or keep your edits as an alternative.</p>`:''}
    ${compare?`<section class="ol-compare"><span>Comparing with ${name(compare)}</span><div data-ol-counts></div>
      <details><summary>Read that outline</summary>
        ${compare.note?`<p class="prose">${e(compare.note)}</p>`:''}
        <ol>${compare.steps.map(x=>`<li><strong>${e(x.title)}</strong><p class="prose">${e(x.detail)}</p></li>`).join('')}</ol>
      </details><div data-ol-omitted></div></section>`:''}
    ${outline.readers?writingRoom({root,order:current,drafts:{first:current,room:outline.readers}},e):''}
    <form id="your-draft" data-ol-form method="post" autocomplete="off">
      <fieldset data-ol-edit disabled>
        <div class="ol-meta"><label>Outline name<input required maxlength="100" name="title" dir="auto" placeholder="Name this direction" value="${e(current?.title??'')}"></label>
          <label>For<select name="medium">${Object.entries(media).map(([value,label])=>`<option value="${value}"${current?.medium===value?' selected':''}>${label}</option>`).join('')}</select></label>
        </div>
        <div class="ol-desk">
          <section aria-label="Beat order">
            <div class="ms-line"><h2 data-ol-total>Order</h2>
              <button type="button" class="quiet" data-ol-add>+ Beat</button></div>
            <ol data-ol-list></ol>
            <label class="ol-jump" data-ol-jump>Move to<select data-ol-position></select></label>
            <div class="ms-line ol-moves">
              <button type="button" class="quiet" data-ol-up>↑ Earlier</button>
              <button type="button" class="quiet" data-ol-down>↓ Later</button>
              <button type="button" class="quiet" data-ol-undo disabled>Undo move</button>
            </div>
            <div data-ol-prior hidden></div>
            ${catalog.length?`<button type="button" class="quiet" data-ol-collect>Add remaining chapters</button>
              <p class="ol-help">Adds each missing chapter’s latest draft. Existing selections stay in place.</p>`:''}
          </section>
          <div class="ol-sheet">
            <div class="ms-line"><span data-ol-current></span>
              <a href="#" data-ol-write target="_blank" rel="noopener" hidden>Write saved beat ↗</a></div>
            <label>Beat title<input data-ol-title maxlength="100" dir="auto" placeholder="What changes?"></label>
            <label>What happens here?<textarea data-ol-detail rows="4" maxlength="500" dir="auto" placeholder="Who wants what? What do we discover?"></textarea></label>
            ${catalog.length?`<label>Chapter version<select data-ol-revision><option value="">Plan without a chapter</option>
              ${catalog.map(group=>`<optgroup label="${e(group[0].title)}">${group.map(v=>`<option value="${v.id}">${e(v.title)} · v${v.version}</option>`).join('')}</optgroup>`).join('')}
            </select></label><div data-ol-source></div>`:`<a href="${base}/new" target="_blank" rel="noopener">Write a chapter ↗</a>`}
            <label>What needs to happen first?<select data-ol-needs></select></label>
            <div data-ol-warning></div>

            <div class="ms-line ol-extra">
              <button type="button" class="quiet" data-ol-insert>Insert next</button>
              <button type="button" class="quiet" data-ol-remove>Remove beat</button>
            </div>
          </div>
        </div>
        <div data-ol-flags></div>
        ${knowledgePanel()}
        <div class="ol-attribution" data-ol-credit hidden>
          <label><input type="checkbox" data-ol-link> <span data-ol-by></span></label>
          <small>This private link covers the order only. Your wording and chapter decisions stay yours.</small>
        </div>
        <details class="ol-reason"${current?.note?' open':''}><summary>Private reasoning</summary>
          <label>Why try this version?<textarea name="note" rows="3" maxlength="1800" dir="auto">${e(current?.note??'')}</textarea></label>
        </details>
        <div class="ms-line ol-save">
          ${!current||saved?`<button type="submit" class="action" value="save">${current?'Save next version':'Save outline'}</button>`:''}
          ${current?`<button type="submit" value="fork" class="${saved?'quiet':'action'}" data-ol-fork>Save as alternative</button>`:''}
        </div>
      </fieldset>
      <p role="status" data-ol-status></p>
    </form>
    ${selected?`<section class="ol-copy"><h2>Read this saved order</h2>
      <p>Use the ${selected} linked chapter${selected===1?'':'s'} from v${current.version}. Only chapter titles and prose carry over. Unwritten beats and planning notes stay here.</p>
      <a href="${base}/continuity?promises=1&amp;plan=${current.id}${compare?'&amp;against='+compare.id:''}">Check questions and payoffs</a>
      <a href="${base}/reading?outline=${current.id}" data-ol-read>Arrange reading copy →</a></section>`:''}
  </div><script type="module" src="/manuscript/outline-client.mjs"></script>`;
}
