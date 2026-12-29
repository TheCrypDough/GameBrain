import {drawingCounts,drawingHandoff,drawingReport,sourceAt} from './drawing-notes.mjs';
import {artDesk} from './art-desk.mjs';
import {sampleArt} from './art-model.mjs';
import {variationDesk} from '../workspace/study-pair.mjs';
import {sheets,initial,verify} from './sheets.mjs';
import {paint,spriteStrip,spriteMap} from './draw.mjs';
import {pack} from '../light-table/file.mjs';
import {pose} from '../light-table/sequence.mjs';
import {connectFiles} from './settings.mjs';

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

// A held drawing cannot change until the next cell begins. Compare
// unmarked pictures only at those boundaries. Use the same renderer as
// the editor and release temporary backing stores on completion or cancel.
async function firstPictureChange(key,a,b,cancelled,art){
  if(a.settings.screen!==b.settings.screen)return 0;
  const sample=()=>{
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    let held,pixels;
    return {
      read(item,n){
        const cell=item.cells.find(c=>n<c.end);
        if(cell!==held){
          paint(canvas,key,item,cell,false,art);
          pixels=new Uint32Array(ctx.getImageData(0,0,canvas.width,canvas.height).data.buffer);
          held=cell;
        }
        return pixels;
      },
      clear(){pixels=null;canvas.width=canvas.height=1;}
    };
  };
  const left=sample(),right=sample();
  try{
    const end=Math.min(a.settings.total,b.settings.total);
    const indices=new Set([...a.cells,...b.cells].map(c=>c.start).filter(n=>n<end));
    let start=performance.now();
    for(const n of [...indices].sort((x,y)=>x-y)){
      if(cancelled())return;
      const x=left.read(a,n),y=right.read(b,n);
      for(let i=0;i<x.length;i++)if(x[i]!==y[i])return n;
      if(performance.now()-start>15){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        start=performance.now();
      }
    }
    return -1;
  }finally{left.clear();right.clear();}
}

