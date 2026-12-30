import {channels,capacity,keysAt,neutral,poseAt} from './poses.mjs';

const expressions={
  relief:{eyesUp:-16,corners:78,brow:-44,lift:18},
  doubt:{eyesUp:42,corners:-48,brow:-83,lift:64},
  resolve:{eyesUp:12,corners:-61,brow:92,lift:-65},
  rest:{eyesUp:0,corners:0,brow:0,lift:0}
};

// The starter is editable immediately and available only on an empty
// action. All coordinates refer to the performer, including the arm side.
function sequence(name,frames){
  const row=(at,pose={})=>[Math.round(at*frames),'smooth',...channels.map(([key])=>pose[key]??0)];
  if(name==='relief')return [
    row(0,{...expressions.doubt,gaze:-45,chin:-5}),
    row(.18,{gaze:34,eyesUp:60,corners:-46,brow:-86,lift:73,chin:-3}),
    row(.34,{gaze:24,eyesUp:12,brow:-35,lift:15,chin:4,turn:8}),
    row(.48,{blink:96,chin:-8,corners:12,turn:6,lean:4}),
    row(.69,{...expressions.relief,turn:7,chin:-3,tilt:5}),
    row(.87,{...expressions.relief,gaze:8,turn:2,chin:1})
  ];
  if(name==='glance')return [
    row(0),row(.13,{gaze:95}),row(.35,{gaze:42,turn:29,tilt:-4,twist:6}),
    row(.55,{gaze:35,turn:33,tilt:-6,twist:16}),row(.87)
  ];
  if(name==='reach')return [
    row(0),row(.17,{gaze:-57,turn:-9,chin:-8}),row(.37,{turn:-18,twist:-6,right:30,curlRight:54}),
    row(.56,{gaze:-20,turn:-20,twist:8,right:64,curlRight:12}),
    row(.72,{turn:-14,twist:7,right:61,curlRight:15}),row(.94)
  ];
  return [
    row(0),row(.19,{blink:100,chin:-7}),row(.31,{chin:16,lean:-10,left:22,right:24,curlRight:62,curlLeft:53}),
    row(.53,{gaze:-50,turn:-22,chin:3,tilt:7,left:12,right:14,curlRight:39,curlLeft:28}),row(.87)
  ];
}

