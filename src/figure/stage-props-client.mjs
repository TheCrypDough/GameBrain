import {placeActions} from './choice-layout.mjs';
import {footprint,walkMap,withChoices} from './stage-floor.mjs';
import {props,prop,layouts,maxDressing,stageLayout,distances,gameRoles,responses} from './stage-dressing.mjs';
import {setCues,stageDirection} from './set-direction.mjs';

const limit=(key,value)=>Math.min(distances[key][2],Math.max(distances[key][1],Math.round(value)));
const readout=(key,n)=>n+(key==='scale'?'%':key==='yaw'?'°':' cm');
const origin=332;

function plotFloor(g,items,floor){
  g.save();
  const unit=50;
  g.beginPath();g.rect(origin-2.75*unit,origin-1.65*unit,5.5*unit,3.3*unit);
  g.fillStyle='#acdfff10';g.fill();
  g.strokeStyle='#8ec8f0';g.lineWidth=2;g.setLineDash([7,6]);g.stroke();g.setLineDash([]);
  for(const item of items){
    if(!item.role)continue;
    const {x,z,a,hx,hz,round}=footprint(item);
    g.save();g.translate(origin+x*unit,origin+z*unit);g.rotate(-a);
    g.beginPath();
    if(round)g.arc(0,0,hx*unit,0,Math.PI*2);
    else g.rect(-hx*unit,-hz*unit,2*hx*unit,2*hz*unit);
    g.fillStyle='#ed988446';g.fill();g.strokeStyle='#fa9982';g.lineWidth=3;g.stroke();g.restore();
  }
  for(const side of ['left','right']){
    const {to:[x,z],face}=floor.routes[side];
    g.strokeStyle=side==='left'?'#ffc36b':'#7bf6e8';g.lineWidth=4;
    if(face){
      g.beginPath();g.moveTo(origin+x*unit,origin+z*unit);
      g.lineTo(origin+face[0]*unit,origin+face[1]*unit);g.stroke();
    }
    g.beginPath();g.arc(origin+x*unit,origin+z*unit,24,0,Math.PI*2);g.stroke();
  }
  g.restore();
}

