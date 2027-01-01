import {props,prop,layouts,maxDressing,stageLayout,distances} from './stage-dressing.mjs';
import {setCues,stageDirection} from './set-direction.mjs';

const limit=(key,value)=>Math.min(distances[key][2],Math.max(distances[key][1],Math.round(value)));
const readout=(key,n)=>n+(key==='scale'?'%':key==='yaw'?'°':' cm');
const origin=332;

function plot(canvas,items,selected,gap,focus,marks){
  const g=canvas.getContext('2d');
  if(!g)return;
  g.fillStyle='#101615';g.fillRect(0,0,664,564);
  g.save();
  if(focus){
    g.translate(origin,282);
    g.scale(2,2);
    g.translate(-origin-focus.x/2,-origin-focus.z/2);
  }
  g.strokeStyle='#34423f';g.lineWidth=1;
  g.beginPath();
  for(let i=32;i<=632;i+=50){g.moveTo(i,0);g.lineTo(i,564);}
  for(let i=32;i<=532;i+=50){g.moveTo(0,i);g.lineTo(664,i);}
  g.stroke();
  g.textAlign='center';g.textBaseline='middle';g.font='bold 23px system-ui';
  function mark(x,z,label,color,size){
    g.fillStyle=color;g.beginPath();g.arc(origin+x/2,origin+z/2,size,0,Math.PI*2);g.fill();
    g.fillStyle='#091812';g.fillText(label,origin+x/2,origin+z/2);
  }
  function item({x,z,yaw},i){
    const color=i===selected?'#f5c067':'#abd0c5';
    const r=yaw*Math.PI/180;
    g.lineWidth=6;g.strokeStyle=color;g.beginPath();g.moveTo(origin+x/2,origin+z/2);
    g.lineTo(origin+x/2+Math.sin(r)*30,origin+z/2+Math.cos(r)*30);g.stroke();
    mark(x,z,i+1,color,i===selected?23:19);
  }
  for(const {x,point} of marks){
    const px=origin+point[0]/20,pz=origin+point[2]/20;
    g.save();g.strokeStyle='#d3c6ff';g.lineWidth=4;g.setLineDash([8,6]);
    g.beginPath();g.moveTo(origin+x/2,origin);g.lineTo(px,pz);g.stroke();
    g.setLineDash([]);g.beginPath();g.arc(px,pz,28,0,Math.PI*2);g.stroke();g.restore();
  }
  for(const [i,v] of items.entries())if(i!==selected)item(v,i);
  mark(-gap/2,0,'A','#b5b6ff',19);
  if(gap)mark(gap/2,0,'B','#b5b6ff',19);
  item(items[selected],selected);
  g.restore();
  g.font='bold 18px system-ui';g.fillStyle='#b7ceca';
  g.fillText('FRONT',origin,548);
}

// The eyes and camera use the same measured world mark. No object
// reference survives the edit, so removal can be part of the performance.
export function glanceDesk(panel,{change,seek,place}){
  const get=k=>panel.querySelector('[data-dress-'+k+']');
  const who=get('who'),span=get('span'),look=get('look'),go=get('go');
  const selected=get('choice'),cue=get('glance'),cues=get('cues');
  let plan,pair,ready,frames;
  const write=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  function sync(){
    const slots=pair?['a','b']:['a'];
    for(const option of who.options)option.disabled=!slots.includes(option.value)||!!plan[option.value].avatar;
    if(who.selectedOptions[0]?.disabled)who.value=slots.find(slot=>!plan[slot].avatar)??'a';
    const active=plan[who.value].glance;
    get('eye').hidden=!plan.dressing?.length&&!slots.some(s=>plan[s].glance);
    write(cues,slots.filter(s=>plan[s].glance).map(s=>s.toUpperCase()+' · '+(plan[s].glance.at+1)).join(' / '));
    const available=!plan[who.value].avatar;
    look.disabled=!available||!ready||!plan.dressing?.length;
    write(look,active?'Replace glance here':'Look at selection');
    get('cued').hidden=!active;
    go.disabled=!active||active.at>=frames;
    write(cue,!available?'Cast a built-in performer to direct their gaze.':!active?'One glance per actor.':
      'Frame '+(active.at+1)+' · '+active.span+' frames'+(active.at>=frames?' · Past the end of this cut.':''));
  }
  who.onchange=()=>{sync();span.value=String(plan[who.value].glance?.span??24);};
  look.onclick=()=>{
    if(look.disabled)return;
    const glance=place(selected.selectedIndex,Number(span.value));
    if(glance)change(next=>{next.plan[who.value].glance=glance;});
  };
  go.onclick=()=>seek(plan[who.value].glance.at);
  get('clear').onclick=()=>{
    const slot=who.value;
    change(next=>{delete next.plan[slot].glance;});
    (get('eye').hidden?get('add'):look.disabled?who:look).focus({preventScroll:true});
  };
  return (current,paired,enabled,count)=>{
    if(plan===current&&pair===paired&&ready===enabled&&frames===count)return;
    const previous=plan?.[who.value]?.glance;
    plan=current;pair=paired;ready=enabled;frames=count;
    sync();
    const currentSpan=plan[who.value].glance?.span;
    if(currentSpan&&previous?.span!==currentSpan)span.value=String(currentSpan);
  };
}

