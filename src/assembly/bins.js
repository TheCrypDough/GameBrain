// Keep filters and work-in-progress cuts local. Only an explicit save sends
// the selected version IDs, a bin name where needed and the revision seen.
export function filing({root,get,base,files,current,results,filter,changed}){
  const pick=get('bin'),dialog=get('folder'),form=get('form'),to=get('to'),name=get('name');
  const save=get('save-bin'),remove=get('remove-bin'),tip=get('bin-tip'),refresh=get('refresh');
  const one=get('file-one'),bulk=get('file-results'),error=get('failure'),rename=get('rename');
  const available=new Set(files.map(f=>f.id));
  let bins,filed,notice,selected=[],renaming=false,individual=false,busy=false;
  const clips=n=>n+(n===1?' clip':' clips');
  function load(data){
    bins=new Map(data.map(b=>[b.id,{...b,members:new Set(b.files.filter(id=>available.has(id)))}]));
    filed=new Set(data.flatMap(b=>b.files));
    const active=pick.value;
    pick.replaceChildren(new Option('All footage',''),new Option('Unfiled · '+files.filter(f=>!filed.has(f.id)).length,'none'));
    for(const b of bins.values())pick.add(new Option(b.name+' · '+b.members.size,b.id));
    pick.value=bins.has(active)||active==='none'?active:'';
  }
  function matches(file){
    return !pick.value||(pick.value==='none'?!filed.has(file.id):bins.get(pick.value).members.has(file.id));
  }
  function show(file){
    const names=file?[...bins.values()].filter(b=>b.members.has(file.id)).map(b=>b.name):[];
    one.textContent=names.length?'Edit bins':'File clip';
    get('member').textContent=names.join(' / ');
  }
  function count(n){
    const bin=bins.get(pick.value);
    get('bin-note').hidden=!bin;
    const off=bin?.missing??0,newPins=bin?bin.files.length-bin.members.size:0;
    get('absent').textContent=[off?clips(off)+' unpinned. Pin the same versions to see them again.':'',
      newPins?'Reopen Project footage to see '+clips(newPins)+' pinned elsewhere.':''].filter(Boolean).join(' ');
    bulk.textContent='File results';
    bulk.setAttribute('aria-label','File results · '+clips(n));
    bulk.disabled=!n;
  }
  function targets(id){
    to.replaceChildren(new Option('New bin…',''));
    for(const b of bins.values())to.add(new Option(b.name,b.id));
    to.value=bins.has(id)?id:'';
    to.closest('label').hidden=renaming;
  }
  function describe(){
    const bin=bins.get(to.value);
    const entering=renaming||!bin;
    name.closest('label').hidden=!entering;
    name.disabled=!entering||busy;
    name.required=entering;
    const n=selected.filter(id=>bin?.members.has(id)).length;
    const left=selected.length-n;
    save.textContent=renaming?'Rename bin':!bin?'Create bin':left?'Add '+clips(left):'Already filed';
    save.hidden=!renaming&&!left;
    save.disabled=busy||save.hidden;
    remove.hidden=!n||renaming;
    remove.textContent='Remove '+clips(n)+' from bin';
    get('impact').textContent=renaming?'Only the name changes.':n?
      clips(n)+' already here. Removing from this bin keeps your files, pins and cuts.':
      'Keep the exact versions here. You can file one clip in several bins without copying it.';
  }
  function open(kind,file=current(),onSave){
    notice=onSave;
    renaming=kind==='rename';
    individual=kind==='one';
    selected=renaming?[]:kind==='all'?results().map(f=>f.id):[file.id];
    const active=bins.get(pick.value);
    const existing=kind==='one'&&[...bins.values()].find(b=>b.members.has(file.id));
    targets(renaming?active.id:existing?(active?.id??existing.id):'');
    name.value=renaming?active.name:'';
    get('bin-title').textContent=renaming?'Rename bin':kind==='all'?'File search results':'File this clip';
    get('summary').textContent=renaming?active.name:kind==='all'?
      clips(selected.length)+' across all matching pages.':file.title+' · '+file.label;
    get('file-note').textContent=tip.textContent=error.textContent='';
    refresh.hidden=true;
    describe();
    dialog.showModal();
    (name.disabled?to:name).focus();
  }
  async function send(action){
    if(busy)return;
    const bin=bins.get(to.value);
    const ids=action==='refresh'?[]:selected.filter(id=>action==='remove'?bin.members.has(id):!bin?.members.has(id));
    if(ids.length>4096){error.textContent='Narrow the results to file up to 4,096 clips at once.';return}
    const id=bin?.id??root.dataset.next;
    const fields={id,action,expected:String(bin?.revision??0),name:renaming||!bin?name.value:'',files:JSON.stringify(ids)};
    busy=true;
    for(const el of form.elements)el.disabled=true;
    error.textContent='';
    try{
      const options=action==='refresh'?{}:{method:'POST',body:new URLSearchParams(fields)};
      const response=await fetch(base+'/footage?bins',{...options,headers:{Accept:'application/json'},redirect:'error'});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Check your bins before trying again.');
      root.dataset.next=data.next;
      load(data.bins);
      changed();
      if(action==='refresh'){
        targets(bin?.id);
        if(renaming)get('summary').textContent=bins.get(to.value)?.name??'';
        error.textContent='Bins refreshed. Check the destination and count before saving.';
        refresh.hidden=true;
        return;
      }
      dialog.close();
      const title=bins.get(id).name;
      tip.textContent=renaming?'Renamed bin to '+title+'.':action==='remove'?
        'Removed '+clips(ids.length)+' from '+title+'.':'Filed '+clips(ids.length)+' in '+title+'.';
      if(notice){notice(tip.textContent);return}
      if(individual&&current()?.id===selected[0])get('file-note').textContent=tip.textContent;
      if(!get('panel').hidden&&root.hasAttribute('data-show'))one.focus({preventScroll:true});
      else if(renaming)rename.focus({preventScroll:true});
      else (bulk.disabled?pick:bulk).focus({preventScroll:true});
    }catch(e){
      error.textContent=e instanceof SyntaxError||e instanceof TypeError?
        'Check your connection and sign-in. Refresh bins to see what was saved.':e.message;
      refresh.hidden=false;
    }finally{
      busy=false;
      for(const el of form.elements)el.disabled=false;
      describe();
    }
  }
  form.onsubmit=e=>{e.preventDefault();if(!save.disabled)send(renaming?'rename':to.value?'add':'create')};
  remove.onclick=()=>send('remove');
  refresh.onclick=()=>send('refresh');
  to.onchange=()=>{error.textContent='';describe()};
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  get('cancel').onclick=()=>dialog.close();
  pick.onchange=()=>{tip.textContent=get('file-note').textContent='';filter()};
  one.onclick=()=>open('one');
  bulk.onclick=()=>open('all');
  rename.onclick=()=>open('rename');
  load(JSON.parse(root.dataset.bins));
  root.dataset.bins='';
  return {show,count,matches,file:(clip,done)=>open('one',clip,done)};
}
