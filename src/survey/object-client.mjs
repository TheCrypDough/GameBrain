import { measure } from './draft.mjs';
import { boxLines,onGround } from './frame.mjs';
import { furniture } from '../rooms/plan.mjs';

const describe=({kind,width,depth,height})=>furniture[kind][0]+' · '+
  [width,depth,height].map(v=>v.toFixed(2)).join(' × ')+' m';

// Marks stay in the private floor record. Each accepted base becomes
// one editable furnishing in the plan with an estimated vertical extent.
export function traceFurniture($,record,bases,edit,revisit){
  const points=[],list=$('object-list');
  let proposal,selected=-1,labels='';
  const pending=()=>points.length>0||selected!==-1;
  const prompt=()=>[
    'Mark one front corner on the floor.',
    'Mark the other front corner.',
    'Tap along the back edge at floor level.',
    'Check the highlighted box. Adjust its height below.'
  ][points.length];
  function reset(){
    points.length=0;selected=-1;edit();
  }
  function remove(){
    if(pending())return reset();
    bases.pop();edit();
  }
  list.onchange=()=>{
    const index=list.selectedIndex-1;
    if(pending()||!bases[index])return;
    selected=index;
    const {marks,height,kind}=bases[index];
    $('kind').value=kind;$('height').value=height;
    points.push(...marks);
    revisit(marks);
    edit();
  };
  $('delete-object').onclick=()=>{
    if(selected===-1)return;
    bases.splice(selected,1);
    reset();
  };
  $('kind').onchange=()=>{
    $('height').value=furniture[$('kind').value][3];
    if(pending())edit();
  };
  $('height').oninput=()=>{if(pending())edit();};
  $('back-object').onclick=()=>{points.pop();edit();};
  $('add-object').onclick=()=>{
    if(!proposal)return;
    bases[selected<0?bases.length:selected]=proposal;
    reset();
  };
  function place(frame,m,moving){
    if(!frame)return;
    try{
      onGround(record.report,frame,m);
      if(moving||points.length===3)points[points.length-1]=m;
      else points.push(m);
      edit();
    }catch(error){$('match').textContent=error.message;}
  }
  function choices(draft){
    $('saved-objects').hidden=!bases.length;
    const rows=bases.map(({kind},i)=>(i+1)+' · '+(draft?describe(draft.frame.objects[i]):furniture[kind][0]));
    if(labels!==rows.join('\n')){
      labels=rows.join('\n');
      list.replaceChildren();
      if(rows.length)list.add(new Option('Choose an object',''));
      rows.forEach((text,i)=>list.add(new Option(text,String(i))));
    }
    list.selectedIndex=selected+1;
    list.disabled=pending();
    $('delete-object').hidden=selected===-1;
    $('add-object').textContent=selected===-1?'Add to plan':'Update object';
  }
  function preview(active,draft,input){
    $('object-tools').hidden=!active;
    $('solid-info').textContent=bases.length?bases.length+(bases.length===1?' traced object.':' traced objects.')+
      ' Changing the floor refits the base. Check the heights again.':'';
    if(active)choices(draft);
    proposal=null;
    $('object-size').textContent='';
    let shown=draft;
    if(active&&draft&&points.length===3){
      const candidate={kind:$('kind').value,height:$('height').valueAsNumber,marks:points.slice()};
      const footprints=bases.slice(),index=selected===-1?bases.length:selected;
      footprints[index]=candidate;
      try{
        shown=measure(record,{...input,footprints});
        $('object-size').textContent=describe(shown.frame.objects[index]);
        proposal=candidate;
      }catch(e){$('object-size').textContent=e.message;}
    }
    $('add-object').disabled=!proposal;
    $('back-object').disabled=!points.length;
    return shown;
  }
  function lines(frame){
    const boxes=[],outline=[];
    if(frame)frame.objects.forEach((v,i)=>{
      const chosen=proposal&&i===(selected===-1?bases.length:selected);
      if(chosen||i!==selected)(chosen?outline:boxes).push(...boxLines(frame,v));
    });
    return {boxes,outline};
  }
  return {prompt,place,preview,points,pending,remove,lines,
    active:index=>points.at(-1)?.index===index?points.at(-1):null};
}
