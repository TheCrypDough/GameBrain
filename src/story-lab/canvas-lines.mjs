import {optionContext} from '../option-rehearsal.mjs';

// Keep the reading copy outside every save, export and invitation. Crossing
// desks reopens the original selection, never the work in either draft.
export function canvasLines(view,e){
  const source=view.canvas;
  if(!source)return '';
  const film=view.short;
  const other=view.base+'/'+(film?'moment':'short')+'?lines='+encodeURIComponent(JSON.stringify(source.keys));
  const goals=film?[1,2,3].flatMap(n=>[
    ['picture'+n,'Shot '+n+' · Picture'],['notes'+n,'Shot '+n+' · Sound']
  ]):[['opening','Opening'],['clue','Clue'],['left','Action A'],['leftLater','After A'],
    ['right','Action B'],['rightLater','After B'],['reminder','After Skip'],['line','Dialogue']];
  const {lines}=source;
  const count=lines.length,place=film?'Place in shot':'Place in scene';
  return `<details class="sl-quotes" data-canvas-lines open>
    <summary>${source.option?'Team rehearsal':'From Canvas'} · ${count===1?'1 line':count+' lines'}</summary>
    ${optionContext(source.option,film?'story-lab/short':'story-lab/moment',e)}
    <p>Try ${film?'a setup, a reveal and a reaction':'a clue that changes the player’s decision'}. Highlight part of the text or use it all.</p>
    <textarea readonly dir="auto" aria-label="Selected Canvas lines" rows="${count===1?2:4}">${e(lines.join('\n\n'))}</textarea>
    <div class="sl-where">
      <select aria-label="Place text in">${goals.map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}</select>
      <button type="button" class="quiet" data-place>${place}</button>
      ${count>1&&count<=(film?3:2)?`<button type="button" class="quiet" data-pair="${e(JSON.stringify(lines))}">${film?'One line per shot':'Try as opening and clue'}</button>`:''}
      <button type="button" class="action" data-lines-brief>Prepare ${film?'film':'scene'} crew brief</button>
    </div>
    <p role="status">Review any brief before sending. The reference stays private.</p>
    <a target="_blank" rel="noopener noreferrer" href="${e(other)}">Try the original lines as a ${film?'playable scene':'short film'} ↗</a>
  </details>`;
}
