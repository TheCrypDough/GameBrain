import {gamePicker} from './game-page.mjs';
import {randomUUID} from 'node:crypto';
import {e,layout} from '../studio-pages.mjs';
import {returnAnchors,returnSounds} from '../transition-cues.mjs';
import {maxCues} from '../game-cinematics.mjs';

function versions(base,list,current){
  if(!list.length)return '';
  return `<details class="gbset-history"><summary>${current?'Version history':'Saved sets'} · ${list.length}</summary>
    <ol>${list.map(item=>`<li><a href="${base}/${item.id}"${item.id===current?.id?' aria-current="page"':''}>
      <span>v${item.number}</span> ${e(item.title)} <small>${e(item.created.slice(0,10))}</small></a></li>`).join('')}</ol>
  </details>`;
}

function controls(){
  return `<form id="gbset-form">
    <label>Set title<input id="gbset-title" required maxlength="80" placeholder="Give these scenes a name"></label>
    <div class="gbset-meta"><span id="gbset-count"></span><span id="gbset-size"></span></div>
    <label>Clip<select id="gbset-source" required><option value="">Choose footage</option></select></label>
    <label>Game event<input id="gbset-event" required spellcheck="false" autocomplete="off" maxlength="64"
      aria-describedby="gbset-guide" placeholder="Door.Opened"></label>
    <p class="gbset-note" id="gbset-guide">Name the action that starts this scene. Match the spelling and capitals in your game.</p>
    <fieldset class="gbset-kind"><legend>When control returns</legend><div>
      ${[['none','No hint'],['landmark','Marker'],['sound','Sound']].map(([kind,label])=>
        `<label><input type="radio" name="hint" value="${kind}"><span>${label}</span></label>`).join('')}
    </div></fieldset>
    <label id="gbset-wording" hidden><span>Next action</span><input id="gbset-label" maxlength="60" placeholder="Follow the light"></label>
    <label id="gbset-where" hidden>Position<select id="gbset-anchor">
      ${returnAnchors.map(a=>`<option value="${a}">${a[0].toUpperCase()+a.slice(1).replace('-',' ')}</option>`).join('')}
    </select></label>
    <label id="gbset-effect" hidden>Return sound<select id="gbset-sound">
      ${Object.entries(returnSounds).map(([key,label])=>`<option value="${e(key)}">${e(label)}</option>`).join('')}
    </select></label>
    <div class="gbset-ops"><button type="button" class="quiet" id="gbset-up">Move up</button>
      <button type="button" class="quiet" id="gbset-down">Move down</button>
      <button type="button" class="quiet" id="gbset-remove">Remove</button></div>
    <p role="alert" id="gbset-error" hidden></p>
    <div class="gbset-save"><button type="button" class="quiet" id="gbset-add">+ Add scene</button>
    <button class="action" id="gbset-save" disabled>Save set</button></div>
  </form>`;
}

function crew({base,current,project,discussions}){
  const room='/studio/projects/'+project.id+'/workspace/';
  return `<div class="gbset-crew">
    <a id="gbset-origin" hidden></a>
    ${discussions.map(({id,version,slot})=>`<a hidden data-discussion="${slot}" href="${room}${id}">Open discussion v${version}</a>`).join('')}
    <details><summary>Ask the crew when to cut</summary>
      <p>The Cinematics &amp; Editorial Lead brings together gameplay, cutaways, editing, continuity, playable film and playability. They can also recommend keeping control at both moments.</p>
      <form method="post" action="${base}/${current.id}/crew" id="gbset-ask">
        <input type="hidden" name="slot"><input type="hidden" name="original">
        <input type="hidden" name="request" value="${randomUUID()}">
        <label>What happens in this scene?<textarea rows="2" maxlength="200" required name="scene" placeholder="The boat leaves without its captain."></textarea></label>
        <label>Moment A · <span id="gbset-first"></span><input name="a" maxlength="78" required placeholder="The player unties the boat"></label>
        <label>Alternative event name<input name="alternate" maxlength="64" required autocomplete="off" spellcheck="false" placeholder="Boat.Departed"></label>
        <label>Moment B<input name="b" maxlength="78" required placeholder="The player reaches the far shore"></label>
        <label>Keep after Skip · optional<input name="fact" maxlength="120" placeholder="The captain stayed behind."></label>
        <p class="gbset-note">The team gets your scene description, both moments and any fact you enter. Footage, captions, event names and return hints stay private. Check the recipients before sending.</p>
        <button class="quiet">Prepare crew discussion</button>
      </form>
    </details>
  </div>`;
}

function proposal({trial,project}){
  if(!trial)return '';
  return `<aside class="gbset-proposal">
    <strong>Trying ${trial.choice} · ${e(trial.label)}</strong>
    <p>Scene ${trial.slot+1} uses <code>${e(trial.event)}</code> in this draft. Save to keep it.</p>
    ${trial.fact?`<p><b>Keep after Skip</b> · ${e(trial.fact)}</p>`:''}
    <a href="/studio/projects/${project.id}/workspace/${trial.id}">Return to the discussion</a>
  </aside>`;
}

