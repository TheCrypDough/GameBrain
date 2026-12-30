import {gameLinks} from '../quest/links.mjs';
import {trialRows} from './scene-trial.mjs';

const number=(n,name)=>n+' '+name+(n===1?'':'s');

export function consequencesPage({project,base,trace},e){
  const {entries,proposal,orders,chapters,passages}=trace;
  const [start]=entries;
  const url=base+'/continuity';
  const ref=id=>url+'?ref='+id+'#reference';
  const byId=new Map(entries.map(v=>[v.id,v]));
  const amount=orders.reduce((n,o)=>n+o.beats.length,0);
  const rows=entries.slice(1);
  const open=(id,exact)=>`<a href="#ref-${id}"><bdi>${e(byId.get(id).name)}</bdi>${exact===undefined?'':exact?' · Exact words':' · Overlap'}</a>`;
  function cited(x){
    const v=chapters.get(x.revision);
    if(!v)return '';
    const span='#words-'+x.start+'-'+x.end;
    const href=base+'/'+v.id;
    return `<div class="cc-links">
      <small>${!x.approval?'Draft citation':x.approval===v.decision?'Approved citation':'Earlier approval'}</small>
      <a href="${href}${span}"><bdi>${e(v.title)}</bdi> · v${v.version} · Open words</a>
      <a href="${href}/drafts?with=single${span}">Ask the writing room</a>
      ${v.latest!==v.id?`<a href="${base}/${v.latest}/drafts?with=${v.id}">Compare with latest</a>`:''}
    </div>`;
  }
  const branch=r=>`<section class="cc-entry" id="ref-${r.id}" data-cc-row tabindex="-1">
      <div class="cc-label"><span>${r.medium} · ${r.label} · v${r.version}</span><span>${e(r.status)}</span></div>
      <h3><a href="${ref(r.id)}" dir="auto">${e(r.name)}</a></h3>
      ${r.parent?`<small>Follows ${open(r.parent)}</small>`:''}
      <p dir="auto">${e(r.guide)}</p>
      ${cited(r)}
    </section>`;
  const order=o=>`<details class="cc-order"${o===orders[0]?' open':''}>
    <summary><bdi>${e(o.title)}</bdi> · v${o.version} · ${o.medium} · ${number(o.beats.length,'beat')}</summary>
    <ol>${o.beats.map(b=>{
      const v=chapters.get(b.revision);
      return `<li data-cc-beat>
        <a class="cc-title" href="${base}/outlines?plan=${o.id}#beat-${b.key}">Beat ${b.position} · <bdi>${e(b.title)}</bdi></a>
        ${b.needs?`<small>Depends on beat ${b.needs}${b.needs>b.position?' · Setup comes later':''}</small>`:''}
        ${b.links.length?`<div class="cc-links">Cited chapter · ${b.links.map(id=>open(id)).join(' ')}</div>`:''}
        ${v?`<a href="${base}/${v.id}"><bdi>${e(v.title)}</bdi> · v${v.version}</a>`:'<small>No chapter yet</small>'}
      </li>`;
    }).join('')}</ol>
  </details>`;
  function passage(group){
    const {decision,revision,start,end,takes,scripts,boards,links}=group;
    const v=chapters.get(revision),chapter=base+'/'+revision;
    const progress=chapter+'/progress?decision='+decision+'&amp;start='+start+'&amp;end='+end;
    const pages=group.pages.filter(s=>s.current||s.production);
    const canWrite=pages.length>0&&trialRows(trace,group,'film').length>0;
    const canTry=takes.length>0&&trialRows(trace,group).length>0;
    const count=[scripts&&number(scripts,'script scene'),boards&&number(boards,'storyboard'),takes.length&&number(takes.length,'take')].filter(Boolean);
    return `<article data-cc-work>
      <div class="cc-label"><span>${v.decision===decision?'Approved source':'Earlier approval'}</span><span>${count.join(' · ')}</span></div>
      <h3><a href="${progress}"><bdi>${e(v.title)}</bdi> · v${v.version} →</a></h3>
      <div class="cc-links">${links.map(r=>open(r.id,r.exact)).join(' ')}</div>
      <div class="cc-links"><a href="${chapter}#words-${start}-${end}">See passage</a>
      <a href="${progress}">Follow into production</a></div>
      ${pages.map(s=>{
        const page=base+'/screenplays?script='+s.id;
        return `<div class="cc-links">
          <a data-cc-script href="${page}#scene-${s.key}"><bdi>${e(s.title)}</bdi> · v${s.version} · Scene ${s.number}${s.production?' · In production':''}</a>
          ${canWrite?`<a data-cc-rewrite href="${page}&amp;scene=${s.key}&amp;whatIf=${proposal?.id??entries[0].id}#scene-${s.key}">What if? · Scene ${s.number}</a>`:''}
        </div>`;
      }).join('')}
      ${takes.length?`<p>Watch, then skip. Can the player still find the clue and make the choice?</p>`:''}
      ${takes.map(t=>`<div class="cc-links">
        <a data-cc-play href="${chapter}/compare?take=${t.id}">Try <bdi>${e(t.title)}</bdi> · Take ${t.version}</a>
        ${canTry&&t.current?`<a data-cc-try href="/studio/projects/${project.id}/story-lab/${t.id}/edit?whatIf=${proposal?.id??entries[0].id}#what-if">What if? · Take ${t.version}</a>`:''}
      </div>${gameLinks('/studio/projects/'+project.id,t.quests,e)}`).join('')}
    </article>`;
  }
  return `<div class="ms ct consequences" data-consequences>
    <nav aria-label="Writing tools"><a href="${ref(proposal?.id??start.id)}">← Review guidance</a>
      <a href="${base}/outlines">Outlines</a><a href="${base}/find">Find in this story</a></nav>
    <header>
      <p class="ms-kicker"><bdi>${e(project.title)}</bdi> · Private</p>
      <h1>Follow the consequences</h1>
      <p>${proposal?'Links follow the version in use. The draft stays separate.':'Trace this version through its saved sources.'}</p>
    </header>
    <nav class="cc-counts" aria-label="Linked work">
      <a href="#guidance">Links <strong>${rows.length}</strong></a>
      <a href="#outlines">Beats <strong>${amount}</strong></a>
      <a href="#production">Passages <strong>${passages.length}</strong></a>
    </nav>
    <div class="cc-intro">
      ${branch(start)}
      ${proposal?`<section class="cc-proposal">
        <div class="cc-label"><span>${proposal.medium} · v${proposal.version}</span><span>Draft</span></div>
        <h3><a href="${ref(proposal.id)}" dir="auto">${e(proposal.name)}</a></h3>
        <p dir="auto">${e(proposal.guide)}</p>
        ${proposal.moved?'<p>The citation also changes in this draft.</p>':''}
        <a class="action" href="${ref(proposal.id)}">Review the change</a>
      </section>`:''}
    </div>
    <section id="guidance">
      <h2>What follows</h2>
      ${rows.length?`<p>Check what each character knows when the next clue appears and whether the payoff still follows.</p>
        <div class="cc-chain">${rows.map(branch).join('')}</div>`:
        `<p>No later guidance points to this version. <a href="${ref(start.id)}">Review or link a note</a></p>`}
    </section>
    <section id="outlines">
      <h2>Where the order matters</h2>
      <p>The latest version of each outline can use a cited chapter and link further beats to it. Those beats are worth checking even if they have no prose yet.</p>
      ${orders.length?orders.map(order).join(''):'<p>No outline uses a matching chapter version in this medium.</p>'}
    </section>
    <section id="production">
      <h2>Film and playable scenes</h2>
      <p>Exact words share the same approval and selection. An overlap shares only part of the selection. A chapter link alone does not establish a connection.</p>
      ${passages.length?passages.map(passage).join(''):'<p>No production selections overlap these approved citations in their media.</p>'}
    </section>
  </div>`;
}
