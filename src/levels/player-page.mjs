import {crewPanel} from '../figure/crew-page.mjs';
import {actionNames} from './player-actions.mjs';
import {styleChoices} from './player-roles.mjs';

export function playerContent(project,{data,saved,crew,history},e){
  const base='/studio/projects/'+project.id;
  const path=base+'/levels',desk=path+'?designer=';
  const offers=crew?.runs.flatMap(run=>run.people.flatMap(person=>person.settings))??[];
  const hints=saved?[]:crew?.hints??[];
  const protect=hints.filter(hint=>offers.some(item=>item.control===hint.key&&item.value!==hint.value));
  const config={data,parent:saved?.id??null,workflow:crew?.id??null,credits:saved?.credits??[],offers,protect:protect.map(h=>h.key)};
  return `<section class="ac pd" data-player-desk="${e(JSON.stringify(config))}" data-project="${base}" inert>
    <header class="ac-head">
      <div>
        <div class="ac-links">
          <a href="${path}">← Level Studio</a>
          <a href="${base}/cels">Cel Studio</a>
          <a href="${base}/workspace${crew?'/'+crew.id:'?job=sprites'}">${crew?'Player team':'Ask the player team'}</a>
          ${saved?.parent?`<a href="${desk}${saved.parent}">Earlier set</a>`:''}
          ${saved?`<a href="${desk}new">New player</a>`:''}
        </div>
        <h1>Direct a player</h1>
      </div>
      <div class="ac-save">
        <label><span class="sr-only">Player name</span>
          <input data-pd-name maxlength="56" dir="auto" value="${e(saved?.name??'New player')}"></label>
        <button data-pd-save class="ac-main">${saved?'Save new set':'Save four actions'}</button>
      </div>
    </header>
    <div class="ac-status">
      <span data-pd-status role="status"></span>
      <span data-pd-error role="alert"></span>
    </div>
    <div class="pd-layout">
      <div class="pd-stage">
        <canvas data-ac-canvas width="1080" height="584" tabindex="0" aria-label="Character motion preview"></canvas>
        <div class="pd-bar">
          <button data-pd-play>Play</button>
          <output data-pd-time></output>
          <label><span class="sr-only">Frame in this action</span>
            <input data-pd-frame type="range" min="1" step="1" value="1"></label>
          <button data-pd-sequence aria-pressed="false">Watch all four</button>
        </div>
        <div class="pd-shots">
          ${Object.entries(actionNames).map(([key,label])=>`<button data-pd-shot="${key}" aria-pressed="false">
            <canvas width="184" height="144" aria-hidden="true"></canvas>
            <span>${label}</span></button>`).join('')}
        </div>
        <div class="pd-bar" data-pd-links hidden>
          ${saved?`<a class="pd-action" href="${path}?cast=${saved.id}" data-pd-level>Play in a level →</a>
            <a data-pd-edit="${e(JSON.stringify(saved.actor))}">Edit this action in Cel Studio →</a>`:''}
        </div>
        <p class="ac-hint" data-pd-tip></p>
      </div>
      <aside class="pd-settings">
        ${hints.length?`<p class="ac-hint" data-pd-hints>Starting from your brief · ${hints.map(h=>e(h.label)+' · '+e(h.value)+(h.fixed?' (fixed)':'')).join(', ')}</p>`:''}
        ${protect.length?`<p class="ac-hint" data-pd-difference>The team suggested another option for ${protect.map(h=>e(h.label.toLowerCase())).join(', ')}. Try the group to keep your choice. Compare individual options in Team directions.</p>`:''}
        ${offers.length?`<button data-pd-group>Try team directions</button>`:crew?`<a href="${base}/workspace/${crew.id}#team-work">Check the team’s replies →</a>`:''}
        <div class="ac-fields">
        ${Object.entries(styleChoices).map(([key,[name,items]])=>`<label>${name}
          <select data-pd-choice="${key}">${items.map(label=>`<option>${label}</option>`).join('')}</select>
        </label>`).join('')}
        </div>
        <p class="ac-hint">These choices change the drawings. Level Studio controls speed and jump height.</p>
        ${crewPanel(crew,saved,base,e,{object:'player',back:'Show performance'})}
        <details>
          <summary>How do the actions work?</summary>
          <p>Standing and running repeat. Jump starts at takeoff. Fall starts at the top of the jump. Both hold their last drawing until the next movement.</p>
          <p>Save the set to make four editable actions. Open one in Cel Studio to change a pose, then choose that new version in the Player tab of a level. A saved level keeps its original drawings.</p>
        </details>
        <details>
          <summary>Saved players</summary>
          <ol data-pd-history>${history.rows.map(item=>`<li><a href="${desk}${item.id}">${e(item.name)}</a></li>`).join('')}</ol>
          ${history.before?`<button data-pd-more="${history.before}">Older players</button>`:''}
        </details>
      </aside>
    </div>
  </section><script type="module" src="/levels/player-client.mjs"></script>`;
}
