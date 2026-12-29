import {preciseJob,answerKinds} from './precise.mjs';

export function preciseControls(root,select,refresh){
  const box=root.querySelector('[data-precise]');
  const clock=box.querySelector('[data-clock]'),hint=box.querySelector('[data-precise-help]');
  const count=box.querySelector('[data-count]'),fps=box.querySelector('[data-fps]');
  count.oninput=fps.oninput=select.onchange=refresh;
  return (single=true)=>{
    const type=single&&select.value;
    const frames=type==='frame';
    const active=frames||type==='choice';
    box.hidden=!active;
    clock.hidden=count.disabled=fps.disabled=!frames;
    if(!active)return {selection:{},valid:true};
    const need=frames?{type,frames:count.valueAsNumber,fps:fps.valueAsNumber}:{type};
    const job=preciseJob(need);
    hint.textContent=!frames?'Describe the alternatives or constraint. You get one proposal and the trade-off. You decide.':
      job?'Frames 0–'+(need.frames-1)+' at '+need.fps+' fps. Name the event to time. The specialist can flag a missing cue.':
        'Count from frame 0. Enter 1–1,000,000 total frames and 1–240 fps with up to three decimal places.';
    return {selection:{need},valid:!!job,job,kind:answerKinds[type]};
  };
}
