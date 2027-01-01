import {stageProfile} from './stage-style.mjs';
import {castFitting} from './cast-fitting.mjs';

export function tryFitting({root,$,data,project,team,apply,saved,screen}){
  const select=$('direction'),use=$('dress'),undo=$('undress');
  const parts=[...root.querySelectorAll('[data-ac-part]')];
  const samples=[...root.querySelectorAll('#ac-style [data-swatch]')];
  const message=$('fitting');
  let before,patch,after;
  function refresh(){
    const {look,explain,note}=castFitting(data,select.value,project);
    patch={};
    for(const input of parts){
      const key=input.dataset.acPart;
      input.closest('label').hidden=!look[key];
      if(!look[key])continue;
      if(input.checked)Object.assign(patch,look[key]);
      root.querySelector('[data-ac-how="'+key+'"]').textContent=explain[key];
    }
    Object.values(look.colors).forEach((color,i)=>samples[i].setAttribute('fill',color));
    $('watch').textContent=note;
    use.disabled=!Object.keys(patch).some(k=>patch[k]!==data[k]);
    const reuse=use.disabled&&saved();
    $('screen-test').textContent=reuse?'Film this take →':use.disabled?'Save a new take & film →':'Fit, save a new take & film →';
    $('play-test').textContent=reuse?'Play this take →':use.disabled?'Save a new take & play →':'Fit, save a new take & play →';
    $('screen-note').textContent=(reuse?'Uses the saved actor':use.disabled?'Saves your draft':'Includes the checked changes')+
      '. Film opens three editable shots. Play opens the movement course. Both use this look and stay private.';
    if(after&&after!==current())before=after=null;
    undo.hidden=!before;
    message.textContent=use.disabled?Object.keys(patch).length?'Selected settings match the draft.':'Select a setting to try.':
      'Only checked settings will change.';
  }
  const current=()=>JSON.stringify([data,team.selected()]);
  const trial=()=>({...structuredClone(data),...patch});
  function connect(compare){
    function show(){refresh();compare.tryFit();}
    select.onchange=show;
    $('treatment').onchange=show;
    for(const input of parts)input.onchange=show;
    for(const [button,where] of [['screen-test','stage'],['play-test','game']]){
      $(button).onclick=()=>{
        if(!use.disabled)use.click();
        screen(select.value==='project'?project.id:select.value,where);
      };
    }
    use.onclick=()=>{
      if(use.disabled)return;
      const original=Object.fromEntries(Object.keys(patch).map(k=>[k,data[k]]));
      const credits=team.selected();
      compare.endFit();
      Object.assign(data,patch);
      // Group guards belong to the creator. A fitting can be undone and
      // should never silently change which suggestions are locked.
      team.changed(credits);
      before={original,credits};
      after=current();
      apply();
      message.textContent=select.selectedOptions[0].textContent+' in draft. Save to keep it.';
    };
    undo.onclick=()=>{
      if(!before||after!==current())return;
      compare.endFit();
      Object.assign(data,before.original);
      team.changed(before.credits);
      after=before=null;
      apply();
      message.textContent='Previous fitting restored.';
      use.focus({preventScroll:true});
    };
    refresh();
  }
  function preview(key){
    const {look}=castFitting(data,key,project);
    return Object.assign(structuredClone(data),...parts.filter(p=>p.checked).map(p=>look[p.dataset.acPart]));
  }
  const projectStyle=project&&{id:project.id,version:project.version,look:project};
  const finish=(key=select.value)=>$('treatment').checked?stageProfile(key,projectStyle):null;
  return {refresh,trial,connect,preview,finish};
}
