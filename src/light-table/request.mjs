import {baseline,movementBrief,motionRead,observation,movementLimit} from './reading.mjs';
import {timeline} from './sequence.mjs';
import {board,draw} from './pictures.mjs';
import {requestId} from '../studio-request.mjs';
import {get} from './view.mjs';

function comparePixels(time,pictures){
  const scale=96/Math.max(time.width,time.height);
  const w=Math.round(time.width*scale),h=Math.round(time.height*scale);
  const canvas=board(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
  return motionRead(time.exposures.length,i=>{
    ctx.clearRect(0,0,w,h);
    draw(ctx,time,time.exposures[i],pictures,w,h);
    return ctx.getImageData(0,0,w,h).data;
  });
}

export function animationReview(root,url,getState,run){
  const form=get('timing-brief');
  if(!form)return ()=>{};
  const request=get('motion-question'),send=get('motion-plan'),include=get('motion-include');
  const purpose=get('motion-purpose');
  const step=get('motion-step'),hold=get('motion-hold');
  // A disabled field reports valid even when its required value is missing.
  // Keep the pending request intact if the creator edits and undoes the take.
  let showPair;
  const invalid=()=>step.value!==''&&(!Number.isInteger(hold.valueAsNumber)||hold.valueAsNumber<1||hold.valueAsNumber>240);
  const output=get('motion-result'),help=get('motion-why'),body=get('motion-packet');
  let state,pending=null,timing='',meter,reading='',busy=false,active=false,dirty=false;
  const code=()=>include.checked?meter.code:'';
  const text=()=>movementBrief(request.value,timing,include.checked?reading:'');
  function update(){
    if(meter){
      const {fps,rows}=state.plan;
      hold.disabled=!active||!step.value;
      get('motion-hold-row').hidden=get('motion-rule').hidden=!step.value;
      const pace=step.value&&!invalid()?{fps,count:rows.length,step:Number(step.value),hold:hold.valueAsNumber}:null;
      timing=baseline(fps,rows.map(r=>r.hold),purpose.value,pace);
    }
    const words=text(),left=movementLimit-words.length;
    body.textContent=words;
    send.disabled=busy||!active||invalid()||!request.value.trim()||left<0;
    get('motion-budget').textContent=invalid()?'Use 1 to 240 frames.':left<0?'Shorten by '+(-left)+' characters':left+' characters left';
    get('motion-budget').classList.toggle('lt-check',invalid()||left<0);
    if(pending?.saved&&pending.text===words){send.disabled=true;output.hidden=false;}
    else output.hidden=true;
  }
  function inspect(){
    if(meter||!active)return;
    const {plan,pictures}=state;
    const time=timeline(plan,pictures.length);
    showPair=index=>{
      for(const [side,i] of [['left',index-1],['right',index]]){
        const canvas=get('motion-'+side),scale=550/Math.max(time.width,time.height);
        canvas.width=Math.round(time.width*scale);canvas.height=Math.round(time.height*scale);
        const row=time.exposures[i];
        draw(canvas.getContext('2d'),time,row,pictures,canvas.width,canvas.height);
        get('motion-'+side+'-label').textContent='Step '+(i+1)+' · '+row.hold+'f';
      }
      [...get('motion-pairs').querySelectorAll('button')].forEach((button,i)=>
        button.setAttribute('aria-pressed',String(index===i+1)));
    };
    meter=comparePixels(time,pictures);
    reading=observation(meter.code,plan.rows.length);
    get('motion-reading').textContent=reading;
    get('motion-pairs').replaceChildren(...meter.values.map((v,i)=>{
      const cell=document.createElement('li');
      const button=document.createElement('button');button.type='button';button.className='quiet';
      button.textContent=(i+1)+' → '+(i+2)+' · '+(v/10)+'%';
      button.onclick=()=>showPair(i+1);cell.append(button);
      return cell;
    }));
    showPair(meter.step-1);
    help.textContent=meter.values.every(v=>v===0)?
      'The drawings are very similar at this size. Watch the outline. Try a wider change if the action feels still.':
      'Watch that transition at normal speed. A sudden change can be the action itself, a camera move or a lighting change.';
    update();
  }
  get('motion-team').ontoggle=()=>{if(get('motion-team').open)inspect();};
  step.onchange=()=>{
    hold.value=step.value?String(state.plan.rows[Number(step.value)-1].hold):'';
    if(showPair)showPair(step.value?Math.max(1,Number(step.value)-1):meter.step-1);
    request.oninput();
  };
  hold.oninput=purpose.onchange=include.onchange=request.oninput=()=>{
    get('motion-error').textContent='';update();
    dirty=!!request.value.trim()&&!(pending?.saved&&pending.text===text());
  };
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!active||busy||!meter||state!==getState()||send.disabled)return;
    busy=true;update();
    const message=text();
    if(pending?.text!==message)pending={id:requestId(),text:message};
    const payload=new URLSearchParams({request:pending.id,question:request.value.trim(),timing,reading:code(),purpose:purpose.value});
    if(step.value){payload.set('step',step.value);payload.set('hold',String(hold.valueAsNumber));}
    await run(async()=>{
      const err=get('motion-error');
      err.textContent='Preparing the workflow…';
      try{
        const res=await fetch(url+'/brief',{method:'POST',redirect:'error',headers:{accept:'application/json'},body:payload});
        const result=await res.json().catch(()=>null);
        if(!res.ok||typeof result?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(result.id))
          throw new Error(result?.error||'Could not verify the workflow. Try preparing it again.');
        pending.saved=result.id;
        output.href=root+'/workspace/'+result.id;
        dirty=!!request.value.trim()&&message!==text();err.textContent='Workflow saved. Review the assignments before sending.';
      }catch(error){err.textContent=error.message;}
    });
    busy=false;update();
    if(!output.hidden)output.focus({preventScroll:true});
  };
  return ready=>{
    active=ready;
    if(ready)state=getState();
    step.disabled=purpose.disabled=request.disabled=include.disabled=!ready;
    get('motion-old').hidden=ready;
    if(ready&&get('motion-team').open)inspect();
    if(meter)update();else send.disabled=true;
  };
}
