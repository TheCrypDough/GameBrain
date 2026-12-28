import {lockLimit} from './decisions.mjs';
import {briefLimit} from './suggest.mjs';
import {randomUUID} from 'node:crypto';

export function settingFields(menus,e,{placeholder,steps,prefix}){
  return `<input type="hidden" name="request" value="${randomUUID()}">
    <label>What should we see?<textarea required rows="3" maxlength="${briefLimit}" name="brief"
      placeholder="${e(placeholder)}"></textarea></label>
    <p>${e(steps)}</p>
    <div class="ls-hints" data-hints></div>
    <details><summary>Keep exact settings · <span data-${prefix}kept>0</span> of ${lockLimit}</summary>
      ${menus.map(({key,label,options})=>`<label>${e(label)}
        <select name="keep-${key}"><option value="">Let the team decide</option>
          ${options.map(v=>`<option>${e(v)}</option>`).join('')}</select></label>`).join('')}
    </details>`;
}
