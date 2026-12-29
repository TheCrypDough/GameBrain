import {offerSettings} from '../workspace/guide-settings.mjs';
import {shotSettings} from './choice.mjs';
import {session,dragStage} from './session.mjs';
import {artLayer,drawingLayer,imageLayer,frameImage,gates,keyAt,limits,ordered,sample,uuid} from './model.mjs';
import {monitor} from './frame.mjs';
import {crewPanel} from './crew-client.mjs';
import {files} from './files.mjs';

const root=document.querySelector('[data-multiplane]');
const get=name=>root.querySelector('[data-pl="'+name+'"]');
const info=JSON.parse(root.dataset.multiplane),edit=session(info.shot);
const canvas=get('image'),paint=monitor(),drawings={};
const notice=message=>{get('status').textContent=message;};
let running=0;
function stop(){
  cancelAnimationFrame(running);running=0;
  get('play').textContent='Play';
}
const library=files({root,get,info,edit,drawings,stop,seek,notice});
const team=crewPanel({root,info,edit,selection:library.selection,stop,change,notice,drawings});
function choose(index){
  stop();edit.select(index);refresh();
}
function seek(frame){
  stop();
  if(Number.isFinite(frame))edit.seek(frame);
  draw();
}
function button(label,handler,selected){
  const b=document.createElement('button');
  b.textContent=label;b.onclick=handler;
  b.setAttribute('aria-pressed',String(selected));
  return b;
}
function stack({shot,track}){
  const rows=ordered(shot).reverse().map(({layer,index})=>{
    const name=document.createElement('span'),note=document.createElement('small');
    const item=button('',()=>choose(index),index===track);
    name.textContent=layer.name;note.textContent=(layer.visible?'':'Off · ')+layer.depth+' cm';
    item.append(name,note);
    return item;
  });
  rows.unshift(button('Camera',()=>choose(-1),track===-1));
  get('stack').replaceChildren(...rows);
}
function timeline({shot,frame,track}){
  const layer=shot.layers[track],keys=layer?.keys??shot.camera;
  get('track').textContent=layer?.name??'Camera';
  get('keys').replaceChildren(...keys.map(key=>{
    const b=button('◆ '+key.frame,()=>seek(key.frame),key.frame===frame);
    b.dataset.frame=key.frame;
    b.setAttribute('aria-label','Key at frame '+key.frame);
    return b;
  }));
  get('marks').replaceChildren(...keys.map(k=>new Option('',k.frame)));
  get('frame').max=get('bar').max=get('start').max=shot.frames-1;
}
const inputs=[...root.querySelectorAll('[data-track]')];
function draw(){
  const {shot,frame,track}=edit.state(),layer=shot.layers[track];
  const keys=layer?.keys??shot.camera,camera=sample(shot.camera,frame);
  const value=layer?sample(keys,frame):camera;
  paint(canvas,shot,drawings,frame,camera);
  get('time').textContent=`${(frame/shot.fps).toFixed(2)} / ${(shot.frames/shot.fps).toFixed(2)} s`;
  get('bar').value=get('frame').value=frame;
  library.playLink();library.frameChange();
  get('ease').value=value.ease;
  get('unkey').disabled=frame===0||!keys.some(key=>key.frame===frame);
  get('key').disabled=keys.some(key=>key.frame===frame)||keys.length>=limits.keys;
  for(const item of get('keys').children)item.setAttribute('aria-pressed',String(+item.dataset.frame===frame));
  for(const input of inputs){
    if(input.dataset.track===(layer?'layer':'camera'))input.value=Math.round(value[input.dataset.prop]);
  }
  if(!layer){
    const nearest=shot.layers.filter(l=>l.visible).sort((a,b)=>Math.abs(a.depth-camera.z-camera.focus)-Math.abs(b.depth-camera.z-camera.focus))[0];
    get('focus-hint').textContent=`Closest to focus · ${nearest.name} at ${Math.round(nearest.depth-camera.z)} cm${camera.blur<.1?' · Defocus is off.':''}`;
  }
}
function inspect({shot,track}){
  const layer=shot.layers[track];
  get('selection').textContent=layer?.name??'Camera';
  get('plate').hidden=get('camera').hidden=get('replace').hidden=!layer;
  get('optics').hidden=!!layer;
  get('add').disabled=get('duplicate').disabled=shot.layers.length===limits.layers;
  if(!layer)return;
  const {source}=layer;
  get('label').value=layer.name;
  get('depth').value=layer.depth;
  get('focus').title='Sets focus and enables defocus on the camera at this frame.';
  get('show').textContent=layer.visible?'Hide layer':'Show layer';
  get('remove').disabled=shot.layers.length===1;
  get('drawing').hidden=source.kind!=='drawing';
  get('picture').hidden=source.kind!=='image';
  if(source.kind==='image'){
    const row=info.plates.find(item=>item.id===source.version);
    const link=get('original');
    link.textContent=row.title+' · '+row.label+' ↗';
    link.href='/studio/library/assets/'+row.assetId+'#version-'+row.id;
    get('credit').textContent=[row.credit,row.rights].filter(Boolean).join(' · ');
  }
  if(source.kind==='drawing'){
    const row=library.labels[source.cel];
    get('source').textContent=row.name+' · v'+row.version+' ↗';
    get('source').href=root.dataset.root+'/cels/'+source.cel;
    get('channel').querySelector('[value="back"]').disabled=!drawings[source.cel].back.length;
    for(const prop of ['mode','channel','start'])get(prop).value=source[prop];
  }
}
function refresh(){
  const current=edit.state(),{shot,track}=current;
  const [w,h]=gates[shot.size];
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  root.dataset.size=shot.size;
  for(const key of ['name','frames','fps','paper','size'])get(key).value=shot[key];
  get('dimensions').textContent=w+' × '+h+' px';
  get('undo').disabled=!edit.canUndo();get('redo').disabled=!edit.canRedo();
  get('play').disabled=shot.frames<=1;
  stack(current);timeline(current);inspect(current);draw();library.update();
  team.update();
  notice(track===-1?'Drag the image to move the camera. Edits set a key at this frame.':
    'Drag to move this layer. Depth and artwork apply to the whole shot.');
}
function apply(job){
  stop();
  try{job();refresh();return true;}
  catch(error){refresh();notice(error.message);return false;}
}
function change(handler){return apply(()=>edit.edit(handler));}
function key(patch,group){
  const state=edit.state();
  if(group?.track!==undefined&&(group.track!==state.track||group.frame!==state.frame))return;
  apply(()=>edit.key(patch,group));
}

