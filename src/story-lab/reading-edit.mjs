// The draft belongs to this page. Opening a second check must not silently
// attribute unfinished words to that specialist, or place them in a request.
export function editReading(room,scene,preview,redraw){
  const panel=room.querySelector('[data-reading-edit]');
  const form=panel.querySelector('form'),{field,line}=form.elements;
  const save=form.querySelector('[type=submit]'),reset=form.querySelector('[data-reset-line]');
  const saved=form.querySelector('[data-variant=saved]'),mine=form.querySelector('[data-variant=mine]');
  const source=form.querySelector('[data-reading-attribution]'),status=form.querySelector('[data-reading-result]');
  let current,author,dirty=false,waiting=false,stored=false,variant=false;
  const pick=()=>field.selectedOptions[0];
  const draft=()=>line.value.trim();
  function show(useDraft){
    variant=useDraft&&dirty;
    saved.setAttribute('aria-pressed',String(!variant));
    mine.setAttribute('aria-pressed',String(variant));
    save.disabled=!variant;
    preview(pick().dataset.mark);
  }
  function change(){
    const different=line.value!==scene[field.value];
    if(!dirty&&different)author=current;
    dirty=different;
    field.disabled=dirty;
    reset.disabled=!dirty;
    panel.querySelector('summary').textContent=dirty?'Continue my line':'Try a different line';
    const valid=draft()&&draft()!==scene[field.value]&&draft().length<=line.maxLength;
    mine.disabled=!valid;
    status.textContent=dirty&&!valid?'Try different words. The approved line is still on screen.':'';
    source.textContent=dirty?(author.role?'Started with the '+author.name+' check. ':'')+
      'Only this line changes. Reset to choose another.':'';
    show(Boolean(valid));
  }
  function loadLine(){
    line.maxLength=Number(pick().dataset.size);
    line.value=scene[field.value];
  }
  function select(){
    loadLine();
    change();
  }
  field.onchange=reset.onclick=select;
  line.oninput=change;
  saved.onclick=()=>show(false);
  mine.onclick=()=>show(true);
  // The native toggle event can run after the next paint. Apply the
  // selected wording as soon as the panel changes visibility.
  new MutationObserver(()=>{
    if(!room.open)return;
    if(!panel.open){redraw();return}
    show(variant);
  }).observe(panel,{attributeFilter:['open']});
  room.addEventListener('cancel',event=>{if(waiting)event.preventDefault()});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(waiting||stored||save.disabled||!variant||!dirty)return;
    const body=new URLSearchParams({intent:'proposal',id:form.dataset.id,field:field.value,line:draft(),
      role:author.role,post:author.role?form.dataset.post:''});
    waiting=true;
    room.querySelector('header button').disabled=true;
    form.inert=true;
    status.textContent='Saving your proposal…';
    try{
      const response=await fetch(location.href,{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
      if(!response.ok){
        status.textContent=response.status===409?'The scene or its approval changed. Copy your words before reopening.':
          'Could not save this line. Review your wording and try again.';
        return;
      }
      const result=await response.json();
      const expected=new URL('../../story-lab/'+form.dataset.id+'#changes',location.href);
      if(result?.location!==expected.pathname+expected.hash)throw new Error('Unexpected proposal receipt.');
      location.assign(expected.href);
      stored=true;
      status.textContent='Saved. Opening the comparison…';
    }catch{
      status.textContent='No confirmation yet. Keep your words here and try saving again.';
    }finally{
      waiting=false;
      form.inert=stored;
      room.querySelector('header button').disabled=false;
    }
  };
  window.addEventListener('pageshow',event=>{if(stored&&event.persisted)location.reload()});
  return {
    open(button,name){
      current={role:button.dataset.openRehearsal,name};
      panel.open=false;
      if(!dirty)loadLine();
      panel.querySelector('summary').textContent=dirty?'Continue my line':'Try a different line';
    },
    view(){
      return variant&&dirty&&panel.open?{...scene,[field.value]:draft()}:scene;
    }
  };
}
