import {blocking,samples,positionAt,actions} from './blocking.mjs';
import {exchange,responses} from './duet.mjs';
import {drawCast} from './cast-drawing.mjs';
import {renderer,setSize} from './paint.mjs';
import {exposures} from './model.mjs';

function authors(container,base,proposal){
  const note=(tag,text)=>{
    const item=document.createElement(tag);
    item.dir='auto';
    item.textContent=text;
    return item;
  };
  const people=proposal.pair.people.map(person=>{
    const link=note('a',person.name+' ↗');
    link.href=base+'/missions/'+proposal.mission+'#task-'+person.task;
    link.target='_blank';link.rel='noopener';
    const box=document.createElement('div');
    box.append(link);
    for(const row of person.directions)
      box.append(note('p',row.label+(row.fixed?' · Creator':'')+' — '+row.text));
    box.append(note('p','Try it — '+person.check));
    return box;
  });
  container.replaceChildren(...people);
}

export function acting({root,get,state,proposals,base,locked,apply,stop,notice}){
  const dialog=root.querySelector('[data-performer]');
  const el=key=>dialog.querySelector('[data-act="'+key+'"]');
  const strip=el('strip'),screen=el('screen'),draw=renderer();
  const sceneKeys=['actor','theme','prop','scenery','partner','motion','ending'];
  const keys=['action','face','flip','x','lift','note','hold','reaction','emotion','turn','across','elevation','angle','holder','still'];
  let source,plan,sheet,index,kind,art,raf,take,edit,proposal;
  const stack=[];
  const pause=()=>{
    cancelAnimationFrame(raf);
    raf=null;
    el('play').textContent='Play';
  };
  function frame(n,position=art?.indices[n]){
    if(!art)return;
    draw(screen,art.clip,art.insert+position,{paper:true});
    for(const [i,b] of Array.from(strip.children).entries())
      b.classList.toggle('current',i===n);
  }
  function play(){
    if(raf){pause();frame(index);return;}
    const start=performance.now();
    let last=-1;
    function tick(now){
      const i=positionAt(art.playback,(now-start)/1000);
      if(last!==i){frame(art.playback.poses[i].key,i);last=i;}
      raf=requestAnimationFrame(tick);
    }
    el('play').textContent='Pause';
    tick(start);
  }
  function remember(){
    stack.push({kind,index,plan:structuredClone(plan),take:{...take}});
    if(stack.length>60)stack.shift();
    el('undo').disabled=false;
  }
  function rememberField(field){
    if(edit!==field){remember();edit=field;}
  }
  function select(i,focus=false){
    pause();
    index=i;
    const row=plan.poses[index];
    el('step').hidden=take.motion==='hold'||index===plan.poses.length-1;
    for(const key of keys){
      if(key==='flip'||key==='turn'||key==='still')el(key).checked=!!row[key];
      else el(key).value=row[key];
    }
    el('heading').textContent='Drawing '+(index+1)+' of '+plan.poses.length;
    edit=null;
    for(const [i,b] of Array.from(strip.children).entries())b.setAttribute('aria-pressed',String(i===index));
    if(focus){
      strip.children[index].focus({preventScroll:true});
      strip.children[index].scrollIntoView({block:'nearest',inline:'nearest'});
    }
    frame(index);
  }
  function readings(){
    el('starter').value=kind;
    el('fps').value=plan.fps;
    for(const key of sceneKeys){
      if(key==='scenery')el(key).checked=take.scenery;
      else el(key).value=take[key];
    }
    if(el('directions'))el('directions').hidden=kind!=='team';
    if(kind==='team'){
      const {turn,answer,advice,change,cut,take:original,conflicts}=proposal.pair;
      el('from').textContent=['Starting direction · '+change,
        'Original turn at drawing '+turn+' · Partner reacts at '+answer+'.',cut,...advice,
        original.scenery&&el('scenery').disabled?'Keeping the backdrop of this action.':''].filter(Boolean).join(' ');
      el('differences').hidden=!conflicts.length;
      el('disputed').textContent=conflicts.map(row=>row.label+' · '+row.team+' from team, '+row.brief+' suggested by brief').join(' / ');
      authors(el('people'),base,proposal);
    }else el('from').textContent=kind==='sheet'?
      'From your exposure sheet. Check the movement matched to each note. Edits here leave the original sheet intact.':
      'Practice sequence. You can replace each pose, move it and change how long it lasts.';
    const buttons=plan.poses.map((row,i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.append(document.createElement('canvas'),document.createElement('span'));
      b.onclick=()=>select(i);
      return b;
    });
    strip.replaceChildren(...buttons);
    select(index);
    render();
  }
  function render(){
    pause();
    const rows=plan.poses;
    const pair=take.partner!=='none';
    el('finish').hidden=take.motion==='hold';
    el('step').hidden=take.motion==='hold'||index===rows.length-1;
    el('second').hidden=!pair;
    el('handover').hidden=take.prop==='none';
    el('meet').hidden=!pair||take.prop==='none'||!rows.some(r=>r.holder==='crossing');
    const out=el('message');
    const {fps}=plan;
    const {frames}=exposures(plan);
    const total=(frames/fps).toFixed(2);
    el('duration').textContent=frames+' frames · '+total+' s';
    el('duplicate').disabled=rows.length>=12;
    el('drop').disabled=rows.length===1;
    el('undo').disabled=!stack.length;
    for(const [i,row] of rows.entries()){
      const b=strip.children[i];
      b.setAttribute('aria-label','Drawing '+(i+1)+', '+actions[row.action]+(pair?' and '+actions[row.reaction]:'')+', '+row.hold+' frames');
      b.lastChild.textContent=(i+1)+' · '+row.hold+'f';
    }
    try{
      art=drawCast(source,plan,take);
      for(const [i,b] of Array.from(strip.children).entries()){
        setSize(b.firstChild,source.size,138);
        draw(b.firstChild,art.clip,art.indices[i]+art.insert,{paper:true});
      }
      const count=art.playback.poses.length;
      el('duration').textContent+=' · '+count+' drawings';
      frame(index);
      out.textContent=art.insert?'Adds '+count+' drawings after your last pose. Your existing art stays in place.':
        'Adds ink, color and pose notes to the desk. Save there to keep the result.';
      if(art.limited)out.textContent+=' Spaced extra drawings to fit the 48-drawing limit. Every key stays on its original frame.';
      if(pair&&take.prop!=='none')out.textContent+=' Set who holds the prop in each drawing. Use a two shot to see the pass.';
      else if(take.prop!=='none')out.textContent+=rows.some(p=>p.action==='catch')?
        ' The prop reaches the hand on the first catch.':' Choose Catch to make the prop fall into the hand.';
    }catch(error){
      art=null;
      out.textContent=error.message;
    }
    el('play').disabled=el('add').disabled=!art;
    screen.hidden=!art;
  }
  function start(next){
    if(next==='team'){
      if(kind)remember();
      kind=next;
      index=0;
      plan=structuredClone(proposal.pair.scene);
      take={...proposal.pair.take,motion:'hold',ending:'still'};
      if(el('scenery').disabled)take.scenery=false;
      readings();
      return;
    }
    const proposed=blocking(next==='sheet'?sheet:samples[next][1]);
    if(kind)remember();
    kind=next;
    index=0;
    plan=responses(proposed);
    if(next==='exchange'){
      exchange(plan);
      if(take.partner==='none')take.partner=take.actor==='pip'?'courier':'pip';
      if(take.prop==='none')take.prop='letter';
    }
    readings();
  }
  function open(requireSheet,team=false){
    if(locked())return;
    stop();
    const current=get('plan').value.trim();
    if(requireSheet&&!current){notice('Enter a timing sheet or choose a proposal.');get('plan').focus();return;}
    const selected=get('pair')?proposals[Number(get('take').value)]:null;
    if(source!==state().clip||sheet!==current||!plan||proposal!==selected){
      proposal=selected;
      if(el('decisions'))el('decisions').open=false;
      source=state().clip;
      sheet=current;
      stack.length=0;
      kind=null;
      plan=null;
      take={actor:'courier',partner:'none',motion:'hold',ending:'still',theme:get('scheme').value,prop:'none',scenery:get('scenery').checked};
      const first=source.poses[0];
      el('scenery').disabled=!!(source.back.length||source.poses.length>1||first.note||
        first.paint.length||first.ink.length||first.hold!==2);
      if(el('scenery').disabled)take.scenery=false;
      el('starter').options[0].disabled=!current;
      setSize(screen,source.size,1140);
      try{start(team?'team':current?'sheet':'catch');}
      catch(error){
        if(requireSheet){notice(error.message);get('plan').focus();return;}
        start('catch');
        el('from').textContent=error.message+' Showing practice poses instead.';
      }
    }else if(team&&kind!=='team'){
      start('team');
    }else if(requireSheet&&kind!=='sheet'){
      try{start('sheet');}catch(error){notice(error.message);get('plan').focus();return;}
    }else readings();
    dialog.showModal();
    dialog.scrollTop=0;
  }
  el('starter').onchange=event=>{
    try{start(event.target.value);}
    catch(error){el('starter').value=kind;el('message').textContent=error.message;}
  };
  for(const key of [...sceneKeys,...keys,'fps']){
    const input=el(key);
    input.oninput=()=>{
      rememberField(input);
      const row=sceneKeys.includes(key)?take:key==='fps'?plan:plan.poses[index];
      row[key]=input.type==='checkbox'?input.checked:
        input.type==='number'||input.type==='range'?input.valueAsNumber:input.value;
      render();
    };
    input.onchange=()=>{edit=null;};
  }
  el('duplicate').onclick=()=>{
    if(plan.poses.length>=12)return;
    remember();
    plan.poses.splice(index,0,{...plan.poses[index]});
    index++;
    readings();
    select(index,true);
  };
  el('meet').onclick=()=>{
    const row=plan.poses[index].holder==='crossing'?index:plan.poses.findIndex(r=>r.holder==='crossing');
    if(row<0)return;
    remember();
    index=row;
    const pose=plan.poses[index];
    if(Object.values(actions).includes(pose.note))pose.note='Reach';
    Object.assign(pose,{action:'reach',reaction:'reach',flip:false,turn:false,x:12,across:-12,
      lift:0,elevation:0,angle:'both'});
    readings();
    el('message').textContent='Hands meet in a two shot at drawing '+(index+1)+'. The timing and expressions are unchanged.';
  };
  el('drop').onclick=()=>{
    if(plan.poses.length<=1)return;
    remember();
    plan.poses.splice(index,1);
    index=Math.min(index,plan.poses.length-1);
    readings();
    select(index,true);
  };
  el('undo').onclick=()=>{
    if(!stack.length)return;
    ({kind,index,plan,take}=stack.pop());
    readings();
  };
  el('exchange').onclick=()=>start('exchange');
  el('reset').onclick=()=>start(kind);
  el('play').onclick=play;
  if(get('pair')){
    get('pair').onclick=()=>open(false,true);
    el('use-brief').onclick=()=>{
      const {patch}=proposal.pair;
      if(!patch)return;
      if(patch.holders&&plan.poses.length!==patch.holders.length){
        el('message').textContent='The number of drawings changed. Set each prop position by hand or reset the team take.';
        return;
      }
      remember();
      if(patch.prop)take.prop=patch.prop;
      if(patch.theme)take.theme=patch.theme;
      if(patch.holders)plan.poses.forEach((row,i)=>{row.holder=patch.holders[i];});
      readings();
      el('message').textContent='Applied suggestions from the brief. Check the drawings or Undo to return.';
    };
  }
  get('direct').onclick=()=>open(false);
  get('direct-sheet').onclick=()=>open(true);
  el('add').onclick=()=>{
    pause();
    if(!art||locked()||source!==state().clip){
      el('message').textContent='Go back and reopen Direct poses to check the current drawing.';
      return;
    }
    apply(art.clip,art.insert);
    if(state().clip!==art.clip)return;
    dialog.close();
    if(get('ghost').getAttribute('aria-pressed')==='true')get('ghost').click();
    get('play').focus();
    notice('Added '+plan.poses.length+' editable drawings. Play, adjust the holds or use Undo to take them back.');
  };
  el('cancel').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{pause();frame(index);});
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  document.addEventListener('visibilitychange',()=>{if(dialog.open&&document.hidden){pause();frame(index);}});
}
