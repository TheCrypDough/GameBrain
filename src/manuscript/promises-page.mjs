import {kinds,media} from './continuity.mjs';

const labels={all:'All',open:'Open',review:'Check again',answered:'Payoff',mystery:'Left open'};
const selected=(a,b)=>a===b?' selected':'';
const number=v=>' · v'+v;
const version=(v,e)=>e(v.title)+number(v.version)+' · '+media[v.medium];

function filters({orders,versions,scope,show,totals},url,e){
  const count=Object.values(totals).reduce((a,b)=>a+b,0);
  const tab=state=>{
    const query=new URLSearchParams({promises:'1',medium:scope,show:state});
    orders.forEach((x,i)=>query.set(i?'against':'plan',x.id));
    return `<a href="${url}?${e(query.toString())}#answers"${state===show?' aria-current="page"':''}>${labels[state]} <b>${totals[state]??count}</b></a>`;
  };
  function plan(i){
    return `<label>${i?'Compare with':'Check order in'}<select name="${i?'against':'plan'}">
      <option value="">${i?'One outline only':'No outline'}</option>
      ${versions.map(x=>`<option value="${x.id}"${selected(orders[i]?.id,x.id)}>${version(x,e)}</option>`).join('')}
    </select></label>`;
  }
  const order=orders.map(x=>version(x,e)).join(' / ');
  return `<details class="qp-tools"><summary>Filter and compare outlines
    <span>${scope==='all'?'All formats':media[scope]}${order?' · '+order:''}</span></summary>
    <form class="qp-filters" method="get" action="${url}#answers">
    <input type="hidden" name="promises" value="1">
    <input type="hidden" name="show" value="${show}">
    <label>Format<select name="medium">
      ${Object.entries(media).map(([m,name])=>`<option value="${m}"${selected(m,scope)}>${m==='all'?'All formats':name}</option>`).join('')}
    </select></label>
    ${versions.length?plan(0):''}${versions.length>1?plan(1):''}
    <button class="quiet">Apply</button>
    </form></details>
  <nav class="qp-tabs" id="answers" aria-label="Answers by format">${Object.keys(labels).map(tab).join('')}</nav>`;
}

