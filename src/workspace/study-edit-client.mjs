import {requestId} from '../studio-request.mjs';
import {submit} from './study-crew-client.mjs';

export function editRequest(root,info,read,markSaved){
  const group=root.querySelector('[data-edit]'),shell=root.querySelector('[data-rl=shell]');
  const at=name=>group.querySelector('[data-ed="'+name+'"]');
  const open=at('open'),save=at('save'),status=at('status');
  const role=at('role'),goal=at('goal'),setup=at('setup');
  const filter=at('require');
  const settings=()=>read()?.settings;
  let previous,shown,need,retry,busy=false,dirty=false;
  function hide(){
    setup.hidden=true;
    open.hidden=false;
    shown=null;
    need=null;
  }
  function sync(paired){
    group.hidden=paired;
    open.disabled=!read()?.ok;
    const state=JSON.stringify(settings());
    if(state!==previous||paired){
      status.textContent=shown?'Your controls changed. Review the available edits again.':'';
      hide();
      previous=state;
    }
  }
  function update(){
    save.disabled=!goal.value.trim()||!role.value;
  }
  setup.oninput=()=>{dirty=true;update();};
  at('cancel').onclick=()=>{hide();status.textContent='';open.focus({preventScroll:true});};
  async function perform(button,message,work){
    if(busy||shell.disabled)return;
    busy=shell.disabled=true;
    status.textContent=message;
    let focus=button;
    try{focus=await work();}
    catch(error){
      status.textContent=error instanceof TypeError||error.name==='SyntaxError'||error.name==='TimeoutError'?
        'Could not confirm the result. Try again with the same settings.':error.message;
    }finally{
      busy=shell.disabled=false;
      focus?.focus({preventScroll:true});
    }
  }
  open.onclick=()=>perform(open,'Checking possible edits…',async()=>{
    const current=settings();
    const data=await submit({kind:'edit-preview',settings:current});
    if(!role.options.length){
      const all=data.roster.flatMap(dept=>dept.people);
      const recommended=data.team.map(id=>all.find(r=>r.id===id));
      for(const dept of [{name:'Suggested for this work',people:recommended},...data.roster]){
        const list=document.createElement('optgroup');
        list.label=dept.name;
        for(const who of dept.people){
          if(dept.people!==recommended&&data.team.includes(who.id))continue;
          list.append(new Option(who.name,who.id));
        }
        if(list.children.length)role.append(list);
      }
      role.value=data.role;
      goal.maxLength=data.briefLimit;
      goal.value=data.question;
    }
    const offers=[{label:'Any checked edit',need:data.need},...data.variants];
    filter.replaceChildren(...offers.map(({label},i)=>new Option(label[0].toUpperCase()+label.slice(1),String(i))));
    shown=JSON.stringify(current);
    at('now').textContent=data.need.start;
    filter.onchange=()=>{
      need=offers[filter.selectedIndex].need;
      at('menu').replaceChildren(...need.menu.split(' | ').map(line=>{
        const row=document.createElement('li');
        row.textContent=line.slice(3);
        return row;
      }));
      at('holds').textContent=filter.selectedIndex?
        'Only changes that pass your requirement are offered. The specialist may ask for input.':
        'They can also keep the original or ask for input.';
    };
    filter.onchange();
    setup.hidden=false;
    open.hidden=true;
    status.textContent='';
    update();
    return role;
  });
  save.onclick=()=>perform(save,'Preparing the assignment…',async()=>{
    if(!shown||shown!==JSON.stringify(settings()))throw new Error('Reopen the editor choices before continuing.');
    const plan={kind:'edit-request',settings:settings(),need,question:goal.value.trim(),role:role.value};
    const text=JSON.stringify(plan);
    if(retry?.text!==text)retry={text,request:requestId()};
    const {request}=retry;
    const record=await submit({...plan,request});
    if(record?.request!==request||!/^([a-f0-9]{8})(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(record.id)||
      record.id===info.id)throw new Error('Unconfirmed assignment. Try again with the same settings.');
    dirty=false;
    markSaved();
    status.textContent='Saved a private assignment.';
    location.assign(root.dataset.back.slice(0,-info.id.length)+record.id);
  });
  return {sync,busy:()=>busy,dirty:()=>dirty};
}
