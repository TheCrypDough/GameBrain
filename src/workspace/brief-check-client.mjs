export function compareInputs(root,path,request){
  const form=root.querySelector('[data-brief-check]');
  if(!form)return;
  const boxes=[...form.querySelectorAll('[data-brief-drop]')];
  const direction=form.querySelector('[data-brief-direction]');
  const state=form.querySelector('[data-brief-state]');
  const save=form.querySelector('[data-brief-save]');
  const undo=form.querySelector('[data-brief-undo]');
  const selected=()=>boxes.filter(box=>box.checked).map(box=>box.value);
  const changed=()=>Boolean(selected().length||direction?.value);
  let prior,saved=false;
  function update(){
    const count=selected().length;
    save.disabled=!count;
    undo.hidden=!changed();
    state.textContent=count?`Leaving out ${count}. The original and all its replies stay here.`:
      'Choose a suggestion to leave out of a new version.';
  }
  form.oninput=update;
  undo.onclick=()=>{
    for(const box of boxes)box.checked=false;
    if(direction)direction.value='';
    update();
    boxes[0].focus();
  };
  window.addEventListener('beforeunload',event=>{
    if(!saved&&changed()){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&saved)location.reload();
    else update();
  });
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.inert||save.disabled||saved)return;
    form.inert=true;
    const plan={key:'review-inputs',drop:selected(),direction:direction?.value.trim()||''};
    const key=JSON.stringify(plan);
    state.textContent='Saving a private version…';
    try{
      if(prior?.key!==key)prior={key,id:crypto.randomUUID()};
      const result=await request(path+'/save',{request:prior.id,parent:form.dataset.briefCheck,plan});
      if(typeof result?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(result.id))
        throw new Error('Could not confirm the new version. Try again.');
      saved=true;
      location.assign(path+'/'+result.id);
    }catch(error){
      form.inert=false;
      state.textContent=error.message||'Try saving again.';
    }
  };
  update();
}