export function dressingDesk(panel,change,finish){
  const find=k=>panel.querySelector('[data-dress-'+k+']');
  const map=find('map'),select=find('choice'),place=find('place'),paint=find('paint');
  const zoom=find('zoom');
  const status=find('status'),add=find('add'),copy=find('copy');
  const axes=Array.from(panel.querySelectorAll('[data-dress-value]'));
  let items=[],index=0,drag,gap=0,listKey,marks=[];
  const note=find('note'),apply=find('apply'),reading=find('reading');
  function preview(){
    const draft=stageDirection(setCues(note.value),items);
    apply.disabled=!draft.modified||JSON.stringify(draft.items)===JSON.stringify(items);
    const result=draft.warning||(draft.notes.length?
      (draft.layout&&items.length?'Replace the set with ':'')+draft.notes.join(' · ')+
      (draft.modified?' · '+draft.items.length+' of '+maxDressing:''):
      'No match. Try “Add two ivory chairs on the left.”');
    const hint=note.value.trim()?result:'Only the changes listed here will apply. Your note stays on this device.';
    if(reading.textContent!==hint)reading.textContent=hint;
    return draft;
  }
  note.oninput=preview;
  apply.onclick=()=>{
    const draft=preview();
    if(apply.disabled)return;
    note.value='';
    replace(draft.items,draft.items.length-1);
    note.focus();
    status.textContent='Updated the set. Undo restores the previous arrangement.';
  };
  function refresh(plan,pair){
    if(plan){
      items=plan.dressing??[];gap=pair?plan.gap:0;
      marks=[plan.a.glance,plan.b.glance].flatMap((cue,i)=>cue?[{x:i?gap/2:-gap/2,point:cue.point}]:[]);
      find('transform').hidden=!items.length;
    }
    preview();
    index=Math.max(0,Math.min(index,items.length-1));
    const full=items.length===maxDressing;
    find('tools').hidden=!items.length;
    find('count').textContent=items.length?'· '+items.length:'';
    place.textContent=items.length?'Replace objects with arrangement':'Place arrangement';
    add.disabled=copy.disabled=full;
    const names=items.map(({kind},i)=>(i+1)+' · '+props[kind]);
    if(listKey!==names.join('/')){
      listKey=names.join('/');
      select.replaceChildren(...names.map((name,i)=>new Option(name,i)));
    }
    status.textContent=full?'Limit reached. Remove one object to add another.':'';
    if(!items.length)return;
    const item=items[index];
    select.value=String(index);paint.value=item.paint;
    for(const node of axes){
      const key=node.dataset.dressValue,label=readout(key,item[key]);
      node.value=String(item[key]);
      node.setAttribute('aria-valuetext',label);
      find('read="'+key+'"').textContent=label;
    }
    if(panel.open)plot(map,items,index,gap,centre(),marks);
  }
  const centre=()=>zoom.getAttribute('aria-pressed')==='true'?drag?.focus??items[index]:null;
  zoom.onclick=()=>{
    zoom.setAttribute('aria-pressed',String(!centre()));
    refresh();
  };
  panel.ontoggle=()=>refresh();
  function replace(next,at,source){
    index=at;
    change(n=>{
      if(next.length)n.plan.dressing=next;
      else delete n.plan.dressing;
    },source);
    // A repeat placement can select a new item without changing the scene.
    if(!source)refresh();
  }
  function edit(changes,source){
    const next=items.with(index,{...items[index],...changes});
    replace(next,index,source);
  }
  select.onchange=()=>{index=Number(select.value);refresh();};
  place.onclick=()=>{
    const layout=find('layout').value,next=stageLayout(layout);
    const centre=next.findIndex(p=>!['wall','window','gate'].includes(p.kind));
    replace(next,Math.max(centre,0));
    status.textContent=layouts[layout]+' · '+items.length+' objects. Undo restores the previous set.';
  };
  add.onclick=()=>{
    const item=prop(find('new').value,gap?0:94,-60);
    for(let i=0;i<items.length&&items.some(p=>p.x===item.x&&p.z===item.z);i++)
      item.x=limit('x',item.x>420?-450:item.x+58);
    replace([...items,item],items.length);
    status.textContent='Added '+props[item.kind]+' · '+items.length+' of '+maxDressing+'.';
  };
  copy.onclick=()=>{
    const item=items[index];
    replace([...items,{...item,x:item.x>510?item.x-64:item.x+64}],items.length);
  };
  find('remove').onclick=()=>{
    replace(items.filter((_,i)=>i!==index),index);
    if(!items.length)add.focus();
  };
  paint.onchange=()=>edit({paint:paint.value});
  for(const node of axes){
    node.oninput=()=>edit({[node.dataset.dressValue]:Number(node.value)},node);
    node.onblur=node.onchange=finish;
  }
  function point(event){
    const r=map.getBoundingClientRect();
    const focus=centre(),scale=map.width/r.width;
    const x=(event.clientX-r.left)*scale-origin,z=(event.clientY-r.top)*map.height/r.height;
    return focus?{x:x+focus.x,z:z-282+focus.z,scale:scale/2}:{x:x*2,z:(z-origin)*2,scale};
  }
  map.onpointerdown=event=>{
    if(drag||event.button!==0||!items.length)return;
    const p=point(event);
    let best=-1,distance=40*p.scale;
    for(let i=items.length-1;i>=0;i--){
      const item=items[i],d=Math.hypot(p.x-item.x,p.z-item.z);
      if(d<distance||d===distance&&i===index){best=i;distance=d;}
    }
    if(best<0)return;
    const focus=centre();
    index=best;
    map.setPointerCapture(event.pointerId);
    drag={focus,id:event.pointerId,x:p.x-items[index].x,z:p.z-items[index].z,at:index};
    refresh();
  };
  map.onpointermove=event=>{
    if(!drag||event.pointerId!==drag.id||index!==drag.at||!items[index])return;
    const p=point(event),x=limit('x',p.x-drag.x),z=limit('z',p.z-drag.z);
    if(items[index].x!==x||items[index].z!==z)edit({x,z},map);
  };
  map.onlostpointercapture=event=>{
    if(drag?.id===event.pointerId){drag=null;finish();refresh();}
  };
  return refresh;
}
