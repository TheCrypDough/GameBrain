import { world } from './world.mjs';
import { viewer } from './renderer.mjs';
import { filmPreview } from './visit-preview.mjs';
import { planView } from './visit-plan.mjs';
import { unpack } from './portable-data.mjs';

function floats(name){
  const blob=unpack(name),values=new Float32Array(blob.buffer,blob.byteOffset,blob.byteLength/4);
  if(new Uint8Array(new Uint32Array([1]).buffer)[0]!==1){
    const raw=new DataView(blob.buffer,blob.byteOffset,blob.byteLength);
    for(let i=0;i<values.length;i++)values[i]=raw.getFloat32(i*4,true);
  }
  return values;
}
const size=v=>(v/1048576).toFixed(1)+' MiB';
const ms=v=>Math.round(v)+' ms';

export function layers($,config,frames,refresh,notice,hold){
  const {plan,scan,time,quality,coast}=config;
  const layer=$('layer'),stage=$('stage'),map=$('map'),plate=$('photo'),set=$('set');
  const reference=$('reference'),divider=$('divider');
  const top=planView(map,plan),stats=new Map();
  const phone=()=>matchMedia('(max-width: 680px), (max-height: 460px)').matches;
  const lite=quality==='full'?'fast':'blockout';
  const label=q=>({full:'Furnished',fast:'Lightweight',blockout:'Blockout'})[q];
  const option=k=>layer.querySelector('[value="'+k+'"]');
  option('room').textContent=label(quality);
  option('lite').textContent=label(lite);
  if(lite===quality)option('lite').remove();
  if(!scan)option('photo').remove();
  layer.value=scan?'photo':quality==='full'&&phone()?'lite':'room';
  let active,engine,level,photo,pointBytes=0,started=0,last,stamp,held=false,first=0;
  let width=0,height=0;
  const light=$('sky'),preset=time==='measured'?'afternoon':time;
  const lightName={afternoon:'Afternoon',blue:'Blue hour',sunset:'Sunset',measured:'Measured sky'};
  let source=time,heldSky;
  function sideNames(){
    const pair=heldSky&&!light.hidden&&heldSky!==source;
    const name=id=>id==='measured'?'Measured':lightName[id];
    const left=pair?name(heldSky):'Still',right=pair?name(source):'Live';
    $('split').querySelector('label').textContent=left;
    $('split').querySelector('span').textContent=right;
    divider.setAttribute('aria-label',pair?'Compare '+left+' on the left with '+right+' on the right':'Compare the held still with the live view');
  }
  $('compare-light').hidden=!plan.daylight;
  function lightState(id){
    light.hidden=!plan.daylight||!['room','lite'].includes(id);
    if(held)sideNames();
    if(light.hidden)return;
    light.setAttribute('aria-pressed',String(source==='measured'));
    light.title='Switch to '+lightName[source==='measured'?preset:'measured'];
  }
  light.onclick=()=>{
    if(light.hidden)return;
    hold();
    source=source==='measured'?preset:'measured';
    level=null;
    lightState(layer.value);
    notice(lightName[source]+(held?' on the right. Drag the divider to compare.':'. Hold still before switching to compare both.'));
    refresh();
  };
  function clear(){
    held=false;
    reference.hidden=$('split').hidden=$('mark').hidden=true;
    reference.width=reference.height=1;
    $('still').textContent='Hold still';
    $('still').setAttribute('aria-pressed','false');
  }
  function split(){
    reference.style.clipPath='inset(0 '+(100-divider.valueAsNumber)+'% 0 0)';
    $('mark').style.left=divider.value+'%';
  }
  $('still').onclick=()=>{
    if(held){clear();refresh();return;}
    if(!active)return;
    hold();
    reference.width=active.width;reference.height=active.height;
    reference.getContext('2d').drawImage(active,0,0);
    divider.value=50;
    held=true;
    heldSky=light.hidden?null:source;
    sideNames();
    reference.hidden=$('split').hidden=$('mark').hidden=false;
    $('still').setAttribute('aria-pressed','true');
    $('still').textContent='Release';
    split();
  };
  divider.oninput=split;
  function load(){
    const points=floats('points.bin');
    const color=scan.degree?floats('color.bin'):null;
    const view=viewer(plate,scan.degree?3:2);
    try{
      view.use(points,color?{degree:scan.degree,axes:scan.axes,values:color}:null);
      pointBytes=view.payloadBytes();
      photo=view;
    }catch(error){view.dispose();throw error;}
  }
  let blank=false;
  function paint(pose,x,y){
    if(!photo)load();
    if(plate.width!==x||plate.height!==y){plate.width=x;plate.height=y;}
    blank=!photo.draw({...pose,up:pose.height});
    return plate;
  }
  function dimensions(small=phone()){
    const w=stage.clientWidth,h=stage.clientHeight;
    const ratio=Math.min(devicePixelRatio||1,small?1.5:1.75,(small?960:1800)/Math.max(w,h));
    return {x:Math.max(1,Math.round(w*ratio)),y:Math.max(1,Math.round(h*ratio)),small};
  }
  const preview=filmPreview($,frames,paint,refresh,dimensions);
  function fallback(id){
    for(const target of id==='photo'?['photo']:['room','lite']){
      const item=option(target);
      if(item)item.disabled=true;
    }
    if(layer.value===id||layer.selectedOptions[0]?.disabled){
      layer.value='plan';
      notice('3D view unavailable. Walk on the plan or try a different view.');
      refresh();
    }
    if(id==='photo')preview.clear();
  }
  for(const [board,id] of [[set,'room'],[plate,'photo']])
    board.addEventListener('webglcontextlost',()=>fallback(id));
  layer.onchange=()=>{notice('');refresh();};
  function draw(pose,running,filmIndex){
    preview.check();
    if(preview.preparing)return;
    const w=stage.clientWidth,h=stage.clientHeight;
    const resized=width!==w||height!==h;
    if(!w||!h)return;
    if(resized){
      if(held)clear();
      width=w;height=h;
    }
    let id=layer.value;
    let {x,y}=dimensions(phone()||id==='lite');
    let next,prepared;
    const before=performance.now();
    try{
      if(id==='photo'){
        prepared=preview.show(filmIndex);
        if(prepared){
          next=prepared.canvas;
          x=next.width;y=next.height;id='preview';
        }else next=paint(pose,x,y);
      }else if(id!=='plan'){
        const detail=id==='lite'?lite:quality;
        if(!engine||level!==detail){
          engine?.dispose();engine=null;
          engine=world(set,plan,{quality:detail,time:source,coast});
          level=detail;
        }
        engine.draw(pose,x,y);next=set;
      }
    }catch{
      fallback(id);id='plan';
    }
    if(id==='plan'){top(pose,x,y);next=map;}

    if(next!==active){
      lightState(id);
      if(active)active.hidden=true;
      active=next;active.hidden=false;
    }
    $('gap').hidden=id!=='photo'||!blank||held||document.body.dataset.mode!=='walk';
    const now=performance.now();
    if(!first)first=now;
    if(!stats.has(id))stats.set(id,{setup:now-before,samples:[],draws:0,label:prepared?'Prepared film':option(id).textContent});
    const record=stats.get(id);
    record.w=x;record.h=y;record.draws++;
    if(last!==id||resized||!record.count){
      record.bytes=prepared?prepared.bytes:id==='photo'?pointBytes:id==='plan'?x*y*4:engine.payloadBytes();
      record.count=prepared?frames.length+' frames':id==='photo'?scan.count.toLocaleString()+' Gaussians':
        id==='plan'?'Overhead':engine.triangles().toLocaleString()+' triangles';
    }
    if(last===id&&started&&running&&stamp){
      record.samples.push(now-stamp);
      if(record.samples.length>240)record.samples.shift();
    }
    last=id;stamp=now;started=running;
  }
  function report(){
    const lines=['First draw at '+ms(first)+' after opening.'];
    for(const row of stats.values()){
      const times=row.samples.toSorted((a,b)=>a-b);
      const rate=times.length>=3?' · median '+ms(times[Math.floor(times.length/2)])+
        ' · 95th percentile '+ms(times[Math.ceil(times.length*.95)-1]):' · move to sample';
      lines.push(row.label+' · '+row.count+' · '+row.w+' × '+row.h+'\n'+size(row.bytes)+' · '+row.draws+' draws · setup '+ms(row.setup)+rate);
    }
    return lines.join('\n\n');
  }
  function save(){
    const file={version:1,firstDrawMs:first,layers:[...stats.values()].map(r=>({
      layer:r.label,width:r.w,height:r.h,draws:r.draws,baseBytes:r.bytes,setupMs:r.setup,intervalsMs:r.samples
    }))};
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
    a.href=url;a.download='walkthrough-measurements.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const face=pose=>photo?.face({...pose,up:pose.height});
  return {draw,face,report,save,preview,sky:()=>light.hidden?'':' · '+lightName[source],dispose(){engine?.dispose();photo?.dispose();clear();}};
}
