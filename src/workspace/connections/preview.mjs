// Preview the standard crew before editing a brief. Only "Use workflow"
// enters the existing suggestion flow, which rechecks the actual lineup.
function node(tag,value,cls){
  const el=document.createElement(tag);
  if(value)el.textContent=value;
  if(cls)el.className=cls;
  return el;
}
function button(label,fn,cls){
  const el=node('button',label,cls);
  el.type='button';el.onclick=fn;
  return el;
}

export function crewPreview({picker,person,base,focusPerson,choose,matches}){
  let restore;
  // A second Escape on some browsers can deliver a noncancelable close.
  // Handle the nested view at keydown and also support native back gestures.
  picker.addEventListener('keydown',event=>{
    if(restore&&event.key==='Escape'&&!event.isComposing){
      event.preventDefault();restore(true);
    }
  });
  picker.addEventListener('cancel',event=>{
    if(restore){event.preventDefault();restore(true);}
  });
  picker.addEventListener('close',()=>restore?.(false));
  return (job,member,from)=>{
    const scroll=matches.scrollTop,position=picker.scrollTop;
    const body=node('div',null,'ws-overview');
    const previous=picker.getAttribute('aria-labelledby');
    restore=focus=>{
      restore=null;
      body.remove();picker.removeAttribute('data-preview');
      picker.setAttribute('aria-labelledby',previous);
      if(focus)from.focus({preventScroll:true});
      picker.scrollTop=position;matches.scrollTop=scroll;
    };
    const top=node('div',null,'ws-crew-top');
    const back=button('← Workflows',()=>restore(true));
    const use=button('Use workflow',()=>{
      restore(false);picker.close();void choose(job.key);
    },'ws-main');
    const title=node('h2',job.title);
    title.id='ws-crew-title';
    top.append(back,use);
    const count=job.seats.reduce((n,row)=>n+row.read.length,0);
    const summary=node('p',job.group+'  /  '+job.ids.length+' people  /  '+count+' suggested field'+(count===1?'':'s'),'ws-meta');
    const grid=node('div',null,'ws-crew-grid');
    const tree=node('div',null,'ws-branches'),detail=node('section',null,'ws-who');
    detail.setAttribute('aria-live','polite');
    const label=node('label','Crew member','ws-compact-crew');
    const menu=node('select');
    menu.onchange=()=>select(menu.value);
    label.append(menu);
    const roles=new Map();
    for(const [i,id] of job.ids.entries()){
      const name=person.get(id).name,rank=id===job.lead?'Lead':String(i).padStart(2,'0');
      const pick=button('',()=>select(id));
      pick.dataset.wsSeat=id;
      pick.append(node('small',rank),node('span',name));
      roles.set(id,pick);
      tree.append(pick);
      menu.add(new Option(rank+' · '+name,id));
    }
    const links=(title,items)=>{
      const result=node('div',null,'ws-transfers');
      result.append(node('h4',title));
      const grouped=new Map();
      for(const [id,label] of items){
        if(!grouped.has(id))grouped.set(id,[]);
        grouped.get(id).push(label);
      }
      for(const [id,fields] of grouped){
        const follow=button('',()=>select(id,true));
        follow.dataset.wsFollow=id;
        follow.append(node('span',person.get(id).name+' →'),node('b',fields.join(' · ')));
        result.append(follow);
      }
      return result;
    };
    function select(id,move=false){
      const role=person.get(id);
      const leader=id===job.lead;
      const seat=job.seats.find(row=>row.id===id);
      const inputs=seat?.read??[];
      const outputs=job.seats.flatMap(to=>to.read.filter(([source])=>source===id).map(([,field])=>[to.id,field]));
      for(const [key,el] of roles)el.setAttribute('aria-pressed',String(key===id));
      menu.value=id;
      const heading=node('h3',role.name);
      heading.tabIndex=-1;
      const actions=node('div',null,'ws-crew-links');
      const solo=node('a','Individual assignment ↗');
      solo.href=base+'/workspace?solo='+id;solo.target='_blank';solo.rel='noopener';
      actions.append(solo,button('Other workflows',()=>{restore(false);focusPerson(id);}));
      detail.replaceChildren(node('small',role.team),heading,
        node('p',leader?'Review the brief and each assignment. Give the team direction and flag conflicting choices.':job.tasks[id]));
      if(leader){
        detail.append(node('h4','Team objective'),node('p',job.goal));
      }else{
        if(inputs.length)detail.append(links('Receives from',inputs));
        if(outputs.length)detail.append(links('Passes to',outputs));
        detail.append(node('h4','Delivers'),node('p',seat.results.join(' · '),'ws-gives'));
      }
      detail.append(node('h4','How the team checks the work'),node('p',job.test),actions);
      if(move)heading.focus({preventScroll:true});
      if(move||picker.scrollTop>0){
        // The assignment may be taller than the visible dialog. Align its
        // top below the sticky controls when following a field from below.
        const gap=grid.getBoundingClientRect().top-top.getBoundingClientRect().bottom;
        if(gap<0)picker.scrollTop+=Math.floor(gap);
      }
    }
    grid.append(tree,label,detail);
    const note=node('p','This is the standard crew. Review the assignments and choose which fields to share before sending.','ws-caption');
    body.append(top,summary,title,grid,note);
    picker.setAttribute('data-preview','');
    picker.setAttribute('aria-labelledby',title.id);
    picker.append(body);
    select(roles.has(member)?member:job.seats[0].id);
    picker.scrollTop=0;
    back.focus({preventScroll:true});
  };
}
