import {bounce,editClock,hz,interval,limit,maxTime,maxTracks,samples,startEdit,track,captions,wave} from './mix.mjs';
import {budget,maxSession,pack,unpack} from './file.mjs';
import {all,get,root,lanes,mixView,point} from './view.mjs';
import {playback} from './player.mjs';
import {booth} from './booth.mjs';
import {movieDelivery} from './delivery.mjs';
import {guide,loadAudio,loadPin} from './source.mjs';

let scene=startEdit(),sources=[],selected=-1,side='from',previous=null,saved=scene;
const guideRate=Number(new URLSearchParams(location.search).get('fps'));
if(get('video').value&&Number.isInteger(guideRate)&&guideRate>=1&&guideRate<=60)scene.fps=guideRate;
let cache,pinned,loading=false,pinning=false;
const current=()=>({scene,sources,selected,side});
const tell=message=>{get('status').textContent=message;};
const numbers=['at','in','length','inFade','outFade','level'];
const coordinates=['from','to'];
const fields=['fps','frames',...numbers,...coordinates.flatMap(k=>['x','z','wall'].map(s=>k+'-'+s))];
const active=()=>scene.tracks[selected];
const audible=()=>scene.tracks.some(t=>!t.mute);
function mix(options={}){
  if(options.mono||options.solo>=0)return bounce(scene,sources,options);
  return cache??=bounce(scene,sources);
}
const transport=playback(current,mix,tell);
const print=movieDelivery(transport,()=>({scene,pinned,pinning}));

