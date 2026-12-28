import {roleSearch} from './crew-search.mjs';

const by=s=>document.getElementById('team-job-'+s);

// The project and offline screens share exactly the same stock catalog.
// No call to a provider or workspace is needed to inspect an assignment.
export async function jobPicker(members,name,apply){
  const panel=document.getElementById('team-jobs');
  const person=by('person'),query=by('query'),list=by('list'),body=by('body'),open=by('open');
  const status=by('status'),use=by('use');
  let jobs;
  try{
    const bytes=Uint8Array.from(atob(panel.dataset.jobs),c=>c.charCodeAt(0));
    const decoded=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const items=await new Response(decoded).json();
    const roster=[...members.keys()].sort();
    const role=id=>Number.isInteger(id)?roster[id]:id;
    jobs=items.map(([key,title,group,terms,manager,goal,test,assignments])=>{
      const lead=role(manager),tasks=assignments.map(([seat,job])=>{
        const id=role(seat);
        return [id,job??members.get(id).querySelector(':scope > div > p').textContent];
      });
      const ids=[lead,...tasks.map(([id])=>id)];
      const words=[title,key,terms,group,goal,...ids.map(id=>members.get(id).dataset.terms)].join(' ');
      return {key,title,group,lead,goal,test,tasks,ids,words};
    });
  }catch{
    status.textContent='This browser could not open the workflow list. Use a starting team or pick people below.';
    return;
  }
  const roles=[...members.keys()].sort((a,b)=>name(a).localeCompare(name(b)));
  for(const id of roles){
    person.add(new Option(name(id),id));
    const row=members.get(id);
    const button=document.createElement('button');
    button.type='button';button.textContent='Workflows';button.className='tr-jobs-for';
    button.setAttribute('aria-label','Workflows with '+name(id));
    row.querySelector('.tr-select').append(button);
    button.onclick=()=>{
      query.value='';person.value=id;refresh();
      panel.open=true;panel.scrollIntoView({block:'start'});list.focus({preventScroll:true});
    };
  }
  let current;
  function show(){
    current=jobs.find(job=>job.key===list.value);
    body.hidden=!current;
    if(!current)return;
    const {key,title,lead,goal,tasks,test}=current;
    by('title').textContent=title;
    by('goal').textContent=goal;
    by('test').textContent=test;
    by('order').replaceChildren(...[[lead,'Direct the crew and review the result.'],...tasks].map(([id,task],i)=>{
      const row=document.createElement('li'),who=document.createElement('b');
      who.textContent=(i?'':'Lead · ')+name(id);
      if(id===person.value)row.className='tr-job-match';
      row.append(who,document.createTextNode(task));
      return row;
    }));
    if(open)open.href=open.dataset.base+encodeURIComponent(key);
  }
  function refresh(){
    const match=roleSearch(query.value.trim());
    const visible=jobs.filter(job=>(!person.value||job.ids.includes(person.value))&&match(job.words));
    const selected=list.value;
    list.replaceChildren(...visible.map(job=>new Option(job.group+' · '+job.title,job.key)));
    if(visible.some(job=>job.key===selected))list.value=selected;
    list.disabled=!visible.length;
    by('count').textContent=visible.length;
    status.textContent=visible.length===0?'No match. Clear the search or choose All roles.':
      visible.length+' of '+jobs.length+' workflows'+(person.value?' with '+name(person.value):'');
    show();
  }
  function linked(){
    const wanted=location.hash.slice(10);
    if(!location.hash.startsWith('#workflow-')||!jobs.some(job=>job.key===wanted))return;
    query.value=person.value='';
    refresh();list.value=wanted;show();panel.open=true;
    panel.scrollIntoView({block:'start'});
  }
  person.onchange=query.oninput=refresh;
  list.onchange=show;
  use.onclick=()=>{if(current)apply(current);};
  by('menu').hidden=false;
  refresh();linked();window.addEventListener('hashchange',linked);
}
