import {canvasLines} from './canvas-lines.mjs';
import {sceneFields} from './scene.mjs';
import {firstLines} from './sketch.mjs';
import {openingStudy} from './first-page.mjs';

const prompts={opening:'What do we see first?',clue:'What makes us hesitate?',left:'Action A',right:'Action B',
  leftLater:'After A',rightLater:'After B'};
const sample={title:'Use the opening line',line:'What do you do?',actor:'The player',want:'Choose between the two actions',
  leftReply:'Repeat action A',rightReply:'Repeat action B',reminder:'Repeat the opening',
  leftValue:'Repeat action A',rightValue:'Repeat action B'};

const pictureHints={opening:'A detail that matters in the held picture',clue:'What should a player know even after Skip?',
  left:'One possible move',right:'A different way forward',leftLater:'What do they gain or lose?',rightLater:'How does the world change?'};
function cue(k,label=prompts[k],example=firstLines[k]??sample[k]){
  const max=sceneFields[k][1],required=Object.hasOwn(firstLines,k);
  const attrs=`name="${k}" maxlength="${max}" placeholder="${example}"${required?' required':''}`;
  return `<label><span>${label}</span>${max>100?`<textarea ${attrs} rows="2"></textarea>`:`<input ${attrs}>`}</label>`;
}
function frameReference({mark,title,cut,frames,shot,offset,media,sound},e){
  return `<figure class="fm-hold" data-film-mark="${mark}" data-frames="${frames}" data-frame="${cut.frame}">
    <figcaption><bdi>${e(title)}</bdi><span>Shot ${shot} · F${cut.frame} · +${offset}</span></figcaption>
    <video playsinline muted preload="auto" disablepictureinpicture aria-label="Film held at frame ${cut.frame}" src="${media}"></video>
    <div class="fm-actions">
      <button type="button" disabled data-see-mark>Replay to F${cut.frame}</button>
      ${sound?'<button type="button" disabled data-mark-sound aria-pressed="false">Sound off</button>':''}
    </div>
    <p role="status"></p>
  </figure>`;
}

function references(sources,e,crew,prior,filmRef,script){
  if(!sources?.length)return '';
  return `<details class="fm-source" data-reading${prior||script?' open':''}>
    <summary>${script?'Screenplay lines':prior?'What already happened':filmRef?'Use a shot direction':'Read alongside your scene'} <small>Private · ${sources.length} ${sources.length===1?'source':'sources'}</small></summary>
    <label${prior||script?' hidden':''}>Reference<select data-sources="${e(JSON.stringify(sources))}">${sources.map((s,i)=>`<option value="${i}">${e(s.title)}</option>`).join('')}</select></label>
    ${crew&&sources.some(s=>s.starter)?`<div class="fm-starter" data-starter hidden>
      ${prior?`<label class="fm-film"><input type="checkbox" data-include-character autocomplete="off">
        <span>Include my private character line<br><b>${e(prior.actor)}</b></span></label>`:''}
      <button type="button" class="action" data-prepare>Prepare crew brief</button>
      <p>${prior?'Copy the action, result, reaction and last line. You can name the character yourself in the brief. Review it before sending.':
        'Copy one line from your pitch and this team’s book, film and game suggestions. You can edit the brief before sending.'}</p>
    </div>`:''}
    <label><span>Highlight only the words you want to copy.</span>
      <textarea data-reference rows="4" readonly>${e(sources[0].body)}</textarea></label>
    <div class="fm-use"><label>Copy to<select data-target>${Object.entries(prompts).map(([k,label])=>`<option value="${k}">${label}</option>`).join('')}${crew?'<option value="crew">Scene crew brief</option>':''}</select></label>
      <button type="button" data-use>Use selection</button></div>
    <p role="status"></p></details>`;
}

