import {chart} from './chart.mjs';
import {startStage} from './stage.mjs';
import {sound} from './sound.mjs';
import {replay,controls,actions,sites,ports,explain,decks,eventLabel,revealed,resultNames} from './rules.mjs';

export function display(root,choose){
  const one=s=>root.querySelector(s),canvas=one('[data-view]'),fallback=one('[data-chart]');
  const motion=one('[data-still]'),top=one('[data-angle]'),flat=one('[data-flat]'),ready=one('[data-ready]');
  const play=sound(one('[data-sound]'));
  let still=matchMedia('(prefers-reduced-motion: reduce)').matches,fromAbove=false;
  let config,state,points,renderer,mapMode=false;
  const map=chart(fallback),marks=one('[data-marks]');
  function markPorts(){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width)return;
    const ratio=Math.min(devicePixelRatio||1,2),radius=rect.width<450?10:12;
    marks.width=Math.round(rect.width*ratio);marks.height=Math.round(rect.height*ratio);
    const ctx=marks.getContext('2d');
    ctx.scale(ratio,ratio);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+(radius+1)+'px system-ui';
    renderer.positions().forEach(([x,y],i)=>{
      const on=(i===1||i===2)&&state.beacons[i-1]!==null||i===3&&revealed(state);
      y=Math.min(rect.height-radius-7,y+Math.min(53,rect.width*(fromAbove?.11:.072)));
      ctx.lineWidth=1.5;
      ctx.strokeStyle=on?'#ffdfa1':'#b7e2e3';
      ctx.fillStyle=on?'#ffd48a':'#0b2535e8';
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle=on?'#241c12':'#fff5df';
      ctx.fillText(String(i+1),x,y+.5);
    });
  }
  try{renderer=startStage(canvas)}catch{mapMode=true}
  function refresh(){
    canvas.hidden=mapMode;
    fallback.hidden=!mapMode;
    motion.disabled=top.disabled=mapMode;
    motion.textContent=still?'Resume motion':'Pause motion';
    motion.setAttribute('aria-pressed',String(still));
    top.textContent=fromAbove?'Harbor view':'View from above';
    if(flat){flat.hidden=!renderer;flat.textContent=mapMode?'3D view':'Use chart'}
    ready.textContent=mapMode?'Navigation chart':'Live 3D';
    if(!config)return;
    renderer?.set({config,state,fromAbove,still,paused:mapMode||document.hidden});
    marks.hidden=mapMode;
    if(mapMode)points=map.draw(config,state);else markPorts();
  }
  canvas.addEventListener('webglcontextlost',()=>{renderer?.stop();renderer=null;mapMode=true;refresh()});
  motion.onclick=()=>{still=!still;refresh()};
  top.onclick=()=>{fromAbove=!fromAbove;refresh()};
  if(flat)flat.onclick=()=>{mapMode=!mapMode;refresh()};
  function target(event){
    if(!choose||!state)return;
    const box=event.currentTarget.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top;
    const locations=mapMode?points:renderer.positions();
    const distances=locations.map(([a,b])=>Math.hypot(x-a,y-b));
    const d=Math.min(...distances);
    if(d<=Math.max(41,box.width*.117))choose(ports[distances.indexOf(d)]);
  }
  canvas.addEventListener('click',target);
  fallback.addEventListener('click',target);
  const size=new ResizeObserver(refresh);
  size.observe(canvas.parentElement);
  document.addEventListener('visibilitychange',refresh);
  return {
    update(settings,snapshot,last){
      config=settings;state=snapshot;
      const names=sites(config);
      root.querySelectorAll('[data-port]').forEach((el,i)=>{
        el.textContent=names[i].name;
        el.dataset.order=String(i+1);
        el.toggleAttribute('data-lit',(i===1||i===2)&&state.beacons[i-1]!==null||i===3&&revealed(state));
      });
      one('[data-tide]').textContent=state.remaining+(state.remaining===1?' move':' moves');
      one('[data-goal]').textContent=state.status!=='sailing'?resultNames[state.status]:
        state.cargo!==null?'Bring the chart home':revealed(state)?'Retrieve the chart':
          state.beacons.filter(v=>v!==null).length+' / 2 lights';
      refresh();
      if(last){
        play(state.status==='sailing'?last.action:state.status);
        if(!still&&!mapMode)renderer.flash(last);
      }
    }
  };
}

function preferred(state,helm){
  const [left,right]=state.beacons;
  if(state.cargo!==null)return state.cargo===helm?'haven':null;
  if(revealed(state))return state.boats[helm]===3?'recover':'dome';
  if(actions(state,helm).includes('light'))return 'light';
  return right!==null||left===null&&helm===0?'west':'east';
}

