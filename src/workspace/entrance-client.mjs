// This function is served with a public catalog and two pure helpers.
// Leave it independent of imported functions, storage and network calls.
export function openDirectory(catalog,rank,positive){
  const pick=id=>document.querySelector('[data-pick-'+id+']');
  const dialog=document.querySelector('dialog[data-pick]');
  if(!dialog?.showModal)return;
  const pitch=document.getElementById('idea-brief');
  const main=pitch.form.querySelector('.action');
  const original=main.textContent;
  const {people,workflows}=catalog;
  const byId=new Map(people.map(p=>[p.id,p]));
  const search=pick('find'),area=pick('area'),list=pick('list');
  const card=pick('card'),detail=pick('detail');
  let selected,solo=false,auto=false,openList=true;
  function el(tag,text,style){
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(style)n.className=style;
    return n;
  }
  function button(title,action,style='quiet'){
    const b=el('button',title,style);
    b.type='button';b.onclick=action;return b;
  }
  const key=item=>item.key??'@'+item.id;
  const title=item=>item.name??item.title;
  function viewList(on){
    openList=on;
    dialog.classList.toggle('pk-viewing',!on);
  }
  function show(item,focus=false){
    selected=item;
    for(const b of list.querySelectorAll('button')){
      const active=b.dataset.key===key(item);
      b.tabIndex=active?0:-1;
      b.setAttribute('aria-pressed',String(active));
    }
    detail.hidden=false;
    const heading=el('h3',title(item));
    heading.tabIndex=-1;
    const back=button('← All results',()=>{
      viewList(true);
      (list.querySelector('[aria-pressed=true]')??search).focus();
    },'quiet pk-back');
    card.replaceChildren(back,
      el('small',solo?item.team+(item.lead?' · Lead':''):item.group+' · '+item.ids.length+' people'),
      heading,el('p',solo?item.purpose:item.goal));
    if(solo){
      card.append(el('h4','What you get'),el('p',item.fields));
    }else{
      const members=el('ol');
      for(const [i,id] of item.ids.entries()){
        const role=byId.get(id);
        const jump=button(role.name,()=>browse(true,'@'+id));
        const row=el('li');
        row.append(jump,el('small',i===0?'Lead':item.tasks[id]));
        members.append(row);
      }
      card.append(el('h4','Team and assignments'),members);
    }
    card.append(el('h4','How to check the work'),el('p',solo?item.check:item.test));
    if(solo){
      const options=workflows.filter(w=>w.ids.includes(item.id));
      const box=el('div',undefined,'pk-more');
      box.append(el('h4','Workflows with '+item.name));
      for(const w of options)box.append(button(w.title,()=>browse(false,w.key)));
      card.append(box);
    }
    card.scrollTop=0;
    if(focus){
      viewList(false);
      heading.focus({preventScroll:true});
    }
  }
  function refresh(prefer){
    const words=auto?pitch.value:search.value;
    let result=rank(catalog,words,solo,area.value,auto,positive);
    const fallback=auto&&!result.length;
    if(fallback)result=rank(catalog,'',solo,area.value,false,positive);
    const status=auto?(fallback?'No pitch match · ':'Using your pitch · '):'';
    pick('count').textContent=status+result.length+(result.length===1?' result':' results');
    pick('pitch').textContent=auto?'Show all':'Use my pitch';
    pick('pitch').hidden=!pitch.value.trim();
    const rows=result.map(item=>{
      const b=button('',()=>show(item,true),'pk-hit');
      b.dataset.key=key(item);
      b.onfocus=()=>{if(selected!==item)show(item);};
      b.append(el('strong',title(item)),el('small',solo?item.team:item.group));
      return b;
    });
    list.replaceChildren(...rows);
    list.scrollTop=0;
    if(!result.length){
      selected=null;
      detail.hidden=true;
      list.append(el('p','Try a single word such as dialogue, voxel, steam or lighting.'));
      viewList(true);return;
    }
    const match=result.find(item=>key(item)===prefer);
    show(match??result[0],!!match);
    if(match)list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  function browse(mode,prefer){
    solo=mode;
    pick('group').setAttribute('aria-pressed',String(!solo));
    pick('solo').setAttribute('aria-pressed',String(solo));
    const groups=new Set((solo?people:workflows).map(r=>r.team??r.group));
    area.replaceChildren(new Option(solo?'All departments':'All disciplines',''),
      ...[...groups].map(group=>new Option(group,group)));
    if(prefer){search.value='';auto=false;}
    viewList(true);refresh(prefer);
  }
  const stored=pick('value'),note=pick('current');
  function choose(item){
    stored.disabled=!item;stored.value=item?key(item):'';
    note.hidden=!item;
    pick('edit').textContent=item?title(item)+' · Change':'';
    main.textContent=item?'Review request →':original;
  }
  function open(){
    const prior=stored.disabled?'':stored.value;
    search.value='';
    auto=!!pitch.value.trim()&&!prior;
    dialog.showModal();
    browse(prior.startsWith('@'),prior);
    if(openList)search.focus();
  }
  pick('add').onclick=()=>{
    if(!selected)return;
    choose(selected);dialog.close();pitch.focus();
  };
  pick('remove').onclick=()=>{choose(null);pitch.focus();};
  pick('launch').onclick=pick('edit').onclick=open;
  pick('close').onclick=()=>dialog.close();
  pick('group').textContent='Workflows · '+workflows.length;
  pick('solo').textContent='People · '+people.length;
  pick('group').onclick=()=>browse(false);
  pick('solo').onclick=()=>browse(true);
  pick('pitch').onclick=()=>{search.value='';auto=!auto;refresh();};
  search.oninput=()=>{auto=false;refresh();};
  search.onkeydown=e=>{if(e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();list.querySelector('button')?.focus();}};
  area.onchange=()=>refresh();
  list.onkeydown=e=>{
    const target=e.target.closest('button');
    if(!target)return;
    const moves={ArrowDown:target.nextElementSibling,ArrowUp:target.previousElementSibling??search,
      Home:list.firstElementChild,End:list.lastElementChild};
    if(!Object.hasOwn(moves,e.key))return;
    e.preventDefault();
    moves[e.key]?.focus();
  };
  pick('launch').hidden=false;
  window.addEventListener('pageshow',()=>{
    choose(!stored.disabled&&[...people,...workflows].find(item=>key(item)===stored.value));
  });
}
