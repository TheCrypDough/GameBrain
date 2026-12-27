import {transitionSubject,transitionPath,armLabel} from './transition.mjs';
import {afterChoice} from './continuation.mjs';
import {routeFilmForm,routeFilmLinks} from './route-film-page.mjs';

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
      <button type="button" hidden data-watch-route>Watch my choices</button>
      <button type="button" disabled hidden data-reconsider>Change the first choice</button>
    </div>
  </section>`;
}

// Only hand-written notes about the example appear here. This guide never
// reads character notes, manuscripts or decisions from the open project.
export function morningPage({base,morning,ids},e,stage){
  const lessons=[
    ['pier','The Tide Room','Two boats, one berth. Set the cost before the hand reaches the clock.',
      'Let the player see the school boat before the ferry turns. After Skip, the clue still needs to do that work.',
      'Change what Mara says to her father. Can you keep the price clear without naming it?'],
    ['school','The schoolhouse','An empty classroom should have empty hooks. The twenty coats tell us who paid for the crossing.',
      'Start low in the aisle. Hold on the door while Dad reads a name. Who will speak if he loses his voice?',
      'Replace the cough with another sign of life. Leave one detail the ending can bring back.'],
    ['post','The post office','The paper crown crosses the water in place of Dad. It gives Mara one last chance to answer him.',
      'Follow the crown to the counter. The space under a stamp makes two short words more powerful than a speech.',
      'Give Mara a different word. Show what it means later, through something she can touch.']
  ];
  return `<div class="sl sp sp-morning" data-morning>
    <nav><a href="${base}">← Story lab</a><a href="${base}/moment">Rehearse your idea</a></nav>
    <h1 class="sp-preview-title">The next morning · Two choices, four endings</h1>
    ${pathsPlayer(morning,stage,e)}
    <div class="sp-lessons" data-lessons>
      <p>Choose <b>Play story</b> to change the crossing. After the ending, <b>Watch my choices</b> plays your route as a film. <b>Watch film</b> returns to the original cut.</p>
      ${lessons.map(([part,place,why,how,prompt],i)=>`<details data-lesson="${i}"${i?' hidden':''}>
        <summary>Inside the scene · ${place}</summary>
        <div class="sp-craft">
          <div><h3>Writing</h3><p>${why}</p></div>
          <div><h3>Direction</h3><p>${how}</p></div>
          <div><h3>Try an edit</h3><p>${prompt}</p></div>
        </div>
        <form action="${base}/morning" method="post">
          <input type="hidden" name="id" value="${ids[i]}">
          <button class="action" name="part" value="${part}">Keep “${e(morning.scenes[i].title)}”</button>
          <p>Add this scene, its set and both endings as one private proposal. Your choices stay in this tab.</p>
        </form>
      </details>`).join('')}
    </div>
  </div><script type="module" src="/story-lab/paths-client.mjs"></script>`;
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
  function engines(){
    if(draft.data.scenes.length<2)return '';
    return `<details data-path-engines class="sp-films">
      <summary>Edit the whole story in a game engine</summary>
      <p>Keep each connected ending, the film route and the playable decisions. Review every layout before sharing the project. It can reveal a private place.</p>
      <form method="post" action="${action}" class="sl-actions">
        ${proof}${hidden('left',fields.left)}${hidden('right',fields.right)}
        <button class="quiet" name="intent" value="three" data-export-paths>Download Three.js project</button>
        ${paths.staged?`<button class="quiet" name="intent" value="godot" data-export-godot>Download Godot project</button>
          <button class="quiet" name="intent" value="unity" data-export-unity>Download Unity project</button>
          <button class="quiet" name="intent" value="unreal" data-export-unreal>Download Unreal project</button>`:''}
      </form>
      <p>${paths.staged?'Open project.godot in Godot 4.8. Three.js, Unity and Unreal include Play.html to try offline.':'Try Play.html in the Three.js ZIP. For Godot, Unity or Unreal, stage and approve a set in each scene.'}
        Follow README.md to use each choice in your own game.</p>
    </details>`;
  }
  function playable(){
    const {movie}=paths;
    if(!movie)return '';
    if(draft.movie)return `<p data-path-movie><a href="${revision(draft.movie)}">Open playable movie · ${movie.endings} endings</a></p>`;
    if(!movie.available)return '';
    return `<section class="sp-playable" data-path-movie>
      <h2>Let the audience choose</h2>
      <p>Make a playable movie with ${movie.endings} endings. Wait five seconds to follow the original film, or turn off the timer.</p>
      <form method="post" action="${action}" data-linked-movie>
        ${proof}${hidden('left',fields.left)}${hidden('right',fields.right)}${hidden('intent','movie')}
        <div class="sl-actions"><button class="quiet" type="submit" data-linked-make>Render playable movie</button>
          <button class="quiet" type="button" data-stop-linked hidden>Stop</button></div>
        <progress aria-label="Playable movie frames" max="${movie.frames}" value="0" hidden></progress>
        <p role="status">${movie.clips} clips · ${movie.frames} frames. Saves a private version with video and choices. The room layouts stay in Studio.</p>
      </form>
    </section>`;
  }
  function reading(){
    const selection=draft.reading;
    if(!selection||!available)return '';
    if(selection.prior)return `<p id="read" data-reading-path><a href="${revision(selection.prior)}">Open Read, watch and play</a> · Includes the passage</p>`;
    return `<details id="read" class="sp-reading" data-reading-path>
      <summary>Include the book passage</summary>
      <p>Give a reader the words, the film and the choices in one file. Watch film follows the ending you chose in the scene. Separate storyboards and recordings stay in Studio.</p>
      <blockquote dir="auto">${e(take.passage.text)}</blockquote>
      <p>Only these words from the book go in. The file also includes each selected scene and ending.${draft.data.scenes.some(s=>s.set)?
        ' Check the layouts too. A floor plan can identify a place.':''} Anyone with a copy can keep it.</p>
      <form method="post" action="${action}">
        ${proof}${hidden('left',fields.left)}${hidden('right',fields.right)}
        <label><input type="checkbox" required name="passage" value="${selection.token}" autocomplete="off">
          Include this exact passage with the scenes</label>
        <button class="action" type="submit" name="intent" value="reading">Save Read, watch and play</button>
        <p>Saves a private version. Open it to download the HTML file. Nothing is published.</p>
      </form>
    </details>`;
  }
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
      ${reading()}
      ${routeFilmForm(base,take.id,paths,e)}
      ${playable()}
      ${engines()}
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
    ${choose}${routeFilmLinks(base,take.id,paths.films,e)}${previous()}
  </div><script type="module" src="/story-lab/paths-client.mjs"></script>`;
}
