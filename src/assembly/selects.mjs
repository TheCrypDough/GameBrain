import {inspectAssembly} from './plan.mjs';

// Keep the chosen shots on this page. Each addition is an occurrence,
// even for a repeated source. A selected take carries its exact decision.
// Only IDs and millisecond bounds travel to the private draft.
export function selects(root,get,base,files,limits){
  const form=get('choices');
  if(!form)return;
  const order=get('order'),total=get('total'),hint=get('notice');
  const see=get('see');
  see.onclick=()=>{
    total.parentElement.open=true;
    total.focus({preventScroll:true});
    form.scrollIntoView({block:'start'});
  };
  const index=new Map(files.map(f=>[f.id,f])),shots=[];
  let job;
  function working(request){
    job=request;
    for(const b of root.querySelectorAll('[data-fp-add], [data-fp-choices] button'))b.disabled=!!request;
  }
  function draw(){
    form.hidden=see.hidden=!shots.length;
    const info=shots.length?inspectAssembly(shots,index,limits):{total:0};
    total.textContent=shots.length+(shots.length===1?' shot':' shots')+' · '+(info.total/1000).toFixed(2)+' s';
    see.textContent='Show selection · '+shots.length;
    form.elements.shots.value=JSON.stringify(shots);
    order.replaceChildren(...shots.map(([id,start,end,take],i)=>{
      const row=document.createElement('li'),remove=document.createElement('button');
      remove.type='button';
      remove.textContent='Remove';
      remove.setAttribute('aria-label','Remove shot '+(i+1));
      remove.onclick=()=>{
        shots.splice(i,1);
        draw();
        hint.textContent='Removed shot '+(i+1)+'.';
        const next=order.children[Math.min(i,shots.length-1)]?.querySelector('button');
        (next??(root.hasAttribute('data-show')?get('title'):get('search'))).focus();
      };
      const file=index.get(id);
      const source=take&&file.takes.find(t=>t.id===take);
      row.append((source?source.slate+' · ':'')+file.title+' · '+file.label+' · '+start/1000+' – '+end/1000+' s ',remove);
      return row;
    }));
  }
  async function add(file,trim){
    if(job)return;
    const task=new AbortController();
    working(task);
    hint.textContent='Checking '+file.title+'…';
    try{
      if(!trim&&!file.duration){
        const response=await fetch(base+'/assembly?measure',{method:'POST',redirect:'error',signal:task.signal,
          headers:{Accept:'application/json'},body:new URLSearchParams({id:file.id})});
        const data=await response.json();
        task.signal.throwIfAborted();
        if(!response.ok||!Number.isInteger(data.duration))throw Error(data.error||'Check this video on the Studio host.');
        file.duration=data.duration;
      }
      const shot=[file.id,trim?.start??0,trim?.end??file.duration];
      if(trim?.slate)shot.push(trim.id,trim.review??'');
      const plan=inspectAssembly([...shots,shot],index,limits);
      if(plan.error){hint.textContent=plan.error;return}
      shots.push(shot);
      draw();
      hint.textContent='Added '+file.title+' as shot '+shots.length+'.';
    }catch(error){
      if(!task.signal.aborted)hint.textContent=error instanceof TypeError||error instanceof SyntaxError?
        'Check your connection and sign-in. Your selection is still here.':error.message;
    }finally{if(task===job)working(null)}
  }
  function action(file,trim,context){
    const b=document.createElement('button');
    b.type='button';
    b.className='quiet';
    b.dataset.fpAdd='';
    b.textContent=trim?'Add trim':'Add whole clip';
    b.setAttribute('aria-label',b.textContent+' to selection · '+context);
    b.disabled=!!job;
    b.onclick=()=>add(file,trim);
    return b;
  }
  window.addEventListener('pagehide',()=>{
    if(job){
      job.abort();
      working(null);
      hint.textContent='Check the selection before adding the last clip again.';
    }
  });
  return action;
}
