import {askVisitor,visitSuggestions} from './visit-team-page.mjs';
import {visitOptions} from './visit-rules.mjs';

export function visitHeader({visitor:{spec,path,selection,saved},portable},e){
  const url=portable?'':path+'/meet.html?'+e(new URLSearchParams(saved?{version:saved.id}:selection).toString());
  return `<div>
    ${portable?'':`<div class="ac-links"><a href="${path}">← Conversation</a></div>`}
    <h1>Meet <bdi>${e(spec.graph.name)}</bdi></h1>
  </div>
  ${portable?'':`<div class="ac-links"><a download href="${url}" data-visit-download>Offline game · HTML ↓</a></div>`}`;
}

export function speechPanel(visitor,e){
  return `<div class="ag-speech" data-visit-panel>
    <div role="status" aria-atomic="true">
      <div class="ag-speaker"><bdi>${e(visitor.spec.graph.name)}</bdi>
        <span data-visit-memory hidden>Choice remembered</span></div>
      <p data-visit-line dir="auto"></p>
    </div>
    <div class="ag-replies" role="group" aria-label="Conversation" data-visit-replies></div>
  </div>`;
}

function versionPanel({project,visitor},memory,e){
  const {versions,past,saved,path,canBuild}=visitor;
  if(!saved&&!versions.rows.length&&!past)return '';
  const base='/studio/projects/'+project.id;
  const open=path+'/meet?version=';
  const revision=saved?.revision;
  const release=!saved?'':revision?`<div class="ac-links" data-visit-built>
      <a href="${base}/canvas?revision=${revision}" data-visit-canvas>Review on Canvas →</a>
      ${visitor.canFilm?`<a href="${base}/revisions/${revision}/cinematics">Add a film scene</a>`:''}
      <a href="${base}#revision-${revision}" data-visit-revision>Revision and release</a>
    </div>`:canBuild?`<form class="ag-build" data-visit-build action="${path}/meet-build?version=${saved.id}" method="post">
      <label>Private revision name<input name="label" maxlength="80" required value="Character visit · v${saved.version}"></label>
      <button type="submit">Build v${saved.version} for Canvas</button>
    </form>`:'<p class="ac-hint">Enable browser builds on the Studio host for Canvas review.</p>';
  const label=row=>{
    const {selection:r,version}=row;
    const keys=memory?['after','task','forget']:['approach','hello','refusal'];
    const summary=keys.map(k=>visitOptions[k][1][r[k]]).join(' · ');
    return `<a data-visit-version href="${open}${row.id}"${row.id===saved?.id?' aria-current="page"':''}>
      <b>v${version}${row.revision?' · Built':''}</b> · ${e(summary)}
      <span>${e(row.cast.join(' + '))}</span>
    </a>`;
  };
  return `<div class="ag-versions">
    ${saved?`<strong>Saved visit · v${saved.version}</strong>
      <a data-visit-outside href="${base}/landscape?visit=${saved.id}">Meet in a landscape →</a>${release}`:''}
    <details${past?' open':''}>
      <summary>Saved visits</summary>
      ${versions.rows.map(label).join('')}
      ${versions.before?`<a href="${path}/meet?history=${versions.before}">Earlier versions</a>`:''}
      ${past?`<a href="${path}/meet">Latest versions</a>`:''}
    </details>
  </div>`;
}

export function visitControls({visitor,portable,project},e){
  const {spec,selection,path,rows,older,browsing}=visitor;
  const memory=spec.graph.nodes.some(n=>n.memory);
  if(portable)return `<p class="ac-hint">The gold dot marks your scene partner. Talk with F or the buttons.
    ${memory?'Try returning with a choice. ':''}Reset starts the meeting over.</p>`;
  function select(name,title,entries){
    return `<label>${title}<select name="${name}">${entries.map(([id,label])=>
      `<option value="${e(id)}"${selection[name]===id?' selected':''}>${e(label)}</option>`).join('')}</select></label>`;
  }
  const rule=key=>select(key,visitOptions[key][0],Object.entries(visitOptions[key][1]));
  const actors=rows.map(row=>[row.id,row.name+' · v'+row.version]);
  return `${versionPanel({project,visitor},memory,e)}
  ${askVisitor(visitor,e)}
  <form class="ag-cast" action="${path}/meet" method="get">
    ${visitSuggestions({visitor,project},e)}
    ${select('player','You',[['','Studio lead'],...actors])}
    ${select('guest','Scene partner',[['','Studio partner'],...actors])}
    ${memory?rule('after')+rule('task')+rule('forget'):
      '<p class="ac-hint">Save a choice and a return line in the rehearsal to give this character a memory.</p>'}
    <details class="ag-behavior">
      <summary>Gestures &amp; movement</summary>
      ${rule('approach')}${rule('hello')}${rule('refusal')}
      ${memory?`<p class="ac-hint">When walking with the player</p>${rule('gap')}${rule('pace')}`:''}
    </details>
    <div class="ag-save">
      <button type="submit">Apply and restart</button>
      <button type="submit" class="ac-main" data-visit-save formmethod="post">Save &amp; play</button>
    </div>
    ${older?`<button type="submit" name="before" value="${older}">Apply and see earlier takes</button>`:''}
    ${browsing?`<button type="submit">Apply and see latest takes</button>`:''}
    <a href="/studio/projects/${project.id}/actors">Create a performance →</a>
  </form>
  <p class="ac-hint">Apply changes before downloading. Save a version to build and review it privately. The game includes the character’s name, lines, choices
    and the two models. Draft notes and performance titles stay private. Reset or reload clears memory.</p>
  <script type="module" src="/figure/visit-team-client.mjs"></script>`;
}
