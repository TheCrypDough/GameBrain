// Compare the same timeline with another opening. Nothing is saved until
// the creator submits the existing editor with its usual review controls.
export function tryTrailer(form,preview){
  const panel=form.querySelector('[data-shared-trailer]');
  if(!panel)return;
  const get=key=>panel.querySelector('[data-'+key+']');
  const version=get('card-package'),undo=get('untry'),message=get('tried');
  const buttons=[...panel.querySelectorAll('[data-take]')];
  const field=name=>form.elements.namedItem(name);
  const trials=[];
  let copy;
  function select(){
    copy=JSON.parse(version.selectedOptions[0].dataset.setup);
    for(const button of buttons){
      const value=copy[button.dataset.take];
      button.hidden=!value;
      button.querySelector('span').textContent=value;
    }
    get('see-cards').href=panel.dataset.sharedTrailer+'/'+copy.workflow+'/output/'+copy.id;
    get('card-summary').textContent=copy.action+' · '+copy.screen;
    message.textContent='';
  }
  function draw(){
    undo.hidden=!trials.length;
  }
  function clear(){
    trials.length=0;
    message.textContent='';
    draw();
  }
  version.addEventListener('change',select);
  for(const button of buttons)button.onclick=()=>{
    const hook=copy[button.dataset.take];
    const only=get('opening-only').checked;
    const {title,action,format,framing,focus,palette}=copy;
    const next={hook,...(field('copy')&&{copy:'manual'}),...(!only&&{title,action,format,framing,focus,palette})};
    const changes=[];
    for(const [name,value] of Object.entries(next)){
      const el=field(name);
      if(el.value===value)continue;
      changes.push({el,previous:el.value,applied:value});
      el.value=value;
    }
    if(changes.length){
      trials.push(changes);
      if(trials.length>20)trials.shift();
    }
    message.textContent=(only?'Opening only':'Cards and framing')+' · '+(button.dataset.take==='hook'?'A':'B')+
      ' · '+copy.title+' v'+copy.version+'. Review before saving.';
    draw();
    preview();
  };
  // Once the creator writes a field, earlier trials no longer own it.
  form.addEventListener('input',({target})=>{
    for(let i=trials.length-1;i>=0;i--){
      trials[i]=trials[i].filter(change=>change.el!==target);
      if(!trials[i].length)trials.splice(i,1);
    }
    if(target.name)message.textContent='';
    draw();
  });
  undo.onclick=()=>{
    const changes=trials.pop()??[];
    for(const {el,applied,previous} of changes)if(el.value===applied)el.value=previous;
    message.textContent='Last try undone. Your own edits stay in place.';
    draw();
    preview();
  };
  select();
  get('try-cards').hidden=false;
  return clear;
}
