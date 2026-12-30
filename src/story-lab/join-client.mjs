import {coachMoment} from '../workspace/guide-settings.mjs';
import {movieControls} from './movie-client.mjs';

const root=document.querySelector('[data-join]');
const form=root.querySelector('[data-join-form]');
const review=root.querySelector('[data-join-review]');
const status=root.querySelector('[data-join-message]');
const keys=['left','right','lead'];
const input=key=>form.elements.namedItem(key);
const checked=key=>input(key).querySelector('[selected]')?.value;

if(status){
  const validate=()=>{
    const [a,b]=keys.map(key=>input(key).selectedOptions[0]?.dataset.format);
    const mismatch=a&&b&&a!==b;
    const changed=keys.some(key=>input(key).value!==checked(key));
    if(review)review.hidden=changed;
    form.querySelector('button').disabled=!!mismatch;
    status.textContent=mismatch?'Choose two landscape films or two portrait films.':
      changed&&review?'Check the cut again to use the new selection.':'The first shot plays once. Both films keep their own timing.';
  };
  form.onchange=validate;
  window.addEventListener('pageshow',validate);
  validate();
}
if(review){
  movieControls(root);
  const all=sel=>[...review.querySelectorAll(sel)];
  const clips=all('video'),buttons=all('[data-join-at]');
  const label=review.querySelector('[data-join-label]');
  const [line,detail]=review.querySelector('[data-join-caption]').children;
  const [choice,clue,reminder,echo]=all('[data-join-lines] span').map(el=>el.textContent);
  const pos=review.querySelector('[data-join-position]'),range=review.querySelector('[data-join-scrub]');
  const warning=review.querySelector('[data-join-error]');
  const steps=all('[data-join-step]');
  let active=0,skipped=false;
  coachMoment(root,()=>{
    if(review.hidden||warning.textContent)return;
    const frame=range.valueAsNumber;
    if(active===0){
      const atControl=frame===Number(range.max);
      return {role:skipped?'playability-specialist':'playable-film-assembly-specialist',
        mark:(skipped?'After Skip':atControl?'After watching':'Opening')+' · Source F'+frame+' · 24 fps',
        hint:skipped?'Try the same choice after watching. The reminder should restore the stakes without hinting at a better path.':
          'Check the last frame before each branch. Look for matching eye direction, then try the cut with sound in the saved movie.',
        question:skipped?'How can I compare what players understand after Skip and after watching, before they pick a path?':
          'Give me a quick continuity check for a shared opening that cuts to two separately filmed paths.'};
    }
    const payoff=Number(buttons[active].dataset.payoff);
    return {role:frame<payoff?'editor':'continuity-editor',
      mark:'Path '+(active===1?'A':'B')+' · Source F'+frame+' · Payoff at F'+payoff+' · 24 fps',
      hint:frame<payoff?'Step through the reaction. Try finding the first frame where you can read the decision without the caption.':
        'Compare the other ending. In each, identify the visual detail that traces back to the player’s choice.',
      question:frame<payoff?'How can I test if the reaction lasts long enough to register before the payoff?':
        'How do I check that the two endings reflect distinct decisions while keeping the shared opening consistent?'};
  });
  function seek(){
    const clip=clips[active];
    if(clip.error){
      warning.textContent='This browser could not open the movie. Check the Library copy and video support.';
      return;
    }
    if(clip.readyState<1)return;
    warning.textContent='';
    // Seek inside the selected frame. The saved cut uses whole decoded
    // frames and samples, independent of browser keyframe precision.
    clip.currentTime=(range.valueAsNumber+.5)/24;
  }
  function show(i,at,skip=false){
    active=i;skipped=skip;
    const {start,end,name}=clips[i].dataset;
    const arm=buttons[i]?.dataset;
    range.min=start;
    range.max=end;
    range.value=at;
    const frame=range.valueAsNumber;
    if(frame!==Number(end))skipped=false;
    clips.forEach((clip,index)=>{clip.hidden=index!==active});
    buttons.slice(1).forEach((b,n)=>b.setAttribute('aria-pressed',String(n+1===i)));
    steps[0].disabled=frame<=Number(start);
    steps[1].disabled=frame>=Number(end);
    pos.textContent=name+' · F'+frame+' · '+(frame-Number(start)+1)+' of '+(Number(end)-Number(start)+1);
    range.setAttribute('aria-valuetext',pos.textContent);
    const payoff=i&&frame>=Number(arm.payoff);
    const next=i?(payoff?'Later consequence':'Immediate reaction'):skipped?'After Skip':
      frame===Number(end)?'After watching':'Before control';
    if(label.textContent!==next)label.textContent=next;
    const text=i?(payoff?arm.result:arm.reaction):skipped?reminder||choice:frame===Number(end)?choice:'';
    const hint=i?(payoff?'':echo):frame===Number(end)?clue:'';
    if(line.textContent!==text)line.textContent=text;
    if(detail.textContent!==hint)detail.textContent=hint;
    warning.textContent='';
    seek();
  }
  clips.forEach((clip,i)=>{
    clip.onloadedmetadata=clip.onerror=()=>{if(i===active)seek()};
  });
  range.oninput=()=>show(active,range.value);
  steps.forEach(btn=>btn.onclick=()=>show(active,range.valueAsNumber+Number(btn.dataset.joinStep)));
  buttons.forEach((btn,i)=>btn.onclick=()=>show(i,i?clips[i].dataset.start:clips[i].dataset.end));
  all('[data-join-end]').forEach(btn=>btn.onclick=()=>{
    const i=Number(btn.dataset.joinEnd);
    show(i,buttons[i].dataset.payoff);
  });
  const skip=review.querySelector('[data-join-skip]');
  skip.hidden=!reminder;
  skip.onclick=()=>show(0,clips[0].dataset.end,true);
  show(0,clips[0].dataset.end);
}