function plot(canvas,items,selected,gap,focus,marks,floor){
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
  if(floor)plotFloor(g,items,floor);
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

export function dressingDesk(panel,change,finish,timeline){
  const find=k=>panel.querySelector('[data-dress-'+k+']');
  const map=find('map'),select=find('choice'),place=find('place'),paint=find('paint');
  const zoom=find('zoom');
  const status=find('status'),add=find('add'),copy=find('copy');
  const axes=Array.from(panel.querySelectorAll('[data-dress-value]'));
  let items=[],index=0,drag,gap=0,listKey,marks=[];
  const left=find('target-left'),right=find('target-right'),placed=find('placed'),trial=find('try');
  const suggest=find('suggest');
  let placement;
  function resetPlacement(){
    placed.textContent='';
    trial.hidden=true;
  }
  left.onchange=right.onchange=resetPlacement;
  find('pair').onclick=()=>{
    resetPlacement();
    try{
      const result=placeActions(items,!!gap,gap,{left:left.value,right:right.value});
      if(result.notes.length)replace(result.items,result.items.findIndex(o=>o.role==='left'));
      const matches=(role,kind)=>items.some(piece=>piece.role===role&&piece.kind===kind);
      if(!matches('left',left.value)||!matches('right',right.value))throw Error('Finish the current edit and try again.');
      placed.textContent=result.notes.length?result.notes.join(' ')+(gap?' Both performers can reach both choices.':' Both paths are open.')+
        ' Undo restores the previous set.':'Already in place. Both paths are open.';
      trial.hidden=false;
    }catch(err){placed.textContent=err.message;}
  };
  trial.onclick=()=>panel.querySelector('[data-fs-play-floor]').click();
  suggest.onclick=()=>{
    const next=withChoices(items,!!gap,gap);
    if(!next){
      warning.hidden=false;
      warning.textContent='Place a piece of scenery on each side near the playable floor, or choose a room arrangement.';
      return;
    }
    replace(next,next.findIndex(o=>o.role==='left'));
    panel.querySelector('[data-fs-play-floor]').focus({preventScroll:true});
  };
  const response=find('response'),duration=find('duration'),here=find('here'),replay=find('replay');
  let frames=0;
  const cue=(at,span)=>edit({cue:{at,span}});
  duration.onchange=()=>cue(items[index].cue.at,Number(duration.value));
  here.onclick=()=>cue(timeline.frame(),items[index].cue.span);
  replay.onclick=()=>{
    const {at,span}=items[index].cue;
    timeline.play(at,at+span);
  };
  response.onchange=()=>{
    const item={...items[index]};
    if(response.value==='film')item.cue={at:timeline.frame(),span:24};
    else delete item.cue;
    if(response.value==='none')delete item.response;
    else item.response=response.value;
    replace(items.with(index,item),index);
  };
  const role=find('role'),warning=find('blocked'),path=find('path');
  let floor;
  function roleNote(item){
    const role=item.role;
    let text=!role?'Scenery lets players pass through. Use Walk around to block the floor, or send players to an object for a choice.':
      role==='block'?'Players walk around this footprint. This also applies to lifted objects.':
      'Players approach this '+props[item.kind].toLowerCase()+' for the '+role+' choice. Edit the action and result in Try a choice.';
    if(floor)text+=' Blue outline shows the floor. Gold marks the left action and mint the right'+(gap?' for actor A.':'.');
    const linked=items.filter(o=>o.role==='left'||o.role==='right');
    suggest.hidden=!!linked.length;
    if(linked.length){
      const describe=side=>props[items.find(o=>o.role===side)?.kind]??'Open floor';
      text='Left · '+describe('left')+' / Right · '+describe('right')+'. '+text;
    }
    if(path.textContent!==text)path.textContent=text;
  }
  role.onchange=()=>{
    const use=role.value;
    const next=items.map((item,i)=>{
      if(i!==index){
        if(use==='block'||item.role!==use)return item;
        const other={...item,role:'block'};
        if(other.response==='detail')delete other.response;
        return other;
      }
      const copy={...item};
      if(copy.response==='detail'&&!['left','right'].includes(use))delete copy.response;
      if(use==='scenery')delete copy.role;
      else copy.role=use;
      return copy;
    });
    replace(next,index);
  };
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
      frames=plan.shots.reduce((total,shot)=>total+shot.frames,0);
      marks=[plan.a.glance,plan.b.glance].flatMap((cue,i)=>cue?[{x:i?gap/2:-gap/2,point:cue.point}]:[]);
      find('transform').hidden=!items.length;
      floor=walkMap(items,pair,gap);
      const stamp=JSON.stringify([gap,items]);
      if(stamp!==placement){
        resetPlacement();
        placement=stamp;
        left.value=items.find(o=>o.role==='left')?.kind??'';
        right.value=items.find(o=>o.role==='right')?.kind??'';
      }
      panel.querySelector('[data-fs-play-floor]').hidden=!floor&&!items.some(o=>o.response&&o.response!=='film');
      warning.hidden=true;
    }
    preview();
    index=Math.max(0,Math.min(index,items.length-1));
    const full=items.length===maxDressing;
    find('tools').hidden=!items.length;
    find('count').textContent=items.length?'· '+items.length:'';
    place.textContent=items.length?'Replace objects with arrangement':'Place arrangement';
    add.disabled=copy.disabled=full;
    const names=items.map(({kind,role},i)=>(i+1)+' · '+props[kind]+(role?' · '+gameRoles[role]:''));
    if(listKey!==names.join('/')){
      listKey=names.join('/');
      select.replaceChildren(...names.map((name,i)=>new Option(name,i)));
    }
    status.textContent=full?'Limit reached. Remove one object to add another.':'';
    if(!items.length)return;
    const item=items[index];
    select.value=String(index);paint.value=item.paint;
    role.value=item.role??'scenery';roleNote(item);
    const motion=responses[item.kind];
    find('action').hidden=!motion;
    response.querySelector('[value=detail]').disabled=!['left','right'].includes(item.role);
    response.value=item.response??'none';
    find('cue').textContent=motion?motion.label+(item.cue?'':item.response?' Watch or skip to test it.':' Choose when it moves.'):'';
    find('timing').hidden=!item.cue;
    if(item.cue){
      const {at,span}=item.cue;
      duration.value=String(span);
      replay.disabled=at>=frames;
      find('when').textContent='Frames '+(at+1)+'–'+(at+span)+' · '+(at>=frames?'Past the end of the cut. Move the start or extend the shot.':
        at+span>frames?'This cut ends during the move.':'Pause on another frame and choose Start here to move it.');
    }
    for(const node of axes){
      const key=node.dataset.dressValue,label=readout(key,item[key]);
      node.value=String(item[key]);
      node.setAttribute('aria-valuetext',label);
      find('read="'+key+'"').textContent=label;
    }
    if(panel.open)plot(map,items,index,gap,centre(),marks,floor);
  }
  const centre=()=>zoom.getAttribute('aria-pressed')==='true'?drag?.focus??items[index]:null;
  zoom.onclick=()=>{
    zoom.setAttribute('aria-pressed',String(!centre()));
    refresh();
  };
  panel.ontoggle=()=>refresh();
  function replace(next,at,source){
    warning.hidden=true;
    try{
      if(next.some(item=>item.role)){
        walkMap(next,!!gap,gap);
        if(gap)walkMap(next,true,gap,'b');
      }
    }catch(error){
      refresh();warning.textContent=error.message;warning.hidden=false;
      return;
    }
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
  select.onchange=()=>{warning.hidden=true;index=Number(select.value);refresh();};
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
    const copy={...item,x:item.x>510?item.x-64:item.x+64};
    delete copy.role;
    delete copy.response;
    delete copy.cue;
    replace([...items,copy],items.length);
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
