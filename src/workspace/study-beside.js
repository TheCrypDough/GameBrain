// Bring an specialist reply back to the editor only when the creator asks.
// This tab remembers the current instruction in memory until it is closed.
function studyAtWork(panel,base,inline,people){
  const url=base+'/workspace?lessons=1',proposals=base+'/workspace?proposals=1';
  const make=(tag,text)=>{
    const el=document.createElement(tag);if(text)el.textContent=text;return el;
  };
  function link(label,href){
    const el=make('a',label);el.href=href;el.target='_blank';el.rel='noopener';
    return el;
  }
  const shelf=make('section');
  shelf.className='gb-study';
  panel.querySelector('.gb-page').before(shelf);
  if(!inline){
    shelf.append(link('My lessons ↗',url),link('Team replies ↗',proposals));
    return;
  }
  function button(label,run){
    const b=make('button',label);
    b.type='button';b.onclick=run;
    return b;
  }
  let helper=null,request=null;
  const reveal=button('My lessons',()=>toggle(false)),team=button('Team replies',()=>toggle(true));
  function toggle(crew){
    if((crew?team:reveal).getAttribute('aria-expanded')==='true')clear();
    else load(crew);
  }
  function active(mode){
    reveal.textContent=mode===false?'Hide lessons':'My lessons';
    team.textContent=mode===true?'Hide replies':'Team replies';
    reveal.setAttribute('aria-expanded',String(mode===false));
    team.setAttribute('aria-expanded',String(mode===true));
  }
  const box=make('div'),status=make('p');
  status.setAttribute('aria-live','polite');
  box.hidden=true;box.id='gb-study-list';
  for(const b of [reveal,team])b.setAttribute('aria-controls',box.id);
  active(null);
  shelf.append(reveal,team,box);
  function clear(){
    request?.abort();request=null;
    box.replaceChildren();box.hidden=true;
    active(null);
  }
  panel.addEventListener('close',clear);
  panel.querySelector('[data-hide]').addEventListener('click',()=>helper?.remove());
  window.addEventListener('pagehide',()=>{helper?.remove();clear();});
  function handoff(item,reply){
    const section=make('details');
    section.append(make('summary','Hand off this reply'));
    const form=make('form');
    form.action=base+'/workspace';form.target='_blank';form.rel='noopener';
    for(const [name,value] of [['from',item.id],['reply',[item.mission,reply.task,reply.stamp].join('.')]]){
      const field=make('input');
      field.name=name;field.type='hidden';field.value=value;form.append(field);
    }
    const label=make('label','Next specialist'),pick=make('select');
    pick.name='solo';pick.required=true;
    pick.add(new Option('Choose a specialist',''));
    const teams=new Map();
    for(const [id,name,department] of people){
      if(!teams.has(department)){
        const group=make('optgroup');group.label=department;
        teams.set(department,group);pick.append(group);
      }
      teams.get(department).append(new Option(name,id));
    }
    label.append(pick);
    form.append(label,make('small','Choose which fields to share in Workspace.'),make('button','Review handoff ↗'));
    section.append(form);
    return section;
  }
  function study(item){
    helper?.remove();
    const card=make('aside');
    helper=card;
    const crew=item.proposals;
    card.className='gb-beside';card.setAttribute('aria-label',crew?'Team proposal':'Specialist lesson');
    const title=make('strong',crew?'Proposal · v'+item.version:item.name),now=make('span'),panelText=make('div');
    panelText.setAttribute('aria-live','polite');
    const dock=button('Move down',()=>{
      card.toggleAttribute('data-bottom');
      dock.textContent=card.hasAttribute('data-bottom')?'Move up':'Move down';
    });
    const close=button('Close',()=>{card.remove();document.querySelector('button.gb-coach')?.focus();});
    const fold=button('Fold',()=>{
      const folded=card.toggleAttribute('data-folded');
      fold.textContent=folded?'Expand':'Fold';
      fold.setAttribute('aria-expanded',String(!folded));
    });
    fold.setAttribute('aria-expanded','true');
    const head=make('div');head.append(title,fold,dock,close);
    const content=make('p');content.dir='auto';
    const previous=button('Back',()=>show(cursor-1));
    const next=button('Next',()=>show(cursor+1));
    const foot=make('div');
    const source=link('Assignment ↗',base+'/workspace/'+item.id);
    foot.append(previous,next,source);
    panelText.append(now,content);card.append(head);
    let cursor=0,steps=item.steps,relay;
    if(crew){
      const person=make('select');
      person.setAttribute('aria-label','Specialist reply');
      for(const [i,reply] of crew.entries())person.add(new Option(reply.name,String(i)));
      if(crew.length>1)card.append(person);
      else card.append(make('strong',crew[0].name));
      person.onchange=()=>select(crew[person.selectedIndex]);
    }
    card.append(panelText,foot);
    function select(reply){
      steps=reply.steps;
      source.href=base+'/missions/'+item.mission+'#task-'+reply.task;
      source.textContent='Original ↗';
      relay?.remove();
      relay=handoff(item,reply);
      card.append(relay);
      show(0);
    }
    function show(index){
      cursor=Math.max(0,Math.min(steps.length-1,index));
      const [title,value]=steps[cursor];
      now.textContent=(cursor+1)+' / '+steps.length+' · '+title;
      content.textContent=value;
      const current=document.activeElement;
      previous.disabled=cursor===0;next.disabled=cursor===steps.length-1;
      if(current===next&&next.disabled)previous.focus();
      if(current===previous&&previous.disabled)next.focus();
      card.scrollTop=0;
    }
    document.body.append(card);
    if(crew)select(crew[0]);else show(0);
    panel.close();
    (card.querySelector('[aria-label="Specialist reply"]')??(next.disabled?close:next)).focus({preventScroll:true});
  }
  function proposal(item){
    const row=make('article');
    row.append(make('strong',item.name+' · v'+item.version+(item.revision?' · Revision':'')));
    row.append(make('small',new Date(item.created).toLocaleString()));
    const names=item.proposals.map(reply=>reply.name);
    if(names.length){
      row.append(make('p',names.slice(0,3).join(', ')+(names.length>3?' and '+(names.length-3)+' more':'')));
      row.append(button('Open beside editor',()=>study(item)));
    }else row.append(make('p','No structured proposal here. Check the assignment.'));
    row.append(link('Assignment ↗',base+'/workspace/'+item.id));
    return row;
  }
  async function load(crew,before){
    request?.abort();
    const ticket=new AbortController();request=ticket;
    const href=(crew?proposals:url)+(before?'&before='+before:'');
    active(crew);
    const kind=crew?'replies':'lessons';
    box.hidden=false;status.textContent='Opening '+kind+' from this project…';box.replaceChildren(status);
    try{
      const result=await fetch(href+'&read=1',{signal:ticket.signal,cache:'no-store',redirect:'error',headers:{accept:'application/json'}});
      if(!result.ok)throw new Error();
      const {items,before:older}=await result.json();
      if(request!==ticket)return;
      if(crew)status.textContent=items.length?
        'These proposals can refer to an earlier version. Check them against your work.':
        'Send an assignment to a specialist or crew to see their proposals here.';
      else status.textContent=items.length?'Save your original first. Try a step while the editor stays active.':'No saved lessons here yet. Ask one specialist and choose Teach me.';
      const list=make('div');list.className='gb-notes';
      for(const item of items){
        if(crew){list.append(proposal(item));continue;}
        const row=make('article'),question=make('p',item.brief);
        question.dir='auto';
        row.append(make('strong',item.name+' · '+item.version),question);
        if(item.steps)row.append(button('Try beside editor',()=>study(item)));
        else row.append(make('small','No lesson reply yet. '));
        row.append(link('Assignment ↗',base+'/workspace/'+item.id));
        list.append(row);
      }
      box.append(list);
      if(older)box.append(button('Earlier '+kind,()=>load(crew,older)));
      box.append(button(before?'Most recent':'Refresh',()=>load(crew)));
    }catch{
      if(request!==ticket)return;
      status.textContent='Could not open '+kind+'. Check your sign-in or try again.';
      box.append(link('Open in Workspace ↗',href));
    }
    if(!panel.open||request!==ticket)return;
    if(shelf.contains(document.activeElement)||document.activeElement===document.body){
      (crew?team:reveal).focus({preventScroll:true});
      reveal.scrollIntoView({block:'start'});
    }
  }
}