export function playGame({root,config,round,helm,order,board,leave,shared}){
  const one=s=>root.querySelector(s),moves=one('[data-moves]'),history=one('[data-history]'),scrub=one('[data-scrub]');
  const stage=display(root,choose),map=sites(config);
  const buttons=[...root.querySelectorAll('[data-helm]')];
  const signal=one('[data-note]');
  let pause=null,locked=false;
  const note=text=>{signal.textContent=text};
  const legal=()=>helm===null||pause!==null?[]:actions(round.state,helm);
  function choose(action){
    if(locked)return;
    if(!legal().includes(action)){
      note(pause!==null?'Return to latest to move.':helm===null?'Take a boat first.':
        action==='dome'?'Light both beacons to raise the observatory.':'Choose a highlighted action.');
      return;
    }
    note('');
    order(helm,action,round.events.length);
  }
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||document.querySelector('dialog[open]')||e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,textarea,select,button,a,summary,dialog,[contenteditable]'))return;
    const action=ports[Number(e.key)-1]||(e.code==='Space'&&legal().find(k=>['light','recover','pass'].includes(k)));
    if(action){e.preventDefault();choose(action)}
  });
  function controlsFor(state){
    const primary=helm===null?null:preferred(state,helm);
    const keys=legal().sort((a,b)=>Number(b===primary)-Number(a===primary));
    const focused=moves.contains(document.activeElement)?document.activeElement.dataset.action:null;
    moves.replaceChildren(...keys.map(key=>{
      const button=document.createElement('button'),cost=document.createElement('small'),label=document.createElement('span');
      button.type='button';
      button.dataset.action=key;
      button.dataset.next=String(primary===key);
      const index=ports.indexOf(key);
      label.textContent=index>0?'Sail to '+map[index].name:controls[key];
      cost.textContent=key==='flare'||key==='pass'?'Free':'1 move';
      button.append(label,cost);
      button.onclick=()=>choose(key);
      button.disabled=locked;
      return button;
    }));
    if(focused)([...moves.children].find(b=>b.dataset.action===focused)||moves.firstElementChild)?.focus({preventScroll:true});
  }
  function render(last){
    const state=pause===null?round.state:replay(config,round.events.slice(0,pause));
    stage.update(config,state,last);
    buttons.forEach((button,i)=>{
      const held=helm===i,occupied=shared&&round.occupied[i]&&!held;
      button.disabled=locked||occupied||pause!==null||state.status!=='sailing';
      button.setAttribute('aria-pressed',String(held));
      button.querySelector('span').textContent=held?'Your boat':occupied?'Crew aboard':'Board';
      button.querySelector('small').textContent=map[state.boats[i]].name+(state.cargo===i?' · Chart':'');
    });
    if(shared){
      one('[data-leave]').hidden=helm===null||round.state.status!=='sailing';
      one('[data-voyage-review]').hidden=round.state.status==='sailing';
    }
    const guide=one('[data-objective]');
    guide.textContent=pause!==null?'Replay · action '+pause:helm===null&&state.status==='sailing'?
      'Choose a boat. Raise the observatory and bring the star chart home.':explain(state,helm??0);
    controlsFor(state);
    const count=round.events.length;
    history.hidden=!count;
    scrub.max=String(count);
    scrub.value=String(pause??count);
    one('[data-step]').textContent=(pause??count)+' of '+count;
    one('[data-live]').disabled=pause===null;
    one('[data-events]').replaceChildren(...round.events.map((event,i)=>{
      const li=document.createElement('li');
      if(i===(pause??count)-1)li.setAttribute('aria-current','step');
      li.textContent=eventLabel(config,event);
      return li;
    }));
  }
  buttons.forEach((button,i)=>button.onclick=()=>{
    if(locked||pause!==null||helm===i)return;
    note('');
    if(shared&&helm!==null){note('Leave your current boat first.');return}
    board(i);
  });
  if(shared)one('[data-leave]').onclick=()=>{if(!locked)leave()};
  scrub.oninput=()=>{pause=Number(scrub.value);render()};
  one('[data-live]').onclick=()=>{pause=null;note('');render()};
  render();
  return {
    note,
    busy(value){
      locked=value;
      root.setAttribute('aria-busy',String(value));
    },
    update(next,seat,reset=false){
      const changed=next.events.length!==round.events.length;
      const repaint=reset||changed||helm!==seat||String(round.occupied)!==String(next.occupied);
      const last=changed&&pause===null&&!reset?next.events.at(-1):null;
      if(reset){pause=null;note('')}
      if(changed&&pause!==null)note('New moves arrived. Return to latest when ready.');
      round=next;helm=seat;
      if(repaint)render(last);
    }
  };
}
