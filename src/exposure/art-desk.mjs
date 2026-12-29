import {artwork,trackNames,sampleArt,allArt,packShot,readShot} from './art-model.mjs';
import {registration} from './registration.mjs';
import {shotReview} from './shot-review.mjs';
import {prepare} from '../light-table/pictures.mjs';
import {checkPictures} from '../light-table/file.mjs';
import {ensure,limits} from '../light-table/sequence.mjs';

const space=new Map();
function measure(items){
  const sizes=items.map(({picture})=>picture);
  if(sizes.length)checkPictures(sizes);
  return {pixels:sizes.reduce((n,p)=>n+p.width*p.height,0),bytes:sizes.reduce((n,p)=>n+p.size,0)};
}
function checkMemory(key,items){
  const usage=measure(items);
  let {pixels,bytes}=usage;
  for(const [other,value] of space)if(other!==key){
    pixels+=value.pixels;
    bytes+=value.bytes;
  }
  ensure(pixels<=limits.pixels&&bytes<=limits.bytes,
    'These open sheets would hold more than 32 megapixels or 48 MB. Save a sheet and free some pictures first.');
  return usage;
}
function release(items){
  for(const {picture:{canvas}} of items)canvas.width=canvas.height=1;
}

const labels=new Map([['shot','Whole shot'],['background','Backdrop']]);
const sortFiles=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const center=()=>({x:0,y:0,zoom:100});
const firstUse=(pose,trial,art)=>trial.cells.find(cell=>sampleArt(art,trial,cell)?.pose===pose);

