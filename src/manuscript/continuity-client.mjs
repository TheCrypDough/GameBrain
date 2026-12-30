const desk=document.querySelector('[data-ct]');
const ui=key=>desk.querySelector('[data-ct-'+key+']');
const {endpoint}=desk.dataset;
const status=ui('status'),form=ui('edit');
let busy=false,dirty=false;
function warn(message){
  status.textContent=message;
  status.focus();
}
if(ui('list')){
  const rows=[...ui('list').children];
  const apply=()=>{
    const target=ui('filter').value,words=ui('search').value.trim().toLowerCase();
    for(const row of rows)row.hidden=!!((target&&!row.dataset.ctTypes.split(' ').includes(target))||
      (words&&!row.textContent.toLowerCase().includes(words)));
    ui('empty').hidden=rows.some(row=>!row.hidden);
  };
  ui('filter').onchange=ui('search').oninput=apply;
}
async function save(action,data){
  if(busy)return;
  busy=true;
  status.textContent='Saving…';
  const controls=desk.querySelectorAll('[data-ct-decide], [data-ct-save]');
  for(const control of controls)control.disabled=true;
  if(form)form.inert=true;
  try{
    const result=await fetch(endpoint,{method:'POST',redirect:'error',headers:{accept:'application/json'},
      body:new URLSearchParams({action,data:JSON.stringify(data)})});
    const reply=await result.json();
    if(!result.ok||!reply.location)throw Error(reply.error||'Open the reference again.');
    const to=new URL(reply.location,location.href);
    if(to.origin!==location.origin||to.pathname!==endpoint)throw Error('Open the reference again.');
    dirty=false;
    if(to.href.split('#')[0]===location.href.split('#')[0])location.reload();
    else location.assign(to);
  }catch(error){
    busy=false;
    for(const control of controls)control.disabled=false;
    if(form)form.inert=false;
    warn(error.message||'Could not confirm the change. Check the connection to Studio.');
  }
}
for(const button of desk.querySelectorAll('[data-ct-decide]')){
  button.onclick=()=>{
    if(dirty){warn('Save your edits as a draft before changing the selected version.');return;}
    void save('decide',{...JSON.parse(desk.dataset.decision),action:button.dataset.ctDecide});
  };
}
if(form){
  let anchor=JSON.parse(ui('quote').dataset.anchor),chapter;
  const {kind,medium,follows}=form.elements;
  form.oninput=event=>{if(event.target.name)dirty=true;};
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&busy&&!dirty)location.reload();
  });
  kind.onchange=()=>{ui('hint').textContent=kind.selectedOptions[0].dataset.hint;};
  function reviewLink(){
    for(const option of follows.options){
      const limit=option.dataset.medium;
      if(limit)option.disabled=limit!=='all'&&limit!==medium.value;
    }
    const link=follows.selectedOptions[0];
    const invalid=!link||link.disabled;
    ui('earlier').textContent=invalid?'Choose a current reference for this medium or remove the link.':link.dataset.guide||'';
    follows.setCustomValidity(invalid?ui('earlier').textContent:'');
  }
  follows.onchange=medium.onchange=reviewLink;
  reviewLink();
  function quote(){
    ui('quote').hidden=!anchor;
    ui('sample').textContent=anchor?.text||'';
    ui('line').textContent=anchor?anchor.title+' · v'+anchor.version+' · Line '+anchor.line:'';
  }
  quote();
  ui('remove').onclick=()=>{anchor=null;quote();dirty=true;};
  if(ui('library')){
    const menu=ui('chapter'),body=ui('body'),prompt=ui('prompt'),use=ui('use');
    let sequence=0;
    menu.onchange=async()=>{
      const n=++sequence;
      use.disabled=ui('reader').hidden=true;
      chapter=null;body.value='';prompt.textContent='';
      if(!menu.value)return;
      prompt.textContent='Opening chapter…';
      try{
        const response=await fetch(endpoint+'?chapter='+encodeURIComponent(menu.value),{
          redirect:'error',headers:{accept:'application/json'}});
        const result=await response.json();
        if(n!==sequence)return;
        if(!response.ok||result.id!==menu.value)throw Error(result.error||'Open the chapter again.');
        if(!result.enabled){
          prompt.textContent='This is an earlier draft. Choose the approved version or the latest draft.';
          return;
        }
        chapter=result;body.value=result.body;
        ui('reader').hidden=use.disabled=false;
        prompt.textContent=result.approval?'Approved chapter':'Unapproved draft';
        body.focus({preventScroll:true});
      }catch(error){if(n===sequence)prompt.textContent=error.message||'Choose the chapter again.';}
    };
    use.onclick=()=>{
      if(!chapter||menu.value!==chapter.id)return;
      const start=body.selectionStart,end=body.selectionEnd,text=body.value.slice(start,end);
      if(!text.trim()||text.length>300||!text.isWellFormed()){
        prompt.textContent='Highlight 1–300 complete characters in the chapter.';
        body.focus();return;
      }
      anchor={revision:chapter.id,start,end,text,title:chapter.title,version:chapter.version,
        line:body.value.slice(0,start).split('\n').length,approval:chapter.approval};
      quote();dirty=true;
      ui('library').open=false;
      ui('library').querySelector('summary').focus();
    };
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const fields=form.elements;
    if(ui('library')?.open&&chapter&&ui('body').selectionStart!==ui('body').selectionEnd){
      warn('Use the highlighted words or close the chapter before saving.');
      return;
    }
    void save('draft',{id:form.dataset.id,parent:form.dataset.parent||null,
      kind:kind.value,medium:medium.value,name:fields.namedItem('name').value,
      guidance:fields.guidance.value,note:fields.note.value,follows:follows.value||null,
      anchor:anchor&&{revision:anchor.revision,start:anchor.start,end:anchor.end,approval:anchor.approval}});
  };
}
