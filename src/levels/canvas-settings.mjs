import {StudioError} from '../studio-fields.mjs';
import {preferredLevel} from '../workspace/opening-crew.mjs';
import {levelKind} from './kinds.mjs';
import {optionContext} from '../option-rehearsal.mjs';
import {levelSuggestions,levelSetup} from './pitch.mjs';

const names={scroll:'Platformer',stealth:'Stealth',shooter:'First person',
  quest:'RPG quest',voxel:'Voxel island',life:'Household'};

// Read each suggestion on its own. Advice about one setting can disagree
// across replies. Neither speaker order nor the last match wins the vote.
export function playSuggestions(missions,p,raw,requested){
  const {keys,lines,take,option}=missions.canvasLines(p,raw);
  let starter=take?.type==='game'?take:null;
  const cues=option?[option.title,...lines]:lines;
  const detected=cues.map(preferredLevel).find(key=>Object.hasOwn(names,key));
  const genre=requested??starter?.genre??detected??'scroll';
  if(!Object.hasOwn(names,genre))throw new StudioError('Choose a game in Level Studio.');
  if(option)starter=levelSetup(genre,cues.join('\n'));
  const kind=levelKind(genre);
  const rows=lines.map(line=>({line,options:Object.entries(levelSuggestions(genre,line)).map(([key,value])=>
    ({key,value,label:kind.options[key][0]}))}));
  return {genre,keys,rows,tryIt:kind.tryIt,option,...(starter?.genre===genre&&{starter})};
}

export function canvasSettings(source,path,e){
  if(!source)return '';
  const {genre,keys,rows,tryIt}=source;
  const query=encodeURIComponent(JSON.stringify(keys));
  return `<details class="lv-advice" data-lv-advice open>
    <summary>${source.option?'Team rehearsal':source.starter?'Your rehearsal':'From Canvas'} · ${names[genre]}</summary>
    ${optionContext(source.option,'levels',e)}
    <p>Try a setting, play, then undo it to compare. The lines stay out of saves and downloads.</p>
    <div class="lv-advice-lines">${rows.map(({line,options})=>`<article>
      <p dir="auto">${e(line)}</p>
      ${options.length?options.map(({key,value,label})=>`<button type="button" data-lv-try="${key}" data-value="${e(String(value))}" data-title="${e(label)}" aria-describedby="lv-advice-status">
        ${e(label)} · ${e(String(value))}
      </button>`).join(''):`<small>No setting matched. Use this as a playtest note or try another game below.</small>`}
    </article>`).join('')}</div>
    <p role="status" id="lv-advice-status">${e(tryIt)}</p>
    <nav aria-label="Open these lines in another game">${Object.entries(names).filter(([key])=>key!==genre)
      .map(([key,name])=>`<a href="${path}?lines=${query}&amp;genre=${key}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`).join('')}</nav>
  </details>`;
}