function fileBar(offline,base,filmRef){
  return `<section class="fm-files" aria-label="Draft files">
    <div class="fm-file-row">
      ${filmRef?'<label class="fm-picker">Open draft<input type="file" accept=".json,application/json" data-import disabled></label><button type="button" data-example-lines>Try an example</button>':''}
      <button type="button" data-export disabled>Save draft file</button>
      ${offline?'':`<form action="${base}/desk" target="_blank" rel="noopener" method="post">
        <button type="submit" name="kind" value="blank">Get blank offline desk</button></form>`}
    </div>
    <p>Draft files include your lines and private character notes in plain text. You can save an unfinished scene.
      ${offline?'Open the file here or in Studio under Rehearse your idea. This page keeps no copy when you close it. <a href="#ferry" target="_blank" rel="noopener">Play the ferry example ↗</a>':
        'Opening a file only fills in the fields. The offline desk downloads without project data.'}</p>
    <p role="status" data-export-note></p>
  </section>`;
}

function openingExport(enabled){
  return `<template data-opening-export>
    <details class="look-export">
      <summary>Save a short film</summary>
      ${enabled?`<p>Make a silent film at 720p, 24 fps. Only these two lines, the cut and backdrop go to your Studio host. The film stays out of the Library.</p>
        <div class="look-export-row">
          <button type="button" data-print-start>Make MP4</button>
          <button type="button" data-print-stop hidden>Cancel</button>
          <a class="action" download="gamebrain-opening.mp4" data-print-link hidden>Download MP4</a>
          <a download="gamebrain-opening.vtt" data-print-cues hidden>Captions</a>
        </div>
        <progress data-print-bar aria-label="Rendering progress" hidden></progress>
        <p role="status" data-print-note></p>`:
        `<p>Start Studio with local film rendering to make an MP4. You can still save the editable offline file.</p>`}
    </details>
  </template>`;
}

