// Both editors use ordinary input events so timing, validation and
// unsaved-work prompts see the same change as a handwritten first draft.
export function bindCanvasLines(form,crew){
  const panel=document.querySelector('[data-canvas-lines]');
  if(!panel)return;
  const area=panel.querySelector('textarea'),target=panel.querySelector('select');
  const note=message=>{panel.querySelector('[role=status]').textContent=message;};
  const selected=()=>area.selectionEnd>area.selectionStart?
    area.value.slice(area.selectionStart,area.selectionEnd).trim():area.value.trim();
  const free=()=>{
    if(!form.inert&&!form.querySelector('[type=submit]:disabled')&&!form.closest('[inert]'))return true;
    note('Wait for the current step to finish.');
    return false;
  };
  function place(batch){
    if(!free())return;
    for(const [key,text] of batch){
      const field=form.elements.namedItem(key);
      if(!field||field.disabled||field.readOnly)return note('This field is unavailable. Your draft is unchanged.');
      if(!text||!text.isWellFormed()||text.length>field.maxLength||field.tagName==='INPUT'&&/[\r\n]/u.test(text))
        return note('Choose a single passage up to '+field.maxLength+' characters. Your draft is unchanged.');
    }
    if(batch.some(([key])=>form.elements.namedItem(key).value.trim())&&
      !confirm('Replace the current text in '+(batch.length===1?'this field':'these '+batch.length+' fields')+'?'))return;
    for(const [key,text] of batch){
      const field=form.elements.namedItem(key);
      field.value=text;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    const first=form.elements.namedItem(batch[0][0]);
    first.closest('details')?.setAttribute('open','');
    first.focus();
    note(batch.length>1?'Placed the lines in order. Check the timing below.':'Copied to '+target.selectedOptions[0].textContent+'.');
  }
  panel.querySelector('[data-place]').onclick=()=>place([[target.value,selected()]]);
  const pair=panel.querySelector('[data-pair]');
  if(pair){
    const keys=form.hasAttribute('data-short-form')?['picture1','picture2','picture3']:['opening','clue'];
    pair.onclick=()=>place(JSON.parse(pair.dataset.pair).map((line,i)=>[keys[i],line]));
  }
  const invite=panel.querySelector('[data-lines-brief]');
  const brief=form.querySelector('[data-crew-brief],[data-crew-script]');
  invite.hidden=!crew||!brief;
  invite.onclick=()=>{
    if(!free())return;
    const text=selected();
    if(!text||text.length>brief.maxLength||!text.isWellFormed())
      return note('Highlight up to '+brief.maxLength+' characters for a crew brief.');
    if(form.querySelector('[data-crew-compose]').hidden){
      note('Return to the crew brief before copying another line.');
      form.querySelector('[data-crew]').open=true;
      form.querySelector('[data-crew-again]')?.focus();
      return;
    }
    note(crew.copy(text)?'Copied to your brief. Nothing sent.':'Your brief is unchanged.');
  };
}