function transport(){
  get('play').onclick=()=>{
    if(running)return stop();
    get('play').textContent='Pause';
    const {shot,frame}=edit.state();
    const start=performance.now(),first=frame===shot.frames-1?0:frame;
    function play(now){
      const elapsed=Math.floor(Math.max(0,now-start)*shot.fps/1000);
      const n=(first+elapsed)%shot.frames;
      if(n!==edit.state().frame){edit.seek(n);draw();}
      running=requestAnimationFrame(play);
    }
    play(start);
  };
  get('frame').onchange=()=>seek(get('frame').valueAsNumber);
  get('bar').oninput=()=>seek(get('bar').valueAsNumber);
  const step=n=>seek(edit.state().frame+n);
  get('prev').onclick=()=>step(-1);get('next').onclick=()=>step(1);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  document.addEventListener('keydown',event=>{
    if(root.inert||event.defaultPrevented||event.altKey||event.target.closest('input,select,textarea,[contenteditable],dialog,[role="dialog"]'))return;
    if(event.target!==document.body&&!root.contains(event.target))return;
    if(event.ctrlKey||event.metaKey){
      if(event.key.toLowerCase()!=='z')return;
      apply(event.shiftKey?edit.redo:edit.undo);
    }else if(event.code==='Space'&&!event.target.closest('button,a,summary'))get('play').click();
    else if(event.key==='ArrowLeft'||event.key==='ArrowRight')step(event.key==='ArrowLeft'?-1:1);
    else return;
    event.preventDefault();
  });
  get('guide').onclick=()=>{
    get('thirds').hidden=!get('thirds').hidden;
    get('guide').setAttribute('aria-pressed',String(!get('thirds').hidden));
  };
}