export function editPoses({root,data,names,now,stop,seek,refresh}){
  const panel=root.querySelector('#ac-poses');
  const get=key=>panel.querySelector('[data-pt-'+key+']');
  const title=get('title'),track=panel.querySelector('.pt-track'),status=get('status');
  const ease=get('ease'),add=get('add'),remove=get('remove'),undo=get('undo'),redo=get('redo');
  const copy=get('copy'),paste=get('paste'),relax=get('relax'),count=get('count');
  const starters=panel.querySelector('.pt-starters');
  const faces=panel.querySelectorAll('[data-pt-expression]');
  const controls=channels.map(([key,,,,unit],i)=>({
    field:get('channel="'+key+'"'),read:get('value="'+key+'"'),i,unit
  }));
  const histories=new Map();
  let clipboard,drag,stamp;
  function state(){
    const {index,frames}=now();
    const motion=data.motion;
    if(!histories.has(motion))histories.set(motion,{undo:[],redo:[]});
    const history=histories.get(motion);
    const rows=keysAt(data.poses?.[motion],frames);
    const current=rows.find(row=>row[0]===index);
    const values=poseAt(rows,frames,index).map(Math.round);
    return {index,frames,motion,history,rows,current,values};
  }

  function display(){
    if(panel.hidden)return;
    const {index,frames,motion,history,rows,current,values}=state();
    const fresh=!current,blocked=fresh&&rows.length>=capacity;
    title.textContent=names[motion][0]+' · frame '+(index+1)+' of '+frames;
    starters.hidden=!!rows.length;
    count.textContent=rows.length+' / '+capacity+' keys';
    add.disabled=!!current||blocked;
    add.textContent=current?'On key '+(index+1):'Set key';
    remove.disabled=fresh;
    paste.disabled=!clipboard||blocked;
    relax.disabled=blocked;
    for(const button of faces)button.disabled=blocked;
    undo.disabled=!history.undo.length;
    redo.disabled=!history.redo.length;
    ease.disabled=fresh;ease.value=current?.[1]??'smooth';
    for(const {field,read,i,unit} of controls){
      field.disabled=blocked;
      if(field.valueAsNumber!==values[i])field.value=values[i];
      read.textContent=values[i]+unit;
    }
    const layout=motion+'/'+frames+'/'+rows.map(([n])=>n).join(',');
    if(stamp!==layout){
      stamp=layout;track.replaceChildren();
      for(const [n] of rows){
        const button=document.createElement('button');
        button.type='button';button.textContent=n+1;
        button.dataset.ptSeek=n;button.setAttribute('aria-label','Pose at frame '+(n+1));
        button.onclick=()=>{drag=null;seek(n);};
        track.append(button);
      }
    }
    for(const button of track.children)button.setAttribute('aria-pressed',Number(button.dataset.ptSeek)===index);
    if(blocked)status.textContent='All 12 keys are in use. Jump to a key to edit or remove it.';
    else if(status.dataset.limit)status.textContent='';
    if(blocked)status.dataset.limit='1';else delete status.dataset.limit;
  }

  const remember=(stack,track)=>{
    stack.push(track);if(stack.length>50)stack.shift();
  };
  function install(motion,track){
    stop();
    if(track){
      data.poses??={};data.poses[motion]=track;
    }else if(data.poses){
      delete data.poses[motion];
      if(!Object.keys(data.poses).length)delete data.poses;
    }
    refresh();
  }
  function commit(next,message,channel){
    const {history,motion,frames}=state();
    if(channel===undefined||channel!==drag)remember(history.undo,data.poses?.[motion]);
    drag=channel;
    history.redo.length=0;
    install(motion,next.length?{frames,keys:next}:null);
    status.textContent=message;
  }
  function set(values,curve,channel){
    const {current,index,rows}=state();
    if(!current&&rows.length>=capacity)return;
    const next=rows.filter(row=>row[0]!==index);
    next.push([index,curve??current?.[1]??'smooth',...values]);
    next.sort((a,b)=>a[0]-b[0]);
    commit(next,'Key at frame '+(index+1)+'.',channel);
  }
  function restore(from,to,message){
    const {motion,history}=state();
    if(!history[from].length)return;
    remember(history[to],data.poses?.[motion]);drag=null;
    install(motion,history[from].pop());
    status.textContent=message+' · '+names[motion][0];
  }
  for(const {field,i} of controls){
    field.oninput=()=>{
      const {values,index,motion}=state();
      values[i]=field.valueAsNumber;
      set(values,undefined,motion+'-'+index+'-'+i);
    };
    field.onchange=field.onblur=()=>{drag=null;};
  }
  for(const button of faces)button.onclick=()=>{
    const {values}=state(),choice=expressions[button.dataset.ptExpression];
    set(channels.map(([key],i)=>choice[key]??values[i]));
  };
  for(const button of panel.querySelectorAll('[data-pt-phrase]')){
    button.onclick=()=>{
      const {frames,rows}=state();
      if(rows.length)return;
      const keys=sequence(button.dataset.ptPhrase,frames);
      commit(keys,'Try Play to watch these keys. Undo removes the sequence.');
      const face=button.dataset.ptPhrase==='relief',peak=face?4:2;
      seek(keys[peak][0]);
      track.children[peak].focus({preventScroll:true});
      if(face){
        const closer=root.querySelector('[data-ac-focus]');
        if(closer.getAttribute('aria-pressed')==='false')closer.click();
      }
    };
  }
  add.onclick=()=>set(state().values);
  remove.onclick=()=>{
    const {index,rows}=state();
    commit(rows.filter(row=>row[0]!==index),'Removed key at frame '+(index+1)+'.');
  };
  undo.onclick=()=>restore('undo','redo','Undid pose edit');
  redo.onclick=()=>restore('redo','undo','Redid pose edit');
  ease.onchange=()=>set(state().values,ease.value);
  relax.onclick=()=>set(neutral());
  copy.onclick=()=>{
    stop();
    const {values,current,index,motion}=state();
    clipboard={values,curve:current?.[1]??'smooth'};
    display();status.textContent='Copied '+names[motion][0]+' at frame '+(index+1)+'. Paste at another frame or action.';
  };
  paste.onclick=()=>{if(clipboard)set(clipboard.values,clipboard.curve);};
  return {display,discardHistory(motion){
    histories.delete(motion);drag=null;status.textContent='';
  },open(){
    stop();drag=null;status.textContent='';display();
  }};
}
