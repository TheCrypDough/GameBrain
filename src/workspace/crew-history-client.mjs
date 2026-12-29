export function savedCrews(root,path,request){
  const board=root.querySelector('[data-ch]');
  if(board||root.querySelector('[data-ch-progress]')){
    const header=root.querySelector('.ws-header'),nav=header.querySelector('nav');
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='ch-tools';
    toggle.textContent='Workspace links';
    toggle.setAttribute('aria-expanded','false');
    nav.id='ch-links';
    toggle.setAttribute('aria-controls',nav.id);
    toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
    header.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'&&toggle.getClientRects().length){
        toggle.setAttribute('aria-expanded','false');
        toggle.focus();
      }
    });
    nav.before(toggle);
  }
  if(!board)return;
  const el=key=>board.querySelector('[data-ch-'+key+']');
  const list=el('results'),more=el('more'),field=el('input'),clear=el('clear'),note=el('state');
  const initial=JSON.parse(list.dataset.first);
  const node=(tag,value)=>{
    const item=document.createElement(tag);
    if(value)item.textContent=value;
    return item;
  };
  let version=0,cursor,delay;
  function show(page,append=false){
    if(!append)list.replaceChildren();
    const first=list.children.length;
    for(const crew of page.items){
      const item=node('li'),link=node('a'),text=node('span');
      link.href='?crew='+crew.id;
      text.append(node('strong',crew.title),node('small',crew.teams.join(' · ')));
      text.dir='auto';
      link.append(text,node('b',crew.size+(crew.size===1?' person':' people')),node('time',crew.date),node('i','→'));
      item.append(link);
      list.append(item);
    }
    cursor=page.before;
    more.hidden=!cursor;
    note.textContent=list.children.length?'Showing '+list.children.length+(cursor?' · More available':''):
      field.value.trim()?'No crew matches this search. Try a different name or specialty.':'Your saved crews will appear here.';
    if(append&&list.children[first])list.children[first].firstElementChild.focus();
  }
  async function search(append=false){
    clearTimeout(delay);
    const id=++version;
    const query=field.value.trim();
    const before=append?cursor:null;
    clear.hidden=!field.value;
    more.disabled=true;
    note.textContent='Searching this project…';
    try{
      const result=!query&&!before?initial:await request(path+'/lineups',{kind:'crew-history',query,before});
      if(id===version)show(result,append);
    }catch(error){
      if(id!==version)return;
      if(!append){list.replaceChildren();more.hidden=true;}
      note.textContent=error.message||'Search again.';
    }finally{
      if(id===version)more.disabled=false;
    }
  }
  el('find').onsubmit=event=>{event.preventDefault();search();};
  field.oninput=()=>{
    ++version;
    clear.hidden=!field.value;
    more.hidden=true;
    clearTimeout(delay);
    delay=setTimeout(()=>search(),210);
  };
  clear.onclick=()=>{field.value='';field.focus();search();};
  more.onclick=()=>search(true);
  show(initial);
  if(field.value)search();
}
