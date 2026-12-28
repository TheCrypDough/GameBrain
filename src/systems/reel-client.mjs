import {finishPanel} from './reel-finish.mjs';
import {techniques} from '../look/profiles.mjs';
import {reelPlan,captions,limit} from './reel.mjs';
import {setup} from './reel-frame.mjs';
import {tag,button} from './pieces.mjs';

const root=document.querySelector('[data-reel]');
const $=key=>root.querySelector('[data-rl="'+key+'"]');
const info=JSON.parse(root.dataset.init);
const {requestId,source,settings,history:pages,look}=info;
const library=$('library'),colors=Array.from(root.querySelectorAll('[data-color]'));
const url=root.dataset.reel;
let plan,frame=0,render,playing=0,shot=-1,dirty=false,busy=false,leaving=false;
const fields=['title','ending','first','last','hold','format','mode'];
const values=settings??{title:source.rules.title,ending:'What would you do next?',first:1,last:Math.min(limit,source.steps.length),
  hold:36,format:'landscape',mode:'glass',palette:look??techniques.anime.palette};
function read(){
  return {title:$('title').value,ending:$('ending').value,first:$('first').valueAsNumber,last:$('last').valueAsNumber,
    hold:Number($('hold').value),format:$('format').value,mode:$('mode').value,palette:colors.map(el=>el.value)};
}
function stop(){
  if(playing)cancelAnimationFrame(playing);
  playing=0;$('play').textContent='Play';
}
function seek(value){
  if(!plan)return;
  frame=Math.max(0,Math.min(value,plan.frames-1));render(frame);
  $('time').value=frame;
  $('position').textContent=(frame/plan.fps).toFixed(2)+' s';
  const i=plan.shots.findIndex(s=>frame<s.end);
  if(shot!==i){
    const row=plan.shots[i];
    $('subtitle').textContent=[row.kicker,row.heading,row.detail].join(' · ');
    const board=$('shots');
    for(const [j,item] of Array.from(board.children).entries())item.setAttribute('aria-current',String(j===i));
    const item=board.children[i];
    if(shot!==-1&&item){
      const rect=item.getBoundingClientRect(),area=board.getBoundingClientRect();
      if(rect.right>area.right||rect.left<area.left)board.scrollLeft+=rect.left-area.left;
    }
    shot=i;
  }
}
const finish=finishPanel({$,url,info,request,stop,dirty:()=>dirty});
function draw(){
  stop();
  const data=read();
  dirty=fields.some(k=>data[k]!==values[k])||data.palette.some((c,i)=>c!==values.palette[i]);
  let message='';
  try{
    plan=reelPlan(source,data);render=setup(plan,$('stage'));
    $('time').max=plan.frames-1;
    $('duration').textContent=(plan.frames/plan.fps)+' s · '+plan.frames+' frames · '+plan.fps+' fps';
    $('shots').replaceChildren(...plan.shots.map(row=>{
      const b=button('',()=>{stop();seek(row.start);});
      b.append(tag('small','',row.kicker),tag('span','',row.heading),tag('small','',(row.end-row.start)/plan.fps+' s'));
      return b;
    }));
    shot=-1;seek(frame);
  }catch(error){
    plan=null;message=error.message;render=null;
    $('duration').textContent='';$('shots').replaceChildren();$('subtitle').textContent='Preview paused until the settings are valid.';
  }
  $('issue').textContent=message;
  for(const key of ['save','play','captions','still','time'])$(key).disabled=!plan;
  $('save').disabled=!plan||!!settings&&!dirty;
  finish?.update();
  $('note').textContent=dirty?'Unsaved changes. Save a new film to keep this version.':
    'Each shot shows an action and its main result. Save a film to keep these settings.';
}
function tint(palette){
  colors.forEach((el,i)=>{el.value=palette[i];});
}
for(const key of fields){
  $(key).value=values[key];
  $(key).oninput=()=>{
    if(key==='title')frame=0;
    if(key==='ending')frame=(plan?.frames??1)-1;
    draw();
  };
}
tint(values.palette);
$('swatch').value=settings?'saved':look?'project':'anime';
$('swatch').onchange=event=>{
  const key=event.target.value;
  if(key!=='manual')tint(key==='saved'?settings.palette:key==='project'?look:techniques[key].palette);
  draw();
};
for(const input of colors)input.oninput=()=>{$('swatch').value='manual';draw();};
$('time').oninput=()=>{stop();seek($('time').valueAsNumber);};
$('play').onclick=()=>{
  if(playing){stop();return;}
  const first=frame===plan.frames-1?0:frame;
  const zero=performance.now();
  $('play').textContent='Pause';
  function tick(time){
    const next=first+Math.max(0,Math.floor((time-zero)*plan.fps/1000));
    if(next!==frame)seek(next);
    if(next>=plan.frames-1){stop();return;}
    playing=requestAnimationFrame(tick);
  }
  playing=requestAnimationFrame(tick);
};
function download(blob,name){
  if(!blob){$('issue').textContent='Could not export this file.';return;}
  const a=tag('a');
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
$('still').onclick=()=>{
  stop();
  const name='GameBrain-frame-'+frame+'.png';
  $('stage').toBlob(blob=>download(blob,name));
};
$('captions').onclick=()=>download(new Blob([captions(plan)],{type:'text/plain;charset=utf-8'}),'GameBrain-captions.srt');
async function request(path,options){
  const response=await fetch(path,{redirect:'error',cache:'no-store',headers:{accept:'application/json'},...options});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Reopen Studio and check your session.');
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Check the selected film.');
  return result;
}
$('save').onclick=async()=>{
  if(!plan||busy||finish?.busy())return;
  stop();root.inert=true;busy=true;
  try{
    const data=JSON.stringify({id:requestId,settings:read()});
    const {id}=await request(url,{method:'POST',body:new URLSearchParams({data})});
    leaving=true;location.assign(url+'?film='+id);
  }catch(err){root.inert=false;busy=false;$('issue').textContent=err.message;}
};
function list(data){
  const panel=$('versions-list');
  for(const item of data.rows){
    const row=tag('li'),link=tag('a','','v'+item.version+' · '+item.title+' · '+item.format);
    link.href=url+'?film='+item.id;row.append(link);panel.append(row);
  }
  if(!panel.children.length)panel.append(tag('li','','Saved versions of this film will appear here.'));
  $('more').hidden=!data.before;
  $('more').onclick=async()=>{
    $('more').disabled=true;
    try{list(await request(url+'?before='+data.before));}
    catch(err){library.querySelector('[role=alert]').textContent=err.message;}
    finally{$('more').disabled=false;}
  };
}
$('versions').onclick=()=>{stop();library.showModal();};
$('close').onclick=()=>library.close();
window.addEventListener('beforeunload',event=>{
  if(!leaving&&(dirty||busy||finish?.busy())){event.preventDefault();event.returnValue=true;}
});
window.addEventListener('pageshow',event=>{if(event.persisted&&leaving)location.reload();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
list(pages);draw();
