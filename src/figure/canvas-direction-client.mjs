import {shotStyle} from './stage-style.mjs';

// Use the editor's own select controls and single undo stack. The reading
// copy and button state never become part of a scene.
export function stageAdvice({el,all,pause}){
  const panel=el('advice');
  if(!panel)return;
  const hint=el('try-note'),original=hint.textContent,undo=el('undo-setting');
  const choices=all('try'),pages=all('suggestion'),tabs=all('line-index');
  const scene=key=>key==='light'||key==='set';
  const field=key=>key==='style'?el('style'):el((scene(key)?'plan':'shot')+'="'+key+'"');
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
    if(key==='style')el('shot-look').click();
    control.value=button.dataset.option;
    control.dispatchEvent(new Event(key==='style'?'change':'input'));
    hint.textContent=button.getAttribute('aria-pressed')==='true'?
      (scene(key)?'Whole scene':el('for-shot').textContent)+' · '+button.textContent+'. Play to compare.':
      'Check this setting in the controls below.';
  };
  return (plan,index,blocked)=>{
    const shot=plan.shots[index];
    const title='Shot '+(index+1);
    if(el('for-shot').textContent!==title){
      el('for-shot').textContent=title;
      hint.textContent=original;
    }
    undo.disabled=blocked||el('undo').disabled;
    for(const button of choices){
      const key=button.dataset.fsTry;
      const current=key==='style'?shotStyle(plan,shot)?.source:(scene(key)?plan:shot)[key];
      const masked=plan.set==='key'&&(key==='focus'||key==='style');
      const locked=shot.track&&key!=='style'&&!scene(key);
      button.disabled=blocked||!!locked||masked||field(key).disabled;
      button.setAttribute('aria-pressed',String(String(current)===button.dataset.option&&!masked));
      button.title=masked?'Switch away from green screen first.':locked?'This shot follows a Blender camera.':
        field(key).disabled?'Use the camera focus control first.':'';
    }
  };
}
