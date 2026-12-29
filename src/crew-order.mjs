import {portableOrder,responseMenu,responseList,responseData} from './workspace/order-file.mjs';
import {roleSearch} from './crew-search.mjs';

export async function planOrders(jobs,members,name){
  const box=document.getElementById('team-production');
  const bytes=Uint8Array.from(atob(box.dataset.orders),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const [plans,labels,limit,peers]=await new Response(stream).json();
  const get=key=>box.querySelector('[data-po-'+key+']');
  const team=get('team'),kind=get('kind'),find=get('find'),extra=get('extra'),list=get('list');
  const use=get('use'),join=get('join'),undo=get('undo'),add=get('add');
  const entries=new Map(jobs.map(job=>[job.key,{name:job.title,roles:job.ids,
    jobs:[[job.lead,job.goal],...job.tasks]}]));
  for(const id of members.keys())entries.set('@'+id,{name:name(id),roles:[id],
    jobs:[[id,members.get(id).querySelector(':scope > div > p').textContent]]});
  const index=new Map(plans.map(([key,kind,title,steps,ask,check])=>{
    const words=steps.flatMap(id=>{
      const item=entries.get(id);
      return [item.name,...item.roles.flatMap(role=>[name(role),members.get(role).dataset.terms??''])];
    });
    return [key,{kind,title,steps,ask,check,terms:[title,labels[kind],...words].join(' ')}];
  }));
  const previous=[];
  let state={kind:'custom',steps:[]};
  const files=portableOrder(box,{labels,entries,limit},()=>state,apply);
  function apply(next){
    if(next.steps.length>limit)return;
    previous.push(state);
    if(previous.length>40)previous.shift();
    state=next;
    draw();
  }
  function offer(){
    const plan=index.get(team.value);
    use.disabled=team.disabled=!plan;
    join.hidden=!state.steps.length;
    use.textContent=state.steps.length?'Replace order and format':'Use this order';
    join.disabled=!plan||plan.steps.length+state.steps.length>limit;
    get('prompt').textContent=plan?[labels[plan.kind],plan.steps.map(id=>entries.get(id).name).join(' → '),
      plan.ask,plan.check].join('\n'):'No team matches. Try another skill or role.';
  }
  function search(){
    const match=roleSearch(find.value.trim());
    const active=team.value;
    team.replaceChildren(...[...index].filter(([,plan])=>match(plan.terms)).map(([key,plan])=>new Option(plan.title,key)));
    if([...team.options].some(item=>item.value===active))team.value=active;
    offer();
  }
  function row(key,position){
    const item=entries.get(key);
    const li=document.createElement('li'),details=document.createElement('details'),heading=document.createElement('summary');
    heading.textContent=(position+1)+' · '+item.name;
    details.append(heading);
    for(const [role,what] of item.jobs){
      const p=document.createElement('p'),b=document.createElement('strong');
      b.textContent=(role===item.roles[0]&&item.roles.length>1?'Lead · ':'')+name(role);
      p.append(b,document.createElement('br'),what);
      details.append(p);
    }
    if(item.roles.length>1){
      const link=document.createElement('a');
      link.href='#workflow-'+key;
      link.textContent='See the handoffs ↓';
      details.append(link);
    }
    li.append(details);
    if(key.startsWith('@'))li.append(responseMenu(heading.textContent,state.responses?.[position],value=>{
      const types=responseList(state);
      types[position]=value;
      apply({kind:state.kind,steps:state.steps,...responseData(types)});
      list.children[position].querySelector('[data-order-response]').focus();
    }));
    for(const [label,offset] of [['Earlier',-1],['Later',1],['Remove',0]]){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label;
      button.setAttribute('aria-label',label+' · '+heading.textContent);
      const dest=position+offset;
      button.disabled=dest<0||dest>=state.steps.length;
      button.onclick=()=>{
        const steps=[...state.steps],types=responseList(state);
        const [type]=types.splice(position,1);
        if(offset)types.splice(dest,0,type);
        steps.splice(position,1);
        if(offset)steps.splice(dest,0,key);
        apply({kind:state.kind,steps,...responseData(types)});
        (list.children[Math.min(dest,steps.length-1)]?.querySelector('summary')??undo).focus();
      };
      li.append(button);
    }
    return li;
  }
  function draw(){
    const {steps}=state;
    kind.value=state.kind;
    const people=new Set(steps.flatMap(key=>entries.get(key).roles));
    get('total').textContent=steps.length+' of '+limit+' steps · '+people.size+' people';
    list.replaceChildren(...steps.map(row));
    undo.disabled=!previous.length;
    get('jump').hidden=!steps.length;
    add.disabled=steps.length>=limit;
    offer();
    files();
  }
  for(const [key,title] of Object.entries(labels))kind.add(new Option(title,key));
  for(const [key,item] of [...entries].sort(([,a],[,b])=>a.name.localeCompare(b.name))){
    extra.add(new Option(item.name,key));
  }
  const reviewer=get('reviewer'),ids=[...members.keys()].sort();
  extra.onchange=()=>{
    const first=extra.value.slice(1);
    get('pair').hidden=!extra.value.startsWith('@');
    if(get('pair').hidden)return;
    reviewer.replaceChildren(...ids.filter(id=>id!==first).map(id=>new Option(name(id),id)));
    reviewer.value=ids[peers[ids.indexOf(first)]];
  };
  extra.onchange();
  get('round').onclick=()=>{
    const first=extra.value;
    if(!first.startsWith('@')||!reviewer.value||first==='@'+reviewer.value)return;
    apply({kind:state.kind,steps:[first,'@'+reviewer.value,first],responses:['make','choice','make']});
    get('jump').focus();
  };
  get('jump').onclick=()=>box.querySelector('[data-order-save]').focus();
  use.onclick=()=>{
    const {kind,steps}=index.get(team.value);
    apply({kind,steps});
  };
  function append(more){
    apply({kind:state.kind,steps:[...state.steps,...more],...responseData([...responseList(state),...more.map(()=>'')])});
  }
  join.onclick=()=>append(index.get(team.value).steps);
  add.onclick=()=>append([extra.value]);
  undo.onclick=()=>{if(previous.length){state=previous.pop();draw();}};
  kind.onchange=()=>apply({...state,kind:kind.value});
  team.onchange=offer;
  find.oninput=search;
  function linked(){
    const key=location.hash.slice('#production-'.length);
    if(!location.hash.startsWith('#production-')||!index.has(key))return;
    find.value='';
    search();
    team.value=key;
    offer();
    box.open=true;
    box.scrollIntoView({block:'start'});
  }
  box.hidden=false;
  search();
  draw();
  linked();
  window.addEventListener('hashchange',linked);
}