function updateButtons(){
  const any=!!sources.length,full=sources.length>=maxTracks||loading;
  get('save').disabled=get('sheet').disabled=get('stem').disabled=!any;
  get('open').disabled=loading;get('undo').disabled=!previous||loading;
  get('record').disabled=get('local').disabled=get('duplicate').disabled=full;
  get('insert').disabled=full||!get('choice').value;
  get('bounce').disabled=!audible();
  get('vtt').disabled=!scene.tracks.some(t=>!t.mute&&t.caption.trim());
  if(get('send'))get('send').disabled=!audible()||pinning;
  get('welcome').hidden=any||!get('picture').hidden;
  get('solo').disabled=get('mono').disabled=!any;
  get('time').disabled=scene.frames===1;
  get('edit').hidden=!any;get('empty').hidden=any;
  if(get('saved'))get('saved').hidden=pinned?.edit!==scene;
  if(get('for-game'))get('for-game').hidden=pinned?.edit!==scene;
  print.update();
}
function showTrack(){
  const t=active();if(!t)return;
  get('selected').textContent=(selected+1)+' · '+t.kind;
  const {length,truncated}=interval(scene,selected,sources[selected]);
  get('duration').textContent=(length/hz).toFixed(3)+' s used of '+(sources[selected].length/hz).toFixed(3)+' s'+
    (truncated?' · Tail trimmed':'');
  get('mute').checked=t.mute;
  get('caption').value=t.caption;
  get('space').checked=t.spatial;get('move').checked=t.move;
  get('field').hidden=!t.spatial;
  get('points').hidden=!t.move;
  root.querySelector('[data-se-position="to"]').hidden=!t.move;
  for(const key of numbers)get(key).value=String(t[key]);
  for(const k of coordinates){
    get(k+'-x').value=t[k][0];get(k+'-z').value=t[k][1];
    get(k+'-wall').value=t[k==='from'?'wall':'endWall'];
  }
  get('first').setAttribute('aria-pressed',String(side==='from'));
  get('last').setAttribute('aria-pressed',String(side==='to'));
}
function repaint(){
  updateButtons();showTrack();
  get('fps').value=String(scene.fps);
  get('frames').value=String(scene.frames);
  get('frames').max=scene.fps*maxTime;get('at').max=scene.frames-1;
  lanes(scene,sources,selected,select,transport.seek);
  if(audible()){
    const preview=mix();
    mixView(preview);
    const db=preview.peak?20*Math.log10(preview.peak):null;
    const peak=db===null?'Silent mix':'Peak '+db.toFixed(1)+' dBFS at frame '+
      Math.min(scene.frames-1,Math.floor(preview.loudest*scene.fps/hz));
    get('readout').textContent=preview.mixed+' active · '+(scene.frames/scene.fps).toFixed(2)+' s · '+peak+
      (preview.scale<1?' · Global gain reduced '+(-20*Math.log10(preview.scale)).toFixed(1)+' dB to prevent clipping.':' · 48 kHz stereo');
  }else{
    const c=get('meter');c.getContext('2d').clearRect(0,0,c.width,c.height);
    get('readout').textContent=active()?'All tracks muted. Solo a track or unmute the mix.':'Add sound to export a stereo mix.';
  }
  transport.refresh();
}
function select(i){
  if(i===selected)return;
  transport.stop();selected=i;side='from';
  showTrack();
  root.querySelectorAll('.se-lane button').forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
  transport.refresh();
}
function apply(next,files=sources,index=selected,note='Change applied · Save edit to keep the sources.'){
  budget(next,files);
  transport.stop();
  previous=current();scene=next;sources=files;selected=index;cache=null;
  if(!active()?.move||previous.selected!==index)side='from';
  if(previous.selected!==index||files!==previous.sources)get('solo').checked=false;
  repaint();tell(note);
}
function change(update){
  const next=structuredClone(scene);
  try{update(next.tracks[selected],next);apply(next);}
  catch(err){repaint();tell(err.message);}
}
get('undo').onclick=()=>{
  if(!previous)return;
  transport.stop();
  ({scene,sources,selected,side}=previous);previous=null;cache=null;
  get('solo').checked=false;repaint();tell('Undone.');
};
for(const key of fields){
  const input=get(key);
  input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
  input.onchange=()=>{
    const value=input.valueAsNumber;
    if(!input.validity.valid){
      tell('Use '+input.min+' to '+input.max+' for this field.');repaint();return;
    }
    const frame=transport.position();
    if(key==='fps'||key==='frames'){
      const prior=scene.fps;
      try{
        const next=editClock(scene,key,value);
        apply(next);
        transport.seek(Math.round(frame*scene.fps/prior));
      }catch(err){repaint();tell(err.message);}
      return;
    }
    if(key.includes('-')){
      const [k,axis]=key.split('-');
      change(t=>{
        if(axis==='wall')t[k==='from'?'wall':'endWall']=value;
        else t[k][axis==='x'?0:1]=value;
      });return;
    }
    change(t=>t[key]=value);
  };
}
get('mute').onchange=e=>change(t=>t.mute=e.target.checked);
get('move').onchange=e=>change(t=>t.move=e.target.checked);
get('space').onchange=e=>change(t=>t.spatial=e.target.checked);
get('caption').onchange=e=>change(t=>t.caption=e.target.value.trim());
get('caption').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
get('spot').onclick=()=>change(t=>t.at=transport.position());
get('find').onclick=()=>transport.seek(active().at);
get('map').onclick=e=>change(t=>t[side]=point(e));
get('first').onclick=()=>{side='from';showTrack();transport.refresh();};
get('last').onclick=()=>{side='to';showTrack();transport.refresh();};
get('remove').onclick=()=>{
  const rest=arr=>arr.filter((_,i)=>i!==selected);
  apply({...scene,tracks:rest(scene.tracks)},rest(sources),Math.min(selected,sources.length-2),'Track removed. Undo to restore it.');
};
get('duplicate').onclick=()=>{
  if(!active())return;
  try{
    const copy={...structuredClone(active()),at:transport.position()};
    apply({...scene,tracks:scene.tracks.concat(copy)},sources.concat(sources[selected]),sources.length,'Copy placed at playhead.');
  }catch(error){tell(error.message);}
};
get('choice').onchange=updateButtons;
async function load(read,replace=false){
  if(loading)return;
  const before=scene,at=transport.position(),kind=get('kind').value;
  loading=true;updateButtons();transport.stop();
  tell('Reading audio on this device…');
  try{
    const value=await read();
    if(before!==scene)throw new Error('The edit changed while loading. Open the file again.');
    if(replace){
      if(saved!==scene&&!confirm('Replace this unsaved sound edit?'))return;
      apply(value.scene,value.sources,value.sources.length?0:-1,'Edit open. Reattach the muted movie if you need it.');
      saved=scene;previous=null;get('solo').checked=false;
      transport.seek(0);clearMovie();
    }else{
      const row=track(kind,at);
      const next={...scene,tracks:[...scene.tracks,row]};
      if(!scene.tracks.length&&get('picture').hidden)
        next.frames=Math.min(maxTime*scene.fps,Math.max(scene.frames,at+Math.ceil(value.length*scene.fps/hz)));
      apply(next,sources.concat(value),sources.length,'Track added at frame '+at+'. Select a waveform to move the playhead.');
    }
  }catch(err){tell(err.message);}
  finally{loading=false;updateButtons();}
}
get('insert').onclick=()=>void load(()=>loadPin(get('choice').value));
function pick(id,button,replace){
  const input=get(id);
  get(button).onclick=()=>input.click();
  input.onchange=()=>{
    const file=input.files[0];input.value='';
    if(file)void load(()=>replace?unpack(file,(c,n,r)=>new AudioBuffer({numberOfChannels:c,length:n,sampleRate:r})):loadAudio(file),replace);
  };
}
get('first-record').onclick=()=>get('record').click();
get('first-audio').onclick=()=>get('local').click();
booth(transport,()=>{
  const at=transport.position();
  const seconds=Math.min((scene.frames-at)/scene.fps,(maxSession-budget(scene,sources))/(4*hz));
  if(seconds<.1){tell('Leave at least a tenth of a second to record. Move earlier or shorten a source.');return;}
  return {at,kind:get('kind').value,seconds,offset:at/scene.fps};
},({at,kind},buffer)=>{
  apply({...scene,tracks:scene.tracks.concat(track(kind,at))},sources.concat(buffer),sources.length,
    'Take added on this device. Play the contact and adjust Start frame if needed.');
});
pick('file','open',true);pick('audio-file','local',false);
const clearMovie=guide(transport,duration=>{
  if(duration>0&&Number.isFinite(duration)&&!scene.tracks.length&&scene===saved){
    scene={...scene,frames:limit(Math.round(duration*scene.fps),1,scene.fps*maxTime)};saved=scene;
  }
  repaint();
},tell);

