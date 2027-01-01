function projectSearch(catalog,guideTeam,study,makeGoalFinder,positivePitch,toolAvailable,walkProject){
  'use strict';
  const {tools,people,jobs}=catalog;
  const opener=document.querySelector('header.site-header a.gb-jump');
  if(!opener||window.top!==window||!window.HTMLDialogElement?.prototype.showModal)return;
  const base=new URL(opener.href).pathname.slice(0,-'/workspace'.length);
  const findGoal=makeGoalFinder(catalog.starts,positivePitch);
  const byPath=new Map();
  const clean=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const word=value=>' '+clean(value)+' ';
  const types=['All','Tools','Workflows','People'];
  const symbols={'@':'People','>':'Workflows','#':'Tools'};
  const index=[];
  function add(type,name,group,terms,path){
    const entry={type,name,group,title:word(name),search:word(name+' '+terms+' '+group),href:base+path};
    index.push(entry);
    byPath.set(path,entry);
  }
  const {jumpMedia,jumpLibrary,jumpBloodshot,jumpRecord}=opener.dataset;
  for(const [group,links] of Object.entries(tools)){
    for(const [route,title,terms,need] of links){
      if(!toolAvailable(need,jumpMedia,jumpLibrary==='yes',jumpBloodshot==='yes',jumpRecord==='yes'))continue;
      add('Tools',title,group,terms,route&&!route.startsWith('#')?'/'+route:route);
    }
  }
  const byId=new Map();
  for(const [id,name,team,terms] of people){
    byId.set(id,name);
    add('People',name,team,terms,'/team/'+id);
  }
  for(const [key,name,group,terms,ids] of jobs){
    add('Workflows',name,group,terms+' '+ids.map(id=>byId.get(id)).join(' '),'/workspace?job='+key);
  }
  // Only offer links in this project's directory. A plan or a person
  // remains available when the current host cannot run the matching tool.
  function recommend(query){
    const key=findGoal(query);
    if(!key)return;
    const start=catalog.starts[key];
    const plan=start.team?{
      type:'Workflows',name:start.team,group:'Team plan',href:base+'/workspace/lineups?make='+key
    }:byPath.get('/workspace?job='+start.job);
    const tool=byPath.get('/'+start.tool);
    const person=byPath.get('/team/'+start.person);
    const tip=tool?start.ask:'Start with a plan. This project does not offer the matching tool here.';
    return {start,tip,tool,plan,person};
  }
  const walk=walkProject(catalog.walkthroughs,base,byPath,byId,jumpMedia);
  guideTeam(catalog,base,panel=>study(panel,base,opener.dataset.jumpRead==='yes',people),recommend,walk);
  const el=(tag,content,cls)=>{
    const out=document.createElement(tag);
    if(content!=null)out.textContent=content;
    if(cls)out.className=cls;
    return out;
  };
  const dialog=el('dialog',null,'gb-project-finder');
  dialog.id='gb-project-finder';
  dialog.setAttribute('aria-labelledby','gb-project-heading');
  const heading=el('h2','Find in project');heading.id='gb-project-heading';
  const close=el('button','Close');
  close.onclick=()=>dialog.close();
  const row=el('div',null,'gb-find-head');row.append(heading,close);
  const input=el('input');
  input.type='search';input.autocomplete='off';input.spellcheck=false;
  input.placeholder='Try “Make a playable movie”';
  input.maxLength=600;
  input.setAttribute('aria-label','Search project tools, workflows and people');
  const menu=el('div',null,'gb-find-menu');
  const results=el('div',null,'gb-find-results');
  const info=el('p');info.setAttribute('role','status');
  const hint=el('p','Type @ for people, > for workflows or # for tools.','gb-find-hint');
  const label=el('label'),separate=el('input');
  separate.type='checkbox';
  separate.checked=true;
  label.append(separate,'Open in a new tab to keep this page');
  const examples=el('div',null,'gb-find-examples');
  examples.setAttribute('role','group');examples.setAttribute('aria-label','Try a goal');
  for(const text of ['Make a game','Direct a film','Adapt a book','Walk through photos']){
    const pick=el('button',text);
    pick.type='button';
    pick.onclick=()=>{input.value=text;repaint();input.focus();input.select();};
    examples.append(pick);
  }
  dialog.append(row,input,menu,examples,info,results,label,hint);
  document.body.append(dialog);

  let type='All',returnTo;
  function rate(item,query,words){
    if(query==='')return 1;
    if(item.title===' '+query+' ')return 1000;
    let total=item.title.startsWith(' '+query)?80:0;
    for(const w of words){
      const part=' '+w;
      if(item.title.includes(part+' '))total+=30;
      else if(item.title.includes(part))total+=18;
      else if(item.search.includes(part+' '))total+=11;
      else if(item.search.includes(part))total+=4;
      else return 0;
    }
    return total;
  }
  function repaint(){
    const raw=input.value.trim();
    const chosen=symbols[raw[0]]??type;
    const query=clean(raw);
    const words=[...new Set(query.split(' ').filter(Boolean))];
    examples.hidden=!!raw||chosen!=='All';
    const items=[];
    for(const entry of index){
      if(chosen!=='All'&&chosen!==entry.type)continue;
      const score=rate(entry,query,words);
      if(score)items.push({entry,score});
    }
    if(!query&&chosen==='All')items.splice(10);
    items.sort((a,b)=>b.score-a.score);
    const exact=items[0]?.entry.title===' '+query+' ';
    const goal=!symbols[raw[0]]&&!exact&&words.length&&(!items.length||words.length>1)?recommend(raw):null;
    const top=goal?[goal.tool,goal.plan,goal.person].filter(item=>item&&(chosen==='All'||item.type===chosen)):[];
    if(top.length){
      for(const entry of top){
        const i=items.findIndex(v=>v.entry.href===entry.href);
        if(i>=0)items.splice(i,1);
      }
      items.unshift(...top.map(entry=>({entry,suggested:true})));
    }
    for(const b of menu.children)b.setAttribute('aria-pressed',String(b.textContent===chosen));
    info.classList.toggle('gb-find-step',!!top.length);
    info.textContent=top.length?goal.tip:items.length?(!query&&chosen==='All'?'Project shortcuts':
      items.length+' '+(items.length===1?'match':'matches')):'No matches. Try one word or another category.';
    results.replaceChildren(...items.map(({entry,suggested})=>{
      const a=el('a');
      if(suggested)a.className='gb-start-link';
      a.href=entry.href;
      if(separate.checked){a.target='_blank';a.rel='noopener';}
      const actions={Tools:'Open tool',Workflows:entry.group==='Team plan'?'Plan with crew':'Try workflow',People:'Meet specialist'};
      a.append(el('strong',entry.name),el('span',suggested?actions[entry.type]:entry.type+' · '+entry.group));
      a.addEventListener('click',()=>dialog.close());
      return a;
    }));
    results.scrollTop=0;
  }
  for(const kind of types){
    const button=el('button',kind);
    button.onclick=()=>{
      type=kind;input.value=input.value.trimStart().replace(/^[@>#]\s*/u,'');
      repaint();input.focus();
    };
    menu.append(button);
  }
  separate.onchange=()=>{for(const result of results.children){
    if(separate.checked){result.target='_blank';result.rel='noopener';}
    else result.removeAttribute('target');
  }};
  function show(){
    if(document.querySelector('dialog[open]'))return;
    returnTo=document.activeElement;
    type='All';
    input.value='';
    repaint();dialog.showModal();input.focus();
  }
  dialog.onclose=()=>{if(returnTo?.isConnected)returnTo.focus({preventScroll:true});};
  dialog.addEventListener('keydown',event=>{
    if(event.isComposing||event.altKey||event.metaKey||event.ctrlKey)return;
    if(event.key==='Escape'){event.preventDefault();dialog.close();return;}
    if(event.target===input&&event.key==='Enter'){
      event.preventDefault();results.firstElementChild?.click();return;
    }
    if(event.target===input||results.contains(event.target)){
      const first=event.target===input;
      if(event.key==='ArrowDown'){
        event.preventDefault();
        (first?results.firstElementChild:event.target.nextElementSibling??input)?.focus();
      }
      if(event.key==='ArrowUp'){
        event.preventDefault();
        (first?results.lastElementChild:event.target.previousElementSibling??input)?.focus();
      }
    }
  });
  input.oninput=repaint;
  opener.setAttribute('aria-haspopup','dialog');
  opener.setAttribute('aria-controls',dialog.id);
  opener.setAttribute('aria-keyshortcuts','Control+K Meta+K');
  if(/Mac|iPhone|iPad/u.test(navigator.platform))opener.querySelector('kbd').textContent='⌘ K';
  opener.onclick=event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();show();
  };
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.isComposing||event.repeat||event.altKey||event.shiftKey||
      !(event.metaKey||event.ctrlKey)||event.key.toLowerCase()!=='k'||document.querySelector('dialog[open]'))return;
    event.preventDefault();show();
  });
}
