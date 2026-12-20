import {initial,blueprint,starters} from './rules.mjs';
import {playGame,display} from './view.mjs';

const root=document.querySelector('[data-harbor]');
const run=JSON.parse(root.dataset.harbor);
if(run)voyage(run);
else settings();

function settings(){
  const stage=display(root),form=root.querySelector('[data-blueprint]'),note=form.querySelector('[data-form-note]');
  let timer;
  function draw(){
    const {title,west,east,light,tide,seed}=Object.fromEntries(new FormData(form));
    try{
      const config=blueprint({title,west,east,light,tide:Number(tide),seed:Number(seed)});
      stage.update(config,initial(config));
      note.textContent='';
      return true;
    }catch(err){note.textContent=err.message;return false}
  }
  for(const button of form.querySelectorAll('[data-preset]'))button.onclick=()=>{
    const {tide,light}=starters[Number(button.dataset.preset)];
    form.elements.tide.value=tide;
    form.elements.light.value=light;
    draw();
  };
  form.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(draw,125)});
  form.addEventListener('submit',e=>{if(!draw())e.preventDefault()});
  draw();
}

function voyage({config,round}){
  const endpoint=location.pathname+'/live';
  let active=false,helm=null,token=null,timer,stopped=false,waiting=false,away=false;
  const ui=playGame({root,config,round,helm,shared:true,
    order:(slot,action,expect)=>call('act',{action,expect,id:crypto.randomUUID()}),
    board:boat=>call('take',{helm:boat}),leave:()=>call('leave')});
  const lease=()=>helm===null?{}:{helm,token};
  function tick(){
    clearTimeout(timer);
    if(!stopped)timer=setTimeout(()=>call(helm===null?'watch':'stay'),document.hidden?5200:1250);
  }
  async function call(op,body={}){
    if(stopped||away)return;
    const manual=op!=='watch'&&op!=='stay';
    if(active){
      if(manual&&!waiting){waiting=true;await active;waiting=false;return call(op,body)}
      return;
    }
    if(manual)ui.busy(true);
    const data=new URLSearchParams({op,...lease(),...body});
    const task=(async()=>{
      const response=await fetch(endpoint,{method:'POST',body:data,signal:AbortSignal.timeout(8000),redirect:'error'});
      if(response.status===401||response.status===403){
        stopped=true;ui.note('Sign in again and reopen this voyage. The host keeps the last confirmed move.');return;
      }
      if(!response.ok&&response.status!==409)throw new Error('No update');
      const next=await response.json();
      if(away)return;
      if(!response.ok){
        if(!next.retained){helm=null;token=null}
        ui.note(next.message);
      }else if(op==='take'){helm=Number(body.helm);token=next.token;ui.note('')}
      else if(op==='leave'){helm=null;token=null;ui.note('Helm free. Your boat stays here.')}
      if(manual)ui.busy(false);
      ui.update(next,helm);
      if(next.state.status!=='sailing')stopped=true;
    })();
    active=task.catch(()=>ui.note('Connection paused. Rechecking the host before the next move.'));
    await active;
    active=false;
    if(manual)ui.busy(false);
    tick();
  }
  addEventListener('pagehide',()=>{
    away=true;
    clearTimeout(timer);
    if(helm!==null)navigator.sendBeacon(endpoint,new URLSearchParams({op:'leave',...lease()}));
  });
  addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!active&&!stopped)call(helm===null?'watch':'stay')});
  if(round.state.status==='sailing')tick();
}