export function artDesk(root,{key,pause,read,refresh,jump,apply,download,written,alternate,projectDrawings,projectShots}){
  const at=name=>root.querySelector('[data-art-'+name+']');
  const shell=root.querySelector('[data-rl=shell]');
  const art=artwork(),track=at('track'),tray=at('tray'),image=at('image'),message=at('message');
  const thumbs=at('thumbs'),file=at('file'),names=trackNames(key);
  const fitting=['x','y','zoom'];
  let index=0,revision=0,saved,replace=false,pending,source;
  const list=()=>art.tracks.get(track.value)??[];
  function recorded(){
    if(!read()||saved?.revision!==revision)return false;
    const other=alternate();
    return saved.timings.includes(JSON.stringify(read().settings))&&
      (!other||saved.timings.includes(JSON.stringify(other.other)));
  }
  function remember(other){
    const timings=[JSON.stringify(read().settings)];
    if(other)timings.push(JSON.stringify(other.other));
    else if(saved?.revision===revision)timings.push(...saved.timings);
    saved={revision,timings:[...new Set(timings)].slice(0,2)};
    if(recorded())written?.();
  }
  const preview=registration({key,at,art,read,commit:()=>changed(),lock:()=>shell.disabled,
    selection:()=>({pose:list()[index],prior:list()[index-1],bg:track.value==='background'})});
  const syncPins=projectDrawings?.(at,{pause,importOne});
  function importOne(file,swap){
    return busy(async()=>{
      const old=list(),selected=old[index];
      if(swap&&!selected||!swap&&track.value==='background'&&old.length)throw new Error('Check the active sequence again.');
      const [added]=await decode([await file()],allArt(art).filter(item=>!swap||item!==selected));
      if(swap){
        const {x,y,zoom}=selected;
        old[index]=Object.assign(added,{x,y,zoom});
        release([selected]);
      }else{
        index=old.length;
        art.tracks.set(track.value,[...old,added]);
      }
      changed();
    });
  }
  const syncProject=projectShots?.(at,{busy,inspect,prepare:inspectFile,dismiss,remember(other,id){
    remember(other);
    source=id;
    refresh();
  }});
  function inspect(){
    const trial=read();
    if(!trial||!art.tracks.size)return null;
    const other=alternate();
    return {state:JSON.stringify([revision,trial.settings,other]),both:!!other,other,
      file:()=>packShot(key,trial.settings,art,other??undefined)};
  }
  const review=shotReview(at,key,pause);
  function dismiss(){
    review.clear();
    pending=null;
    at('review').hidden=true;
  }
  function update(){
    const trial=read(),all=allArt(art);
    const bg=track.value==='background';
    const items=list();
    tray.hidden=!items.length;
    image.multiple=!bg;
    at('add').hidden=bg&&!!items.length;
    at('add').textContent=bg?'Add backdrop':items.length?'Append pictures':'Add pictures';
    at('replace').hidden=!items.length;
    at('replace').textContent=bg?'Replace backdrop':'Replace sequence';
    at('count').textContent=all.length?' · '+all.length:'';
    at('fit-label').hidden=!all.length;
    at('write').disabled=!all.length||!trial;
    const pair=alternate();
    at('both').hidden=!all.length||!pair;
    at('write').textContent=pair?'Save '+pair.side+' only':'Save editable shot';
    if(all.length&&recorded())written?.();
    at('fit').value=art.fit;
    const rest=trial?.delivery?.unused??0;
    at('usage').textContent=all.length&&trial?
      (rest?rest+(rest===1?' unused drawing stays':' unused drawings stay')+' in the editable shot. ':'')+
      (key==='spritegrid'&&art.tracks.has('background')?'The game strip leaves out the backdrop.':''):'';
    for(const name of names){
      const count=art.tracks.get(name)?.length;
      const option=track.options[names.indexOf(name)];
      const live=!trial||labels.has(name)||trial.phases.some(p=>p.name===name);
      option.hidden=!live&&!count;
      option.text=(labels.get(name)??name)+(count?' · '+count:'')+(live?'':' · inactive');
    }
    if(items.length){
      index=Math.min(index,items.length-1);
      for(const name of fitting)at(name).value=items[index][name];
      at('earlier').disabled=index===0;
      at('later').disabled=index===items.length-1;
      Array.from(thumbs.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    }
    syncPins?.({bg,count:items.length,index});
    syncProject?.update();
    preview();
  }
  function showSelected(){
    const trial=read();
    if(!trial||!list().length||track.value==='background')return;
    const frame=firstUse(list()[index],trial,art);
    if(frame)jump(frame.start);
    else message.textContent='This drawing is between exposures or covered by a phase. Add time or change the order to show it.';
  }
  function rebuild(){
    thumbs.replaceChildren();
    for(const [i,{picture}] of list().entries()){
      const b=document.createElement('button'),tile=document.createElement('canvas');
      b.type='button';
      b.setAttribute('aria-label','Picture '+(i+1));
      tile.width=104;tile.height=92;
      const z=Math.min(tile.width/picture.width,tile.height/picture.height);
      const w=picture.width*z,h=picture.height*z;
      tile.getContext('2d').drawImage(picture.canvas,(104-w)/2,(92-h)/2,w,h);
      b.append(tile,String(i+1));
      b.onclick=()=>{pause();index=i;message.textContent='';update();showSelected();};
      thumbs.append(b);
    }
    update();
  }
  function changed(id){
    source=id;
    dismiss();
    revision++;
    message.textContent='';
    space.set(key,measure(allArt(art)));
    rebuild();
    refresh();
    showSelected();
  }
  function move(delta){
    const poses=list(),next=index+delta;
    if(!poses[next])return;
    [poses[index],poses[next]]=[poses[next],poses[index]];
    index=next;
    changed();
    thumbs.children[index]?.focus({preventScroll:true});
  }
  for(const key of names)track.add(new Option(key,key));
  track.onchange=()=>{index=0;message.textContent='';rebuild();};
  at('earlier').onclick=()=>move(-1);
  at('later').onclick=()=>move(1);
  at('remove').onclick=()=>{
    release(list().splice(index,1));
    if(!list().length)art.tracks.delete(track.value);
    changed();
    (thumbs.children[index]??at('add')).focus({preventScroll:true});
  };
  at('fit').onchange=()=>{art.fit=at('fit').value;changed();};
  for(const key of fitting)at(key).onchange=()=>{
    const field=at(key);
    if(!Number.isInteger(field.valueAsNumber)||!field.validity.valid){
      field.value=list()[index][key];
      message.textContent='Enter a whole number from '+field.min+' to '+field.max+'.';
      return;
    }
    list()[index][key]=field.valueAsNumber;
    changed();
  };
  at('center').onclick=()=>{Object.assign(list()[index],center());changed();};
  async function busy(work){
    if(shell.disabled)return;
    pause();
    shell.disabled=true;
    try{await work();return true;}
    catch(error){message.textContent=error.message||'Could not load the pictures.';}
    finally{shell.disabled=false;}
  }
  async function decode(blobs,kept,expected){
    ensure(blobs.length+kept.length<=limits.count,'Use up to 48 pictures, including the backdrop.');
    const next=[];
    try{
      for(const [i,blob] of blobs.entries()){
        message.textContent='Preparing picture '+(i+1)+' of '+blobs.length+'…';
        const picture=await prepare(blob,expected?.[i]);
        next.push({picture,...center()});
        checkMemory(key,[...kept,...next]);
      }
      return next;
    }catch(error){
      release(next);
      throw error;
    }
  }
  for(const action of ['add','replace'])at(action).onclick=()=>{
    replace=action==='replace';
    image.click();
  };
  image.onchange=()=>{
    const files=Array.from(image.files).sort((a,b)=>sortFiles.compare(a.name,b.name));
    image.value='';
    if(!files.length)return;
    busy(async()=>{
      const old=list(),swap=replace||track.value==='background';
      ensure(track.value!=='background'||files.length===1,'Choose one still for the backdrop.');
      const kept=allArt(art).filter(p=>!swap||!old.includes(p));
      const added=await decode(files,kept);
      index=swap?0:old.length;
      if(swap)release(old);
      art.tracks.set(track.value,swap?added:[...old,...added]);
      changed();
    });
  };
  function write(both){
    const trial=read(),other=both?alternate():null;
    if(!trial||!art.tracks.size||both&&!other)return;
    try{
      download(packShot(key,trial.settings,art,other??undefined),key+(both?'-both':'')+'.gbshot');
      remember(other);
      message.textContent=other?'Editable shot prepared with both timings.':
        alternate()?'Only the active timing is in this file. Choose Save both timings to keep the pair.':
        'Editable shot prepared. Keep this file to reopen the pictures and timing.';
    }catch(error){message.textContent=error.message;}
  }
  at('write').onclick=()=>write(false);
  at('both').onclick=()=>write(true);
  at('read').onclick=()=>{pause();file.click();};
  file.onchange=()=>{
    const input=file.files?.[0];
    file.value='';
    if(!input)return;
    busy(()=>inspectFile(input));
  };
  async function inspectFile(input,label,id){
    dismiss();
    message.textContent='';
    const parsed=await readShot(input,key);
    message.textContent='Preparing a private preview…';
    await review.open(parsed);
    message.textContent='';
    pending={...parsed,id};
    const {settings,tracks,pictures}=pending;
    at('apply').textContent=pending.alternate?'Restore both timings':'Use pictures and timing';
    const timing=settings.total+' frames at '+settings.fps+' fps';
    at('preview').textContent=(label||timing)+' · '+pictures.length+(pictures.length===1?' picture':' pictures')+
      ' · '+tracks.length+(tracks.length===1?' sequence. ':' sequences. ')+
      (pending.alternate?'Restoring both timings replaces both versions and their text. '+pending.alternate.side+' opens first.':
        'Keep your timing or replace the active settings and text. Both options replace the pictures.');
    at('review').hidden=false;
    at('review').scrollIntoView({block:'center'});
  }
  at('cancel').onclick=()=>{dismiss();at('read').focus();};
  async function load(settings,shot=pending){
    const {tracks,plan,pictures,alternate:other,id}=shot;
    const poses=await decode(pictures.map(p=>p.png),[],pictures);
    for(const [i,pose] of poses.entries()){
      const {x,y,zoom}=plan.rows[i];
      Object.assign(pose,{x,y,zoom});
    }
    release(allArt(art));
    art.tracks.clear();
    art.fit=plan.fit;
    let start=0;
    for(const [name,n] of tracks){
      art.tracks.set(name,poses.slice(start,start+n));
      start+=n;
    }
    track.value=tracks[0][0];
    index=0;
    if(settings)apply(settings,other);
    changed(id);
    if(settings)remember(other);
    message.textContent=settings?'Pictures and timing restored.':'Pictures restored. The timing is unchanged.';
  }
  at('only').onclick=()=>{if(pending)busy(()=>load(null));};
  at('apply').onclick=()=>{if(pending)busy(()=>load(pending.settings));};

  window.addEventListener('beforeunload',event=>{
    if(art.tracks.size&&!recorded()){event.preventDefault();event.returnValue=true;}
  });
  function reopen(id){
    if(!syncProject||revision||pending)return false;
    return busy(async()=>{
      const parsed=await readShot(await syncProject.read(id),key);
      // These controls belong to the edit request. Only the drawing placement comes from the saved shot.
      await load(null,{...parsed,id});
    });
  }
  return {art,update,stopPreview:review.stop,version:()=>revision,source:()=>source,reopen,
    retained:()=>remember(alternate())};
}
