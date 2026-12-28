// Bring an approved reply back to the editor only when the creator asks.
// This tab remembers the current instruction in memory until it is closed.
function studyAtWork(panel,base,inline){
  const url=base+'/workspace?lessons=1';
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
    shelf.append(link('My lessons ↗',url));
    return;
  }
  function button(label,run){
    const b=make('button',label);
    b.type='button';b.onclick=run;
    return b;
  }
  let helper=null,request=null;
  const reveal=button('My lessons',()=>{if(box.hidden)load();else clear();});
  const box=make('div'),status=make('p');
  status.setAttribute('aria-live','polite');
  box.hidden=true;box.id='gb-study-list';
  reveal.setAttribute('aria-controls',box.id);reveal.setAttribute('aria-expanded','false');
  shelf.append(reveal,box);
  function clear(){
    request?.abort();request=null;
    box.replaceChildren();box.hidden=true;
    reveal.textContent='My lessons';reveal.setAttribute('aria-expanded','false');
  }
  panel.addEventListener('close',clear);
  panel.querySelector('[data-hide]').addEventListener('click',()=>helper?.remove());
  window.addEventListener('pagehide',()=>{helper?.remove();clear();});
  function study(item){
    helper?.remove();
    const card=make('aside');
    helper=card;
    card.className='gb-beside';card.setAttribute('aria-label','Specialist lesson');
    const title=make('strong',item.name),now=make('span'),panelText=make('div');
    panelText.setAttribute('aria-live','polite');
    const dock=button('Move down',()=>{
      card.toggleAttribute('data-bottom');
      dock.textContent=card.hasAttribute('data-bottom')?'Move up':'Move down';
    });
    const close=button('Close',()=>{card.remove();document.querySelector('button.gb-coach')?.focus();});
    const head=make('div');head.append(title,dock,close);
    const content=make('p');content.dir='auto';
    const previous=button('Back',()=>show(cursor-1));
    const next=button('Next',()=>show(cursor+1));
    const foot=make('div');
    foot.append(previous,next,link('Assignment ↗',base+'/workspace/'+item.id));
    panelText.append(now,content);card.append(head,panelText,foot);
    let cursor=0;
    function show(index){
      cursor=Math.max(0,Math.min(item.steps.length-1,index));
      const [title,value]=item.steps[cursor];
      now.textContent=(cursor+1)+' / '+item.steps.length+' · '+title;
      content.textContent=value;
      const current=document.activeElement;
      previous.disabled=cursor===0;next.disabled=cursor===item.steps.length-1;
      if(current===next&&next.disabled)previous.focus();
      if(current===previous&&previous.disabled)next.focus();
      card.scrollTop=0;
    }
    document.body.append(card);
    show(0);
    panel.close();
    next.focus({preventScroll:true});
  }
  async function load(before){
    request?.abort();
    const ticket=new AbortController();request=ticket;
    const href=url+(before?'&before='+before:'');
    reveal.textContent='Hide lessons';reveal.setAttribute('aria-expanded','true');
    box.hidden=false;status.textContent='Opening lessons from this project…';box.replaceChildren(status);
    try{
      const result=await fetch(href+'&read=1',{signal:ticket.signal,cache:'no-store',redirect:'error',headers:{accept:'application/json'}});
      if(!result.ok)throw new Error();
      const {items,before:older}=await result.json();
      if(request!==ticket)return;
      status.textContent=items.length?'Save your original first. Try a step while the editor stays active.':'No saved lessons here yet. Ask one specialist and choose Teach me.';
      const list=make('div');list.className='gb-notes';
      for(const item of items){
        const row=make('article'),question=make('p',item.brief);
        question.dir='auto';
        row.append(make('strong',item.name+' · '+item.version),question);
        if(item.steps)row.append(button('Try beside editor',()=>study(item)));
        else row.append(make('small','No lesson reply yet. '));
        row.append(link('Assignment ↗',base+'/workspace/'+item.id));
        list.append(row);
      }
      box.append(list);
      if(older)box.append(button('Earlier lessons',()=>load(older)));
      box.append(button(before?'Most recent':'Refresh',()=>load()));
    }catch{
      if(request!==ticket)return;
      status.textContent='Could not open lessons. Check your sign-in or try again.';
      box.append(link('Open in Workspace ↗',href));
    }
    if(!panel.open||request!==ticket)return;
    if(shelf.contains(document.activeElement)||document.activeElement===document.body){
      reveal.focus({preventScroll:true});
      reveal.scrollIntoView({block:'start'});
    }
  }
}
