import {e,layout,projectPath,questionContext,formatPostTime,canvasQuestionLink} from '../studio-pages.mjs';

const when=value=>`<time datetime="${new Date(value).toISOString()}">${e(formatPostTime.format(value))}</time>`;
const count=n=>n===1?'1 reply':n+' replies';
const group=(title,version)=>e(title)+(version!=null?' · v'+version:'');

function list({rows,more,page,filed},base){
  const href=base+'/inbox';
  const folder=filed?'Filed':'Inbox';
  const at=n=>href+'?'+(filed?'filed=1&amp;':'')+'page='+n;
  return `<h1>Crew inbox</h1>
    <p>Replies shared on Canvas, grouped by assignment. A new reply brings a filed conversation back.</p>
    <nav aria-label="Crew inbox folders" class="ci-nav">
      <a href="${href}"${filed?'':' aria-current="page"'}>Inbox</a>
      <a href="${href}?filed=1"${filed?' aria-current="page"':''}>Filed</a>
    </nav>
    ${rows.length?`<ol class="ci-list">${rows.map(row=>{
      const authors=row.authors.slice(0,3).map(e).join(', ')+(row.n>3?' + '+(row.n-3):'');
      return `<li><a href="${href}/${e(row.id)}">
        <span class="ci-title">${group(row.title,row.version)}</span>
        <span class="ci-when">${when(row.latest)}</span>
        ${row.excerpt?`<bdi class="ci-question">${e(row.excerpt.split('\n')[0].slice(0,110))}${row.excerpt.length>110&&!row.excerpt.includes('\n')?'…':''}</bdi>`:''}
        <span class="ci-by">${authors}</span><span class="ci-count">${count(row.n)} <span aria-hidden="true">→</span></span>
      </a></li>`;
    }).join('')}</ol>`:
      `<p class="ci-empty">${page>1?'No more conversations on this page.':filed?'You haven’t filed any conversations.':
        'You’re caught up. Ask a question on Canvas or open Filed to revisit a reply.'}</p>`}
    ${more||page>1?`<nav class="ci-links" aria-label="More conversations">
      ${page>1?`<a href="${at(page-1)}">← Newer</a>`:''}<span>${folder} · Page ${page}</span>
      ${more?`<a href="${at(page+1)}">Older →</a>`:''}</nav>`:''}`;
}

function detail({id,context,rows,filed,stamp,combine},base){
  const link=base+'/missions/'+e(id);
  return `<div class="ci-heading">
    <div><a href="${base}/inbox${filed?'?filed=1':''}">← ${filed?'Filed':'Crew inbox'}</a>
      <h1>${group(context.work_label??context.title,context.work_version)}</h1></div>
    <form method="post" action="${base}/inbox/${e(id)}">
      <input name="stamp" type="hidden" value="${stamp}">
      <button class="quiet" name="action" value="${filed?'return':'file'}">${filed?'Return to inbox':'File conversation'}</button>
    </form>
  </div>
  <p class="ci-status">${filed?'Filed':'In inbox'} · ${count(rows.length)} · Filing leaves decisions and assignments unchanged.</p>
  ${context.question?`<details class="ci-brief"><summary>Original request</summary>
    <p class="ci-ask" dir="auto">${e(context.question)}</p></details>`:''}
  <nav class="ci-links" aria-label="Open related work">
    ${combine?`<a href="${base}/canvas?combine=${e(id)}">Combine replies</a>`:''}
    ${context.studio_work?questionContext(base,context):''}
    <a href="${link}">View assignment</a>
  </nav>
  <ol class="ci-stream">${rows.map(r=>`<li id="reply-${e(r.id)}">
    <div class="ci-author"><h2>${e(r.specialist)}</h2>${when(r.sent)}</div>
    <p dir="auto" class="ci-answer">${e(r.body)}</p>
    <div class="ci-links">
      <a href="${canvasQuestionLink(base,'handoff',r.id)}">Ask about this reply</a>
      ${r.role&&!r.proposal&&r.body.trim()?`<a href="${base}/decisions?reply=${e(r.id)}">Use in a decision</a>`:''}
      <a href="${link}#task-${e(r.id)}">Original task</a>
    </div>
  </li>`).join('')}</ol>
  <div class="ci-links"><a href="${base}/inbox">Back to inbox</a>
    <a href="#content">Back to top ↑</a></div>`;
}

export function crewInboxPage(view){
  const base=projectPath(view.project.id);
  return layout('Crew inbox',`<div class="ci-page" data-crew-inbox>
    <nav class="ci-back" aria-label="Return to project"><a href="${base}">← <bdi>${e(view.project.title)}</bdi></a>
      <a href="${base}/canvas">Open live Canvas</a></nav>
    ${view.id?detail(view,base):list(view,base)}
  </div>`,'studio');
}
