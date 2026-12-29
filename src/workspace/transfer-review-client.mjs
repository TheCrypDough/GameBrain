export function handoffReviewClient(root,path,send,issue){
  const box=root.querySelector('[data-ho-review]');
  if(!box)return;
  const {hoReview:review,hoStamp:stamp,hoLineup:lineup}=box.dataset;
  const get=key=>box.querySelector('[data-ho-'+key+']');
  const release=get('release'),form=get('revise'),ask=get('ask'),field=get('field'),error=get('error');
  let busy=false,done=false,uncertain=false;
  const request=root.dataset.wsId;
  const radios=[...box.querySelectorAll('[data-ho-choice]')];
  const preview=get('preview'),original=preview.textContent,status=get('status'),caption=status.textContent;
  let generation=0,ready=true,chosen=null;
  function selections(){
    return radios.filter(node=>node.checked&&node.value).map(node=>[Number(node.dataset.hoChoice),node.value]);
  }
  const matches=()=>JSON.stringify(chosen?.picks??[])===JSON.stringify(selections());
  const sync=()=>{release.disabled=!ready||!matches()||!!(form&&!form.hidden);};
  async function refresh(){
    const turn=++generation,picks=selections();
    ready=false;
    chosen=null;
    error.textContent='';
    preview.textContent='';
    sync();
    if(!picks.length){
      ready=true;
      preview.textContent=original;
      status.textContent=caption;
      sync();
      return;
    }
    status.textContent='Checking the selected replies…';
    try{
      const result=await send(path+'/transfers',{kind:'preview-handoff',stamp,review,picks});
      if(turn!==generation)return;
      if(result?.stamp!==stamp||result.review!==review||typeof result.question!=='string'||
        !/^[a-f0-9]{64}$/u.test(result.proof))throw new Error('Reopen the review to check these answers.');
      chosen={picks,proof:result.proof};
      preview.textContent=result.question;
      preview.closest('details').open=true;
      status.textContent=picks.length===1?'Using one revised answer.':'Using '+picks.length+' revised answers.';
      ready=true;
      sync();
    }catch(failure){
      if(turn!==generation)return;
      status.textContent='These answers have not been confirmed.';
      issue(error,failure);
    }
  }
  for(const radio of radios){
    radio.checked=radio.defaultChecked;
    radio.onchange=refresh;
    radio.disabled=false;
  }
  async function submit(action){
    if(busy||done||action==='release'&&form&&!form.hidden)return;
    const revise=action==='revise';
    if(!revise&&(!ready||!matches()))return;
    if(revise&&selections().length&&!confirm('Save this private request instead? Your choices here will reset to the original answers.'))return;
    const body={kind:'review-handoff',action,request,review,stamp,
      ...(revise?{index:Number(field.value),ask:ask.value}:chosen)};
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
  sync();
  release.onclick=()=>submit('release');
  if(form){
    function update(){
      const part=box.querySelector('[data-ho-part="'+field.value+'"]');
      get('selected').textContent=part.querySelector('[data-ho-text]').textContent;
    }
    field.onchange=update;
    for(const button of box.querySelectorAll('[data-ho-select]')){
      button.disabled=false;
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
      sync();
      release.focus();
    };
    form.onsubmit=event=>{
      event.preventDefault();
      if(!form.hidden)submit('revise');
    };
  }
  window.addEventListener('beforeunload',event=>{
    if(!done&&(busy||ask?.value||selections().length)){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&(done||uncertain||busy))location.reload();
    else if(radios.length&&!matches())refresh();
  });
}
