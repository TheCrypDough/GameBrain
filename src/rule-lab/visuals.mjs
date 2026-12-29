import {letter} from './boards.mjs';

export function el(tag,css='',text){
  const n=document.createElement(tag);
  if(css)n.className=css;
  if(text!==undefined)n.textContent=text;
  return n;
}
function button(title,task,param=''){
  const b=el('button','',title);
  b.type='button';
  b.dataset.task=task;
  b.dataset.param=param;
  return b;
}
function lamps(value,goal){
  const row=el('div','rl-lights');
  for(const [i,bit] of [...value].entries()){
    const lamp=el('span',bit==='1'?'on':'',bit);
    lamp.title='Light '+(i+1)+(bit==='1'?' is on':' is off');
    if(goal&&bit!==goal[i]){
      lamp.classList.add('diff');
      lamp.title+=' · Needs a flip';
    }
    row.append(lamp);
  }
  return row;
}
function lights({state},{settings,masks},view,actions){
  view.append(el('span','rl-tag','Goal'),lamps(settings.target),el('span','rl-tag','Now'),lamps(state,settings.target));
  masks.forEach((mask,i)=>{
    const b=button(letter(i),'press',letter(i));
    const indexes=[...mask].flatMap((bit,j)=>bit==='1'?[j+1]:[]);
    const desc='Flip '+indexes.join(', ');
    b.setAttribute('aria-label','Switch '+letter(i)+' · '+desc);
    b.append(el('small','',desc));
    actions.append(b);
  });
  actions.append(button('Undo','undo'),button('Start over','clear'));
}
function board({state},{settings,all},view,actions){
  const {width,blocked,start,warning,route,other}=settings;
  const tiles=el('div','rl-tiles');
  tiles.dataset.columns=width;
  const walls=blocked.split(' ');
  for(const cell of all){
    const busy=walls.includes(cell),note=cell===warning;
    const tile=button(cell,'tile',cell);
    tile.disabled=[start,warning,route,other].includes(cell);
    if(!tile.disabled)tile.setAttribute('aria-pressed',String(busy));
    const isPath=state.includes(cell);
    const kind=cell===start?'Start':busy?'Blocked':cell===route?'First move':cell===other?'Other move':'Open';
    if(busy)tile.classList.add('wall');
    if(isPath)tile.classList.add('path');
    if(note)tile.classList.add('warning');
    const tag=busy?'×':cell===start?'●':isPath?state.indexOf(cell):tile.disabled?'◇':'';
    tile.setAttribute('aria-label',[cell,kind,note?'Danger':'',isPath?'Step '+state.indexOf(cell):''].filter(Boolean).join(' · '));
    tile.append(el('small','',tag+(note?' !':'')));
    tiles.append(tile);
  }
  view.append(tiles,el('small','','● Start   ·   × Blocked   ·   ! Danger   ·   Numbers show steps'));
  actions.append(button('To '+route,'go','0'),button('To '+other,'go','1'));
}
function bars(step,trial,view,actions){
  const limit=Math.max(...trial.timeline.flatMap(t=>t.state.map(row=>Math.abs(row.amount))),1);
  const plot=el('div','rl-plot');
  for(const {label,amount} of step.state){
    const line=el('div',amount<0?'short':'');
    const fill=el('progress');
    fill.max=limit;
    fill.value=Math.abs(amount);
    fill.setAttribute('aria-label',label+(amount<0?' · short by ':' · units left ')+Math.abs(amount));
    line.append(el('span','',label),fill,el('strong','',amount));
    plot.append(line);
  }
  view.append(plot);
  trial.timeline.forEach((row,i)=>actions.append(button(row.label,'go',i)));
}
function units({state},trial,view,actions){
  for(const [slot,title] of [['waiting','In line'],['past','Across'],['home','Home']]){
    const row=el('div','rl-party');
    row.append(el('strong','',title));
    for(const who of state[slot])row.append(el('span',who===trial.settings.recall?'chosen':'',who));
    if(!state[slot].length)row.append(el('small','','Empty'));
    view.append(row);
  }
  actions.append(button('At recall','go',trial.timeline.findIndex(s=>s.label==='Recall')),button('At finish','go',trial.timeline.length-1));
}
function rooms({state},{settings,timeline},view,actions){
  const row=el('div','rl-route');
  state.layout.forEach((name,i)=>{
    const n=i+1,label=name==='Optional'?'Detour':name;
    const node=el('div',state.at===n?'here':state.at>n?'done':'',n);
    if(n===state.at)node.setAttribute('aria-current','step');
    node.append(el('strong','',label));
    row.append(node);
  });
  const held=[state.key&&'Key',state.keeps&&settings.keeps,state.reward&&settings.reward].filter(Boolean).join(' · ');
  view.append(row,el('span','rl-tag','Carrying'),el('strong','',held||'Empty'));
  for(const action of ['Resume','Unlock','Restart'])actions.append(button(action,'go',timeline.findIndex(t=>t.label===action)));
}
function gates({state},{settings},view,actions){
  const track=el('div','rl-route');
  state.names.forEach((val,i)=>{
    const badge=el('div',i===state.index?'here':i<state.index?'done':'',val);
    badge.append(el('strong','',i===state.index?'Next':i<state.index?'✓':'·'));
    track.append(badge);
    actions.append(button(val,'cross',val));
  });
  view.append(track,el('strong','','Laps '+state.laps+' · Ignored '+state.ignored+' · Resets '+state.resets));
  actions.append(button('Reset car','cross','R'),button('Undo','undo'));
}
export function draw(trial,position,demo,actions){
  const active=document.activeElement;
  const task=active?.dataset.task,param=active?.dataset.param;
  const restore=actions.contains(active)||demo.contains(active);
  demo.replaceChildren();
  actions.replaceChildren();
  const step=trial.timeline[position];
  demo.dataset.style=trial.style;
  ({lights,board,bars,units,rooms,gates})[trial.style](step,trial,demo,actions);
  const first=position===0;
  for(const child of actions.children){
    if(child.dataset.task==='go')child.setAttribute('aria-pressed',String(String(position)===child.dataset.param));
    if(['clear','undo'].includes(child.dataset.task))child.disabled=first;
    if(child.dataset.task==='undo'&&trial.style==='gates')child.disabled=position<2;
    if(child.dataset.task==='press')child.disabled=position>=48;
    if(child.dataset.task==='cross')child.disabled=position>=24;
  }
  if(restore){
    const next=[...actions.querySelectorAll('button:enabled'),...demo.querySelectorAll('button:enabled')];
    const target=next.find(b=>task===b.dataset.task&&param===b.dataset.param)??next[0];
    target?.focus({preventScroll:true});
  }
  return [step.label,step.line,step.detail,trial.style==='lights'?step.state:''].filter(Boolean).join(' · ');
}
