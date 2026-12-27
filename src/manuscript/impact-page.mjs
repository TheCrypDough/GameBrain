import {screeningLabel,screeningUrl,workLabel} from './chapter-map-page.mjs';

const path=(base,id,approval)=>base+'/'+id+'/impact?source='+approval;

export function impactLink(base,chapter,work){
  if(!work)return '';
  return `<div class="mi-offer">
    <b>${workLabel(work)}</b> This work will stay linked to v${chapter.accepted.version}.
    <a data-source-impact href="${path(base,chapter.id,chapter.accepted.id)}">Review affected work →</a>
  </div>`;
}

function quote({before,text,after},e){
  return `<blockquote dir="auto">${e(before)}<mark>${e(text)}</mark>${e(after)}</blockquote>`;
}

export function impactPage({base,impact},e){
  const {title,revision,approval,version,work,index,withdraw,excerpt,match}=impact;
  const {passages}=work,group=passages[index];
  const back=base+'/'+revision;
  const open=(row,at)=>path(base,revision,approval.id)+'&amp;start='+row.start+'&amp;end='+row.end+
    (at===undefined?'#selection':'&amp;at='+at+'#match');
  const items=[...group.boards.map(row=>['Board v'+row.version,row]),
    ...group.takes.map(row=>['Take '+row.version,row])];
  return `<div class="ms mi" data-impact-review>
    <nav class="ms-heading" aria-label="Chapter review">
      <a href="${back}#source-decision">← Chapter v${version}</a>
      <a href="${base}/map">Chapter map</a>
    </nav>
    <p class="ms-kicker">Private · <bdi>${e(title)}</bdi></p>
    <h1>Before ${withdraw?'withdrawing':'approving'} v${version}</h1>
    <p>${workLabel(work)}. These will stay with the original approval.
      ${withdraw?'You can still revisit the work.':'Even an exact match needs a new decision.'}</p>
    <nav id="selection" class="mi-selections" aria-label="Affected selections">
      <strong>Selection ${index+1} of ${passages.length}</strong>
      ${index?`<a href="${open(passages[index-1])}">← Previous selection</a>`:''}
      ${index+1<passages.length?`<a href="${open(passages[index+1])}">Next selection →</a>`:''}
    </nav>
    <div class="mi-quotes${withdraw?' mi-one':''}">
      <section><h2>Approved v${approval.version}</h2>${quote(excerpt,e)}</section>
      ${withdraw?'':`<section id="match"><h2>Draft v${version}</h2>
        ${!match?`<p>No exact match in v${version}. Look for a rewrite or a cut in the draft.</p>`:
          quote(match.excerpt,e)+(match.total===1?'<p>One exact match. Check the context.</p>':
            `<nav class="mi-matches" aria-label="Matches in this draft">
              <span>Match ${match.index+1} of ${match.total}</span>
              ${match.previous!==undefined?`<a href="${open(group,match.previous)}">← Previous match</a>`:''}
              ${match.next!==undefined?`<a href="${open(group,match.next)}">Next match →</a>`:''}
            </nav>`)}
      </section>`}
    </div>
    <section class="mi-work">
      <h2>From this selection</h2>
      <ul>${items.map(([label,row])=>`<li><span>${label}</span><bdi>${e(row.title)}</bdi></li>`).join('')}</ul>
      <a data-screen-source href="${screeningUrl(base,group)}">${screeningLabel(group)} →</a>
      ${group.boards.length>1||group.takes.length>1?'<p>Switch versions in the comparison.</p>':''}
      ${group.boards[0]?.version>1?'<p>The comparison uses the original board timing.</p>':''}
    </section>
    <p>Nothing has changed. <a href="${back}#source-decision">Return to the decision</a></p>
  </div>`;
}
