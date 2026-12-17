import { createHash } from 'node:crypto';
import { panelPlaces, panelSizes } from './panel-pair.mjs';
import { stageOptions } from './animatic.mjs';
import { e } from './studio-pages.mjs';
import { StudioError } from './studio-fields.mjs';
import { scoreFile } from './score-output.mjs';
import { scoreSketch } from './score-sketch.mjs';
import { cameraKit } from './cast/camera-kit.mjs';
import { bellFile, framingScene } from './cast/gust.mjs';

// Only the enumerated camera settings cross into the portable rehearsal.
// Even a quoted project title, cue or filename must stay in Studio.
function switches(shots) {
  const switcher = (mode,label)=>{
    const shot=shots[mode];
    const settings = [panelSizes[shot.size],panelPlaces[shot.focus],stageOptions.move[shot.move]];
    return `<button type="button" data-camera="${mode}" aria-pressed="${mode==='film'}"
      data-size="${shot.size}" data-focus="${shot.focus}" data-move="${shot.move}">
      <strong>${label} camera</strong><span>${settings.join(' · ')}</span></button>`;
  };
  return `<div id="panel-cameras" role="group" aria-label="Compare the Storyboard Artist’s framing">
    <div class="camera-switch">${switcher('film','Film')}${switcher('play','Play')}</div>
    <p id="camera-tip" aria-live="polite">Switch cameras to pause on the same frame. In play, the camera move waits for you.</p>
  </div>`;
}

// Include only the requested take in an editable kit. A portable rehearsal
// needs both takes so the creator can compare them on the very same turn.
function selector(base,action,selected,choices) {
  if(selected) {
    const music=scoreSketch(selected.params);
    return `<div><p class="label">Score Composer · ${e(music.key)}</p>
      <p>${e(music.change)}. ${e(music.question)}</p>
      <p><a href="${action}">Remove score</a> · <a href="${base}/content/score/${selected.id}">Listen to the notes</a></p></div>`;
  }
  if(!choices.length) return '';
  return `<div><form class="score-pick" method="get" action="${action}">
    <label for="score-pick">Try a score on this turn</label>
    <select id="score-pick" name="score" required><option value="">Choose a completed sketch</option>
      ${choices.map(row=>`<option value="${row.id}">${e(row.goal)}</option>`).join('')}</select>
    <button>Rehearse with score</button></form></div>`;
}

export function cameraStamp({id,missionId,shots},selected) {
  const info=[id,missionId,shots];
  if(selected) info.push(selected.stamp);
  return createHash('sha256').update(JSON.stringify(info)).digest('hex');
}

function libraryTakes(base,action,query,stamp,rows) {
  const asset=(row,key,name)=>`<a href="/studio/library/assets/${e(row[key+'_asset'])}#version-${e(row[key+'_version'])}">${name}</a>${row[key+'_pinned']?'':' (unpinned)'}`;
  return rows.map(row=>{
    const name=row.side==='off'?'Without music':'Score '+row.side;
    return `<div class="saved-take" id="library-${e(row.side)}">
      <p class="label">In Library · ${e(name)} · Blender ${e(row.blender)}</p>
      <p>${asset(row,'scene','Two cameras')} · ${asset(row,'mix','Film mix')}</p>
      ${row.scene_pinned?`<a href="${base}/content/shots?rehearsal=${e(row.scene_version)}">Frame the turn in Blender shots</a>`:''}
      ${row.scene_pinned && row.mix_pinned?'':`<form method="post" action="${action}/blender/keep${query}">
        <input type="hidden" name="stamp" value="${stamp}">
        ${row.side==='off'?'':`<input type="hidden" name="side" value="${e(row.side)}">`}
        <button>Pin both again</button></form>`}
    </div>`;
  }).join('');
}

export function framePreview(base,action,entry,hasArt=false,{selected,choices=[],blender=false}={}) {
  const {id,page,missionId,title,cues,shots}=entry;
  const back=base+'/team/storyboard-artist'+(page===1?'':'?page='+page)+'#message-'+id;
  const stamp=cameraStamp(entry,selected);
  const controls=switches(shots);
  const query=selected?'?score='+selected.id:'';
  const layers=()=>selected && {placement:'score',
    a:scoreFile(selected.params,'A','wav').toString('base64'),
    b:scoreFile(selected.params,'B','wav').toString('base64')};
  function validate(input,kit) {
    if (stamp!==input.stamp) throw new StudioError('Check the latest camera pair before downloading.',409);
    if (kit && selected && !['A','B'].includes(input.side)) throw new StudioError('Choose a score for the kit.',409);
  }
  return {
    stamp,validate,
    page(saved=[]) {
      const context=`<div class="lesson board-source">
        <div><p class="label">Storyboard Artist · ${e(title)}</p>
        <p>${e(cues.film)}</p><p>${e(cues.play)}</p>
        <a href="${base}/missions/${missionId}">Review the original brief</a></div>
        <div><p>Mina stands in for your subject. The film uses the second bell. Play waits for Turn now. ${selected?'Switch scores to compare the same turn.':'Only the camera settings come from your project.'}</p>
        ${hasArt?`<p><a href="${action}/stills">Try these cameras on project art</a></p>`:''}</div>
        ${selector(base,action,selected,choices)}</div>
        <div class="studio"><form method="post" action="${action}${query}">
          <input type="hidden" name="stamp" value="${stamp}">
          ${selected?`<button>Download scene with A and B</button>
          <button name="side" value="A" formaction="${action}/kit${query}">Camera kit with A</button>
          <button name="side" value="B" formaction="${action}/kit${query}">Camera kit with B</button>
          <small>The HTML compares both scores. Each Blender and Godot ZIP includes both cameras, one score as WAV and MIDI, and the film mix. Your brief, replies, references and turns stay in Studio.</small>`:
          `<button>Download both cameras</button>
          <button formaction="${action}/kit">Download Blender and Godot kit</button>
          <small>Choose a standalone HTML rehearsal or a ZIP with an editable GLB, sound and a Godot project. Both include the camera settings. Your title, cues, notes and recorded turns stay out.</small>`}</form>
          ${blender?`<form class="blend-export" method="post" action="${action}/blender${query}">
            <input type="hidden" name="stamp" value="${stamp}">
            ${selected?`<label for="blend-score">Pack score</label>
              <select id="blend-score" name="side" required>
                <option value="">Choose a take</option><option value="A">A</option><option value="B">B</option>
              </select>`:''}
            <button>Build and download .blend</button>
            ${hasArt?`<button formaction="${action}/blender/keep${query}">Save scene and mix to Library</button>`:''}
            <small>Blender packs both cameras and ${selected?'four':'three'} sound strips. A download leaves your project alone.${hasArt?' Saving pins the scene and a six-second WAV to this project. Each take is kept once.':''}</small>
          </form>`:''}
          ${libraryTakes(base,action,query,stamp,saved)}
          <a href="${back}">Back to the artist</a></div>`;
      return framingScene(back,controls,context,layers());
    },
    async download(input,kit=false) {
      validate(input,kit);
      return kit ? cameraKit(shots,selected && {params:selected.params,side:input.side}) : bellFile(layers(),controls);
    }
  };
}