export function momentContent(view,e,stage,crew=''){
  const {base,home,next,project,sources,set,prior,filmRef,script,offline=false}=view;
  const line=k=>cue(k,prompts[k],filmRef?pictureHints[k]:undefined);
  if(script&&!script.current)return `<div class="sl fm">
    <nav><a href="${base}">Saved scenes</a><a href="${view.root}/missions/${view.crewId}">Earlier discussion</a></nav>
    <h1>The production choice changed</h1>
    <p>This crew discussed scene ${script.position+1} of screenplay v${script.version}. Open the current version to make a new playable scene.</p>
    <a class="action" href="${home}">Read the original lines</a></div>`;
  if(prior&&!prior.current)return `<div class="sl fm">
    <nav><a href="${base}">Saved scenes</a><a href="${view.root}/missions/${view.crewId}">Earlier discussion</a></nav>
    <header><div><span class="sl-tag">Story lab · Earlier rehearsal</span><h1>An earlier approval changed</h1>
      <p>After “${e(prior.action)}” · ${e(prior.result)}</p>
      <p>That crew brief belongs to take ${prior.version} of “${e(prior.title)}”. Choose a current approval to continue.</p>
      <div class="fm-file-row"><a class="action" href="${home}">Check the earlier choice</a>
        <a href="${base}/moment">Write a separate scene</a></div></div></header></div>`;
  return `<div class="sl fm" data-desk${offline?' data-portable':''} data-set="${e(JSON.stringify(set))}">
    ${offline?'<div class="fm-brand"><b aria-hidden="true">G</b>GameBrain <span>Offline</span></div>':`<nav><a href="${home||base}">← ${script?'Screenplay v'+script.version+' · Scene '+(script.position+1):prior?'Earlier choice':filmRef?'Original movie':home?'Idea room':'Story lab'}</a>
      <a href="${base}">Saved scenes</a><a href="/studio/projects/${project.id}/manuscript">Manuscript</a></nav>`}
    <header><div><span class="sl-tag">Story lab · Private rehearsal</span><h1>${script?'Where do players take over?':prior?'Write the next scene':filmRef?'What can the player change?':'Rehearse your idea'}</h1>
      ${script?`<p data-from-script><bdi>${e(script.heading)}</bdi> · Characters ${script.start+1}–${script.end}</p>
        <p>Choose the last clue before control changes hands. Ask the scene crew for two paths or write your own. Saving creates a separate take.</p>`:
        prior?`<p data-previous-choice>After “${e(prior.action)}” · ${e(prior.result)}</p>
        <p>Show what changed. Give the character a new decision. Save this scene for its own review.</p>`:
        filmRef?`<p>At F${filmRef.cut.frame}, offer two actions with different consequences. Save to review them with the film.</p>`:
        '<p>Choose the film ending. Let the player change it.</p>'}</div>
      ${filmRef?'':`<div class="fm-file-row"><label class="fm-picker">Open draft<input type="file" accept=".json,application/json" data-import disabled></label>
      ${!prior?'<button type="button" data-look-open disabled>Try your opening</button>':''}
      <button type="button" data-example-lines>Try an example</button></div>`}</header>
    <p role="status" data-file-note></p>
    ${canvasLines(view,e)}
    <div class="fm-work">
    <aside>${filmRef?frameReference(filmRef,e):''}
      ${references(sources,e,script?'':crew,prior,filmRef,script)}
      <div class="fm-monitor" aria-hidden="true">
        <div><span data-title>First cut</span><span>24 FPS</span></div>
        <div class="fm-frame"><strong data-monitor>Your opening goes here.</strong></div>
        <div><span data-caption>Opening</span><span data-duration>0 of 6</span></div>
      </div>
      <div class="fm-track" data-track aria-label="Jump to a line">
        ${Object.keys(firstLines).map(k=>`<button type="button" data-jump="${k}" aria-label="Edit ${prompts[k]}">${({opening:'Open',clue:'Clue',left:'A',leftLater:'After A',right:'B',rightLater:'After B'})[k]}</button>`).join('')}
      </div>
      <p class="fm-teach" data-lesson>Start with a detail a camera could catch. Save the explanation for later.</p>
    </aside>
    <form data-lines ${offline?'autocomplete="off"':`action="${base}/moment" method="post"`}>
      ${offline?'':`<input type="hidden" name="id" value="${next}">`}
      ${script?`<input type="hidden" name="path" value="${e(script.path)}">`:prior?`<input type="hidden" name="after" value="${e(prior.after)}">`:''}
      ${crew?`<div class="ms fm-crew" id="scene-crew">${crew}</div>`:''}
      <div class="fm-block"><h2>Set the scene</h2>
        ${filmRef?'<p>Describe the picture in your own words. Watch cut and Play choices test the writing. The playable cut will use the movie through the held frame.</p>':''}
        ${line('opening') }${line('clue')}
        <details class="fm-cut" data-cut>
          <summary>Reveal timing <small data-cut-label>Automatic</small></summary>
          <div>
            <label>Frame at 24 fps
              <input type="text" name="openingCut" maxlength="3" inputmode="numeric" pattern="[1-9][0-9]{1,2}"
                autocomplete="off" placeholder="Auto" aria-describedby="cut-help"></label>
            <button type="button" data-cut-reset>Use automatic timing</button>
          </div>
          <p id="cut-help">Choose frame 12 to 360. The clue appears here in both the film and the game. Clear the field to let the scene set its pace.</p>
        </details>
        <p>Players who skip still get the clue. Under What survives the choice? you can give them a different opening line.</p>
        ${crew&&!prior&&!script?`<div class="fm-brief" data-cue-prepare hidden>
          <button type="button" data-cue-brief>Prepare scene brief</button>
          <button type="button" data-cue-film${filmRef?' hidden':''} aria-describedby="short-help">Direct as film ↗</button>
          <p data-cue-status role="status">Start a brief for six specialists with just these two lines. Review it before sending.</p>
          <p id="short-help"${filmRef?' hidden':''}>Open just the lines and timing in a new Studio tab for a three-shot film. No save or crew request.</p>
        </div>`:''}</div>
      <div class="fm-block"><h2>Give the choice a cost</h2>
      <div class="fm-pair">${['left','right'].map((k,i)=>`<div>${line(k)}${line(k+'Later')}
      <label class="fm-film"><input type="radio" value="${k}" name="film"${i?'':' checked'}> Film follows ${'AB'[i]}</label></div>`).join('')}</div></div>
      <details class="fm-extra"><summary>Title, dialogue and character <small>Optional</small></summary>
        <p>The opening doubles as a working title. Each action appears before its ending. Replace these defaults here.</p>
        ${cue('title','Working title') }${cue('line','Before the choice')}
        <div class="fm-pair">${cue('leftReply','Immediate reaction to A') }${cue('rightReply','Immediate reaction to B')}</div>
        ${cue('actor','Whose scene is this? · Private') }${cue('want','What do they want? · Private')}
      </details>
      <details class="fm-extra" data-continuity>
        <summary>What survives the choice? <small data-continuity-count>Optional</small></summary>
        <p>Players who skip need the stakes in a single line. They see it with the clue before choosing.</p>
        ${cue('reminder','Line after Skip')}
        <p>What changes in the world? Players see this after acting, before the later consequence. Leave a line blank to repeat the action.</p>
        <div class="fm-pair">${cue('leftValue','What changes after A') }${cue('rightValue','What changes after B')}</div>
        <div class="fm-use"><button type="button" data-try="skip" disabled>Start after Skip</button></div>
        <p>Try each path. Does the ending show what the choice changed?</p>
      </details>
      ${crew&&!prior&&!script?`<details class="fm-extra fm-decisions" data-fixed-turn hidden>
        <summary>What must the crew keep?</summary>
        <p>Copy the opening and clue. Choose any pairs the six specialists must keep exactly. They can suggest the rest.</p>
        <label class="fm-film"><input type="checkbox" data-fixed-actions autocomplete="off">Keep my two actions</label>
        <p data-show-actions></p>
        <label class="fm-film"><input type="checkbox" data-fixed-outcomes autocomplete="off">Keep both world changes</label>
        <p data-show-outcomes></p>
        <div class="fm-use">
          <button type="button" data-edit-outcomes>Edit world changes</button>
          <button type="button" class="action" data-prepare-pairs disabled>Review crew brief</button>
        </div>
        <p role="status">The later payoffs, character notes and timing stay here.</p>
      </details>`:''}
      <div class="fm-footer">
        <label class="fm-setting">Stage<select name="setting"><option value="cards">Text on screen</option>
          <option value="tide">Walk the Tide Room</option></select></label>
        <div class="fm-actions"><button type="button" data-try="film" disabled>Watch cut</button>
          <button type="button" data-try="play" disabled>Play choices</button></div>
      </div>
      <p data-feedback role="status"></p>
      ${offline?'':`<div class="fm-save"><button type="submit" class="action">Save as a proposal</button>
        <p>Try as often as you like. Saving adds a private take to Story lab. No model, mission or approval is needed to rehearse.</p></div>`}
    </form></div>
    ${fileBar(offline,base,filmRef)}
    ${!prior&&!filmRef?openingStudy(false,offline)+(offline?
      `<span hidden data-blank-player="${view.blankPlayer}"></span>`:openingExport(view.filmReady)):''}
    <dialog data-screen aria-labelledby="fm-preview-title">
      <div class="fm-top"><h2 id="fm-preview-title"></h2><button type="button" data-keep-lines hidden>Use these lines</button><button type="button" data-close>Back to writing</button></div>
      <div data-viewer="cards" hidden>${stage(false)}</div><div data-viewer="tide" hidden>${stage(true)}</div>
      <p class="fm-teach">Try the other ending. After Skip, is the choice still clear?</p>
    </dialog>
  </div>${crew&&!prior&&!script?`<form method="post" action="${base}/short/open" data-short-copy target="_blank" rel="noopener" hidden></form>`:''}
  ${offline?'':'<script type="module" src="/story-lab/moment-client.mjs"></script>'}`;
}
