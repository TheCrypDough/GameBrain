import {preset} from './direction.mjs';

// Comparison belongs only to the editor monitor. Never put the divider in
// a saved frame, a movie or the player's view.
export function finishControls(el,ref,changed,queue){
  const style=el('style'),texture=el('texture'),mix=el('mix'),swatches=el('palette'),split=el('compare');
  const project=ref.projectStyle,saved=ref.data?.style;
  const pinned=saved?.source==='project'&&project?.look!==saved.look?saved:null;
  let current,recipe,compare=false;
  function option(key,enabled,label){
    const node=style.querySelector('[value="'+key+'"]');
    node.hidden=node.disabled=!enabled;
    if(enabled&&label)node.textContent=label;
  }
  option('project',project,'Project look · v'+project?.version);
  option('pinned',pinned,'Saved look · v'+pinned?.version);
  function update(){
    el('finish').hidden=swatches.hidden=split.hidden=!current;
    split.disabled=!current?.mix;
    if(split.disabled)compare=false;
    split.setAttribute('aria-pressed',String(compare));
    if(!current)return;
    texture.value=current.texture;
    mix.value=current.mix;
    el('percent').value=current.mix+'%';
    const ctx=swatches.getContext('2d');
    current.palette.forEach((color,i)=>{ctx.fillStyle=color;ctx.fillRect(i*25,0,25,18);});
    el('treatment').textContent=compare?'Left is natural. The right side is saved and exported.':
      'Applies to the walk, stills and movie. Terrain heights and weather stay the same.';
  }
  function restore(value){
    if(value?.source==='palette')recipe=value;
    option('palette',recipe);
    current=value?{...value,step:1}:undefined;
    style.value=value===pinned&&pinned?'pinned':current?.source??'';
    compare=false;
    update();
  }
  style.onchange=()=>{
    const key=style.value;
    const selected=key==='pinned'?pinned:key==='palette'?recipe:key==='project'?project:key?preset(key):null;
    current=selected?{...selected,step:1}:undefined;
    update();
    changed();
  };
  texture.onchange=()=>{current.texture=texture.value;changed();};
  mix.oninput=()=>{current.mix=mix.valueAsNumber;update();changed();};
  split.onclick=()=>{compare=!compare;update();queue();};
  restore(saved);
  return {restore,monitor:()=>({style:current,compare}),save:()=>current?{style:{...current}}:{}};
}
