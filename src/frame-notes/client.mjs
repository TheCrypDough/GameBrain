import {categories,cleanPass} from './notes.mjs';
import {coverStill} from './cover-still.mjs';
import {transport} from './transport.mjs';
import {drawing} from './draw.mjs';
import {checkCut} from './match.mjs';
import {exchange,exportPass} from './exchange.mjs';

const root=document.querySelector('[data-frame-notes]');
if(root)start(root);

function start(root){
  const info=JSON.parse(root.dataset.frameNotes),{path,pass,archived}=info;
  const q=k=>root.querySelector('[data-'+k+']');
  const form=q('correction'),field=form?.elements.correction,topic=form?.elements.category;
  const picture=/^#landscape-(0|[1-9]\d{0,2})$/.exec(location.hash);
  const exact=picture&&info.source.landscape&&Number(picture[1])<info.clock.frames;
  const link=exact?picture:/^#frame-(\d{1,8})$/.exec(location.hash);
  const notes=pass?.notes??[];
  const initial=info.coverFrame!==undefined?null:link?notes.find(n=>n.frame===Number(link[1])):notes.find(n=>n.id===pass?.focus);
  info.firstFrame=info.coverFrame??initial?.frame??(link?Number(link[1]):0);
  const say=message=>{q('state').textContent=message;};
  const alert=message=>{
    root.querySelector('#fn-error').textContent=message;
    if(form){q('rescue').hidden=true;q('rescue').onclick=null;}
  };
  if(picture&&!exact){
    const note=document.createElement('p');
    note.className='fn-old';
    note.textContent='This review uses its own timing or a different movie. The requested landscape frame was not selected.';
    root.prepend(note);
  }
  let selected=initial,editing=null,preview=null,busy=false;
  const dirty=()=>!!(editing||!selected&&!preview&&(field?.value.trim()||pad.active||pad.value.length));
  const player=transport(root,info,{hold:()=>dirty()||!!preview,change:update,alert,
    navigate(){if(selected)select(null);else say('');},say});
  const pad=drawing(root,{enabled:()=>player.ready()&&!archived&&!selected&&!preview&&!busy,
    visible:()=>player.ready()&&(!selected||player.frame===selected.frame)&&(!preview||player.frame===preview.frame),
    change:()=>player.sync(),say,alert});
  const next=()=>player.ready()&&!busy&&!pad.active;
  const canOpen=()=>next()&&!archived&&!dirty()&&!preview;
  const still=q('still'),compare=q('check-cut');
  const target=location.hash.slice('#check-cut-'.length);
  let showPair=compare&&location.hash.startsWith('#check-cut-')&&[...q('match-version').options].some(o=>o.value===target);
  if(compare)checkCut(q,info,root.querySelector('video').src,()=>selected);
  if(still)coverStill(q,info,player,canOpen);
  function update(){
    if(still)still.disabled=!canOpen();
    if(compare){
      compare.hidden=!selected||!!preview;
      compare.disabled=!next()||selected?.frame!==player.frame;
      if(showPair&&!compare.disabled&&!compare.hidden){
        showPair=false;
        q('match-version').value=target;
        history.replaceState(null,'',location.pathname+location.search);
        compare.focus();
        compare.click();
      }
    }
    const locked=dirty(),watching=!!selected||!!preview;
    pad.paint();
    if(form){
      form.hidden=watching;
      q('heading').textContent=editing?'Revise frame '+editing.frame:'Add a note';
      q('discard').hidden=!locked;
      q('save').disabled=!next();
      q('tools').hidden=watching;
      root.querySelector('#fn-instructions').hidden=watching;
      q('upload').disabled=locked||!next()||!!preview;
      q('accept').disabled=!next();
      field.readOnly=!player.ready();
      topic.disabled=!player.ready();
      if(locked)q('help').textContent='Frame '+player.frame+' held. Save or discard before moving.';
      else q('help').textContent=player.ready()?'Saving keeps the previous pass. You choose what to share.':'Pause on a frame to add a note.';
    }
    q('read').hidden=!watching;
    if(watching){
      const n=preview||selected;
      q('read-title').textContent=categories[n.category]+' · Frame '+n.frame;
      q('resolved').textContent=preview?'Preview':n.resolved?'Done':'Open';
      q('message').textContent=n.text;
      q('range').hidden=n.start===undefined;
      q('range').textContent=n.start===undefined?'':'Range '+n.start+'–'+n.end+' seconds';
      q('actions').hidden=archived||!!preview;
      q('resolve').textContent=n.resolved?'Reopen':'Mark done';
      for(const action of ['revise','resolve','new'])q(action).disabled=!next()||!!preview;
      if(pass){
        q('crew').hidden=!!preview||pass.focus!==n.id;
        q('focus').hidden=!!preview||archived||pass.focus===n.id;
        q('disclosure').hidden=!!preview||pass.focus!==n.id;
      }
    }
    if(pass)q('history').disabled=locked||!!preview;
    q('open').disabled=locked||!!preview;
    for(const button of q('list').querySelectorAll('button')){
      button.disabled=locked||!!preview;
      button.setAttribute('aria-current',String(!preview&&button.value===selected?.id));
    }
  }

  function select(item){
    alert('');say('');editing=null;selected=item;
    form?.reset();field?.removeAttribute('aria-invalid');
    pad.set(item?.marks??[]);
    if(item)player.jump(item.frame);
    player.sync();
  }
  function renderList(){
    const show=notes.filter(n=>!q('open').checked||!n.resolved);
    q('total').textContent=String(show.length);
    q('empty').textContent=notes.length?show.length?'':'All notes are marked done.':'No saved notes yet.';
    q('list').replaceChildren();
    for(const item of show){
      const row=document.createElement('li'),button=document.createElement('button');
      const label=document.createElement('b'),words=document.createElement('span');
      button.type='button';button.className='quiet';button.value=item.id;
      label.textContent='Frame '+item.frame+' · '+categories[item.category]+(item.resolved?' · Done':' · Open');
      words.textContent=item.text;words.dir='auto';button.append(label,words);
      button.onclick=()=>{
        select(item);
        root.querySelector('.fn-stage').scrollIntoView({block:'nearest'});
      };
      row.append(button);q('list').append(row);
    }
    update();
  }
  async function save(list,focus){
    if(!next())return;
    const clock=player.clock;
    let body;
    alert('');
    try{
      body={digest:info.digest,parent:pass?.id??null,clock,focus,notes:cleanPass(clock,list)};
      busy=true;root.inert=true;say('Saving this pass…');
      const res=await fetch(path,{method:'POST',redirect:'error',body:new URLSearchParams({data:JSON.stringify(body)}),
        headers:{accept:'application/json'}});
      if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Check your Studio session. The review was not confirmed.');
      const result=await res.json();
      if(!res.ok||!result.id)throw Error(result.error||'Could not save this pass.');
      window.removeEventListener('beforeunload',leave);
      location.replace(path+'/'+result.id);
    }catch(e){
      root.inert=false;busy=false;say('');alert(e.message);update();
      if(body){
        q('rescue').hidden=false;
        q('rescue').onclick=()=>exportPass('unsaved-review',{...info,clock},body.notes);
      }
    }
  }
  function leave(e){
    if(dirty()||busy||preview){e.preventDefault();e.returnValue=true;}
  }
  function compose(item){
    if(!item)select(null);
    else{
      selected=null;editing=item;
      if(player.frame!==item.frame)player.jump(item.frame);
      pad.set(item.marks);field.value=item.text;topic.value=item.category;
    }
    player.sync();field.focus({preventScroll:true});
  }
  if(form){
    field.oninput=()=>{field.removeAttribute('aria-invalid');alert('');player.sync();};
    form.onsubmit=e=>{
      e.preventDefault();
      if(!field.value.trim()){
        alert('Describe the correction before saving.');
        field.setAttribute('aria-invalid','true');field.focus();return;
      }
      if(editing&&editing.frame!==player.frame){
        alert('The player moved. Return to the original frame before changing this note.');
        player.jump(editing.frame);return;
      }
      const item={...editing,id:editing?.id??crypto.getRandomValues(new Uint32Array(4)).join('-'),frame:player.frame,
        text:field.value,category:topic.value,resolved:editing?.resolved??false,marks:pad.value};
      save([...notes.filter(n=>n.id!==item.id),item],item.id);
    };
    q('revise').onclick=()=>compose(selected);
    q('new').onclick=()=>compose(null);
    q('discard').onclick=()=>{select(editing);(selected?q('revise'):field).focus();};
    q('resolve').onclick=()=>save(notes.map(n=>n===selected?{...n,resolved:!n.resolved}:n),selected.id);
    if(pass)q('focus').onclick=()=>save(notes,selected.id);
    window.addEventListener('beforeunload',leave);
  }
  if(pass)q('history').onchange=e=>location.assign(path+'/'+e.target.value);
  q('open').onchange=renderList;
  exchange(root,info,{clock:()=>player.clock,save,
    reading(on){root.inert=busy=on;player.sync();},
    preview(item){
    preview=item;
    if(!item)return select(selected);
    pad.set(item.marks);player.jump(item.frame);player.sync();
    say('Preview only. Compare the mark, then select the notes to save below.');
  }});
  renderList();
  pad.set(initial?.marks??[]);
  if(form){field.disabled=false;form.inert=false;}
}
