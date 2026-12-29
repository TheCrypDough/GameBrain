import {results} from './starting-teams-client.mjs';
import {draftRound,setupRound,roundPlan,isDraftRound} from './draft-round.mjs';
import {answerKinds} from './precise.mjs';
import {portableOrder,responseMenu,responseData} from './order-file.mjs';
import {directionControl} from './step-brief-client.mjs';
import {directionData,stepBrief} from './step-brief.mjs';
import {startingTeams} from './starting-teams.mjs';
import {matchPeople} from './team-matches.mjs';
import {positivePitch} from './screen.mjs';
import {firstPass,startingSteps,startingFormat,stepLimit,labels} from './paths.mjs';

export async function setupLineup({getCatalog,root,path,element,button,filter,clean,request,issue}){
  const el=name=>root.querySelector('[data-ln-'+name+']');
  const form=el('form');
  if(!form)return;
  const dialog=el('dialog'),title=el('title'),kind=el('kind'),brief=el('brief');
  const list=el('list'),save=el('save'),info=el('info'),alert=el('error');
  const search=el('search'),choices=el('add'),add=el('insert'),undo=el('undo');
  const preferences=JSON.parse(form.dataset.lnTargets);
  const existing=JSON.parse(form.dataset.lnSteps);
  let directions=JSON.parse(form.dataset.lnDirections??'[]');
  let responses=JSON.parse(form.dataset.lnResponses??'[]');
  let controls=[];
  const key=root.dataset.wsId;
  const previous=[];
  let originalKind=kind.value;
  let pending=false,dirty=false,saved=false,ready=false,opened=false,steps=[];
  let team,planKey=form.dataset.lnPreset;
  const showName=()=>{if(!title.value||title.value===title.dataset.generated){
    title.value=title.dataset.generated=team?.title??labels[kind.value]+' · Team lineup';
  }};
  const warn=event=>{
    if(dirty&&!saved){event.preventDefault();event.returnValue=true;}
  };
  window.addEventListener('beforeunload',warn);
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&saved)location.reload();
  });
  form.oninput=event=>{
    if(event.target!==search&&event.target!==choices&&event.target!==el('who')&&!event.target.closest('[data-ln-results],[data-ln-match],[data-ln-transfer],[data-ln-round]'))dirty=true;
  };
  form.onsubmit=event=>event.preventDefault();
  const jump=node=>{node.focus({preventScroll:true});node.scrollIntoView({block:'start'});};
  el('order').onclick=()=>jump(el('heading'));
  el('top').onclick=()=>jump(brief);
  if(dialog){
    const open=el('open');
    open.onclick=()=>{
      if(!opened||!dirty&&!existing&&brief.value!==root.querySelector('#ws-intent').value){
        brief.value=root.querySelector('#ws-intent').value;
        originalKind=kind.value=startingFormat(brief.value,kind.value);
        showName();
        if(ready)suggest(false);
        opened=true;
      }
      dialog.showModal();
      brief.focus();
    };
    dialog.addEventListener('cancel',event=>{if(pending)event.preventDefault();});
    el('close').onclick=()=>{if(!pending)dialog.close();};
  }
  let catalog;
  try{catalog=await getCatalog();}
  catch(error){issue(info,error);return;}
  const areas=new Map();
  const members=new Map(catalog.people.map(p=>[p.id,p]));
  const limits=new Map(startingTeams(catalog.workflows).map(team=>[JSON.stringify(team.steps),catalog.teamLimits?.[team.key]]));
  const entries=new Map();
  function index(key,area,name,lead,goal,check,words,roles){
    entries.set(key,{name,lead,goal,check,terms:clean([name,lead,area,key,words].join(' ')),roles});
    if(!areas.has(area))areas.set(area,[]);
    areas.get(area).push(key);
  }
  for(const w of catalog.workflows){
    index(w.key,w.group,w.title,w.roles[0]+' · '+(w.roles.length-1)+' contributors',w.goal,w.test,
      w.terms+' '+w.roles.join(' '),w.ids);
    entries.get(w.key).tasks=w.tasks;
  }
  for(const p of catalog.people){
    index('@'+p.id,'Individual · '+p.team,p.name,'Individual assignment',p.purpose,p.check,p.aliases,[p.id]);
  }
  const selected=results({el,catalog,entries,element,filter,clean,kind,targets:targetKeys,use:plan=>{
    kind.value=plan.kind;
    change([...plan.steps],null,null,plan.key??plan);
    info.textContent='Team ready. Adjust the request, format or order before saving.';
    jump(brief);
  }});
  const files=portableOrder(el('transfer'),{entries,labels,limit:stepLimit},()=>pending?null:{kind:kind.value,steps,...responseData(responses)},(next,appending)=>{
    const preset=startingTeams(catalog.workflows).find(row=>row.kind===next.kind&&
      row.steps.length===next.steps.length&&row.steps.every((key,i)=>key===next.steps[i]));
    kind.value=next.kind;
    change(next.steps,null,null,preset?.key??{
      title:labels[next.kind]+' · Imported order',
      ask:'What should the team make, and what should someone experience?',
      check:'Review each assignment, its lead and its model in Producer room. Check the first output before passing it on.'
    },appending?directions:isDraftRound(next.steps,next.responses)?
      draftRound(next.steps[0].slice(1),next.steps[1].slice(1)).directions:[],next.responses);
  });
  const initial=form.dataset.lnPair;
  setupRound(el('round'),members,plan=>{
    change(plan.steps,null,null,roundPlan,plan.directions,plan.responses);
    info.textContent='Three steps ready. Check the directions and add your brief before saving.';
    jump(brief);
  },initial||'npc-writer');
  function searchOptions(){
    const matches=filter(search.value);
    choices.replaceChildren();
    for(const [area,keys] of areas){
      const group=document.createElement('optgroup');
      group.label=area;
      for(const key of keys){
        const item=entries.get(key);
        if(matches(item.terms))group.append(new Option(item.name,key));
      }
      if(group.children.length)choices.append(group);
    }
    add.disabled=!choices.length||steps.length>=stepLimit;
    el('count').textContent=choices.length?choices.length+' choices · workflows and individuals':'No match. Try a shorter name.';
  }
  function change(items,focus,move,key='',notes=[],types=[]){
    previous.push({steps,kind:originalKind,planKey,directions,responses});
    responses=items.map((_,i)=>types[i]??'');
    directions=items.map((_,i)=>notes[i]??'');
    planKey=key;
    originalKind=kind.value;
    if(previous.length>40)previous.shift();
    steps=items;
    dirty=true;
    draw(focus,move);
  }
  function preview(){
    const room=limits.get(JSON.stringify(steps)),capacity=el('capacity');
    capacity.hidden=!room||room.limit>=brief.maxLength;
    if(!capacity.hidden){
      const size=stepBrief(brief.value.trim(),directions[room.step-1]?.trim()).length;
      capacity.textContent='To combine earlier answers in step '+room.step+', aim for '+room.limit+
        ' characters or fewer. '+(size<=room.limit?size+' used.':'You can keep all '+size+' characters and choose fewer answers in Producer.');
    }
    const pass=firstPass(kind.value,brief.value);
    el('short').hidden=!pass;
    if(!pass)return;
    el('project').textContent=pass.title;
    el('options').replaceChildren(...pass.steps.map(key=>element('li',entries.get(key).name)));
    el('check').textContent=pass.check;
    el('use').disabled=steps.length===pass.steps.length&&steps.every((key,i)=>key===pass.steps[i]);
  }
  brief.addEventListener('input',()=>{preview();for(const control of controls)control.refresh();});
  el('use').onclick=()=>{
    const pass=firstPass(kind.value,brief.value);
    if(!pass)return;
    change([...pass.steps]);
    info.textContent='Three steps ready. View steps to adjust the order, or undo to bring the earlier lineup back.';
    el('order').focus();
  };
  const who=el('who'),duties=el('duties');
  const pinned=form.dataset.lnFollow;
  let firstDraw=true;
  if(pinned)el('track').onclick=()=>{
    who.value=pinned;
    overview();
    el('people').open=true;
    jump(who);
  };
  function responsibility(item,id){
    return item.tasks?.[id]??(item.tasks?'Lead this work. '+item.goal:item.goal);
  }
  function overview(){
    const id=who.value,person=members.get(id);
    duties.replaceChildren();
    if(!person)return;
    el('role').textContent=person.purpose;
    steps.forEach((key,i)=>{
      const item=entries.get(key);
      if(!item.roles.includes(id))return;
      const target=button('',()=>{
        const row=list.children[i],details=row.querySelector('details');
        for(const prior of list.querySelectorAll('[data-ln-found]'))delete prior.dataset.lnFound;
        details.open=true;
        const person=Array.from(row.querySelectorAll('[data-ln-person]')).find(slot=>slot.dataset.lnPerson===id);
        if(person)person.dataset.lnFound='';
        jump(person??details.querySelector('summary'));
      });
      const job=item.roles.length>1&&item.roles[0]===id?' · Lead':'';
      const rule=answerKinds[responses[i]];
      target.append(element('strong',(i+1)+' · '+item.name+job+' ↓'),
        element('span',(rule?rule.label+' · ':'')+(directions[i]?.trim()||rule?.goal||responsibility(item,id))));
      duties.append(target);
    });
  }
  who.onchange=overview;
  function follow(roster){
    const active=who.value;
    const groups=new Map();
    for(const id of roster){
      const p=members.get(id);
      if(!p)continue;
      if(!groups.has(p.team)){
        const group=document.createElement('optgroup');
        group.label=p.team;
        groups.set(p.team,group);
      }
      const count=steps.filter(key=>entries.get(key).roles.includes(id)).length;
      groups.get(p.team).append(new Option(p.name+' · '+count,id));
    }
    el('people').hidden=!groups.size;
    who.replaceChildren(...groups.values());
    if(roster.has(active))who.value=active;
    if(pinned){
      const positions=steps.flatMap((key,i)=>entries.get(key).roles.includes(pinned)?[i+1]:[]);
      el('track').hidden=!positions.length;
      const person=members.get(pinned).name;
      el('present').textContent=positions.length?
        person+' · '+(positions.length===1?'Step ':'Steps ')+positions.join(', '):
        person+' is no longer in this lineup. Undo or add them again.';
      if(firstDraw){
        who.value=pinned;
        el('people').open=true;
        firstDraw=false;
      }
    }
    overview();
  }
  function draw(focus,move){
    preview();
    list.replaceChildren();
    controls=[];
    undo.disabled=!previous.length;
    save.disabled=!steps.length;
    team=selected(isDraftRound(steps,responses)?{...roundPlan,
      title:entries.get(steps[0]).name+' · Draft with '+entries.get(steps[1]).name}:planKey===roundPlan?'':planKey);
    files();
    save.textContent=team?'Save and review in Producer room →':'Save lineup →';
    showName();
    el('order').textContent=steps.length?'View '+steps.length+' steps ↓':'Add steps ↓';
    add.disabled=!choices.length||steps.length>=stepLimit;
    const roster=new Set(steps.flatMap(key=>entries.get(key).roles));
    follow(roster);
    el('total').textContent=steps.length+' steps · '+roster.size+' '+(roster.size===1?'person':'people');
    info.textContent=steps.length?'Check the order and responsibilities. Open each step later to edit the assignment.':
      'Add your first person or workflow below.';
    steps.forEach((key,i)=>{
      const row=element('li',undefined,'ln-item'),item=entries.get(key);
      row.dataset.lnItem=key;
      const role=element('div',undefined,'ln-description');
      const more=element('details'),tools=element('div',undefined,'ws-line');
      more.append(element('summary',item.roles.length===1?'Goal and check':'People, goal and check'),element('p',item.goal));
      if(item.roles.length>1){
        const team=element('ul',undefined,'ln-names');
        for(const id of item.roles){
          const person=members.get(id);
          if(!person)continue;
          const personLine=element('li');
          personLine.dataset.lnPerson=id;
          personLine.tabIndex=-1;
          personLine.append(element('strong',person.name),element('span',responsibility(item,id)));
          team.append(personLine);
        }
        more.append(team);
      }
      more.append(element('p',item.check));
      role.append(element('strong',item.name),element('p',item.lead,'ws-caption'),more);
      const focus=directionControl(brief,i,item.name,directions[i]??'',value=>{
        directions[i]=value;
        overview();
        preview();
      });
      controls.push(focus);
      role.append(focus.detail);
      if(key.startsWith('@')){
        const show=()=>{
          const rule=answerKinds[responses[i]];
          more.querySelector('p').textContent=rule?.goal??item.goal;
          more.lastElementChild.textContent=rule?.test??item.check;
        };
        role.append(responseMenu((i+1)+' · '+item.name,responses[i],value=>{
          previous.push({steps,kind:originalKind,planKey,directions:directions.slice(),responses});
          if(previous.length>40)previous.shift();
          responses=steps.map((_,n)=>n===i?value:responses[n]??'');
          dirty=true;
          undo.disabled=false;
          overview();
          show();
        }));
        show();
      }
      function adjust(symbol,name,delta){
        const b=button(symbol,()=>{
          const next=steps.slice(),notes=steps.map((_,n)=>directions[n]??'');
          next.splice(i,1);
          const [text]=notes.splice(i,1);
          const types=steps.map((_,n)=>responses[n]??'');
          const [type]=types.splice(i,1);
          if(delta){
            next.splice(i+delta,0,key);
            notes.splice(i+delta,0,text);
            types.splice(i+delta,0,type);
          }
          change(next,Math.min(i+delta,next.length-1),name,'',notes,types);
          info.textContent=item.name+(delta?' moved to step '+(i+delta+1)+'.':' removed. Undo to restore it.');
        });
        b.setAttribute('aria-label',name+' · '+(i+1)+' · '+item.name);
        b.dataset.lnMove=name;
        b.disabled=i+delta<0||i+delta>=steps.length;
        tools.append(b);
      }
      adjust('↑','Earlier',-1);
      adjust('↓','Later',1);
      adjust('Remove','Remove',0);
      row.append(element('span',String(i+1).padStart(2,'0'),'ws-counter'),role,tools);
      list.append(row);
    });
    if(focus!==undefined){
      const row=list.children[focus];
      const target=row?.querySelector('[data-ln-move="'+move+'"]:not(:disabled)')??row?.querySelector('summary')??search;
      target.focus();
    }
  }
  function targetKeys({requested,excluded}=matchPeople(brief.value,catalog)){
    const engines=catalog.workflows.filter(w=>['Engines','Platforms'].includes(w.group));
    const words=positivePitch(brief.value);
    const normalized=' '+clean(words)+' ';
    const selected=engines.filter(w=>{
      if(requested.has(w.key))return true;
      if(['brutal-specialist','construct-specialist','steam-release-specialist'].includes(w.key))return false;
      const product=w.key.replace(/(?:-release)?-specialist$/u,'').replaceAll('-',' ');
      return normalized.includes(' '+product+' ')||
        w.key==='linux-release-specialist'&&normalized.includes(' omarchy ')||
        w.key==='unreal-specialist'&&/\bue\s?\d/iu.test(words)||
        w.key==='ios-release-specialist'&&/\b(?:iphone|ipad|ipados)\b/iu.test(words)||
        w.key==='macos-release-specialist'&&/\b(?:mac|macbook|mac os)\b/iu.test(words)||
        w.key==='desktop-release-specialist'&&/\bpc\b/iu.test(words)||
        w.key==='playstation-release-specialist'&&/\bps[45]\b/iu.test(words)||
        w.key==='three-js-specialist'&&/\b(?:3|three)\.?js\b/iu.test(words);
    }).map(w=>w.key);
    return [...new Set([...preferences,...selected])].filter(key=>entries.has(key)&&!entries.get(key).roles.some(id=>excluded.has(id)));
  }
  function suggest(record){
    const targets=targetKeys();
    const order=startingSteps(kind.value,brief.value,targets);
    if(record)change(order);
    else{steps=order;directions=steps.map(()=>'');responses=[];draw();}
    if(record)info.textContent=order.length?'Suggested '+order.length+' steps from the format and request. Undo restores your last order.':'Start adding your own people below.';
  }
  if(el('original')){
    const original=el('original'),hint=el('hint');
    el('excerpt').onclick=()=>{
      const words=original.value.slice(original.selectionStart,original.selectionEnd).trim();
      if(!words||words.length>brief.maxLength){
        hint.textContent='Select between 1 and '+brief.maxLength+' characters from the idea.';
        original.focus();
        return;
      }
      if(brief.value.trim()&&brief.value.trim()!==words&&!confirm('Replace the current team request with this excerpt?'))return;
      brief.value=words;dirty=true;
      brief.dispatchEvent(new Event('input'));
      hint.textContent='Only this excerpt is in the request. Check the format and use Suggest steps to update the order.';
      brief.focus();
    };
  }
  showName();
  kind.onchange=()=>{showName();suggest(true);};
  el('suggest').onclick=()=>suggest(true);
  undo.onclick=()=>{
    if(!previous.length)return;
    const back=previous.pop();
    steps=back.steps;
    directions=back.directions;
    responses=back.responses;
    planKey=back.planKey;
    originalKind=kind.value=back.kind;
    showName();dirty=true;draw();
    info.textContent='Restored the previous order.';
  };
  search.oninput=searchOptions;
  search.onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing){event.preventDefault();if(!add.disabled)add.click();}
  };
  add.onclick=()=>{
    const key=choices.value;
    if(!entries.has(key)||steps.length>=stepLimit)return;
    change([...steps,key],undefined,undefined,'',directions,responses);
    info.textContent='Added '+entries.get(key).name+' at step '+steps.length+'.';
    el('count').textContent=info.textContent;
  };
  searchOptions();
  ready=true;
  if(initial){
    const plan=draftRound(initial,members.get(initial).peerId);
    steps=plan.steps;
    responses=plan.responses;
    directions=plan.directions;
    draw();
  }else if(existing){steps=existing;directions=steps.map((_,i)=>directions[i]??'');draw();}
  else suggest(false);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(pending||save.disabled)return;
    const input={request:key,kind:kind.value,title:title.value,brief:brief.value,steps,piece:form.dataset.lnPiece||null,...directionData(directions),...responseData(responses)};
    pending=true;
    form.inert=true;
    alert.textContent='';
    try{
      const {id}=await request(path+'/lineups',input);
      saved=true;
      const track=team&&pinned&&!el('track').hidden?'#follow='+pinned:'';
      location.assign(path+'/lineups?'+(team?'room=':'open=')+id+track);
    }catch(error){
      form.inert=false;
      pending=false;
      issue(alert,error);
      alert.scrollIntoView({block:'nearest'});
    }
  };
}
