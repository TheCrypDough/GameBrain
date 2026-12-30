import {sources} from './find.mjs';

function jump(url,result,scope,page,label,e){
  return `<form method="post" action="${url}#matches" autocomplete="off">
    <input type="hidden" name="q" value="${e(result.term)}">
    <input type="hidden" name="scope" value="${scope}">
    ${result.history?'<input type="hidden" name="archive" value="include">':''}
    <input type="hidden" name="page" value="${page}">
    <button class="quiet" type="submit">${e(label)}</button>
  </form>`;
}
function line(root,item,e){
  return `<li><a href="${e(root+item.href)}" rel="noopener" target="_blank">
    <div class="sf-credit"><strong dir="auto">${e(item.title)}</strong><span>v${item.version} · ${e(item.state)} ↗</span></div>
    <small>${e(item.label)}</small>
    <p dir="auto">${e(item.before)}<mark>${e(item.match)}</mark>${e(item.after)}</p>
  </a></li>`;
}
function matches(root,url,result,e){
  const {groups,total,scope,page,pages}=result;
  if(!total)return `<section id="matches"><h2>No matches for “${e(result.term)}”</h2>
    <p>Try a shorter phrase, select all sources or include earlier versions.</p><a href="#find">Edit search ↑</a></section>`;
  const all=scope==='all',more=(kind,n,title)=>jump(url,result,kind,n,title,e);
  return `<section id="matches">
    <h2>${total} ${total===1?'match':'matches'} for “<bdi>${e(result.term)}</bdi>”</h2>
    <a class="sf-again" href="#find">Edit search ↑</a>
    ${all&&groups.length>1?`<nav aria-label="Jump to matches">${groups.map(({kind,count})=>
      `<a href="#found-${kind}">${sources[kind]} (${count})</a>`).join('')}</nav>`:''}
    <p>Each result opens in a new tab.${all&&groups.some(g=>g.count>g.hits.length)?' The first three matches in each source are shown.':''}</p>
    ${!all?more('all',1,'← All sources'):''}
    ${groups.map(({kind,count,hits})=>`<section class="sf-group" id="found-${kind}" data-sf-kind="${kind}">
      <h3>${sources[kind]} <span>${count}</span></h3>
      <ol>${hits.map(item=>line(root,item,e)).join('')}</ol>
      ${all&&count>hits.length?more(kind,1,'See all '+count+' in '+sources[kind]):''}
    </section>`).join('')}
    ${!all&&pages>1?`<div class="sf-pages">
      ${page>1?more(scope,Math.min(pages,page-1),'← Previous'):''}
      <span>Page ${page} of ${pages}</span>
      ${page<pages?more(scope,page+1,'Next →'):''}
    </div>`:''}
    ${page>pages?more(scope,1,'Results changed · Start again'):''}
  </section>`;
}

export function finderPage({project,root,base,finder},e){
  const url=base+'/find';
  const {term='',scope='all',history=false}=finder;
  return `<div class="ms sf" data-story-finder>
    <nav aria-label="Story search"><a href="${base}">← Manuscript</a>
      <a href="${base}/continuity">Continuity</a><a href="${base}/outlines">Outlines</a>
      <a href="${root}/story-lab">Story lab</a></nav>
    <header><span class="ms-kicker">${e(project.title)} · Private</span>
      <h1>Find in this story</h1>
      <p>Follow a name, line or clue from a chapter to a shot or a player’s choice.</p>
    </header>
    <form role="search" id="find" method="post" action="${url}#matches" autocomplete="off">
      <label>Word or phrase
        <input type="search" dir="auto" name="q" maxlength="100" placeholder="Try a recurring detail" value="${e(term)}" required spellcheck="false" autocapitalize="off">
      </label>
      <label>Search in
        <select name="scope">${Object.entries({all:'All sources',...sources}).map(([key,label])=>
          `<option value="${key}"${scope===key?' selected':''}>${label}</option>`).join('')}</select>
      </label>
      <button type="submit" class="action">Find</button>
      <label class="sf-history"><input type="checkbox" name="archive" value="include"${history?' checked':''}> Include earlier versions</label>
    </form>
    <p class="sf-scope">Searches saved work in this project, including drafts, approved chapters, production scripts and selected guidance. Private notes, decisions about drafts and chat stay out. No model calls.</p>
    ${term?matches(root,url,finder,e):`<div class="sf-empty"><h2>Seven places to look</h2>
      <dl><dt>Writing</dt><dd>Chapter passages and outline beats</dd>
        <dt>Continuity</dt><dd>Guidance and story bible facts</dd>
        <dt>Film and play</dt><dd>Screenplays, shot direction, dialogue, choices and consequences</dd></dl>
    </div>`}
  </div>`;
}
