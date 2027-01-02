import {cameraAt,changeAngle,suggestAngles} from './ride-reel.mjs';

export function editAngles(get,current,seek){
  const panel=get('angles'),mode=get('edit'),select=get('angle'),list=get('list');
  const remove=get('remove'),undo=get('undo'),plan=get('suggest'),tip=get('tip');
  const title=get('layout'),marks=get('layers');
  const names=new Map([...select.options].map(option=>[option.value,option.textContent]));
  let shots=[],history=[],frames=null;
  function angle(i){
    return mode.checked?cameraAt(shots,i):select.value;
  }
  function show(i){
    if(!mode.checked)return;
    const at=shots.findLastIndex(s=>s.at<=i);
    list.value=shots[at].at===i?String(at):'';
    if(list.selectedIndex<0)list.selectedIndex=0;
    remove.disabled=at<1;
    remove.textContent=at<1?'Opening shot':'Remove cut at '+(shots[at].at+1);
    select.value=shots[at].angle;
  }
  function refresh(){
    const active=mode.checked;
    marks.hidden=!active;
    tip.hidden=!active;
    undo.disabled=!history.length;
    title.textContent=active?'Edit angles · '+shots.length+(shots.length===1?' shot':' shots'):'Edit angles';
    const choice=new Option('Choose a starting frame','');
    choice.disabled=true;
    list.replaceChildren(choice,...shots.map(({at,angle,reason},i)=>
      new Option((at+1)+' · '+names.get(angle)+(reason?' · '+reason:''),i)));
    show(current());
  }
  function remember(){
    history.push({shots,active:mode.checked,single:select.value});
    if(history.length>24)history.shift();
  }
  function apply(next,active=true,single=select.value){
    if(next.length>12){
      panel.open=true;
      tip.textContent='This replay holds 12 shots. Remove a cut before adding another.';
    }else{
      shots=next;
      mode.checked=active;
      select.value=single;
      tip.textContent='Changing Camera cuts at the current frame. Choose a shot to revisit it.';
    }
    refresh();
    seek(current());
  }
  function open(rows){
    frames=rows;
    history=[];
    shots=[];
    mode.checked=false;
    panel.open=false;
    plan.disabled=rows.length<24;
    refresh();
  }
  mode.onchange=()=>{
    if(!shots.length)shots=[{at:0,angle:select.value}];
    apply(shots,mode.checked);
  };
  plan.onclick=()=>{
    remember();
    apply(suggestAngles(frames,0,frames.length-1));
  };
  list.onchange=()=>seek(shots[Number(list.value)].at);
  remove.onclick=()=>{
    const {at}=shots.findLast(shot=>shot.at<=current());
    if(!at)return;
    remember();
    apply(changeAngle(shots,at,null));
  };
  undo.onclick=()=>{
    if(!history.length)return;
    const previous=history.pop();
    apply(previous.shots,previous.active,previous.single);
  };
  select.onchange=()=>{
    if(!mode.checked)return seek(current());
    const next=changeAngle(shots,current(),select.value);
    if(next.length<=12)remember();
    apply(next);
  };
  function close(){
    frames=null;
    history=[];
    shots=[];
    mode.checked=false;
    list.replaceChildren();
  }
  function dispose(){
    close();
    select.onchange=mode.onchange=plan.onclick=list.onchange=remove.onclick=undo.onclick=null;
  }
  return {angle,show,open,close,dispose};
}
