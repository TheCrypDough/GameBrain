// These are private review marks. The drawing, the camera and their
// exporters don't need to know who reviewed an image.
export function attachNotes({root,info,base,desk,take,playhead,stop,seek,dirty}){
  const {type,crew,notes}=info.review;
  // Drawings count from 1 on their exposure sheet. Camera keys count from 0.
  // Storage and seek use offsets in both desks.
  const display=frame=>type==='cel'?frame+1:frame;
  const cache=new Map(info.saved?[[info.saved.id,notes]]:[]);
  const get=name=>root.querySelector('[data-dn="'+name+'"]');
  const message=value=>{get('message').textContent=value;};
  const list=get('notes'),pin=get('pin'),person=get('author'),field=get('field');
  const suffix=crew?'?notes='+crew.id:'';
  const source=get('source');
  let rendering,busy=false;
  function locationFor(){
    if(!source)return;
    const id=take()?.id;
    const url=new URL(location.href);
    if(id)url.search='';
    url.searchParams.set('notes',source.value);
    const opened=source.value===crew?.id;
    get('open').href=opened?base+'/workspace/'+crew.id:(id?desk+'/'+id:url.pathname)+url.search;
    get('open').textContent=opened?'See replies ↗':'Bring notes';
  }
  if(source)source.onchange=locationFor;
  const el=(tag,text)=>{const item=document.createElement(tag);item.textContent=text;return item;};
  function show(){
    const card=crew.choices[+field.value];
    get('kind').textContent=card.kind;get('quote').textContent=card.text;
    message('');
  }
  function choose(){
    const labels=new Map(),options=[];
    for(const [i,item] of crew.choices.entries())if(item.author===person.value){
      const n=(labels.get(item.label)??0)+1;
      labels.set(item.label,n);
      options.push(new Option(item.label+(n===1?'':' · '+n),i));
    }
    field.replaceChildren(...options);
    show();
  }
  if(pin){
    person.replaceChildren(...[...new Set(crew.choices.map(row=>row.author))].map(name=>new Option(name,name)));
    person.onchange=choose;field.onchange=show;choose();
    pin.onclick=()=>{
      stop();
      if(!take()||dirty())return message('Save this version before pinning a frame.');
      const card=crew.choices[+field.value];
      const frame=playhead();
      change({action:'pin',workflow:crew.id,frame,ref:card.ref},'Pinned to frame '+display(frame)+'.');
    };
  }
  const viewer=get('inspect');
  const canvas=root.querySelector('[data-cel="pad"],[data-pl="image"]');
  let anchor;
  function frameChange(){
    if(viewer.hidden)return;
    const offset=playhead()-anchor;
    for(const [i,btn] of [...viewer.querySelectorAll('button')].slice(0,3).entries())
      btn.setAttribute('aria-pressed',String(i===offset+1));
  }
  function inspect(id,row,origin){
    anchor=row.frame;
    const close=el('button','Close'),title=el('b',row.kind+' · '+row.author+' · '+row.label);
    const quote=el('p',row.text),bar=el('div','');
    quote.dir='auto';bar.className='dn-row';close.type='button';
    close.onclick=()=>{viewer.hidden=true;origin.focus();};
    const pick=offset=>{
      if(id!==take()?.id||dirty())return;
      stop();seek(row.frame+offset);
    };
    for(const offset of [-1,0,1]){
      const btn=el('button',offset<0?'Before':offset?'After':'Frame '+display(row.frame));
      btn.type='button';btn.disabled=row.frame+offset<0||row.frame+offset>=take().frames;
      btn.onclick=()=>pick(offset);
      bar.append(btn);
    }
    bar.append(close);
    viewer.replaceChildren(title,quote,bar);viewer.hidden=false;
    pick(0);
    frameChange();
    bar.children[1].focus({preventScroll:true});
    canvas.scrollIntoView({block:'start'});
  }
  function render(id,entries){
    const nodes=entries.map(row=>{
      const item=el('li',''),bar=el('div',''),done=Boolean(row.review%2);
      bar.className='dn-row';item.dataset.reviewed=String(done);
      const jump=el('button','Frame '+display(row.frame)),review=el('button',done?'Reopen':'Mark reviewed');
      const link=el('a',row.author+' · '+row.label+' ↗');
      link.href=base+'/workspace/'+row.workflow;
      jump.type=review.type='button';
      jump.dataset.jumpNote=String(row.frame);review.dataset.reviewNote=row.id;
      jump.onclick=()=>{
        if(id!==take()?.id||dirty())return message('This note belongs to the saved version.');
        inspect(id,row,jump);
      };
      review.onclick=()=>change({action:'toggle',note:row.id,review:row.review},done?'Reopened.':'Marked reviewed on this version.');
      bar.append(jump,link,review);
      const quote=el('p',row.text);quote.dir='auto';
      item.append(bar,el('small',row.kind+(done?' · Reviewed':'')),quote);
      return item;
    });
    list.replaceChildren(...nodes);
    get('count').textContent=entries.length?' · '+entries.filter(row=>!(row.review%2)).length+' open of '+entries.length:'';
  }
  async function change(action,success){
    const id=take()?.id;
    if(busy||!id||dirty())return;
    busy=true;stop();update();message('Saving note…');
    try{
      const response=await fetch(base+'/drawing-notes',{method:'POST',headers:{accept:'application/json'},
        body:new URLSearchParams({data:JSON.stringify({...action,type,take:id})}),signal:AbortSignal.timeout(25000)});
      if(response.redirected||response.status===401)throw new Error('Sign in to Studio again.');
      const data=await response.json();
      if(!response.ok||data.take!==id||!Array.isArray(data.notes))throw new Error(data.error||'Reopen the saved version to check the note.');
      cache.set(id,data.notes);
      if(id===take()?.id)message(success);
    }catch(error){
      if(id===take()?.id)message(error.message);
    }finally{
      const focus=action.note&&document.activeElement===document.body;
      busy=false;update();
      if(focus&&id===take()?.id)list.querySelector('[data-review-note="'+action.note+'"]')?.focus({preventScroll:true});
    }
  }
  let prior;
  function update(){
    const id=take()?.id,locked=!id||dirty();
    if(locked||id!==prior)viewer.hidden=true;
    if(id!==prior){prior=id;message('');}
    locationFor();
    if(!cache.has(id))cache.set(id,[]);
    const entries=cache.get(id);
    if(rendering!==entries){viewer.hidden=true;rendering=entries;render(id,entries);}
    if(pin){
      pin.disabled=locked||busy;
      get('instruction').textContent=locked?'Save changes to pin a frame.':'Only on this saved version. Omitted from exports.';
    }
    for(const btn of list.querySelectorAll('button'))btn.disabled=locked||busy;
    if(entries.length&&!busy)list.title=locked?'These notes belong to the saved version.':'';
  }
  return {update,suffix,frameChange};
}
