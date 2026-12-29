import {collaborations,searchOffers} from './crew-choices.mjs';

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
export async function connectDesk({panel,path,key,getCatalog,request,button,element,issue}){
  const get=k=>panel.querySelector('[data-cw-'+k+']');
  const crew=JSON.parse(panel.dataset.cw),url=path+'/lineups';
  const query=get('query'),who=get('who'),only=get('only'),list=get('results');
  const save=get('save'),add=get('add'),lead=get('lead'),offer=get('offer');
  const error=get('error'),count=get('count'),progress=get('progress');
  let catalog;
  try{catalog=await getCatalog();}
  catch(e){count.textContent='Could not load the roster.';issue(error,e);return;}
  const people=new Map(catalog.people.map(p=>[p.id,p]));
  const names=id=>people.get(id).name;
  const offers=collaborations(crew,catalog);
  for(const id of crew.people)who.add(new Option(names(id),id));

  let active,preview,counter=0,busy=false;
  const entry=data=>({crew:crew.id,key:data.work.key,lead:lead.value});
  const confirm=()=>{save.disabled=busy||!preview||preview.guests.length>0&&!add.checked;};
  add.onchange=confirm;
  function display(view){
    const {goal,test,title,steps,guests}=view;
    get('title').textContent=title;
    get('goal').textContent=goal;
    get('test').textContent=test;
    get('duty').textContent=names(view.lead)+' opens the discussion and gives direction. '+people.get(view.lead).purpose;
    const order=get('steps');
    order.replaceChildren();
    for(const [index,{id,name,job,read,results,why}] of steps.entries()){
      const row=element('div',undefined,'cw-step'),heading=element('h3',name);
      if(guests.includes(id))heading.append(element('small','Guest'));
      row.append(element('span',String(index+1).padStart(2,'0'),'cw-n'),heading,element('p',job));
      if(read.length){
        const inputs=element('ul');
        for(const [person,label] of read)inputs.append(element('li',person+' → '+label));
        row.append(inputs,element('small',why));
      }
      const fields=element('details');
      fields.append(element('summary','What comes back'),element('p',results.join(' · ')));
      row.append(fields);
      order.append(row);
    }
    get('guests').textContent=guests.length?'Outside your crew · '+guests.map(names).join(', '):
      'Every role is covered by your crew.';
    add.checked=false;
    add.closest('label').hidden=!guests.length;
    preview={...entry(active),stamp:view.stamp,guests};
    confirm();
  }

  async function previewChoice(move,keepLead=false){
    const turn=++counter;
    preview=null;
    if(!keepLead)offer.hidden=true;
    get('route').hidden=true;
    add.checked=false;
    save.disabled=true;
    error.textContent='';
    progress.textContent=active?'Checking jobs and handoffs…':'Try a different search or choose another person.';
    if(!active)return;
    try{
      const view=await request(url,{kind:'crew-preview',...entry(active)});
      if(turn!==counter)return;
      if(view?.lead!==lead.value||!view.stamp||!view.steps?.length||!Array.isArray(view.guests))
        throw Error('The preview is incomplete. Choose this workflow again.');
      display(view);
      offer.hidden=false;
      get('route').hidden=false;
      if(move){
        get('title').focus({preventScroll:true});
        get('detail').scrollIntoView({block:'start'});
      }
    }catch(e){
      if(turn===counter)issue(error,e);
    }finally{if(turn===counter)progress.textContent='';}
  }
  function choose(item,move=false){
    active=item;
    for(const node of list.children)node.setAttribute('aria-pressed',String(node.dataset.key===item?.work.key));
    if(item){
      const {work,allowed}=item;
      get('group').textContent=work.group;
      lead.replaceChildren();
      for(const id of allowed){
        if(who.value===work.lead&&id!==work.lead)continue;
        const label=crew.people.includes(id)?'crew':'guest';
        lead.add(new Option(names(id)+' · '+label+(id===work.lead?' · default':''),id));
      }
    }
    void previewChoice(move);
  }
  function draw(){
    const visible=searchOffers(offers,query.value,who.value,only.checked);
    count.textContent=visible.length+' '+(visible.length===1?'match':'matches')+' · Fewest guests first';
    list.replaceChildren();
    for(const item of visible){
      const {work,guests}=item;
      const node=button('',()=>choose(item,true));
      node.dataset.key=work.key;
      node.append(element('strong',work.title),element('small',work.group+' · '+
        (guests?guests+' '+(guests===1?'guest':'guests'):'Covered by your crew')));
      list.append(node);
    }
    list.scrollTop=0;
    choose(visible[0]);
  }
  get('back').onclick=()=>{
    const first=list.querySelector('[aria-pressed="true"]')??query;
    first.focus();
    first.scrollIntoView({block:'center'});
  };
  lead.onchange=()=>void previewChoice(false,true);
  query.oninput=draw;
  who.onchange=only.onchange=draw;
  save.onclick=async()=>{
    if(!preview||save.disabled||busy||preview.lead!==lead.value||preview.guests.length&&!add.checked)return;
    busy=true;
    panel.inert=true;
    error.textContent='';
    try{
      const result=await request(url,{kind:'crew-work',request:key,...preview});
      if(!uuid(result?.id))throw Error('Incomplete save receipt. Retry the same workflow to recover it.');
      location.assign(path+'/'+result.id);
    }catch(e){
      busy=false;
      panel.inert=false;
      issue(error,e);
      error.scrollIntoView({block:'nearest'});
    }
  };
  draw();
}