export function promisesPage({root,base,project,promises:v},e){
  const {scope,show,orders,chapters,sourceRows}=v,url=base+'/continuity';
  const ref=row=>`<a href="${url}?ref=${row.id}#reference" dir="auto">${e(row.name)}${number(row.version)}</a>`;
  const trace=row=>`<a href="${url}?ref=${row.id}&amp;trace=1">Follow the consequences</a>`;
  const newer=row=>row.issue?`<span class="qp-alert">${e(row.issue)}</span>`:'';
  function citation(row){
    const c=chapters.get(row.revision);
    return c?`<a class="qp-source" href="${base}/${row.revision}#words-${row.start}-${row.end}">${e(c.title)}${number(c.version)} · ${row.approval?'approved passage':'draft passage'}</a>`:'';
  }
  function result({answer,positions}){
    return `<div class="qp-outcome">
      ${ref(answer)}${newer(answer)}
      <p dir="auto">${e(answer.guidance)}</p>
      ${citation(answer)}
      ${positions.map(x=>`<div data-qp-order="${x.type}">
        <a href="${base}/outlines?plan=${x.plan.id}">${e(x.plan.title)}${number(x.plan.version)}${x.plan.latest?'':' · earlier'}</a>
        <span>${x.text}</span></div>`).join('')}
      ${orders.length&&!positions.length&&!answer.issue&&answer.kind==='payoff'?'<small>No matching outline to check.</small>':''}
    </div>`;
  }
  function response(start,item){
    const {medium,state,drafts,outcomes,conflict}=item;
    const link=topic=>url+'?after='+start.pick+'&amp;medium='+medium+'&amp;topic='+topic+'#reference';
    const action=start.kind==='question'?'Plan an answer':'Plan a payoff';
    return `<section data-qp-state="${state}" data-format="${medium}" aria-label="${media[medium]}">
      <h3>${media[medium]} <span>${labels[state]}</span></h3>
      ${conflict?'<p class="qp-alert">You have both a payoff and a deliberate mystery. Review both decisions.</p>':''}
      ${outcomes.map(result).join('')}
      ${drafts.map(x=>`<div class="qp-draft">Draft · ${ref(x)}${newer(x)}</div>`).join('')}
      ${state==='open'?`<div class="qp-choose"><a href="${link('payoff')}">${action}</a>
        <a href="${link('mystery')}">Leave open on purpose</a></div>`:''}
      ${state==='review'&&start.issue&&!outcomes.length?'<p>Review the source above.</p>':''}
    </section>`;
  }
  function entry({start,lines}){
    const visible=lines.filter(x=>show==='all'||x.state===show);
    if(!visible.length)return '';
    return `<article data-qp-row id="question-${start.pick}">
      <div class="qp-intro">
        <div><p class="ms-kicker">${kinds[start.kind][0]} · ${media[start.medium]}</p>
          <h2>${ref(start)}</h2>
          <p dir="auto">${e(start.guidance)}</p>${newer(start)}${citation(start)}</div>
        <div>${!start.issue?`<a href="${url}?look=answers&amp;pick=${start.pick}&amp;medium=${scope==='all'?start.medium:scope}${orders.length?'&amp;source=outline.'+orders[0].id:''}">Find possible answers</a> · `:''}${trace(start)}</div>
      </div>
      <div class="qp-lines">${visible.map(item=>response(start,item)).join('')}</div>
    </article>`;
  }
  function aside(list,name,why){
    return list.length?`<details class="qp-aside"><summary>${name} · ${list.length}</summary>
      <p>${why}</p><ul>${list.map(x=>`<li>${ref(x)} · ${media[x.medium]} · ${kinds[x.kind][0]}${newer(x)}</li>`).join('')}</ul></details>`:'';
  }
  const body=sourceRows.map(entry).join('');
  return `<div class="ms qp" data-qp>
    <nav aria-label="Questions and payoffs"><a href="${url}">← Continuity</a><a href="${base}">Manuscript</a>
      <a href="${base}/outlines">Outlines</a><a href="${base}/find">Find in this story</a>
      <a href="${root}/story-lab">Story lab</a><a href="${root}">${e(project.title)}</a></nav>
    <header><div><p class="ms-kicker">Writer’s desk</p><h1>Questions and payoffs</h1>
      <p>Count each format separately. A film can explain what a game leaves open.</p></div>
      <div class="qp-new"><a class="action" href="${url}?topic=question&amp;medium=${scope}#reference">Track a question</a>
        <a href="${url}?look=questions&amp;medium=${scope}${orders.length?'&amp;source=outline.'+orders[0].id:''}">Find questions in the text</a>
        <a href="${url}?topic=setup&amp;medium=${scope}#reference">Plant a clue</a></div></header>
    ${filters(v,url,e)}
    ${orders.length?'<p class="qp-hint">Order uses the exact passages in matching formats. An early reveal can be intentional.</p>':''}
    ${body||`<p class="qp-empty">${sourceRows.length?'No answers match this view.':'No questions or clues in use for this view.'}
      ${show!=='all'||scope!=='all'?`<a href="${url}?promises=1">Show all formats and decisions</a>`:
        'Track a question, save a draft and choose Use as guidance. Your words stay private until you choose to share them.'}</p>`}
    ${aside(v.pending,'Other drafts','These versions are outside the counts. Open a draft to review it.')}
    ${aside(v.separate,'Check the connection','These selections have no direct link to a current clue or question. Review the earlier reference before linking them.')}
    <details class="qp-aside"><summary>How do answers count?</summary>
      <p>Choose Use as guidance on the question or clue and on a payoff or deliberate mystery that follows it directly. A shared answer applies to all three formats. A draft never replaces your selection.</p>
      <p>These are your writing decisions. The order check compares the exact passages you linked, including two moments in the same chapter. Test what a player can learn after Skip in <a href="${root}/story-lab">Story lab</a>.</p>
    </details>
  </div>`;
}