function controls(){
  root.addEventListener('focusin',event=>{if(event.target.matches('input,select'))stop();});
  get('undo').onclick=()=>apply(edit.undo);get('redo').onclick=()=>apply(edit.redo);
  get('camera').onclick=()=>choose(-1);
  get('key').onclick=()=>key({});
  get('unkey').onclick=()=>change((shot,layer,{frame})=>{
    const keys=layer?.keys??shot.camera;
    const i=keys.findIndex(k=>k.frame===frame);
    if(i>0)keys.splice(i,1);
  });
  get('ease').onchange=()=>key({ease:get('ease').value});
  for(const input of inputs){
    let group;
    input.onfocus=stop;
    if(input.type==='range'){
      input.onpointerdown=()=>{stop();group={};};
      input.oninput=()=>key({[input.dataset.prop]:input.valueAsNumber},group);
      input.onchange=input.onblur=()=>{group=undefined;};
    }else input.onchange=()=>key({[input.dataset.prop]:input.valueAsNumber});
  }
  dragStage(canvas,()=>{stop();return edit.state();},key);
  for(const prop of ['name','size','paper','frames','fps'])get(prop).onchange=()=>change(shot=>{
    const input=get(prop);
    shot[prop]=input.type==='number'?input.valueAsNumber:input.value;
  });
  for(const prop of ['mode','channel','start'])get(prop).onchange=()=>change((shot,layer)=>{
    layer.source[prop]=prop==='start'?get(prop).valueAsNumber:get(prop).value;
  });
  get('label').onchange=()=>change((shot,layer)=>{layer.name=get('label').value;});
  get('depth').onchange=()=>change((shot,layer)=>{layer.depth=get('depth').valueAsNumber;});
  get('focus').onclick=()=>change((shot,layer,state)=>{
    const camera=sample(shot.camera,state.frame);
    keyAt(shot.camera,state.frame,{focus:layer.depth-camera.z,blur:Math.max(1,camera.blur||5)});
    state.track=-1;
  });
  get('show').onclick=()=>change((shot,layer)=>{layer.visible=!layer.visible;});
  get('duplicate').onclick=()=>change((shot,layer,state)=>{
    state.track=shot.layers.push(structuredClone(layer))-1;
  });
  get('remove').onclick=()=>change((shot,layer,state)=>{
    shot.layers.splice(state.track,1);state.track=-1;
  });
  for(const mode of ['fit','fill'])get(mode).onclick=()=>apply(()=>{
    const {shot,frame,track}=edit.state(),layer=shot.layers[track];
    const {image}=drawings['picture-'+layer.source.version];
    edit.key(frameImage(shot,layer,frame,image,mode));
  });
  function insert(replace){
    const input=get('add-from').value;
    library.submit(async()=>{
      if(!replace&&edit.state().shot.layers.length>=limits.layers)throw new Error('Remove a layer or replace its art.');
      const picture=input.startsWith('image:')&&info.plates.find(item=>item.id===input.slice(6));
      if(picture)await library.image(picture.id);
      else if(uuid(input))await library.load(input);
      const next=picture?imageLayer(picture):uuid(input)?drawingLayer(library.labels[input]):artLayer(input,1000,input==='walker'?12:100);
      if(!change((shot,layer,state)=>{
        if(replace)layer.source=next.source;
        else state.track=shot.layers.push(next)-1;
      }))return get('status').textContent;
      return replace?'Changed the artwork. Position, size and depth are unchanged.':'Layer added. Drag on the stage or adjust its depth.';
    });
  }
  get('add').onclick=()=>insert(false);
  get('replace').onclick=()=>insert(true);
}

root.inert=true;
try{
  await library.init();
  team.land();
  refresh();transport();controls();
  offerSettings(root,()=>{
    const {shot,frame}=edit.state();
    return shotSettings(shot,frame);
  });
  get('controls').disabled=false;
  root.inert=false;
}catch(error){
  root.inert=false;
  notice('Could not open the whole shot. Reopen after checking the connection. '+error.message);
  for(const control of root.querySelectorAll('button,input,select'))control.disabled=true;
}
