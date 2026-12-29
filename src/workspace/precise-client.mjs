import {preciseJob,answerKinds} from './precise.mjs';

export function preciseEdited(root){
  return [...root.querySelectorAll('[data-precise] input')].some(input=>input.value!==input.defaultValue);
}

export function preciseControls(root,select,refresh){
  const box=root.querySelector('[data-precise]');
  const pair=box.querySelector('[data-ab-options]');
  const [a,b]=pair.querySelectorAll('[data-option]');
  const clean=node=>node.value.trim().replace(/\s+/gu,' ');
  const reference=box.querySelector('[data-reference]');
  const clock=box.querySelector('[data-clock]'),hint=box.querySelector('[data-precise-help]');
  const count=box.querySelector('[data-count]'),fps=box.querySelector('[data-fps]');
  a.oninput=b.oninput=reference.oninput=count.oninput=fps.oninput=select.onchange=refresh;
  return (single=true)=>{
    const type=single&&select.value;
    const frames=type==='frame';
    const review=type==='review';
    const compare=type==='compare';
    const active=frames||review||compare||type==='choice'||type==='make';
    pair.hidden=a.disabled=b.disabled=!compare;
    reference.parentElement.hidden=reference.disabled=!review;
    box.hidden=!active;
    clock.hidden=count.disabled=fps.disabled=!frames;
    if(!active)return {selection:{},valid:true};
    const need=compare?{type,optionA:clean(a),optionB:clean(b)}:review?{type,reference:reference.value.trim().replace(/\s+/gu,' ')}:frames?{type,frames:count.valueAsNumber,fps:fps.valueAsNumber}:{type};
    const job=preciseJob(need);
    hint.textContent=type==='make'?'Ask for one short item, up to 380 characters. Try a line of dialogue, a combat rule, a shot description or an ad. Download the draft on its own.':compare?(job?'Describe what matters in the request. The specialist can choose A or B, or ask for a fact. The choice remains yours.':
      'Give two different options, one line each. The specialist will weigh both against your request.'):review?'This one line stays fixed. The specialist explains risks and checks in words. Only numbers in the case can be cited.':!frames?'Describe the alternatives or constraint. You get one proposal and the trade-off. You decide.':
      job?'Frames 0–'+(need.frames-1)+' at '+need.fps+' fps. Name the event to time. The specialist can flag a missing cue.':
        'Count from frame 0. Enter 1–1,000,000 total frames and 1–240 fps with up to three decimal places.';
    return {selection:{need},valid:!!job,job,kind:answerKinds[type]};
  };
}
