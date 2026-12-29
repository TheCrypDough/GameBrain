import {referencePicker} from './editor-references-client.mjs';
import {requestId} from '../studio-request.mjs';
import {submit,visitAssignment} from './study-crew-client.mjs';

// The extra invitations are a draft. Each person gets an independent
// assignment after the creator sees the complete request in Canvas.
function invitations(at,first,update){
  const extra=at('invite'),list=at('people'),status=at('cast');
  const add=at('add');
  let people=[];
  const area=at('focuses'),chosen=new Map();
  let choices=[];
  function focus(roles){
    area.hidden=roles.length===1||choices.length<2;
    for(const [id,name] of chosen)if(!roles.includes(id)||!choices.some(c=>c.id===name))chosen.delete(id);
    area.replaceChildren();
    if(area.hidden){chosen.clear();return;}
    for(const id of roles){
      const label=document.createElement('label');
      const select=document.createElement('select');
      select.dataset.edFocus=id;
      select.append(new Option('Any available change',''));
      for(const choice of choices)select.append(new Option(choice.label,choice.id));
      select.value=chosen.get(id)??'';
      select.onchange=()=>{
        if(select.value)chosen.set(id,select.value);
        else chosen.delete(id);
        update();
      };
      label.append(Array.from(first.options).find(o=>o.value===id).text,select);
      area.append(label);
    }
  }

  function draw(){
    const roles=[first.value,...people];
    focus(roles);
    list.replaceChildren(...people.map(id=>{
      const name=Array.from(extra.options).find(option=>option.value===id).text;
      const item=document.createElement('li');
      const remove=document.createElement('button');
      remove.type='button';
      remove.textContent='Remove '+name;
      remove.onclick=()=>{
        people=people.filter(who=>who!==id);
        draw();update();
        extra.focus({preventScroll:true});
      };
      item.append(remove);
      return item;
    }));
    for(const option of first.options)option.disabled=people.includes(option.value);
    for(const option of extra.options)option.disabled=roles.includes(option.value);
    const count=roles.length;
    extra.disabled=count===4;
    if(roles.includes(extra.value))extra.value='';
    add.disabled=!extra.value||extra.disabled;
    status.textContent=count===1?'One independent reply':count+' independent replies. Try changes separately or together.';
  }
  first.addEventListener('change',draw);
  extra.onchange=draw;
  add.onclick=()=>{
    if(!extra.value||people.length>=3||people.includes(extra.value)||extra.value===first.value)return;
    people.push(extra.value);
    extra.value='';
    draw();update();
    if(extra.disabled)at('goal').focus();
    else extra.focus({preventScroll:true});
  };
  return {start(){
    extra.append(new Option('Choose another specialist…',''));
    extra.append(...Array.from(first.children,node=>node.cloneNode(true)));
    draw();
  },people:()=>[...people],fields:()=>[...chosen],limit(next){
    choices=next;
    focus([first.value,...people]);
  }};
}

export function editRequest(root,info,read,markSaved){
  const group=root.querySelector('[data-edit]'),shell=root.querySelector('[data-rl=shell]');
  const at=name=>group.querySelector('[data-ed="'+name+'"]');
  const open=at('open'),save=at('save'),status=at('status');
  const role=at('role'),goal=at('goal'),setup=at('setup');
  const filter=at('require');
  const settings=()=>read()?.settings;
  const counts=at('counts');
  const keep=at('keep-art');
  const linked=()=>read()?.delivery?.live?read().delivery.shot:undefined;
  const mode=()=>read()?.delivery?{mode:'drawn'}:{};
  const projection=()=>{
    const {settings,delivery}=read()??{};
    return JSON.stringify([settings,delivery?.note,delivery?.live,delivery?.revision,linked()]);
  };
  const question=()=>[goal.value.trim(),counts.checked?at('line').textContent:''].filter(Boolean).join(' ');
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
    const state=projection();
    if(state!==previous||paired){
      status.textContent=shown?'Your controls changed. Review the available edits again.':'';
      hide();
      previous=state;
    }
  }
  function update(){
    const over=question().length-goal.maxLength;
    at('size').textContent=over>0?'Shorten the goal by '+over+' characters to continue.':'';
    save.disabled=!goal.value.trim()||!role.value||over>0;
  }
  const changed=()=>{dirty=true;update();};
  const invitationsList=invitations(at,role,changed);
  setup.oninput=event=>{if(event.target!==at('invite'))changed();};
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
  let suggestion,defaults;
  const picker=referencePicker(at,perform,changed);
  open.onclick=()=>perform(open,'Checking possible edits…',async()=>{
    const current=settings();
    const data=await submit({kind:'edit-preview',settings:current,...mode()});
    picker.start(data.sources);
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
      invitationsList.start();
      goal.maxLength=data.briefLimit;
    }
    const {delivery}=read();
    at('view-art').hidden=!delivery?.live;
    at('link').hidden=!linked();
    keep.checked=false;
    at('private').textContent=linked()?
      'Studio keeps the link private. No picture, filename or Library link goes to a specialist.':
      'Save an editable version in your project first to reopen these drawings with the replies.';
    const next=data.question;
    if(suggestion===undefined||goal.value===suggestion)goal.value=next;
    suggestion=next;
    if(defaults!==delivery?.note)counts.checked=false;
    defaults=delivery?.note;
    at('drawing').hidden=!defaults;
    at('line').textContent=defaults??'';
    const offers=[{label:'Any checked edit',need:data.need,focus:data.focus},...data.variants];
    filter.replaceChildren(...offers.map(({label},i)=>new Option(label[0].toUpperCase()+label.slice(1),String(i))));
    shown=projection();
    at('now').textContent=data.need.start;
    filter.onchange=()=>{
      need=offers[filter.selectedIndex].need;
      invitationsList.limit(offers[filter.selectedIndex].focus);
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
    if(!shown||shown!==projection())throw new Error('Reopen the editor choices before continuing.');
    const plan={kind:'edit-request',settings:settings(),...mode(),need,question:question(),role:role.value};
    if(keep.checked&&linked())plan.shot=linked();
    const others=invitationsList.people();
    if(others.length)plan.invite=others;
    const fields=invitationsList.fields();
    if(fields.length)plan.focus=fields;
    const selected=picker.values();
    if(selected.length)plan.references=selected;
    const text=JSON.stringify(plan);
    if(retry?.text!==text)retry={text,request:requestId()};
    const {request}=retry;
    const record=await submit({...plan,request});
    if(record?.request!==request||!/^([a-f0-9]{8})(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(record.id)||
      record.id===info.id)throw new Error('Unconfirmed assignment. Try again with the same settings.');
    dirty=false;
    markSaved();
    status.textContent='Saved a private assignment.';
    return visitAssignment(root,info,record,status,'Open edit request');
  });
  return {sync,busy:()=>busy,dirty:()=>dirty};
}
