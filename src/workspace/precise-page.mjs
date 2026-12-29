import {answerKinds,preciseJob} from './precise.mjs';

export function preciseOptions(need){
  return Object.keys(answerKinds).map(type=>
    `<option value="${type}"${type===need?.type?' selected':''}>${answerKinds[type].label}</option>`).join('');
}

export function timingBox(need,room=false,e){
  const form=room?' form="tk-question"':'';
  const known=need?.type==='frame'&&preciseJob(need);
  return `<div data-precise${need?'':' hidden'}>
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
