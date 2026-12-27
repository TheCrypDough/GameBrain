import {transitionSubject,transitionPath,armLabel} from './transition.mjs';
import {afterChoice} from './continuation.mjs';

export function pathsPlayer(data,stage,e){
  return `<section class="sp-screen" data-story-run="${e?e(JSON.stringify(data)):''}" aria-label="Watch or play">
    <header><div class="sp-caption">
      <span data-path-number></span>
      <h2 tabindex="-1" data-path-title aria-live="polite"></h2>
    </div>
    <div class="sp-modes">
      <button disabled type="button" data-watch-story>Watch film</button>
      <button disabled type="button" data-play-story>Play story</button>
      <button disabled type="button" data-sound aria-pressed="false">Sound off</button>
    </div></header>
    <p data-earlier hidden></p>
    ${data.scenes.map(scene=>stage(!!scene.set,true)).join('')}
    <div class="sp-after">
      <p data-path-end hidden role="status"><b>End of story</b> <span data-final-choice></span></p>
      <button type="button" disabled hidden data-reconsider>Change the first choice</button>
    </div>
  </section>`;
}

export function pathsPage({project,base,take,paths},e,stage){
  const {choices,builds,continuations,draft,fields,available}=paths;
  const first=take.scene,action=base+'/'+take.id+'/paths',root='/studio/projects/'+project.id;
  const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${e(value)}">`;
  const proof=hidden('review',take.reviews[0].id);
  const revision=id=>root+'/revisions/'+id+'/play';
  const nav=`<nav><a href="${base}/${take.id}#review">← Author review</a>
    <a href="${root}/manuscript">Manuscript</a><a href="${base}/moment">Rehearse another scene</a></nav>`;
  function path(side){
    const film=first.film===side;
    const written=continuations.filter(row=>row.arm===side);
    const here=new Set(written.map(row=>row.id));
    const next=afterChoice(take.id,take.reviews[0].id,side);
    const options=choices.map(({proof,title,line})=>{
      const label=here.has(proof.split('.')[0])?'After '+armLabel(side)+' · '+title:title;
      return `<option value="${proof}" data-opening="${e(line)}"${fields?.[side]===proof?' selected':''}>${e(label)}</option>`;
    });
    return `<section class="sp-arm">
      <div class="sp-label"><span>${side==='left'?'A':'B'}</span><span>${film?'Film and game':'Game'}</span></div>
      <h2>${e(first[side])}</h2>
      <p>${e(first[side+'Value'])}</p>
      <p class="sp-quote">${e(first[side+'Later'])}</p>
      <label>Next scene
        <select name="${side}">
          <option value="">End here</option>
          ${options.join('')}
        </select>
      </label>
      <p data-next-line aria-live="polite"></p>
      <div class="sp-next">
        <a data-write-next="${side}" href="${base}/moment?after=${next}">Write what follows ${armLabel(side)} →</a>
        ${written.length?`<details><summary>Started here · ${written.length}</summary>
          ${written.map(row=>`<a data-started="${side}" href="${base}/${row.id}#review">${e(row.title)} · Take ${row.version} · ${row.approved?'Approved':'Check review'}</a>`).join('')}</details>`:''}
      </div>
    </section>`;
  }
  function previous(){
    if(!builds.length)return '';
    return `<section class="sp-previous"><h2>Saved browser versions</h2>
      ${builds.map(saved=>`<div class="sl-actions">
        <a href="${revision(saved.id)}">${e(saved.label)}</a>
        ${saved.left===undefined||saved.right===undefined?'<span>An approval changed. You can still play this version.</span>':
          `<button type="button" class="quiet" hidden data-reuse-paths data-left="${saved.left}" data-right="${saved.right}">Use these paths</button>`}
      </div>`).join('')}</section>`;
  }
  const choose=`<form action="${action}" method="post" data-path-form>
    ${proof}
    <div class="sp-split">${path('left')}${path('right')}</div>
    <p>${choices.length?'Choose a scene on either side or finish after the first decision. Only current, approved scenes appear.':
      'You can try this scene on its own. Approve another scene in this project to add it after either choice.'}</p>
    <div class="sl-actions"><button class="action" name="intent" value="rehearse" data-path-preview>Preview story</button>
      <a href="${base}/${take.id}#scenes">Saved scenes</a></div>
  </form>`;
  const intro=`<span class="sl-tag">Story lab · Take ${take.version}</span>
    <h1>What happens next?</h1>
    <p class="sp-opening"><b>${e(first.title)}</b> · ${e(first.opening)}</p>
    <p>Read the last line of each path beside the next opening. Does the world still make sense after that decision?</p>`;
  function preview(){
    const tests=['left','right'].filter(arm=>fields[arm]).map(arm=>{
      const subject=transitionSubject(take.id,fields.review,arm,fields[arm]);
      const target=draft.data.scenes[draft.data.next[arm]];
      return `<a data-test-transition="${arm}" href="${e(root+transitionPath({take:take.id,subject}))}">${armLabel(arm)} · ${e(target.title)} →</a>`;
    });
    return `<h1 class="sp-preview-title">Story preview</h1>
      ${pathsPlayer(draft.data,stage,e)}
      <div class="sp-save">
        ${draft.prior?`<a class="action" data-path-saved href="${revision(draft.prior)}">Open saved browser version</a>`:
          available?`<form method="post" action="${action}">
            ${proof}${hidden('left',fields.left)}${hidden('right',fields.right)}
            <button name="intent" value="build" data-path-build class="action">Save private browser version</button></form>`:
          '<p>Enable browser builds on this host to save a playable version.</p>'}
        <a href="#choose-paths">Change paths</a>
      </div>
      <p hidden role="status" data-path-refresh>These scenes changed. <a href="#choose-paths">Preview your new paths</a> before saving.</p>
      ${tests.length?`<section data-test-paths><h2>Does the next scene fit?</h2>
        <p>Replay just the cut, ask the crew or try another opening.</p>
        <div class="sl-actions">${tests.join('')}</div></section>`:''}
      <p>The browser version includes all the selected endings, even ones you have not played.
        ${draft.data.scenes.some(s=>s.set)?'It also contains the floor plans and camera positions. A layout can identify a place. ':''}
        You decide separately whether to share it.</p>
      <h2 id="choose-paths" tabindex="-1">Change paths</h2>`;
  }
  return `<div class="sl sp" data-story-paths>
    ${nav}${draft?preview():intro}
    ${choose}${previous()}
  </div><script type="module" src="/story-lab/paths-client.mjs"></script>`;
}
