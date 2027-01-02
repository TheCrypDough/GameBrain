import {optionContext} from '../option-rehearsal.mjs';
import {stageSuggestions} from './pitch.mjs';
import {setCues,movementIdea} from './set-direction.mjs';
import {formats,sizes,heights,moves,focusModes,sets,lights} from './stage.mjs';
import {stageStyles} from './stage-style.mjs';

const names={format:Object.fromEntries(Object.entries(formats).map(([id,[label]])=>[id,label])),
  finish:stageStyles,size:sizes,height:heights,move:moves,focus:focusModes,style:stageStyles,light:lights,set:sets};

// Only fixed controls enter the preview. Never interpolate a model's words
// into a selector, a camera value, a saved stage or a provider request.
export function canvasDirection({lines,frame,option,take,settings},e){
  const pages=lines.map((line,index)=>{
    const exact=settings?.[index];
    const choices=exact?[[exact.field==='style'?'finish':exact.field,exact.value]]:stageSuggestions(line);
    const cues=exact?null:setCues(line),movement=!exact&&movementIdea(line);
    // An option is already staged with its whole set. Do not offer to
    // apply its changes again as if they were fresh suggestions.
    const set=!exact&&!option&&(cues.layout||cues.edits.length);
    function options(scene){
      const buttons=choices.filter(([key])=>['set','light','finish','format'].includes(key)===scene).map(([key,value])=>
        `<button type="button" data-fs-try="${key}" data-option="${value}" aria-pressed="false">${e(key==='lens'?value+' mm':names[key][value])}</button>`);
      return !buttons.length?'':`<div class="fs-try-options"><small>${scene?'Whole scene':'Current shot'}</small>${buttons.join('')}</div>`;
    }
    return `<article data-fs-suggestion${index?' hidden':''}>
      <p dir="auto">${e(line)}</p>
      ${choices.some(([key])=>key==='lens')?`<label>Try a lens
        <select data-fs-lens-trial>
          <option value="frame">Keep framing</option>
          <option value="distance">Keep distance</option>
          <option value="zoom">Zoom to this lens</option>
          <option value="dolly">Dolly zoom to this lens</option>
        </select>
      </label>`:''}
      ${choices.length?options(false)+options(true):set||movement?'':'<small>No setting matched. Keep this line in view as you direct.</small>'}
      ${set?`<div class="fs-try-options">
        <small data-fs-set-preview></small>
        <button type="button" data-fs-set-trial disabled>Try set change</button>
        <button type="button" data-fs-see-prop hidden>Frame object</button>
      </div>`:''}
      ${movement?`<div data-fs-motion-trial>
        <div class="fs-prop-pair">
          <label>Set piece<select data-motion-part></select></label>
          <label>Move a detail<select data-motion-when></select></label>
        </div>
        <div class="fs-try-options">
          <small data-motion-preview></small>
          <button type="button" data-motion-apply disabled>Try motion</button>
          <button type="button" data-motion-play hidden>Play cue</button>
          <button type="button" data-motion-see hidden>Frame object</button>
        </div>
      </div>`:''}
    </article>`;
  });
  return `<details class="fs-advice" data-fs-advice open>
    <summary>${option?'Team rehearsal':settings?'First pass':frame===undefined?'From Canvas':'Rehearsal from frame '+(frame+1)} · <span data-fs-for-shot></span></summary>
    ${optionContext(option,'film-stage',e)}
    ${option?`<p>Starting setup · ${e(take.labels.join(' / '))}</p>`:''}
    <div class="fs-try-nav">
      ${lines.length>1?lines.map((_,i)=>`<button type="button" data-fs-line-index="${i}" aria-pressed="${!i}">Line ${i+1}</button>`).join(''):''}
      <button type="button" data-fs-undo-setting>Undo edit</button>
    </div>
    ${pages.join('')}
    <p role="status" data-fs-try-note>Try one change, then undo to compare. The words stay out of saves and downloads.</p>
  </details>`;
}