function write(filename,blob){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
const wav=options=>new Blob([wave(mix(options))],{type:'audio/wav'});
get('save').onclick=()=>{
  try{
    write('sound-edit.gbsound',pack(scene,sources));
    saved=scene;tell('Edit download requested. Keep the .gbsound file with your project.');
  }catch(error){tell(error.message);}
};
get('bounce').onclick=()=>write('sound-edit.wav',wav());
get('stem').onclick=()=>write('track-'+(selected+1)+'.wav',wav({solo:selected}));
get('vtt').onclick=()=>write('sound-captions.vtt',new Blob([captions(scene,sources)],{type:'text/vtt'}));
get('sheet').onclick=()=>{
  const data={format:'gamebrain.sound-cues.v1',fps:scene.fps,frames:scene.frames,sampleRate:hz,firstFrame:0,
    tracks:scene.tracks.map((row,i)=>{
      const {at,skip,end}=interval(scene,i,sources[i]);
      return {track:i+1,...row,startSample:at,trimSamples:skip,endSampleExclusive:end};
    })};
  write('sound-cues.json',new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
};
if(get('pin'))get('pin').onsubmit=async event=>{
  event.preventDefault();if(pinning||!audible())return;
  const title=get('title').value.trim();
  if(!title){tell('Give the mix a title.');get('title').focus();return;}
  pinning=true;updateButtons();
  const submitted=scene,output=get('saved');output.hidden=true;
  try{
    const form=new FormData();form.append('title',title);form.append('mix',wav(),'mix.wav');
    tell('Saving the stereo mix to this project…');
    const res=await fetch(root.dataset.path+'/pin',{method:'POST',redirect:'error',
      headers:{accept:'application/json'},body:form});
    const file=await res.json().catch(()=>null);
    if(!res.ok||![file?.assetId,file?.versionId].every(v=>typeof v==='string'&&/^[0-9a-f-]{36}$/u.test(v)))
      throw new Error(file?.error||'Could not verify the pin. Check the Library or retry the same mix.');
    pinned={edit:submitted,versionId:file.versionId,title};
    output.href='/studio/library/assets/'+file.assetId+'#version-'+file.versionId;
    const link=()=>{get('to-level').href=get('game').value+'#action-sounds/'+file.versionId;};
    get('game').onchange=link;link();
    tell(pinned.edit===scene?'Stereo WAV pinned. Add it to a cut, or save the editable session separately.':'Earlier mix pinned. Your latest changes are still on this device.');
  }catch(error){tell(error.message);}
  finally{pinning=false;updateButtons();}
};
if(get('run'))get('run').onchange=e=>all('group').forEach((g,i)=>g.hidden=i!==Number(e.target.value));
window.addEventListener('beforeunload',event=>{
  if(saved!==scene||pinning||print.busy()||active()&&get('caption').value!==active().caption){event.preventDefault();event.returnValue=true;}
});
repaint();
