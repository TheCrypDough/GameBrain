import {newRequest} from '../workspace/setting-client.mjs';
import {emptyPractice,inspectChoice,practiceBrief} from './print-practice.mjs';

export function playtest(get,timing,rehearse){
  const base=location.pathname.match(/^\/studio\/projects\/[a-f0-9-]{36}\//u)?.[0]+'workspace/';
  const panel=get('drill'),label=get('rounds'),clear=get('fresh');
  const template=JSON.parse(decodeURIComponent(panel.dataset.plan));
  const status=get('qa-status'),link=get('open-qa'),check=get('replies'),save=get('ask-qa');
  const advice=get('advice'),preview=get('report-text');
  const compare=get('compare');
  let count=emptyPractice(),scene,info,task,request,workflow,prior,windowInfo;

  function changed(){
    task?.abort();
    task=request=workflow=prior=null;
    get('guidance').hidden=get('previous').hidden=get('comparison').hidden=true;
    compare.onclick=null;
    save.textContent='Save QA assignment';
    save.disabled=check.disabled=false;
    link.hidden=check.hidden=true;
    save.hidden=false;
    link.removeAttribute('href');
    advice.replaceChildren();
    status.textContent='';
  }
  function totals(){
    const {ink,button,miss,closed,pass,wait}=count;
    const replies=ink+button;
    const tries=replies+pass+wait;
    clear.hidden=!tries&&!miss&&!closed;
    label.textContent=tries===0?'':tries===1?'1 decision':tries+' decisions';
    if(!panel.open||!scene)return;
    info??=inspectChoice(scene,timing.info());
    save.disabled=!info||!!task;
    get('smallest').disabled=get('practice').disabled=!info;
    if(!info){
      get('reach').textContent='Open Time the choice to include a frame with a target.';
      get('observe').textContent=get('coach').textContent=preview.textContent='';
      return;
    }
    const {count:available,pixels,share,fps,longest,smallest}=info;
    get('reach').textContent=available+' playable frames · '+Number((longest/fps).toFixed(2))+
      ' s without a break. The smallest target covers '+share+' of frame '+(smallest+1)+' ('+pixels+' pixels).';
    get('observe').textContent=clear.hidden?'Rehearse to count decisions on this device. Counts reset when you change the choice or leave the movie.':
      'Ink answers '+ink+' · Button answers '+button+' · Passes '+pass+' · Waited '+wait+
      ' · Missed ink '+miss+' · Taps while inactive '+closed+'.';
    get('coach').textContent=closed?'Some taps came while the action was unavailable. Try starting earlier or keeping the prompt visible longer.':
      miss?'Some taps missed the ink. Check the smallest target. Test the button as a second way to answer.':
      longest<fps?'The longest chance is under a second. Pause and try the action with Tab and Enter.':
      replies&&pass+wait?'You reached both results. Can a new player tell what changed with the sound off?':
      replies?'Let the movie finish without answering. Does the second path make sense?':
      'Try answering with the sound off. Pause and use Tab and Enter to test the button.';
    preview.textContent=practiceBrief(info,count);
    const stale=workflow&&prior!==preview.textContent;
    get('previous').hidden=!stale;
    save.hidden=!!workflow&&!stale;
    save.textContent=stale?'Save updated counts':'Save QA assignment';
  }
  function reset(){
    changed();
    count=emptyPractice();
    totals();
  }
  clear.onclick=reset;
  panel.ontoggle=totals;
  get('smallest').onclick=()=>timing.inspect(info.smallest);
  get('practice').onclick=()=>get('try').click();
  save.onclick=async()=>{
    if(!info||task||workflow&&prior===preview.textContent)return;
    const job=task=new AbortController();
    request??=newRequest();
    save.disabled=check.disabled=true;
    status.textContent='Saving a private assignment…';
    try{
      const input={request,parent:null,plan:{...template,brief:preview.textContent}};
      const res=await fetch(base+'save',{method:'POST',signal:job.signal,redirect:'error',
        headers:{Accept:'application/json'},body:new URLSearchParams({data:JSON.stringify(input)})});
      const {id}=await res.json();
      if(!res.ok||!/^[a-f0-9-]{36}$/u.test(id))throw Error();
      if(job!==task)return;
      workflow=id;
      prior=input.plan.brief;
      get('previous').hidden=get('guidance').hidden=get('comparison').hidden=true;
      compare.onclick=null;
      advice.replaceChildren();
      link.href=base+id;
      link.hidden=check.hidden=false;
      save.hidden=true;
      status.textContent='Open the assignment and prepare a connected handoff. After it runs, check here for advice.';
      if(panel.open&&!get('writing').hidden)link.focus({preventScroll:true});
    }catch{
      if(task===job)status.textContent='Check your Studio connection. Retry to reopen the same request.';
    }finally{
      if(task===job){task=null;save.disabled=check.disabled=false;}
    }
  };
  check.onclick=async()=>{
    if(!workflow||task)return;
    const job=task=new AbortController();
    check.disabled=true;
    status.textContent='Checking the assignment…';
    try{
      const res=await fetch(base+workflow+'?print-playtest=1',{signal:job.signal,redirect:'error',
        headers:{Accept:'application/json'},cache:'no-store'});
      if(!res.ok)throw Error();
      const result=await res.json();
      if(task!==job)return;
      if(!result.ready){
        status.textContent='No complete connected handoff yet. Check the assignment in Workspace.';
        return;
      }
      const cards=result.notes.map(({name,notes})=>{
        const card=document.createElement('details');
        const title=document.createElement('summary');
        title.textContent=name;
        card.append(title);
        for(const [label,words] of notes){
          const line=document.createElement('p'),head=document.createElement('strong');
          head.textContent=label+' ';
          line.append(head,words);
          card.append(line);
        }
        return card;
      });
      const trial=timing.trial(result.timing);
      get('comparison').hidden=false;
      const row=result.notes.find(r=>r.role==='playability-specialist');
      get('timing-plan').textContent=row.notes[2][1]+' · '+(trial?
        info.count+' → '+trial.count+' playable frames. A preview keeps your original and its counts.':'Your playable frames already match this proposal.');
      compare.hidden=!trial;
      compare.onclick=trial?()=>rehearse(trial):null;
      get('guidance').hidden=false;
      advice.replaceChildren(...cards);
      status.textContent='Suggestions from run '+result.mission.slice(0,8)+'. Choose what to try. Your movie is unchanged.';
    }catch{
      if(task===job)status.textContent='Check your Studio connection or review the handoff in Workspace.';
    }finally{
      if(task===job){task=null;check.disabled=false;}
    }
  };
  return {
    start(shot){
      if(shot!==scene||timing.info()!==windowInfo)info=null;
      scene=shot;
      windowInfo=timing.info();
      reset();
    },
    reset(){
      panel.open=false;
      scene=info=windowInfo=null;
      reset();
      preview.textContent=get('observe').textContent=get('coach').textContent=get('reach').textContent='';
    },
    record(kind){
      if(count[kind]>=999)return;
      count[kind]++;
      if(task){
        task.abort();
        task=null;
        save.disabled=check.disabled=false;
        status.textContent='Check Workspace for the last request.';
      }
      request=null;
      totals();
    }
  };
}
