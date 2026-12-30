import {e,layout} from '../studio-pages.mjs';

export function gamePicker({base,current,games,copies}){
  if(!games)return '';
  return `<div class="gbset-pick">
    <h2>Play in Studio</h2>
    ${games.length?`<form method="get" action="${base}/${current.id}/game">
      <label>Saved game<select name="game" required>
        <option value="">Choose a game revision</option>
        ${games.map(item=>`<option value="${item.projectId}/${item.id}">${e(item.title)} · ${e(item.label)}${item.hasScenes?' · With scenes':''}</option>`).join('')}
      </select></label>
      <button class="action">Match game actions</button>
    </form>`:`<p>Save a browser game without live character bindings to play a copy with these scenes.</p>
      <a class="quiet" href="/studio">Open Studio</a>`}
    ${copies?.length?`<details class="gbset-history"><summary>Playable copies · ${copies.length}</summary>
      <ol>${copies.map(copy=>`<li><a href="/studio/projects/${copy.projectId}/canvas?revision=${copy.id}">
      ${e(copy.title)} · ${e(copy.label)} · ${copy.count} linked</a></li>`).join('')}</ol></details>`:''}
  </div>`;
}

function row(item,slot,{source,current,clips,previous,base}){
  const clip=clips.find(option=>option.source===item.source);
  const used=event=>previous?.cues.find(cue=>cue.event===event);
  const {events}=source;
  const move=events.has('move')&&item.event.match(/^move-([1-9]\d{0,5})$/u);
  const custom=events.has('custom');
  const exact=custom?'custom':move?'move':item.event!=='move'?item.event:null;
  const choose=clip&&!used(item.event)?exact:null;
  const hint=item.returnCue;
  return `<li class="gbset-bind">
    ${clip?`<video controls playsinline preload="${slot<2?'metadata':'none'}" aria-label="Preview scene ${slot+1}"
      src="${e(clip.url)}">${clip.language?`<track kind="captions" default label="${e(clip.language)}"
        srclang="${e(clip.language)}" src="${e(clip.url.replace(/\/preview$/u,'/captions'))}">`:''}</video>`:'<div class="gbset-absent">Clip unavailable</div>'}
    <div><div class="gbset-shot">
      <span class="gbset-num">${String(slot+1).padStart(2,'0')}</span>
      <div><a href="${base}/${current.id}#scene-${slot+1}">${e(item.event)}</a>
        <p>${clip?e(clip.title)+(clip.language?' · CC '+e(clip.language):''):'Source missing. Re-pin the original or leave this scene out.'}</p>
        ${hint?`<small>${hint.kind==='sound'?'Sound':'Marker'} · ${e(hint.label)}</small>`:''}
      </div>
    </div>
    <label>Game action for scene ${slot+1}<select name="when${slot}">
      <option value="">Leave out of this copy</option>
      ${clip?[...events].map(([event,label])=>`<option value="${e(event)}"${choose===event?' selected':''}>
          ${e(label)}${!['move','custom'].includes(event)&&used(event)?' · Already in use':''}</option>`).join(''):''}
    </select></label>
    ${custom?`<label>Event called by your game<input name="event${slot}" spellcheck="false" maxlength="64" value="${e(item.event)}"></label>`:''}
    ${events.has('move')?`<label>Move number if using a move<input name="move${slot}" inputmode="numeric" maxlength="6" value="${move?move[1]:''}"></label>`:''}
    </div>
  </li>`;
}

function oldScenes(previous){
  if(!previous)return '';
  return `<section class="gbset-existing">
    <h2>Actions that already play a scene</h2>
    <p>Keep these unless you assign the same action above and allow replacement below. A replacement takes both the new scene and its return hint.</p>
    ${previous.cues.map((cue,i)=>`<label><input type="checkbox" name="replace${i}" value="${e(cue.event)}">
      <span>Allow replacement at <strong>${e(cue.event)}</strong>${cue.returnCue?' · '+e(cue.returnCue.label):''}</span></label>`).join('')}
  </section>`;
}

export function gamePage(view){
  const {current,base,game,source,fingerprint,previous}=view;
  const custom=source.kind==='custom';
  return layout('Match game actions',`<div class="film-sets gbset-match">
    <header class="stage-heading">
      <a class="back" href="${base}/${current.id}">← ${e(current.title)} · v${current.number}</a>
      <div class="gbset-heading"><h1>Match game actions</h1></div>
      <p>Play a scene after an action in <strong>${e(game.title)}</strong>. Use each action once or leave a scene out.</p>
    </header>
    <form method="post" action="${base}/${current.id}/game?game=${game.projectId}/${game.id}">
      <input type="hidden" name="fingerprint" value="${fingerprint}">
      <div>
        <ol class="gbset-bindings">${current.entries.map((item,i)=>row(item,i,view)).join('')}</ol>
        ${oldScenes(previous)}
      </div>
      <aside>
        <span class="gbset-badge">New copy</span>
        <h2>${e(game.title)}</h2><p>Based on ${e(game.label)}</p>
        ${custom?`<p>Your game must call the named event when the action succeeds. For example</p>
        <code>await window.GameBrainCinematics?.play('${e(current.entries[0].event)}')</code>
        <p><a href="/studio/projects/${game.projectId}/revisions/${game.id}/cinematics">Check events in the game</a></p>`:''}
        <label>New revision name<input name="label" required maxlength="80" value="${e(game.label.slice(0,50).toWellFormed())} · Scenes v${current.number}"></label>
        <p>Saving pins these videos to the game. Finished cuts include captions. The original stays playable and the copy stays private.</p>
        <button class="action">Save and open on Canvas</button>
        <p class="gbset-note">Try watching, then skipping. Does the next action still work both ways?</p>
      </aside>
    </form>
  </div>`,'studio');
}

export function linksToSet(items){
  if(!items?.length)return '';
  return `<details class="panel"><summary>Source scenes · ${items.length}</summary>
    <p>Review the exact scenes and their crew discussions in Content Studio.</p>
    <ul>${items.map(item=>`<li><a href="/studio/projects/${item.project}/content/scenes/${item.id}#scene-${item.slot+1}">${e(item.event)} · ${e(item.title)} · v${item.number} · Scene ${item.slot+1}</a></li>`).join('')}</ul>
    </details>`;
}
