import {trackDesk} from './branch-captions.mjs';
import {writers} from './payoff-client.mjs';
import {callbacks} from './branch-memory.mjs';
import {connectScenes,exits,maxScenes,sceneMemory,recall,visitWords,memoryLabel} from './branch-rules.mjs';

const root=document.querySelector('[data-bf]');
const el=key=>root.querySelector('[data-bf-'+key+']');
if(el('layout'))edit(JSON.parse(root.dataset.bf));

function edit({base,sources,first,rows,memories,team,credits,directions}){
  const library=el('library'),add=el('add'),list=el('rowset');
  const trace=el('rehearse'),save=el('save'),status=el('status');
  const include=save.elements.namedItem('include');
  const file=new Map(sources.map(item=>[item.id,item]));
  const number=i=>String(i+1).padStart(2,'0');
  const name=id=>file.get(id).settings.name;
  const position=id=>rows.findIndex(row=>row.id===id);
  let busy=false,dirty=false,signature,token,trail=[],compiled=[];
  function edited(){
    dirty=true;status.textContent='';inspect(true);
  }
  const tracks=trackDesk({el,node,rows,file,number,name,edited(){
    dirty=true;status.textContent='';inspect(true);
  }});
  const entry=k=>save.elements.namedItem(k).value;
  const source=()=>({title:entry('title'),label:entry('label'),rows,memories,directions:writing.notes()});
  const writing=writers({base,file,memories,team,credits,save,source,edited,directions,
    mark(){dirty=true;},
    lock(value){
      if(value&&busy)return false;
      busy=value;el('layout').inert=value;return true;
    },
    leave(url){dirty=false;location.assign(url);}
  });
  const history=callbacks({list,rows,file,memories,writing,edited(){
    writing.reset();edited();
  }});
  function lines(index){
    return recall(file.get(rows[index].id).settings,compiled[index],trail);
  }
  const blank=id=>({id,left:null,right:null});
  if(!rows.length)rows.push(blank(first??sources[0].id));
  function node(tag,text,style){
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(style)n.className=style;
    return n;
  }
  function button(text,action,style){
    const b=node('button',text,style);
    b.type='button';b.onclick=action;
    return b;
  }
  function attach(row,side,slot,id){
    const box=node('label');
    box.append(node('span',row.settings[side].label));
    const choices=node('select');
    choices.dataset.bfSide=side;
    choices.setAttribute('aria-label',number(slot)+' · '+side+' · '+row.settings[side].label);
    choices.append(new Option('End film',''));
    rows.forEach((other,i)=>{
      if(other.id!==id)choices.append(new Option(number(i)+' · '+name(other.id),other.id));
    });
    choices.value=rows[slot][side]??'';
    choices.onchange=()=>{
      rows[slot][side]=choices.value||null;
      changed();inspect();
    };
    box.append(choices);
    return box;
  }
  function renderItem({id},i){
    const row=file.get(id);
    const card=node('article',undefined,'bf-card');
    card.dataset.bfRow=i;card.tabIndex=-1;
    const h=node('div',undefined,'bf-heading');
    h.append(node('b',number(i)),node('h3',name(id)));
    if(!i)h.append(node('span','Opening'));
    const link=node('a','Edit scene ↗');
    link.href=base+'/actors/'+row.take+'/stage/'+row.scene+'/inside?revision='+id;
    link.target='_blank';link.rel='noopener';
    const meta=node('div',undefined,'bf-meta');
    meta.append(node('span',row.label+(row.hasStory?' · Captions available':'')),link);
    const question=node('p',row.settings.question,'bf-question');
    const actions=node('div',undefined,'bf-actions');
    for(const side of exits)actions.append(attach(row,side,i,id));
    const tools=node('div',undefined,'bf-tools');
    if(i)tools.append(button('Make opening',()=>{
      rows.unshift(rows.splice(i,1)[0]);
      changed();refresh(0);
    }));
    if(rows.length>1)tools.append(button('Remove',()=>{
      if(rows.some(item=>exits.some(side=>item[side]===id))&&
          !confirm('Remove this scene from the film and end the paths that led here? The saved scene will stay in your project.'))return;
      if(!history.revise(id,null))return;
      for(const item of rows)for(const side of exits)if(item[side]===id)item[side]=null;
      rows.splice(i,1);changed();refresh(Math.max(0,i-1));
    }));
    const available=sources.filter(item=>position(item.id)<0);
    if(available.length){
      const swap=node('details',undefined,'bf-swap');
      swap.append(node('summary','Replace scene'));
      const options=node('select');
      options.setAttribute('aria-label','Revision to take the place of scene '+number(i));
      options.append(...available.map(r=>new Option(name(r.id)+' · '+r.label,r.id)));
      const replace=button('Replace and keep links',()=>{
        const fresh=options.value;
        if(!file.has(fresh)||position(fresh)>=0)return;
        if(!history.revise(id,fresh))return;
        rows[i].id=fresh;
        for(const row of rows)for(const side of exits)if(row[side]===id)row[side]=fresh;
        changed();refresh(i);
      });
      swap.append(options,replace);tools.prepend(swap);
    }
    const memory=node('details');
    memory.dataset.bfMemory='';
    card.append(h,meta,question,actions,memory,tools);
    return card;
  }
  function map(current){
    const board=el('map');
    const svg=(tag,attributes)=>{
      const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);
      return n;
    };
    const drawing=svg('svg',{width:rows.length*100,height:122,'aria-hidden':'true'});
    const strip=node('div',undefined,'bf-strip');
    strip.append(drawing);
    for(const [i,row] of rows.entries()){
      const label=number(i)+' · '+name(row.id);
      const n=button(number(i),()=>list.children[i].focus());
      const summary=[];
      const active=trail.find(step=>step.scene===i)?.choice;
      if(current===i)n.setAttribute('aria-current','step');
      if(active)n.className='bf-visited';
      for(const side of exits){
        const next=position(row[side]);
        const title=file.get(row.id).settings[side].label;
        summary.push(title+(next<0?' ends the film':' leads to scene '+number(next)));
        if(next<0)continue;
        const left=side==='left';
        const sign=left?-1:1;
        const offset=left?-7:7;
        const x=i*100+50+offset,end=next*100+50+offset;
        const y=61+sign*23;
        const peak=y+sign*(26+Math.min(22,Math.abs(next-i)*6));
        const group=svg('g',{class:side+(side===active?' bf-on':'')});
        group.append(svg('path',{d:`M${x} ${y} C${x} ${peak},${end} ${peak},${end} ${y+sign*4}`}),
          svg('polygon',{points:`${end},${y} ${end-5},${y+sign*8} ${end+5},${y+sign*8}`}));
        drawing.append(group);
      }
      n.title=label;
      n.setAttribute('aria-label','Edit '+label+'. '+summary.join('. '));
      strip.append(n);
    }
    board.replaceChildren(strip);
  }
  function rehearse(focus=false){
    trace.replaceChildren();
    const labels=trail.map(({scene,choice,visit})=>{
      const settings=file.get(rows[scene].id).settings;
      return (settings.talk?visitWords[visit]+' · ':'')+settings[choice].label;
    });
    const last=trail.at(-1);
    const index=last?position(rows[last.scene][last.choice]):0;
    map(index);
    if(last){
      trace.append(node('p',labels.join(' → '),'bf-trail'));
      trace.append(node('p',lines(last.scene)[last.choice].reply,'bf-reply'));
      const ending=tracks.at(last.scene);
      if(ending)trace.append(node('p','Later · '+ending[last.choice+'Later'],'bf-later'));
    }
    const heading=node('h3',index<0?'End of this path':number(index)+' · '+name(rows[index].id));
    heading.tabIndex=-1;trace.append(heading);
    if(index>=0){
      const settings=lines(index);
      if(settings!==file.get(rows[index].id).settings){
        const rule=compiled[index];
        trace.append(node('small','Remembers “'+memoryLabel(file.get(rows[rule.from].id).settings,rule.side)+'”','bf-trail'));
      }
      const cues=tracks.at(index);
      if(cues)trace.append(node('p','Clue · '+cues.clue,'bf-trail'),node('p','After skip · '+cues.reminder,'bf-reminder'));
      trace.append(node('p',settings.question));
      let visit=0;
      let refreshGate;
      const actions={};
      const gate=settings.talk?.gate;
      if(settings.talk){
        const field=node('label','What happened with '+settings.talk.name+'?');
        const select=node('select');
        select.dataset.bfVisit='';
        for(const [index,word] of visitWords.entries())select.add(new Option(word,String(index)));
        const hint=node('small');
        const update=()=>{
          visit=Number(select.value);
          if(gate!=='none'){
            actions[gate].disabled=visit<3;
            hint.textContent='“'+settings[gate].label+'” '+(visit<3?'needs a return visit.':'is open.');
          }
        };
        select.onchange=refreshGate=update;
        field.append(select,hint);
        trace.append(field);
      }
      for(const side of exits){
        const choice=button(settings[side].label,()=>{
          trail.push({scene:index,choice:side,visit});
          rehearse(true);
        });
        actions[side]=choice;
        choice.dataset.bfChoose=side;
        trace.append(choice);
      }
      refreshGate?.();
    }
    if(last){
      const tools=node('div',undefined,'bf-tools');
      tools.append(button('Back',()=>{trail.pop();rehearse(true);}),
        button('Start over',()=>{trail=[];rehearse(true);}));
      trace.append(tools);
    }
    if(focus)heading.focus({preventScroll:true});
  }
  function inspect(keepLines=false){
    let ready=false,graph;
    const message=el('check');
    try{
      graph=connectScenes(rows);
      compiled=sceneMemory(graph,memories,false,i=>file.get(rows[i].id).settings).compiled;
      ready=true;
      message.textContent=rows.length+' scenes · '+graph.count+' possible paths';
    }catch(e){message.textContent=e.message;}
    if(!keepLines){history.refresh(graph);writing.reset();}
    if(team)el('jump').hidden=!document.getElementById('story-replies');
    const compatible=tracks.sync(ready?compiled:[]);
    save.querySelector('button').disabled=!ready||!compatible;
    trace.hidden=!ready;if(!keepLines)trail=[];
    if(ready)rehearse();else{trace.replaceChildren();map(0);}
    el('summary').textContent=message.textContent;
    const materials=new Set(rows.flatMap(item=>file.get(item.id).media));
    el('permit').hidden=!materials.size;
    include.required=!!materials.size;
    el('media').textContent='Include the selected media for all paths, up to 48 MiB total — '+[...materials].join(', ')+'.';
  }
  function refresh(index){
    const available=sources.filter(item=>position(item.id)<0);
    library.replaceChildren(...available.map(item=>new Option(name(item.id)+' · '+item.label,item.id)));
    library.disabled=add.disabled=!available.length||rows.length>=maxScenes;
    if(library.disabled)library.append(new Option(rows.length>=maxScenes?'12 scenes connected':'Build another scene','',true,true));
    list.replaceChildren(...rows.map(renderItem));
    inspect();
    if(index!==undefined)list.children[index].focus();
  }
  function changed(){
    dirty=true;include.checked=false;status.textContent='';
  }
  add.onclick=()=>{
    const id=library.value;
    if(!file.has(id)||position(id)>=0||rows.length>=maxScenes)return;
    rows.push(blank(id));
    changed();refresh(rows.length-1);
  };
  save.oninput=()=>{dirty=true;status.textContent='';};
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  save.onsubmit=async event=>{
    event.preventDefault();
    if(busy)return;
    const body={...source(),include:include.checked,captionScenes:tracks.ids(),credits:writing.receipt()};
    const stamp=JSON.stringify(body);
    if(signature!==stamp){signature=stamp;token=crypto.randomUUID();}
    busy=true;el('layout').inert=true;
    status.textContent='Building all paths…';
    try{
      const response=await fetch(location.pathname,{method:'POST',redirect:'error',headers:{accept:'application/json'},
        body:new URLSearchParams({data:JSON.stringify({...body,request:token})})});
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Reopen this project and sign in again.');
      const answer=await response.json();
      if(!response.ok||!answer.id)throw Error(answer.error??'Check the connected scenes and try again.');
      dirty=false;location.assign(location.pathname+'?revision='+encodeURIComponent(answer.id));
    }catch(e){
      busy=false;el('layout').inert=false;status.textContent=e.message;
      save.querySelector('button').focus();
    }
  };
  refresh();el('layout').inert=false;
}
