import { createHash } from 'node:crypto';
import { panelPlaces, panelSizes } from './panel-pair.mjs';
import { stageOptions } from './animatic.mjs';
import { e } from './studio-pages.mjs';
import { StudioError } from './studio-fields.mjs';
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

export function framePreview(base, action, entry, hasArt=false) {
  const {id,page,missionId,title,cues,shots}=entry;
  const back=base+'/team/storyboard-artist'+(page===1?'':'?page='+page)+'#message-'+id;
  const stamp=createHash('sha256').update(JSON.stringify([id,missionId,shots])).digest('hex');
  const controls=switches(shots);
  return {
    page() {
      const context=`<div class="lesson board-source">
        <div><p class="label">Storyboard Artist · ${e(title)}</p>
        <p>${e(cues.film)}</p><p>${e(cues.play)}</p></div>
        <div><p>Mina stands in for your subject. The film uses the second bell. Play waits for Turn now. Only the camera settings come from your project.</p>
        ${hasArt?`<p><a href="${action}/stills">Try these cameras on project art</a></p>`:''}
        <a href="${base}/missions/${missionId}">Review the original brief</a></div></div>
        <div class="studio"><form method="post" action="${action}">
          <input type="hidden" name="stamp" value="${stamp}">
          <button>Download both cameras</button>
          <button formaction="${action}/kit">Download Blender and Godot kit</button>
          <small>Choose a standalone HTML rehearsal or a ZIP with an editable GLB, sound and a Godot project. Both include the camera settings. Your title, cues, notes and recorded turns stay out.</small></form>
          <a href="${back}">Back to the artist</a></div>`;
      return framingScene(back,controls,context);
    },
    async download(input,kit=false) {
      if (stamp!==input.stamp) throw new StudioError('Check the latest camera pair before downloading.',409);
      return kit ? cameraKit(shots) : bellFile(undefined,controls);
    }
  };
}
