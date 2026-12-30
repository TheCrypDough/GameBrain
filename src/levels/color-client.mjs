export function colorControls(root,changed){
  const panel=root.querySelector('[data-lv-color-panel]');
  if(!panel)return;
  const el=key=>panel.querySelector('[data-lv-'+key+']');
  const select=el('color'),mix=el('color-mix'),preview=el('tones');
  const filters=[...panel.querySelectorAll('[data-lv-map-key]')];
  const palettes=[...panel.querySelectorAll('[data-lv-palette]')];
  const tip=el('color-tip');
  const values=()=>select.value?{id:select.selectedOptions[0].dataset.id,mix:Number(mix.value)}:null;
  const original=JSON.stringify(values());
  function refresh(){
    const key=select.value;
    const chosen=values();
    preview.disabled=mix.disabled=!key;
    el('strength').textContent=chosen?chosen.mix+'%':'';
    for(const svg of palettes)svg.classList.toggle('lv-palette-off',svg.dataset.lvPalette!==key);
    for(const filter of filters){
      if(filter.dataset.lvMapKey!==key){filter.removeAttribute('id');continue;}
      const k=chosen.mix/100,d=Number(filter.dataset.gain);
      const blend=filter.querySelector('feComposite');
      blend.setAttribute('k2',1-k+k*d);
      blend.setAttribute('k3',k*(1+d));
      blend.setAttribute('k4',-k*d);
      filter.id='lv-tones';
    }
    tip.textContent=chosen?preview.checked?'Check a landmark or target in motion. Save the level to keep this strength.':
      'Showing original art. The selected colors will still be saved.':'Try a saved project look without changing the controls.';
    root.toggleAttribute('data-color-changed',JSON.stringify(chosen)!==original);
  }
  select.onchange=()=>{
    const option=select.selectedOptions[0];
    if(select.value)mix.value=option.dataset.mix;
    preview.checked=!!select.value;
    refresh();changed();
  };
  mix.oninput=()=>{
    preview.checked=true;
    refresh();changed();
  };
  preview.onchange=refresh;
  preview.checked=!!select.value;refresh();
  return values;
}
