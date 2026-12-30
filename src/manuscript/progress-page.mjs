import {gameLinks} from '../quest/links.mjs';
import {adaptScript} from '../screenplay/page.mjs';

export function progressUrl(base,pin){
  const {revision,decision,start,end}=pin;
  return base+'/'+revision+'/progress?'+new URLSearchParams({decision,start,end}).toString().replaceAll('&','&amp;');
}

const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
const state={draft:'Needs author review',approved:'Approved',revise:'Changes requested','source-changed':'Source changed'};

function stagedRows(root,board,e){
  const {stages=[],stageKey}=board;
  if(!stageKey)return '';
  const actions=stages.map(s=>{
    const url=root+'/actors/'+s.take+'/stage/'+s.id;
    return `<div data-stage="${s.id}" class="pg-stage"><div><strong dir="auto">${e(s.label)}</strong>
      <small>Board v1${s.print?' · '+s.print:''}</small></div>
      <div class="pg-actions"><a href="${url}">Film stage</a><a href="${url}/inside">Make it playable</a>
        ${s.rehearsal?`<a href="${url}/inside?rehearsal=${s.rehearsal}">Resume rehearsal v${s.rehearsalNumber}</a>`:''}</div></div>`;
  });
  const label=stageKey.startsWith('fit.')?'Stage with adjusted timing':'Stage in 3D';
  return `<div class="pg-stages">${stages.length?`<details><summary>${count(stages.length,'3D performance')}</summary>${actions.join('')}</details>`:''}
    <a href="${root}/film-stage?board=${stageKey}">${label} · v1</a></div>`;
}

function boardRow(root,board,e){
  const {id,arm,title,version,printed,pinned,timed,scene,review}=board;
  const base=root+'/content/storyboards/'+id;
  const label=arm==='left'?'Path A':arm==='right'?'Path B':scene?'Scene board':'Film';
  return `<li data-board="${id}">
    <div><strong>${label} · <bdi>${e(title)}</bdi></strong>
      ${board.script?`<small>Script v${board.script.version} · Scene ${board.script.position+1}${board.script.current?'':' · Earlier production choice'}</small>`:''}
      ${scene&&review!==scene.current?'<small>Earlier approval</small>':''}
      ${timed?`<small>${printed?count(printed,'rehearsal')+(pinned<printed?' · '+pinned+' still pinned':''):'Timing saved · No rehearsal MP4'}</small>`:''}
    </div>
    <div class="pg-actions">
      <a href="${base}/${version}">Board v${version}</a>
      ${timed?`<a href="${base}/1#film-timing">${version>1?'Timing · v1':'Shot timing'}</a>
        <a href="${base}/1/reel">${printed?'View rehearsals':'Rehearse film'}</a>`:''}
    </div>
    ${stagedRows(root,board,e)}
  </li>`;
}

function sceneRow(root,chapter,t,e){
  const url=root+'/story-lab/'+t.id;
  const ready=t.current&&t.choices.some(b=>b.review===t.current);
  const status=(t.latest?'':'Earlier take · ')+state[t.status];
  return `<article data-progress-take="${t.id}">
    <div class="pg-label"><h3 dir="auto">${e(t.title)}</h3><span>Take ${t.version} · ${status}</span></div>
    <p>${e(t.opening)}</p>
    <dl><dt>Clue</dt><dd>${e(t.clue)}</dd>
      <dt>Control · F${t.control}</dt><dd>A · ${e(t.left)}<br>B · ${e(t.right)}</dd></dl>
    <div class="pg-actions">
      <a href="${chapter}/compare?take=${t.id}">Read, watch and play</a>
      <a href="${url}#review">Author review</a>
      ${t.current?`<a href="${url}/paths">Build a game</a><a href="${url}#film-a-choice">Film a choice</a>`:''}
      ${ready?`<a href="${url}/join">Join both paths</a>`:''}
      ${t.renders?`<a href="${url}">${count(t.renders,'scene render')}</a>`:''}
    </div>
    ${gameLinks(root,t.quests,e,t.current)}
    ${t.cues.length?`<ul class="pg-list">${t.cues.map(c=>`<li><a href="${root}/story-lab/${c.id}/director-cue">
      Director · ${e(c.revision)} · F${c.frame} · Shot offset ${c.offset}</a>
      ${c.review!==t.current?'<small>Earlier approval</small>':''}</li>`).join('')}</ul>`:''}
    <ul class="pg-list">${[t.board,...t.choices].filter(Boolean).map(b=>boardRow(root,b,e)).join('')}</ul>
  </article>`;
}

