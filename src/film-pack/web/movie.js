const start=document.getElementById('start'),result=document.getElementById('result'),act=document.getElementById('act');
const poster=document.querySelector('main video');
poster.src=window.GameBrainChoice.poster;
document.querySelector('h1').textContent=window.GameBrainChoice.prompt;
let previous;
start.onclick=async()=>{
  if(window.GameBrainChoice.active)return;
  start.disabled=true;
  act.hidden=true;
  result.textContent='';
  previous=await window.GameBrainChoice.play();
  const {choice,reason}=previous;
  start.disabled=false;
  start.textContent='Play again';
  if(!choice||reason==='cancelled'||reason==='error'){
    result.textContent=reason==='error'?'Check the movie files and browser codec support.':'Movie closed.';
    start.focus();
    return;
  }
  result.textContent=(choice==='found'?'Found':'Passed by')+' · '+(reason==='skipped'?'Ending skipped':'Reached the end');
  act.hidden=false;
  act.focus();
};
act.onclick=()=>{
  if(act.hidden)return;
  result.textContent='Back in play · '+previous.event+' · Input received';
  act.hidden=true;
  start.focus();
};
