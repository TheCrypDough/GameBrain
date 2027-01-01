import {course} from './trail.mjs';

export function trailForm({base,project,take,notes,source:{pin}},e){
  const n=take.plan.stops.length-1;
  const link=base+'/'+take.id;
  const note=notes[0];
  const heading='<summary>Make it playable · Find the shot</summary>';
  try{course(take.plan);}
  catch(error){return `<details class="gs-more" data-trail>${heading}<p>${e(error.message)} <a href="${link}/edit">Edit a copy</a></p></details>`;}
  if(note?.decision!=='approve')return `<details class="gs-more" data-trail>${heading}
    <p>Walk from the opening to the remaining camera marks and match each view. Review the full route and approve the picture above to make a private game.</p></details>`;
  return `<details class="gs-more sp-trail" data-trail>${heading}
    <p>The first camera starts the walk. Players find ${n} more ${n===1?'view':'views'} on foot and line up each shot. They can step out of the silent film at any frame. At the finish they can compare their own take with yours.</p>
    <form method="post" target="_blank" rel="noopener" action="${link}/game">
      <input type="hidden" name="digest" value="${take.digest}">
      <input type="hidden" name="review" value="${note.id}">
      <label>Game title<input name="title" maxlength="64" required value="${pin?'Find the shot':'The Orrery'}"></label>
      <fieldset><legend>Optional clues</legend>
        ${take.plan.stops.slice(1).map((_,i)=>`<label>Mark ${i+2}<input name="clue${i+1}" maxlength="96" placeholder="Point out a detail to look for"></label>`).join('')}
      </fieldset>
      <div class="gs-row">
        <button class="gs-primary" name="mode" value="play">Play in a new tab</button>
        <a href="/studio/projects/${project.id}/workspace?job=puzzle" target="_blank" rel="noopener">Meet the puzzle team</a>
      </div>
      <p>One offline HTML file for a WebGL 2 browser. Anyone with it can extract the rendered point data, route, walls, title, clues and credit. Download a copy to keep your title and clues. Player takes last until the page closes or the game restarts.</p>
      <p class="sp-credit">${pin?`${e(pin.credit||'No credit supplied')} · ${e(pin.rights||'Check rights')}`:'The Orrery · GameBrain · Original practice scene.'}</p>
      ${pin?`<label class="gs-confirm"><input type="checkbox" name="permission" value="yes">I have permission to include this display data, credit and rights text in a portable game.</label>`:''}
      <button name="mode" value="download" formtarget="_self">Download playable HTML</button>
    </form>
  </details>`;
}