function editionRow(root,row,e){
  const url=root+'/revisions/'+row.id,video=row.kind==='Film';
  return `<article data-progress-edition="${row.id}">
    <div class="pg-label"><h3 dir="auto">${e(row.label)}</h3><span>${row.state}</span></div>
    ${row.sources.map(s=>`<p>${row.kind} · ${e(s.part)}
      ${s.take?` · <a href="${root}/story-lab/${s.take}">${e(s.title)} · Take ${s.version}</a>`:''}
      ${s.changed?' · Earlier approval':''}${s.filmChanged?' · Check source film':''}</p>`).join('')}
    <div class="pg-actions">
      <a href="${url}/${video?'preview':'play'}">${video?'Watch':'Play'} this revision</a>
      ${row.edit?`<a href="${root}${e(row.edit)}" data-reopen-production>Open this cut</a>`:''}
      <a href="${url}/council">Review council</a>
      <a href="${root}#revision-${row.id}">Review and release</a>
    </div>
  </article>`;
}

export function progressPage({base,root,project,progress},e){
  const {pin,latest,latestVersion,line,films,scenes,editions,scripts}=progress;
  const chapter=base+'/'+pin.revision;
  const span='#words-'+pin.start+'-'+pin.end;
  const adapt=format=>chapter+'?format='+format+'&amp;decision='+pin.decision+'&amp;start='+pin.start+'&amp;end='+pin.end;
  const active=!pin.changed;
  const recent=scenes.filter(s=>s.latest);
  const earlier=scenes.filter(t=>!t.latest);
  const rows=list=>list.map(t=>sceneRow(root,chapter,t,e)).join('');
  return `<div class="ms passage-progress" data-passage-progress>
    <nav aria-label="Writing tools"><a href="${base}/map">← Chapter map</a><a href="${base}/find">Find in this story</a>
      <a href="${root}/production">Production plan</a></nav>
    <header>
      <span class="ms-kicker">${e(project.title)} · Private</span>
      <h1>Follow this passage</h1>
      <div class="pg-label"><h2 dir="auto">${e(pin.title)}</h2><span>v${pin.version} · Line ${line} · ${active?'Approved source':'Earlier approval'}</span></div>
      <blockquote dir="auto">${e(pin.text)}</blockquote>
      ${!active?`<p class="ms-stale">These adaptations retain their original source.
        ${pin.active?`<a href="${base}/${pin.active}">Open the approved version</a>`:'There is no current approval.'}</p>`:''}
      <div class="pg-actions"><a href="${chapter}${span}">Open in chapter</a>
        <a href="${chapter}/drafts?with=single${span}">Ask the writing room</a>
        ${latest!==pin.revision?`<a href="${base}/${latest}">Latest draft · v${latestVersion}</a>`:''}</div>
    </header>
    <nav class="pg-jump" aria-label="Adaptations and releases">
      <a href="#scripts">Script <b>${scripts.length}</b></a>
      <a href="#film">Film <b>${films.length}</b></a>
      <a href="#play">Playable scenes <b>${scenes.length}</b></a>
      <a href="#editions">Editions <b>${editions.length}</b></a>
    </nav>
    <section id="scripts">
      <h2>Screenplay</h2>
      ${scripts.length?`<ul class="pg-list">${scripts.map(s=>`<li><div><strong dir="auto">${e(s.title)} · v${s.version}</strong>
          <small>${s.id===s.chosen?'Production version':s.id===s.latest?'Latest draft':'Earlier draft'}</small></div>
          <a href="${base}/screenplays?script=${s.id}#scene-${s.key}">Scene ${s.position+1} · ${e(s.heading||'Untitled')}</a></li>`).join('')}</ul>`:
        '<p>Keep the source beside you as you turn thoughts into actions and dialogue.</p>'}
      ${active?`<a href="${adaptScript(base,pin)}">Write from this passage</a>`:''}
    </section>
    <section id="film">
      <h2>Film</h2>
      ${films.length?`<ul class="pg-list">${films.map(b=>boardRow(root,b,e)).join('')}</ul>`:
        '<p>No board has been made directly from these words. Films of a player choice appear with the scene.</p>'}
      ${active?`<div class="pg-actions"><a href="${adapt('film')}#adapt">${films.length?'Plan another film':'Plan three shots'}</a>
        <a href="${adapt('film')}#adapt-team">Ask the film crew</a></div>`:''}
    </section>
    <section id="play">
      <h2>Playable scenes</h2>
      ${scenes.length?rows(recent):'<p>Choose what the player notices, when control returns and what either action changes.</p>'}
      ${earlier.length?`<details><summary>${count(earlier.length,'earlier take')}</summary>${rows(earlier)}</details>`:''}
      ${active?`<div class="pg-actions"><a href="${adapt('play')}#adapt">${scenes.length?'Adapt another way':'Write a playable scene'}</a>
        <a href="${adapt('play')}#adapt-team">Ask the scene crew</a></div>`:''}
    </section>
    <section id="editions">
      <h2>Editions and release</h2>
      <p>Saved Studio revisions linked to this selection. Exports and outside store listings are separate.</p>
      ${editions.map(x=>editionRow(root,x,e)).join('')||'<p>No linked editions yet. A rehearsal or a scene approval alone won’t publish your work.</p>'}
    </section>
  </div>`;
}
