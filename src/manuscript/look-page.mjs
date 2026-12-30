import {media} from './continuity.mjs';

function passage(hit,e){
  if(hit.text.length<=300)return e(hit.text);
  return e([...hit.text].slice(0,220).join(''))+'…';
}

export function lookPage({project,root,base,look:v},e){
  const url=base+'/continuity',focus=v.focus;
  const title=focus?'Find possible answers':'Find questions in the text';
  const action=url+'?look='+v.look+(focus?'&amp;pick='+v.pick:'');
  const option=(key,name,value=v.source)=>`<option value="${key}"${value===key?' selected':''}>${e(name)}</option>`;
  const format=key=>key==='all'?'Shared':media[key];
  function hit(h){
    const href=base+'/'+h.id+'#words-'+h.start+'-'+h.end;
    const link=url+'?from='+h.id+'&amp;start='+h.start+'&amp;end='+h.end+'&amp;medium='+v.medium+
      (focus?'&amp;topic=payoff&amp;after='+v.pick:'&amp;topic=question');
    const usable=h.approved||h.latest;
    return `<li data-found-passage>
      <div class="lk-position">${h.step?'Step '+h.step+' · ':''}
        <a href="${href}" dir="auto">${e(h.title)} · v${h.version} · Line ${h.line}</a>
        <span>${focus?.excerpt===h.text?'Repeated words · ':''}${h.approved?'Approved source':h.latest?'Latest draft':'Earlier draft'}${h.relation?' · '+h.relation:''}</span>
      </div>
      <blockquote dir="auto">${passage(h,e)}</blockquote>
      ${h.found.length?`<p>Words in common · ${e(h.found.join(', '))}</p>`:''}
      ${h.refs.map(x=>`<div class="lk-ref">${x.status} · ${format(x.medium)}
        <a href="${url}?ref=${x.id}#reference" dir="auto">${e(x.name)}</a></div>`).join('')}
      <div class="ms-line">
        ${!usable?'<p>This earlier draft is for comparison. Choose an approved or latest version to link words.</p>':
          h.text.length>300?'Choose up to 300 characters in the chapter to create a reference.':
          `<a class="lk-keep" href="${link}#reference">${focus?'Draft a linked payoff':'Track this question'} · ${format(v.medium)}</a>`}
        <a href="${href}">Read in context</a>
      </div>
    </li>`;
  }
  const move=(page,label)=>`<button class="quiet" type="submit" name="page" value="${page}" form="look-page">${label}</button>`;
  return `<div class="ms qp lk" data-look>
    <nav aria-label="Find passages"><a href="${url}?promises=1&amp;medium=${v.medium}">← Questions and payoffs</a>
      <a href="${base}">Manuscript</a><a href="${base}/find">Find in this story</a><a href="${root}">${e(project.title)}</a></nav>
    <header><div><p class="ms-kicker">Private reading</p><h1>${title}</h1>
      <p>${focus?'Start with words from your question or clue. A repeated word is a reason to look closer. Decide which matches matter.':
      'Look for sentences with question marks in your own chapters. Pick the ones the audience will want answered.'}</p></div></header>
    ${focus?`<aside class="lk-focus">
      <a href="${url}?ref=${focus.id}#reference" dir="auto">${e(focus.name)}</a>
      <p dir="auto">${e(focus.guidance)}</p>
      ${focus.excerpt&&focus.excerpt!==focus.guidance?`<blockquote dir="auto">${e(focus.excerpt)}</blockquote>`:''}
    </aside>`:''}
    <form class="lk-find" method="post" action="${action}#found" autocomplete="off">
      <div class="qp-filters">
        <label>Use a passage for<select name="medium">${Object.keys(media)
          .filter(k=>!focus||focus.medium==='all'||focus.medium===k).map(k=>option(k,format(k),v.medium)).join('')}</select></label>
        <label>Look in<select name="source">
          ${option('latest','Latest version of each chapter')+option('approved','Approved chapters only')}
          ${v.versions.length?`<optgroup label="Outlines in saved order">
            ${v.versions.map(x=>option('outline.'+x.id,x.title+' · v'+x.version+' · '+format(x.medium))).join('')}</optgroup>`:''}
          ${v.catalog.length?`<optgroup label="One chapter version">
            ${v.catalog.flat().map(x=>option('chapter.'+x.id,x.title+' · v'+x.version)).join('')}</optgroup>`:''}
        </select></label>
        ${focus?`<label>Other words to look for<input name="words" value="${e(v.words)}" maxlength="120" placeholder="Optional words, separated by spaces"></label>`:''}
        <button class="quiet">Look again</button>
      </div>
      ${focus?`<p>${v.terms.length?'Any of these words · '+e(v.terms.join(', ')):'Enter words to look for.'} · Clear the field to use the original words.</p>`:''}
    </form>
    <section id="found" aria-label="Matches">
      <h2>${v.total} possible ${focus?(v.total===1?'connection':'connections'):(v.total===1?'question':'questions')}</h2>
      <p>${v.checked} chapter${v.checked===1?'':'s'} checked. No words sent to a specialist.</p>
      ${v.available>v.checked?`<p class="qp-alert">Only the first ${v.checked} of ${v.available} chapters were checked. Choose a shorter outline or a single chapter for the rest.</p>`:''}
      ${v.hits.length?`<ol start="${v.offset+1}">${v.hits.map(hit).join('')}</ol>`:
        `<p>${v.page>1?'This page no longer has any matches.':!v.checked?'Choose a chapter version that has text.':
          focus?'Try a name or object that comes up again. You can also select a passage yourself.':'Try another chapter or select words in the manuscript yourself.'}</p>`}
      ${v.pages>1||v.page>1?`<form class="ms-line" id="look-page" method="post" action="${action}#found">
        <input type="hidden" name="source" value="${v.source}">
        <input type="hidden" name="medium" value="${v.medium}">
        ${focus?`<input type="hidden" name="words" value="${e(v.words)}">`:''}
        ${v.page>1?move(v.page>v.pages?1:v.page-1,v.page>v.pages?'First page':'Previous'):''}
        ${v.page<=v.pages?`<span>Page ${v.page} of ${v.pages}</span>`:''}
        ${v.page<v.pages?move(v.page+1,'Next'):''}
      </form>`:''}
    </section>
  </div>`;
}
