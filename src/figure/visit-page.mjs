import {visitOptions} from './visit-rules.mjs';

export function visitHeader({visitor:{spec,path,selection},portable},e){
  const url=portable?'':path+'/meet.html?'+e(new URLSearchParams(selection).toString());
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
  return `<form class="ag-cast" action="${path}/meet" method="get">
    ${select('player','You',[['','Studio lead'],...actors])}
    ${select('guest','Scene partner',[['','Studio partner'],...actors])}
    ${memory?rule('after')+rule('task')+rule('forget'):
      '<p class="ac-hint">Save a choice and a return line in the rehearsal to give this character a memory.</p>'}
    <details class="ag-behavior">
      <summary>Gestures &amp; movement</summary>
      ${rule('approach')}${rule('hello')}${rule('refusal')}
      ${memory?`<p class="ac-hint">When walking with the player</p>${rule('gap')}${rule('pace')}`:''}
    </details>
    <button type="submit" class="ac-main">Apply and restart</button>
    ${older?`<button type="submit" name="before" value="${older}">Apply and see earlier takes</button>`:''}
    ${browsing?`<button type="submit">Apply and see latest takes</button>`:''}
    <a href="/studio/projects/${project.id}/actors">Create a performance →</a>
  </form>
  <p class="ac-hint">Apply casting before downloading. The game includes the character’s name, lines, choices
    and the two models. Draft notes and performance titles stay private. Reset or reload clears memory.</p>`;
}
