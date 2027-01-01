import {tryLens} from './stage-optics.mjs';
import {shotStyle} from './stage-style.mjs';
import {setCues,stageDirection} from './set-direction.mjs';

// Use the editor's own select controls and single undo stack. The reading
// copy and button state never become part of a scene.
export function stageAdvice({el,all,change,refresh,pause,shotOffset,frameObject}){
  const panel=el('advice');
  if(!panel)return;
  const hint=el('try-note'),original=hint.textContent,undo=el('undo-setting');
  const choices=all('try'),pages=all('suggestion'),tabs=all('line-index');
  // Two specialists may phrase the same operation differently. Remember
  // its effect across lines. Undo or a different arrangement reopens it.
  const results=new Map();
  const trials=Array.from(all('set-trial'),button=>{
    const card=button.closest('article'),label=card.querySelector('[data-fs-set-preview]');
    const cues=setCues(card.querySelector('p').textContent);
    const key=JSON.stringify([cues.layout,cues.edits]);
    let next,chosen;
    const see=card.querySelector('[data-fs-see-prop]');
    see.onclick=()=>frameObject(chosen);
    button.onclick=()=>{
      pause();
      if(button.disabled||!next)return;
      results.set(key,JSON.stringify(next));
      change(n=>{
        if(next.length)n.plan.dressing=next;
        else delete n.plan.dressing;
      });
      hint.textContent='Set changed for the whole scene. Undo edit to compare.';
    };
    return (plan,blocked,cannotFrame)=>{
      const items=plan.dressing??[];
      const current=JSON.stringify(items);
      const active=results.get(key)===current;
      see.hidden=!active||!items.length;
      see.disabled=cannotFrame;
      if(active)chosen=items.length-1;
      const draft=stageDirection(cues,items);
      next=draft.items;
      button.disabled=blocked||active||!draft.modified||JSON.stringify(next)===current;
      const preview=active?'Applied to the whole scene.':draft.warning||
        (draft.layout&&items.length?'Replace objects · ':'')+draft.notes.join(' · ')+
        (draft.modified?' · '+next.length+' on set':'');
      if(label.textContent!==preview)label.textContent=preview;
    };
  });
  const scene=key=>key==='light'||key==='set';
  const field=key=>key==='style'?el('style'):el((scene(key)?'plan':'shot')+'="'+key+'"');
  const lensMode=button=>button.closest('article').querySelector('[data-fs-lens-trial]').value;
  for(const node of all('lens-trial'))node.onchange=()=>{
    refresh();
    hint.textContent='Select a lens to try it on this shot.';
  };
  undo.onclick=()=>{
    pause();
    el('undo').click();
    hint.textContent='Undid the last edit. Try another setting or use Redo below.';
  };
  for(const [index,button] of tabs.entries())button.onclick=()=>{
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab===button));
    for(const [i,page] of pages.entries())page.hidden=index!==i;
    hint.textContent=original;
  };
  for(const button of choices)button.onclick=()=>{
    pause();
    if(button.disabled)return;
    const key=button.dataset.fsTry,control=field(key);
    if(button.getAttribute('aria-pressed')==='true'){
      hint.textContent=button.textContent+' is already in use.';
      return;
    }
    if(key==='lens')change((n,s)=>tryLens(s,lensMode(button),Number(button.dataset.option),shotOffset()));
    else{
      if(key==='style')el('shot-look').click();
      control.value=button.dataset.option;
      control.dispatchEvent(new Event(key==='style'?'change':'input'));
    }
    const motion=key==='lens'?{zoom:'Zoom to ',dolly:'Dolly zoom to '}[lensMode(button)]:'';
    hint.textContent=button.getAttribute('aria-pressed')==='true'?
      (scene(key)?'Whole scene':el('for-shot').textContent)+' · '+(motion||'')+button.textContent+
        (motion?' across the move. Play to compare.':'. Play to compare.'):
      'Check this setting in the controls below.';
  };
  return (plan,index,blocked,cannotFrame)=>{
    const shot=plan.shots[index];
    const title='Shot '+(index+1);
    if(el('for-shot').textContent!==title){
      el('for-shot').textContent=title;
      hint.textContent=original;
    }
    undo.disabled=blocked||el('undo').disabled;
    for(const update of trials)update(plan,blocked,cannotFrame);
    for(const node of all('lens-trial'))node.disabled=blocked||!!shot.track;
    for(const button of choices){
      const key=button.dataset.fsTry;
      let current=key==='style'?shotStyle(plan,shot)?.source:(scene(key)?plan:shot)[key];
      if(key==='lens'){
        const mode=lensMode(button);
        const held=mode==='distance'||mode==='zoom',zoom=mode==='zoom'||mode==='dolly';
        current=held===!!shot.distanceLens&&zoom===!!shot.endLens?(zoom?shot.endLens:shot.lens):null;
      }
      const masked=plan.set==='key'&&(key==='focus'||key==='style');
      const locked=shot.track&&key!=='style'&&!scene(key);
      button.disabled=blocked||!!locked||masked||field(key).disabled;
      button.setAttribute('aria-pressed',String(String(current)===button.dataset.option&&!masked));
      button.title=masked?'Switch away from green screen first.':locked?'This shot follows a Blender camera.':
        field(key).disabled?'Use the camera focus control first.':'';
    }
  };
}
