import {tryLens} from './stage-optics.mjs';
import {finishKey,shotStyle,stageProfile} from './stage-style.mjs';
import {setCues,stageDirection,movementIdea,motionParts,motionDraft} from './set-direction.mjs';
import {props,responseTriggers,responses} from './stage-dressing.mjs';

function tryMovement(box,{el,change,pause,refresh,frameObject,timeline,hint}){
  const select=key=>box.querySelector('[data-motion-'+key+']');
  const part=select('part'),when=select('when'),preview=select('preview');
  const apply=select('apply'),play=select('play'),see=select('see');
  const idea=movementIdea(box.closest('article').querySelector('p').textContent);
  const {event,span}=idea;
  const proposed=idea.at!==undefined;
  if(proposed)when.add(new Option('Suggested frame '+(idea.at+1),'suggestion'));
  for(const [key,label] of Object.entries(responseTriggers)){
    if(key!=='none')when.add(new Option(label,key));
  }
  when.value=event==='film'&&proposed?'suggestion':event;
  let rows,signature,draft,frame=timeline.frame();
  part.onchange=when.onchange=()=>{
    pause();
    frame=timeline.frame();
    refresh();
  };
  see.onclick=()=>frameObject(draft.index);
  play.onclick=()=>{
    const {cue}=draft.items[draft.index];
    if(cue)timeline.play(cue.at,cue.at+cue.span);
    else el('choice').click();
  };
  apply.onclick=()=>{
    pause();
    if(apply.disabled||!draft?.items)return;
    const {items,index}=draft;
    change(n=>{n.plan.dressing=items;});
    if(draft.active){
      hint.textContent=props[items[index].kind]+' · '+(items[index].cue?'Play the cue or frame the object.':'Watch or skip to test it.')+' Undo edit to compare.';
    }
  };
  return (plan,blocked,cannotFrame)=>{
    const items=plan.dressing??[],parts=motionParts(idea,items);
    const key=JSON.stringify(parts);
    if(key!==signature){
      const prev=rows?.[part.selectedIndex];
      signature=key;rows=parts;
      part.replaceChildren(...parts.map(({label},i)=>new Option(label,i)));
      if(prev){
        const match=parts.findIndex(p=>p.kind===prev.kind&&(prev.index<0||p.index===prev.index));
        if(match>=0)part.selectedIndex=match;
      }
    }
    const picked=rows[part.selectedIndex];
    const trigger=when.value==='suggestion'?'film':when.value;
    const frames=plan.shots.reduce((n,s)=>n+s.frames,0);
    if(when.value==='film'&&!draft?.active)frame=timeline.frame();
    const at=when.value==='suggestion'?idea.at:frame;
    draft=motionDraft(items,picked,trigger,at,span,frames);
    const {active,warning,replaces,add}=draft;
    const note=warning||responses[picked.kind].label+
      (trigger==='film'?' Frames '+(at+1)+'–'+(at+span)+(at+span>frames?' · Cut short by the ending.':'.'):'')+
      (active?' Already on set.':replaces?' Replaces the existing trigger.':'');
    if(preview.textContent!==note)preview.textContent=note;
    apply.textContent=add?'Add and animate':'Try motion';
    apply.disabled=blocked||!!warning||!!active;
    play.hidden=!active;
    play.disabled=cannotFrame;
    play.textContent=trigger==='film'?'Play cue':'Play the choice';
    see.hidden=!active;
    see.disabled=cannotFrame;
  };
}

// Use the editor's own select controls and single undo stack. The reading
// copy and button state never become part of a scene.
export function stageAdvice({el,all,change,refresh,pause,shotOffset,frameObject,timeline}){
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
  for(const box of all('motion-trial'))trials.push(tryMovement(box,{el,change,pause,refresh,frameObject,timeline,hint}));
  const scene=key=>['light','set','format','finish'].includes(key);
  const field=key=>key==='style'||key==='finish'?el('style'):el((scene(key)?'plan':'shot')+'="'+key+'"');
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
    else if(key==='finish'){
      // A first-pass style is a whole scene change. Preserve its pose rate
      // and any later per-shot overrides, just as in the comparison.
      el('scene-look').click();
      change(n=>{n.plan.style={...stageProfile(button.dataset.option),step:n.plan.style?.step??1};});
    }else{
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
      if(key==='finish'&&finishKey(plan.style)===finishKey(stageProfile(button.dataset.option)))current=button.dataset.option;
      if(key==='lens'){
        const mode=lensMode(button);
        const held=mode==='distance'||mode==='zoom',zoom=mode==='zoom'||mode==='dolly';
        current=held===!!shot.distanceLens&&zoom===!!shot.endLens?(zoom?shot.endLens:shot.lens):null;
      }
      const masked=plan.set==='key'&&(key==='focus'||key==='style'||key==='finish');
      const locked=shot.track&&key!=='style'&&!scene(key);
      button.disabled=blocked||!!locked||masked||field(key).disabled;
      button.setAttribute('aria-pressed',String(String(current)===button.dataset.option&&!masked));
      button.title=masked?'Switch away from green screen first.':locked?'This shot follows a Blender camera.':
        field(key).disabled?'Use the camera focus control first.':'';
    }
  };
}