function delivery(view){
  const {base,current,native}=view;
  return `<div class="gbset-saved">
    <div class="gbset-meta"><span id="gbset-count"></span><span id="gbset-size"></span></div>
    <h2 id="gbset-event"></h2>
    <p id="gbset-return"></p>
    <a class="quiet" id="gbset-edit" href="${base}/${current.id}/edit">Edit as a new version</a>
    ${crew(view)}
    ${gamePicker(view)}
    <form method="post" action="${base}/${current.id}/download">
      <h2>Take into an engine</h2>
      <label>Player<select name="format" id="gbset-format">
        <option value="film-pack">Browser and Three.js</option>
        ${native?`<option value="godot-scenes">Godot 4</option>
          <option value="unity-scenes">Unity 6</option><option value="unreal-scenes">Unreal 5</option>`:''}
      </select></label>
      <p id="gbset-format-info"></p>
      <button class="action" id="gbset-download" disabled>Download ZIP</button>
      <p class="gbset-note">Includes the event names, footage, captions and hints. Check rights and media metadata before sharing.</p>
    </form>
  </div>`;
}

function workspace(view){
  const {edit,base,current,options,chosen}=view;
  if(!options.length&&!current)return `<section class="gbset-empty">
    <h2>Start with a finished shot</h2>
    <p>Render a cut here or pin an MP4 or WebM to this project in the Library. Your game can come later.</p>
    <div class="row"><a class="action" href="/studio/projects/${view.project.id}/content">Open Content Studio</a>
    <a class="quiet" href="/studio/library">Open Library</a></div></section>`;
  const entries=current?.entries??[{source:chosen?.source??'',event:'Scene.Open'}];
  if(view.trial)entries[view.trial.slot]={...entries[view.trial.slot],event:view.trial.event};
  const state={options,entries,base,edit,limit:maxCues,trial:view.trial?.slot,room:'/studio/projects/'+view.project.id+'/workspace/',
    title:current?.title??chosen?.title?.slice(0,80)??'',previous:current?.id};
  return `<div class="gbset-workspace" id="gbset-desk" data-state="${e(JSON.stringify(state))}">
      <div class="gbset-screen">
        <div class="gbset-image">
          <video id="gbset-film" aria-label="Scene preview" controls playsinline preload="metadata"></video>
          <div id="gbset-empty">Select a clip to preview it</div>
          <strong id="gbset-marker" hidden></strong>
        </div>
        <div class="gbset-bar">
          <button class="quiet" id="gbset-play" type="button" disabled>Replay</button>
          <button class="quiet" id="gbset-skip" type="button" disabled>Skip</button>
          <button class="quiet" id="gbset-step" type="button" hidden>Take a step</button>
          <span id="gbset-result" role="status">Listen at the end, then try Skip.</span>
        </div>
        <div class="gbset-list-heading"><h2>Scene order</h2><span id="gbset-total"></span></div>
        <ol id="gbset-list" aria-label="Choose a scene"></ol>
      </div>
      <div class="gbset-settings">${edit?controls():delivery(view)}</div>
    </div>
    <noscript>Enable JavaScript to preview scenes, choose clips and save changes.</noscript>
    <script defer src="/film-pack/editor.js" integrity="${view.editorHash}"></script>`;
}

export function sceneSetPage(view){
  const {base,project,current,edit,history,others}=view;
  const title=!current?'Scenes for games':edit?'Edit scenes':current.title;
  return layout(title,`<div class="film-sets">
    <header class="stage-heading"><a class="back" href="/studio/projects/${project.id}/content">← ${e(project.title)} · Content Studio</a>
      <div class="gbset-heading"><h1>${e(title)}</h1>
      ${current?`<span class="gbset-badge">${edit?'Based on ':''}v${current.number}</span>`:''}</div>
      <div class="gbset-links">
      ${current?`<a href="${base}">New set</a>${edit?`<a href="${base}/${current.id}">View saved version</a>`:''}`:
        '<span>Choose footage, name the trigger and try the return to play.</span>'}
      ${versions(base,history,current)}${current?versions(base,others):''}
      </div>
    </header>
    ${proposal(view)}${workspace(view)}
    <details class="gbset-tips"><summary>How do I connect a scene to a game?</summary>
      <p>Choose a clip for each moment. A game might call <code>Bridge.Open</code> after the player lowers a bridge. Use a marker to point out the next action or pair a sound with readable text. The action should stay complete whether the player watches or skips.</p>
      <p>Try the return here, then save. Choose a Studio game and match actions, or download a player. Each ZIP comes with an example and an integration guide. This preview checks the hint and the next tap. Test your game’s own inputs and simulation in its engine.</p>
      <p>Finished cuts carry their separate captions. Pinned videos use the media as it is. Keep the original version pinned for later downloads. You can reuse a clip for more than one event.</p>
    </details>
  </div>`,'studio');
}
