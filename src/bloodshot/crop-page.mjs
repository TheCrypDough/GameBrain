import {detailPanel} from './detail-panel.mjs';

export function cropPage(content,{row,fps,frames,choices,pins},e){
  const route=content+'/reframe/'+e(row.id);
  const labels={
    original:['Keep the original choice','Copy the earlier target, timing and three lines from the playable detail that started this take.'],
    camera:pins?['Use my camera pins','Only frames you pinned have a target. Check the movement before joining two pins.']:['Use the camera marks','Start from the saved positions and your corrections. Write new outcomes.'],
    empty:['Place a new target','Pick any visible detail. Pause and tap to place your first pin.']
  };
  function card({kind,count,longest,lost},i){
    const [title,explain]=labels[kind];
    const note=count?count+' of '+frames+' frames available · '+(longest/fps).toFixed(2)+' s longest stretch':
      'No visible marks. You can place a pin after preparing the shot.';
    return `<label><input type="radio" name="start" value="${kind}"${i?'':' checked'}>
      <span><strong>${title}</strong> ${explain}
      ${kind==='empty'?'':`<small>${note}${lost?' · '+lost+' outside the crop':''}</small>`}</span>
    </label>`;
  }
  return `<article class="dt-desk" data-crop-setup>
    <a class="back" href="${route}">← ${e(row.title)} · v${row.version}</a>
    <h1>Make this framing playable</h1>
    <p>${frames} frames · ${fps} fps · Camera take v${row.version}. The ring can only appear where you place it or where a saved mark fits inside the picture.</p>
    <form action="${route}/play" method="post" class="rf-start">
      <fieldset><legend>What can the viewer find?</legend>${choices.map(card).join('')}</fieldset>
      <button type="submit" class="action">Prepare the scene</button>
      <button type="button" class="quiet" data-crop-stop hidden>Cancel</button>
      <p>Studio renders the saved framing and sound locally. Nothing is saved until you keep the scene.</p>
    </form>
    <p data-crop-result role="status"></p>
    ${detailPanel()}
    <script type="module" src="/bloodshot/crop-start.mjs"></script>
  </article>`;
}
