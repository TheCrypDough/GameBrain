const desk=document.querySelector('[data-ct]');
const ui=key=>desk.querySelector('[data-ct-'+key+']');
const {endpoint}=desk.dataset;
const status=ui('status'),form=ui('edit');
function showReply(){
  if(!/^#suggestion-[0-9a-f-]{36}$/u.test(location.hash))return;
  const reply=document.getElementById(location.hash.slice(1));
  const details=reply?.querySelector(':scope > .ct-proposed');
  if(details)details.open=true;
}
showReply();
window.addEventListener('hashchange',showReply);
let busy=false,dirty=false;
for(const refresh of desk.querySelectorAll('[data-ct-reload]'))refresh.onclick=event=>{
  // Revisiting the same fragment alone does not request the new replies.
  if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey&&
    new URL(refresh.href).search===location.search){
    event.preventDefault();
    location.reload();
  }
};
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
const linked=ui('together');
let linkedDirty=false;
if(linked){
  const next=ui('check'),apply=ui('apply'),summary=ui('summary'),confirm=ui('confirm');
  const root=JSON.parse(desk.dataset.decision);
  const controls=[...linked.querySelectorAll('[data-ct-link]')].map(row=>({
    pick:row.dataset.ctLink,after:row.dataset.after,
    label:row.querySelector('.ct-name').dataset.name,meta:row.dataset,include:row.querySelector('[data-ct-include]'),
    editor:row.querySelector('[data-ct-line-editor]'),text:row.querySelector('[data-ct-line-text]')
  }));
  let checked;
  function collect(){
    const available=new Set([root.prior]),items=[];
    for(const control of controls){
      const {include,text,pick,after,editor}=control;
      if(!include)continue;
      include.disabled=!available.has(after);
      if(include.disabled)include.checked=false;
      const use=include.checked;
      editor.hidden=!use;
      if(!use)continue;
      items.push({pick,guidance:text.value.trim()});
      available.add(pick);
    }
    return items;
  }
  function refresh(){
    checked=null;
    confirm.hidden=true;
    apply.disabled=true;
    const items=collect();
    const stranded=controls.some(c=>c.text&&!c.include.checked&&c.text.value!==c.text.defaultValue);
    linkedDirty=!!items.length||stranded;
    ui('clear').hidden=!linkedDirty;
    ui('single').hidden=ui('explain').hidden=linkedDirty;
    if(!dirty)ui('revise').hidden=linkedDirty;
    const problem=stranded?'A linked edit is unchecked. Include its earlier links and select it again, or restore the original wording.':
      items.length>Number(linked.dataset.limit)?'Review up to '+linked.dataset.limit+' links together.':
      items.some(item=>!item.guidance)?'Write guidance for each checked link.':'';
    next.disabled=!items.length||!!problem;
    ui('progress').textContent=problem||(items.length+' of '+controls.length+' links selected');
  }
  function pair(title,before,after,meta){
    const label=document.createElement('strong');
    label.textContent=title;
    const diff=document.createElement('div');
    diff.className='ct-diff';
    for(const [name,words] of [['Before · '+meta.was,before],['After · '+meta.next,after]]){
      const cell=document.createElement('div'),caption=document.createElement('small'),line=document.createElement('p');
      caption.textContent=name;line.dir='auto';line.textContent=words;
      cell.append(caption,line);diff.append(cell);
    }
    summary.append(label,diff);
  }
  linked.oninput=linked.onchange=refresh;
  ui('reset').onclick=()=>{
    for(const c of controls)if(c.include){
      c.text.value=c.text.defaultValue;
      c.include.checked=false;
    }
    ui('clear').open=false;
    refresh();
    linked.querySelector('[data-ct-include]:enabled')?.focus();
  };
  next.onclick=()=>{
    refresh();
    if(next.disabled)return;
    if(dirty){warn('Save the separate draft before changing the selected references.');return;}
    const entries=collect();
    summary.replaceChildren();
    pair(desk.querySelector('.ct-detail h2').textContent,desk.querySelector('.ct-used p').textContent,
      desk.querySelector('.ct-words').textContent,linked.dataset);
    for(const item of controls)if(item.include?.checked)pair(item.label,item.text.defaultValue,item.text.value.trim(),item.meta);
    const left=controls.length-entries.length;
    ui('paused').textContent=left?left+' linked '+(left===1?'reference will':'references will')+
      ' stay out of future requests until reviewed.':'All linked references included.';
    checked={...root,id:linked.dataset.ctTogether,entries};
    apply.textContent='Use all '+(1+entries.length)+' reviewed versions';
    apply.disabled=false;
    confirm.hidden=false;
    confirm.querySelector('h3').focus();
    confirm.scrollIntoView({block:'start'});
  };
  apply.onclick=()=>{
    if(dirty){warn('Save the separate draft before changing the selected references.');return;}
    if(!checked||JSON.stringify(checked.entries)!==JSON.stringify(collect())){refresh();return;}
    void save('revise',checked);
  };
  window.addEventListener('pageshow',refresh);
  refresh();
}
async function save(action,data){
  if(linkedDirty&&action!=='revise'){warn('Finish the linked review or clear its selections first.');return;}
  if(busy)return;
  busy=true;
  status.textContent='Saving…';
  const controls=desk.querySelectorAll('[data-ct-decide], [data-ct-save]');
  for(const control of controls)control.disabled=true;
  if(form)form.inert=true;
  if(linked)linked.inert=true;
  try{
    const result=await fetch(action==='revise'?endpoint+'?review=linked':endpoint,{method:'POST',redirect:'error',headers:{accept:'application/json'},
      body:new URLSearchParams({action,data:JSON.stringify(data)})});
    const reply=await result.json();
    if(!result.ok||!reply.location)throw Error(reply.error||'Open the reference again.');
    const to=new URL(reply.location,location.href);
    if(to.origin!==location.origin||to.pathname!==endpoint)throw Error('Open the reference again.');
    dirty=false;linkedDirty=false;
    if(to.href.split('#')[0]===location.href.split('#')[0]){
      if(action==='revise')history.replaceState(history.state,'',to.href);
      location.reload();
    }
    else location.assign(to);
  }catch(error){
    busy=false;
    for(const control of controls)control.disabled=false;
    if(form)form.inert=false;
    if(linked)linked.inert=false;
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
  let credit;
  const challenge=ui('connection');
  if(challenge){
    const guidance=form.elements.guidance,undo=ui('undo'),notice=ui('trying');
    let preview=null;
    function cancel(){
      preview=null;
      credit=undefined;
      undo.hidden=true;
      notice.textContent='';
    }
    guidance.addEventListener('input',cancel);
    for(const button of challenge.querySelectorAll('[data-ct-try]')){
      button.onclick=()=>{
        if(busy)return;
        if(linkedDirty){warn('Finish the linked review or clear its selections first.');return;}
        if(guidance.value!==(preview?.text??guidance.defaultValue)){
          warn('Keep your own edit. Save the draft before trying different wording.');
          return;
        }
        const row=button.closest('[data-ct-answer]');
        const text=guidance.defaultValue+'\n'+row.querySelector('[data-ct-suggestion]').textContent;
        preview={text,previous:preview?preview.previous:dirty};
        dirty=true;
        ui('revise').open=true;
        guidance.value=text;
        credit=button.dataset.ctTry;
        notice.textContent='Trying a suggestion from '+row.querySelector('h4').textContent+'. Save this wording to keep a link to the reply. Editing it clears the link.';
        undo.hidden=false;
        guidance.focus();
      };
    }
    const preserve=()=>{if(preview)preview.previous=true;};
    form.addEventListener('input',preserve);
    ui('remove').addEventListener('click',preserve);
    ui('use')?.addEventListener('click',preserve);
    undo.onclick=()=>{
      if(!preview||busy)return;
      guidance.value=guidance.defaultValue;
      dirty=preview.previous;
      cancel();
      guidance.focus();
    };
  }
  form.oninput=event=>{if(event.target.name)dirty=true;};
  window.addEventListener('beforeunload',event=>{
    if(dirty||linkedDirty){event.preventDefault();event.returnValue=true;}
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
    void save('draft',{id:form.dataset.id,parent:form.dataset.parent||null,...(credit&&{credit}),
      kind:kind.value,medium:medium.value,name:fields.namedItem('name').value,
      guidance:fields.guidance.value,note:fields.note.value,follows:follows.value||null,
      anchor:anchor&&{revision:anchor.revision,start:anchor.start,end:anchor.end,approval:anchor.approval}});
  };
}