export function editMotion(root,{review,keepTake,guide,projectDrawings,projectShots}){
  const info=JSON.parse(root.dataset.exposure);
  const {key,saved}=info,study=sheets[key];
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const input=name=>root.querySelector(`[data-xs-field="${name}"]`);
  const frame=get('frame'),play=get('play'),seek=get('seek'),phases=get('phases');
  let trial,position=0,cell,handle=null;
  const keep=get('keep');
  const form=review(root,info,()=>trial,'exposure');
  const pictures=artDesk(root,{key,pause,jump,projectDrawings,projectShots,download,written:form.written,read:()=>trial,refresh,
    alternate:()=>versions.alternate(),apply(next,other){
    if(other)versions.restorePair(next,other);
    for(const f of study.fields)input(f.name).value=next[f.name];
    form.changed();
  }});
  const {art}=pictures;
  const identity=()=>[trial.settings,pictures.version()];
  const versions=variationDesk(root,study.fields,()=>trial,values=>{
    for(const f of study.fields)input(f.name).value=values[f.name];
    refresh();
  },form,{
    source:frame.closest('.xs-monitor'),
    check:settings=>verify(key,settings),last:item=>item.settings.total-1,
    label:(item,n)=>'f'+n+' · '+item.settings.fps+' fps',
    paint(target,item,n){
      const still=item.cells.find(row=>n<row.end);
      paint(target,key,item,still,true,art);
      target.setAttribute('aria-label',study.title+' · '+item.phases[still.phase].name);
    },
    find:(a,b,cancelled)=>{pause();return firstPictureChange(key,a,b,cancelled,art);},jump,
    redraw:()=>show(position)
  });
  const snapshot=info.baseline?.settings??saved?.settings??initial(key);
  const values=()=>Object.fromEntries(study.fields.map(f=>{
    const node=input(f.name);
    return [f.name,f.min===undefined?node.value:node.valueAsNumber];
  }));
  function pause(){
    pictures.stopPreview();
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
    versions.paint(position);
    if(picture===cell)return;
    cell=picture;
    paint(frame,key,trial,cell,true,art);
    for(const [i,b] of [...phases.children].entries())b.setAttribute('aria-pressed',i===cell.phase);
    const image=sampleArt(art,trial,cell);
    const description=art.tracks.size?image?(image.track==='shot'?'Whole shot · ':'')+'Picture '+(image.index+1):
      art.tracks.has('background')?'Backdrop only':'Transparent':trial.delivery?'Stand-in':part.note;
    const caption=part.name+' · '+(description||'Picture '+(trial.cells.indexOf(cell)+1)+' · '+count(cell)+(count(cell)===1?' frame':' frames'));
    get('caption').textContent=caption;
    frame.setAttribute('aria-label',study.title+' · '+caption);
  }
  function jump(at){pause();show(at);}
  seek.oninput=()=>jump(seek.valueAsNumber);
  get('back').onclick=()=>jump(position-1);
  get('next').onclick=()=>jump(position+1);
  play.onclick=()=>{
    pictures.stopPreview();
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
    return trial.cells.map((v,i)=>[trial.phases[v.phase].name,range(v),count(v),art.tracks.size?sourceAt(art,trial,v):i+1]);
  }
  const onChange=connectFiles({get,input,download,key,current:()=>trial,pause,apply(next){
    for(const f of study.fields)input(f.name).value=next[f.name];
    form.changed();
    refresh(true);
  }});
  const include=get('include');
  let shownCounts;
  if(include)include.onchange=()=>{form.changed();refresh();};
  function miniatures(phase){
    const cells=trial.cells.filter(c=>c.phase===phase);
    const poses=[...new Set(cells.map(c=>sampleArt(art,trial,c)?.pose).filter(Boolean))];
    const strip=element('span','');
    strip.className='xs-mini';
    strip.setAttribute('aria-hidden','true');
    const count=Math.min(poses.length,3);
    for(let i=0;i<count;i++){
      const {picture}=poses[count===1?0:Math.round((poses.length-1)*i/(count-1))];
      const tile=document.createElement('canvas');
      tile.width=98;tile.height=60;
      const k=Math.min(tile.width/picture.width,tile.height/picture.height);
      const w=picture.width*k,h=picture.height*k;
      tile.getContext('2d').drawImage(picture.canvas,(tile.width-w)/2,(tile.height-h)/2,w,h);
      strip.append(tile);
    }
    return strip;
  }
  function drawingNotes(){
    const live=art.tracks.size>0;
    if(get('linked')&&pictures.version()){
      get('linked').hidden=pictures.source()!==info.baseline.shot;
      get('linked-state').textContent='Private drawings restored · timing from this request';
      get('linked-retry').hidden=true;
    }
    const counts=live?drawingCounts(key,art):info.baseline?.drawn?[]:saved?.layout;
    get('delivery').hidden=!trial||!counts;
    get('roll').hidden=!trial||!live;
    const signature=JSON.stringify([live,counts]);
    if(signature!==shownCounts&&include){
      include.checked=!live&&!!counts?.length;
      shownCounts=signature;
    }
    if(!trial||!counts)return;
    const layout=!include||include.checked?counts:[];
    const {facts,report}=drawingHandoff(key,trial,layout);
    const actual=report??(counts.length?drawingReport(key,trial,counts):null);
    trial.facts=facts;
    trial.delivery={layout,note:actual?.note??'',live,shot:pictures.source(),revision:pictures.version(),
      unused:actual?actual.available-actual.used:0};
    if(include)include.closest('label').hidden=!actual;
    get('report-title').textContent=live?'Timing for your drawings':'Saved timing for private drawings';
    get('local-sources').textContent=live?
      'The acting examples no longer describe this shot. Check the phases against your drawings.':
      'The preview shows stand-ins. Open your .gbshot with Use pictures only to see the drawings. '+
      (actual?'Saved counts applied to this timing · '+actual.summary:'This sheet has timing only.');
    if(!live)return;
    get('coverage').textContent=actual.summary;
    get('jumps').replaceChildren(...actual.rows.map(({label,range,start,slots},i)=>{
      const button=element('button',label+' · '+range);
      button.type='button';
      button.toggleAttribute('data-gap',!slots);
      if(slots)button.append(miniatures(i));
      button.append(element('span',slots?slots+(slots===1?' drawing':' drawings'):
        art.tracks.has('background')?'Backdrop only':'Empty'));
      button.onclick=()=>{jump(start);frame.scrollIntoView({block:'nearest'});};
      return button;
    }));
  }
  function refresh(restore=false){
    pause();
    if(get('replace'))get('replace').checked=false;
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
    onChange();
    root.toggleAttribute('data-xs-pictures',art.tracks.size>0);
    drawingNotes();
    versions.sync();
    pictures.update();
    form.review(art);
    if(!trial){
      get('time').value='—';
      for(const k of ['caption','cue','scale'])get(k).textContent='';
      return;
    }
    if(keep)keepTake.sync(identity());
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
    get('cue').textContent=trial.delivery?(art.tracks.size?'Your drawings follow the timing below.':
      'Preview only. Open the original .gbshot to check the drawings.'):trial.cue;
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
    const labels=['Picture','Phase','Start','Last','Hold','FPS'];
    if(art.tracks.size)labels.push('Source','Backdrop');
    const records=trial.cells.map((v,i)=>{
      const row=[i+1,trial.phases[v.phase].name,v.start,v.end-1,count(v),trial.settings.fps];
      if(art.tracks.size)row.push(sourceAt(art,trial,v),art.tracks.has('background')?'Yes':'No');
      return row;
    });
    const lines=[labels,...records].map(row=>row.join(','));
    download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'exposure-sheet.csv');
  };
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
          spriteStrip(canvas,trial,art);
          download(await png(canvas),art.tracks.size?'sprite.png':'courier.png');
        }else{
          const atlas=spriteMap(trial);
          if(art.tracks.size)atlas.image='sprite.png';
          download(new Blob([JSON.stringify(atlas,null,2)],{type:'application/json'}),art.tracks.size?'sprite.json':'courier.json');
        }
        progress.textContent='Save the matching '+(button==='strip'?'atlas JSON':'sprite PNG')+' with these settings.';
        return;
      }
      if(button==='png'){
        paint(canvas,key,trial,cell,false,art);
        download(await png(canvas),'frame-'+position+'.png');
        progress.textContent='Frame '+position+' ready.';
        return;
      }
      const files=[],rows=[],rendered=new Map();
      for(const [i,entry] of trial.cells.entries()){
        progress.textContent='Drawing '+(i+1)+' of '+trial.cells.length+'…';
        const image=art.tracks.size?sampleArt(art,trial,entry)?.pose:entry;
        if(!rendered.has(image)){
          paint(canvas,key,trial,entry,false,art);
          rendered.set(image,files.length);
          files.push({width:canvas.width,height:canvas.height,png:await png(canvas)});
        }
        rows.push({...pose(rendered.get(image)),hold:count(entry)});
      }
      const file=pack({plan:{fps,screen,fit:'contain',rows},pictures:files});
      if(button==='keep')return await keepTake.save(file,identity(),study.title);
      download(file,key+'.gbframes');
      progress.textContent=trial.settings.total+' frames ready for Light Table.';
    }catch(error){
      progress.textContent=error.message;
    }finally{
      get('shell').disabled=false;
      get(button==='keep'&&!get('kept').hidden?'open':button).focus({preventScroll:true});
    }
  }
  for(const key of ['take','png','keep','strip','atlas'])if(get(key))get(key).onclick=()=>exportPictures(key);
  guide?.(root,()=>trial?[[study.title,get('scale').textContent],[trial.phases[cell.phase].name,'Frame '+position]]:[]);
  reset();
  versions.resume();
  get('shell').disabled=false;
  if(get('linked')){
    const retry=get('linked-retry'),state=get('linked-state');
    const start=JSON.stringify([trial.settings,versions.alternate()]);
    retry.onclick=async()=>{
      if(pictures.version()||get('shell').disabled)return;
      retry.hidden=true;
      state.textContent='Opening the private drawings…';
      const unchanged=start===JSON.stringify([trial?.settings,versions.alternate()]);
      if(await pictures.reopen(info.baseline.shot)){
        if(unchanged)pictures.retained();
      }else if(!pictures.version()){
        state.textContent='Drawings unavailable. You’re seeing stand-ins with the requested timing. Close any open shot preview before retrying.';
        retry.hidden=false;
      }
    };
    retry.onclick();
  }
  return {pause,busy:()=>get('shell').disabled};
}
