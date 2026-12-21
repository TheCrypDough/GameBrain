import {joinSpaces,court,doors} from './join.mjs';
import {diagram} from './join-map.mjs';

const label=d=>d.toFixed(2)+' m';
const compass=['east','northeast','north','northwest','west','southwest','south','southeast'];
const direction=value=>compass[(Math.round(value/45)+16)%8];
const selection=async(url,signal)=>{
  const r=await fetch(url,{signal,cache:'no-store',redirect:'error'});
  if(!r.ok)throw Error();
  return r.json();
};

export function connectSpaces($,{path,current,apply,before}){
  const modal=$('connect-dialog'),result=$('join-report'),other=$('other');
  const preview=$('join-preview'),use=$('use-join'),ack=$('join-ack');
  const doorsFor=k=>$('door-'+k),sideFor=k=>$('side-'+k);
  let base,next,pair,load,list;

  function clear(){
    use.disabled=true;pair=null;
    ack.checked=false;$('ack-line').hidden=true;
    $('join-trim').textContent=$('join-warn').textContent='';
    result.textContent='';result.classList.remove('rm-trouble');
    diagram(preview,null);
  }
  function show(){
    clear();
    if(!next)return;
    try{
      pair=joinSpaces(base,next,{a:doorsFor('a').value,b:doorsFor('b').value,
        sideA:Number(sideFor('a').value),sideB:Number(sideFor('b').value),
        intoA:$('direction').value==='intoA',depthA:$('depth-a').valueAsNumber,depthB:$('depth-b').valueAsNumber});
      diagram(preview,pair);
      const {frame,review:r}=pair;
      const changed=r.omittedA+r.omittedB+r.clipped+r.replaced;
      $('join-trim').textContent='Turn B '+Number(frame.turn.toFixed(1))+'° · opening '+label(r.width)+' wide, '+label(r.height)+' high. '+
        (changed?'Omit '+r.omittedA+' objects from A and '+r.omittedB+' from B. Trim '+r.clipped+' shapes. Replace '+r.replaced+' other openings on B’s wall.':
          'Both halves fit without removing other openings or objects.');
      $('ack-line').hidden=!changed||!r.pass;
      if(!r.pass){
        const hit=r.walkHit||r.cameraHit;
        result.textContent=(hit?'Blocked at frame '+(hit.frame+1)+' by '+hit.id+'. ':'The walk misses its mark. ')+
          'Shorten the approach or move the obstacle in its own layout.';
        result.classList.add('rm-trouble');return;
      }
      use.disabled=!!changed;
      result.textContent='6 seconds · 144 clear frames. A standing player can follow the camera.';
      if(r.issues.length)$('join-warn').textContent='Check the other openings too. '+r.issues[0];
    }catch(e){
      pair=null;result.classList.add('rm-trouble');
      result.textContent=e.message;
    }
  }
  function sides(k){
    const door=doors(k==='a'?base:next).find(v=>v.id===doorsFor(k).value);
    const menu=sideFor(k);menu.replaceChildren();
    if(!door)return;
    for(const side of [door.side,-door.side]){
      const face=direction(door.angle+90*side);
      menu.add(new Option('To the '+face,String(side)));
    }
  }
  function populate(k,plan){
    const menu=doorsFor(k);
    menu.replaceChildren(...doors(plan).map((d,i)=>new Option((i+1)+' · '+label(d.width)+' × '+label(d.height)+
      ' · '+d.center.map(v=>Number(v.toFixed(1))).join(', '),d.id)));
    sides(k);
  }
  async function choose(){
    clear();next=null;
    load?.abort();
    const controller=new AbortController();
    load=controller;
    const id=other.value;
    doorsFor('b').replaceChildren();sideFor('b').replaceChildren();
    result.textContent='Loading the other space…';
    try{
      const plan=id==='court'?court():await selection(path+'/joins/'+id,controller.signal);
      if(load!==controller)return;
      next=plan;populate('b',next);show();
    }catch{
      if(load===controller)result.textContent='Check your connection and select an available layout again.';
    }
  }
  $('connect').onclick=async()=>{
    const state=current();
    if(state.saving){$('connect-info').textContent='Finish the save first.';return;}
    if(!doors(state.plan).length){
      $('connect-info').textContent='In Plan choose Door and tap a wall. Save a plan with a doorway for the other space too.';
      return;
    }
    before();
    base=state.plan;
    $('connect-info').textContent='';
    $('here').textContent=base.name;
    populate('a',base);
    if(state.selected&&doors(base).some(d=>d.id===state.selected)){doorsFor('a').value=state.selected;sides('a');}
    other.replaceChildren(new Option('Lantern court · practice','court'));
    $('direction').value='intoA';$('depth-a').value='2.6';$('depth-b').value='4.4';
    modal.showModal();modal.scrollTop=0;
    choose();
    const controller=new AbortController();
    list=controller;
    try{
      const values=await selection(path+'/joins',controller.signal);
      if(list!==controller)return;
      for(const v of values)if(v.id!==state.saved?.id)
        other.add(new Option(v.place+' · '+v.name+' · v'+v.revision,v.id));
    }catch{
      if(list===controller)$('join-warn').textContent='Saved layouts unavailable. The practice space still works.';
    }
  };
  modal.onclose=()=>{
    load?.abort();list?.abort();
    load=list=base=next=pair=null;
  };
  $('close-join').onclick=()=>modal.close();
  other.onchange=choose;
  for(const key of ['a','b']){
    doorsFor(key).onchange=()=>{sides(key);show();};
    sideFor(key).onchange=show;
    $('depth-'+key).oninput=show;
  }
  $('direction').onchange=show;
  ack.onchange=()=>{use.disabled=!ack.checked||!pair?.review.pass;};
  use.onclick=()=>{
    const state=current();
    if(!pair?.review.pass||!$('ack-line').hidden&&!ack.checked)return;
    if(state.plan!==base||state.saving){
      clear();result.textContent='The plan changed. Reopen the door match.';return;
    }
    const plan=pair.plan;
    modal.close();
    apply(plan);
  };
}
