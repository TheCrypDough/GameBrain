import {requestId} from '../studio-request.mjs';
import {sheets,initial,verify} from './sheets.mjs';
import {paint,spriteStrip,spriteMap} from './draw.mjs';
import {pack} from '../light-table/file.mjs';
import {pose} from '../light-table/sequence.mjs';
import {studyReview} from '../workspace/study-client.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';

function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
const range=row=>row.start+(row.end>row.start+1?'–'+(row.end-1):'');
const count=cell=>cell.end-cell.start;
const png=canvas=>new Promise((resolve,reject)=>{
  canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not make a picture.')),'image/png');
});
function download(blob,name){
  const a=element('a','');
  a.href=URL.createObjectURL(blob);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

function start(root){
  const info=JSON.parse(root.dataset.exposure);
  const {key,saved}=info,study=sheets[key];
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const input=name=>root.querySelector(`[data-xs-field="${name}"]`);
  const frame=get('frame'),play=get('play'),seek=get('seek'),phases=get('phases');
  let trial,position=0,cell,handle=null;
  const keep=get('keep'),takePath=get('open')?.getAttribute('href');
  let lastTake;
  const form=studyReview(root,info,()=>trial,'exposure');
  const snapshot=saved?.settings??initial(key);
  const values=()=>Object.fromEntries(study.fields.map(f=>{
    const node=input(f.name);
    return [f.name,f.min===undefined?node.value:node.valueAsNumber];
  }));
  function pause(){
    if(handle!==null)cancelAnimationFrame(handle);
    play.textContent='Play';
    handle=null;
  }
  function show(at){
    if(!trial)return;
    const {settings:s}=trial;
    position=Math.min(Math.max(at,0),s.total-1);
    const picture=trial.cells.find(item=>position<item.end);
    const part=trial.phases[picture.phase];
    seek.value=position;
    seek.setAttribute('aria-valuetext',part.name+' · Frame '+position+' of '+(s.total-1));
    get('time').value='f'+String(position).padStart(2,'0')+' / '+(s.total-1);
    get('back').disabled=!position;
    get('next').disabled=position===s.total-1;
    if(picture===cell)return;
    cell=picture;
    paint(frame,key,trial,cell,true);
    for(const [i,b] of [...phases.children].entries())b.setAttribute('aria-pressed',i===cell.phase);
    const caption=part.name+' · '+(part.note||'Picture '+(trial.cells.indexOf(cell)+1)+' · '+count(cell)+(count(cell)===1?' frame':' frames'));
    get('caption').textContent=caption;
    frame.setAttribute('aria-label',study.title+' · '+caption);
  }
  function jump(at){pause();show(at);}
  seek.oninput=()=>jump(seek.valueAsNumber);
  get('back').onclick=()=>jump(position-1);
  get('next').onclick=()=>jump(position+1);
  play.onclick=()=>{
    if(handle!==null)return pause();
    if(!trial)return;
    const {fps,total}=trial.settings;
    if(position===total-1)show(0);
    const first=position,from=performance.now();
    play.textContent='Pause';
    function advance(time){
      const n=first+Math.floor(Math.max(0,time-from)*fps/1000);
      if(n>=total)return jump(total-1);
      if(n!==position)show(n);
      handle=requestAnimationFrame(advance);
    }
    handle=requestAnimationFrame(advance);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  function rows(){
    return trial.cells.map((v,i)=>[trial.phases[v.phase].name,range(v),count(v),i+1]);
  }
  function refresh(restore=false){
    pause();
    get('replace').checked=false;
    get('error').textContent='';
    get('progress').textContent='';
    if(keep){get('kept').hidden=true;keep.disabled=true;}
    get('list').replaceChildren();
    phases.replaceChildren();
    cell=null;
    try{trial=verify(key,values());}
    catch(error){
      trial=null;
      get('error').textContent=error.message;
    }
    for(const k of ['play','seek','back','next','take','png','csv','strip','atlas'])if(get(k))get(k).disabled=!trial;
    frame.hidden=!trial;
    get('bad').hidden=!!trial;
    form.review();
    if(!trial){
      get('time').value='—';
      for(const k of ['caption','cue','scale'])get(k).textContent='';
      return;
    }
    if(keep){
      const saved=lastTake?.done&&lastTake.settings===JSON.stringify(trial.settings);
      keep.disabled=!!saved;
      get('kept').hidden=!saved;
      if(saved)get('open').href=takePath+'/'+lastTake.id;
    }
    const {total,fps}=trial.settings;
    seek.max=total-1;
    for(const phase of trial.phases){
      const b=element('button',phase.name);
      b.type='button';
      b.append(element('small','f'+range(phase)));
      b.onclick=()=>jump(phase.start);
      phases.append(b);
    }
    for(const values of rows()){
      const tr=element('tr','');
      tr.append(...values.map(v=>element('td',v)));
      get('list').append(tr);
    }
    get('cue').textContent=trial.cue;
    get('scale').textContent=total+' frames · '+fps+' fps · '+trial.seconds.toFixed(2)+' s · '+trial.cells.length+' exposures';
    show(restore?(key==='titlemove'?trial.settings.first:0):position);
  }
  for(const f of study.fields)input(f.name).oninput=()=>{form.changed();refresh();};
  function reset(){
    for(const field of study.fields)input(field.name).value=snapshot[field.name];
    form.reset();
    refresh(true);
  }
  get('reset').onclick=reset;
  get('csv').onclick=()=>{
    if(!trial)return;
    const records=trial.cells.map((v,i)=>[i+1,trial.phases[v.phase].name,v.start,v.end-1,count(v),trial.settings.fps]);
    const lines=[['Picture','Phase','Start','Last','Hold','FPS'],...records].map(row=>row.join(','));
    download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'exposure-sheet.csv');
  };
  async function keepTake(file){
    const settings=JSON.stringify(trial.settings);
    if(lastTake?.settings!==settings)lastTake={id:requestId(),settings};
    const {id}=lastTake;
    const meta={id,parent:null,name:study.title,workflow:null,mission:null};
    get('progress').textContent='Saving the pictures and timing to this project…';
    const response=await fetch(takePath+'/save',{method:'POST',redirect:'error',headers:{
      accept:'application/json','content-type':'application/octet-stream',
      'x-gamebrain-take':encodeURIComponent(JSON.stringify(meta))
    },body:file,signal:AbortSignal.timeout(60000)});
    const data=await response.json().catch(()=>null);
    if(!response.ok||data?.id!==id)throw new Error(typeof data?.error==='string'?data.error:'Could not confirm the save. Check the project before trying again.');
    lastTake.done=true;
    keep.disabled=true;
    get('open').href=takePath+'/'+id;
    get('kept').hidden=false;
    get('progress').textContent='';
  }
  async function exportPictures(button){
    if(!trial||form.busy()||get('shell').disabled)return;
    pause();
    const progress=get('progress');
    get('shell').disabled=true;
    try{
      const canvas=document.createElement('canvas');
      const {fps,screen}=trial.settings;
      if(button==='strip'||button==='atlas'){
        if(button==='strip'){
          spriteStrip(canvas,trial);
          download(await png(canvas),'courier.png');
        }else download(new Blob([JSON.stringify(spriteMap(trial),null,2)],{type:'application/json'}),'courier.json');
        progress.textContent='Save the matching '+(button==='strip'?'atlas JSON':'sprite PNG')+' with these settings.';
        return;
      }
      if(button==='png'){
        paint(canvas,key,trial,cell);
        download(await png(canvas),'frame-'+position+'.png');
        progress.textContent='Frame '+position+' ready.';
        return;
      }
      const pictures=[],rows=[];
      for(const [i,entry] of trial.cells.entries()){
        progress.textContent='Drawing '+(i+1)+' of '+trial.cells.length+'…';
        paint(canvas,key,trial,entry);
        pictures.push({width:canvas.width,height:canvas.height,png:await png(canvas)});
        rows.push({...pose(i),hold:count(entry)});
      }
      const file=pack({plan:{fps,screen,fit:'contain',rows},pictures});
      if(button==='keep')return await keepTake(file);
      download(file,key+'.gbframes');
      progress.textContent=trial.settings.total+' frames ready for Light Table.';
    }catch(error){
      progress.textContent=error.message;
    }finally{
      get('shell').disabled=false;
      get(button==='keep'&&lastTake?.done?'open':button).focus({preventScroll:true});
    }
  }
  for(const key of ['take','png','keep','strip','atlas'])if(get(key))get(key).onclick=()=>exportPictures(key);
  offerSettings(root,()=>trial?[[study.title,get('scale').textContent],[trial.phases[cell.phase].name,'Frame '+position]]:[]);
  reset();
  get('shell').disabled=false;
}
const root=document.querySelector('[data-exposure]');
if(root)start(root);
