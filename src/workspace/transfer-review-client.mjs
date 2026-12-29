export function handoffReviewClient(root,path,send,issue){
  const box=root.querySelector('[data-ho-review]');
  if(!box)return;
  const {hoReview:review,hoStamp:stamp,hoLineup:lineup}=box.dataset;
  const get=key=>box.querySelector('[data-ho-'+key+']');
  const release=get('release'),form=get('revise'),ask=get('ask'),field=get('field'),error=get('error');
  let busy=false,done=false,uncertain=false;
  const request=root.dataset.wsId;
  async function submit(action){
    if(busy||done||action==='release'&&form&&!form.hidden)return;
    const revise=action==='revise';
    const body={kind:'review-handoff',action,request,review,stamp,
      ...(revise&&{index:Number(field.value),ask:ask.value})};
    error.textContent='';
    busy=true;
    box.inert=true;
    try{
      const saved=await send(path+'/transfers',body);
      if(saved?.review!==review||saved.lineup!==lineup||saved.request!==request||saved.action!==action||
         typeof saved.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(saved.id)){
        throw new Error('Studio could not confirm this action. Reopen the Producer room or retry unchanged.');
      }
      done=true;
      location.assign(revise?path+'/'+saved.id:'?room='+lineup);
    }catch(failure){
      busy=false;
      uncertain=true;
      box.inert=false;
      issue(error,failure);
      error.scrollIntoView({block:'nearest'});
    }
  }
  release.disabled=false;
  release.onclick=()=>submit('release');
  if(form){
    function update(){
      const part=box.querySelector('[data-ho-part="'+field.value+'"]');
      get('selected').textContent=part.querySelector('[data-ho-text]').textContent;
    }
    field.onchange=update;
    for(const button of box.querySelectorAll('[data-ho-select]')){
      button.onclick=()=>{
        if(!form.hidden&&field.value!==button.dataset.hoSelect&&ask.value.trim()){
          error.textContent='Clear the current question or finish this request before selecting another answer.';
          ask.focus();
          return;
        }
        form.hidden=false;
        field.value=button.dataset.hoSelect;
        update();
        release.disabled=true;
        ask.focus();
      };
    }
    get('cancel').onclick=()=>{
      if(ask.value.trim()&&!confirm('Discard the unsaved revision request?'))return;
      ask.value='';
      form.hidden=true;
      release.disabled=false;
      release.focus();
    };
    form.onsubmit=event=>{
      event.preventDefault();
      if(!form.hidden)submit('revise');
    };
  }
  window.addEventListener('beforeunload',event=>{
    if(!done&&(busy||ask?.value)){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&(done||uncertain||busy))location.reload();
  });
}
