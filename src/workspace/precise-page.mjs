import {answerKinds,preciseJob,optionLimit} from './precise.mjs';

export function preciseOptions(need){
  return Object.keys(answerKinds).filter(type=>!answerKinds[type].editorOnly).map(type=>
    `<option value="${type}"${type===need?.type?' selected':''}>${answerKinds[type].label}</option>`).join('');
}

export function optionSummary(need,e){
  return need?.type==='compare'?`<div class="ws-ab-brief">
    <p><b>A</b> <bdi>${e(need.optionA)}</bdi></p>
    <p><b>B</b> <bdi>${e(need.optionB)}</bdi></p>
  </div>`:'';
}

export function sharedQuestion(field,options,e,selected=false){
  return `<label>What should each person do?
    <select ${field}>
      <option value="">Propose a direction</option>
      <option value="compare"${selected?' selected':''}>Compare two options</option>
    </select>
  </label>
  ${timingBox(options,false,e)}`;
}

export function timingBox(need,room=false,e,locked=false){
  const form=room?' form="tk-question"':'';
  const known=need?.type==='frame'&&preciseJob(need);
  return `<div data-precise${need?'':' hidden'}>
    <div data-ab-options${need?.type==='compare'?'':' hidden'}>
      ${['A','B'].map((label,i)=>`<label>Option ${label}
        <input${form} type="text"${locked?' readonly':''} data-option="${label}" dir="auto" maxlength="${optionLimit}" placeholder="${i?'Cut as the door closes':'Hold until the next sound'}" value="${need?.type==='compare'?e(need['option'+label]):''}">
      </label>`).join('')}
    </div>
    <label data-review-case${need?.type==='review'?'':' hidden'}>What must stay fixed?
      <input${form} type="text" data-reference dir="auto" maxlength="380" placeholder="A rule, test setup or fact to preserve" value="${need?.type==='review'?e(need.reference):''}">
    </label>
    <div data-clock${known?'':' hidden'}>
      <label>Total frames<input${form} type="number" inputmode="numeric" data-count min="1" max="1000000" step="1" placeholder="48" value="${known?need.frames:''}"></label>
      <label>Frames per second<input${form} type="number" inputmode="decimal" data-fps min="1" max="240" step="0.001" placeholder="24" value="${known?need.fps:''}"></label>
    </div>
    <p class="ws-caption" data-precise-help aria-live="polite"></p>
  </div>`;
}
