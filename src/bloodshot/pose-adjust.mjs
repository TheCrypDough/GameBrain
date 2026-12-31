import {opposite} from './pose-sides.mjs';

export const joints={5:'Left wrist',6:'Right wrist',3:'Left elbow',4:'Right elbow',11:'Left ankle',12:'Right ankle',
  9:'Left knee',10:'Right knee',15:'Left toe',16:'Right toe'};
export const editable=[5,6,3,4,11,12,9,10,15,16];
export const fitMap=[3,4,7,5,8,6,9,10,14,11,15,12,16,null,null,13,17];

export function worstFit(take,projected,selection=editable){
  let peak;
  for(const [i,row] of take.frames.entries()){
    if(!row)continue;
    for(const k of selection){
      const [x,y,,,,v]=row[k];
      if(v<.65)continue;
      const [u,w]=projected[i][fitMap[k]],gap=Math.hypot(x-u,y-w);
      if(!peak||gap>peak.gap)peak={i,k,gap};
    }
  }
  return peak;
}

// The canvas and video both use object-fit:contain. A tap in a side bar
// cannot silently move a joint to the edge of an image.
export function imagePoint({width,height},box,x,y){
  const scale=Math.min(box.width/width,box.height/height);
  if(!scale)return null;
  const u=(x-box.left-box.width/2)/scale+width/2,v=(y-box.top-box.height/2)/scale+height/2;
  return u>=0&&v>=0&&u<width&&v<height?[u,v]:null;
}
export function correction(take,i,k,x,y){
  const row=take.frames[i];
  if(!row||!editable.includes(k)||![x,y].every(Number.isFinite))return;
  const next=[...row[k]];
  next[0]=Math.max(0,Math.min(take.width-1,Math.round(x)));
  next[1]=Math.max(0,Math.min(take.height-1,Math.round(y)));
  next[5]=1;
  const frames=[...take.frames];
  frames[i]=[...row];frames[i][k]=next;
  return {...take,frames};
}

export function correctionDesk(el,{current,original,mirrored,index,move,review,repaint,note,locked}){
  const desk=el('edit'),joint=el('joint'),canvas=el('source'),undo=[];
  for(const id of editable)joint.add(new Option(joints[id],String(id)));
  function chosen(){return Number(joint.value);}
  function mark(){
    const take=current();
    const point=take?.frames[index()]?.[chosen()];
    el('place').textContent=point?joints[chosen()]+' · '+Math.round(point[0])+', '+Math.round(point[1])+' px':
      'No body points here. Step to a neighbouring pose.';
    const blocked=locked()||!point;
    for(const btn of desk.querySelectorAll('[data-offset]'))btn.disabled=blocked;
    el('undo').disabled=locked()||!undo.length;
    return desk.open&&point?chosen():null;
  }
  function replace(x,y){
    if(!desk.open||locked())return;
    const take=original(),i=index(),k=mirrored()?opposite(chosen()):chosen();
    if(mirrored())x=take.width-1-x;
    const next=correction(take,i,k,x,y);
    if(!next)return;
    if(undo.length===80)undo.shift();
    undo.push({i,k,take});
    move(next,i);
  }
  canvas.onclick=e=>{
    if(!desk.open||locked())return;
    const xy=imagePoint(current(),canvas.getBoundingClientRect(),e.clientX,e.clientY);
    if(xy)replace(...xy);
    else note('Tap inside the picture.',true);
  };
  desk.ontoggle=()=>{
    if(!current()||locked())return;
    if(desk.open)review();
    else repaint();
  };
  for(const btn of desk.querySelectorAll('[data-offset]')){
    btn.onclick=()=>{
      const [x,y]=current().frames[index()][chosen()];
      const [dx,dy]=btn.dataset.offset.split(',').map(Number);
      replace(x+dx,y+dy);
    };
  }
  joint.onchange=review;
  el('undo').onclick=()=>{
    if(locked()||!undo.length)return;
    const {take,i,k}=undo.pop();joint.value=String(mirrored()?opposite(k):k);
    move(take,i);
  };
  el('gap').onclick=()=>inspect(peak);
  function inspect(peak){
    if(!peak)return;
    joint.value=String(peak.k);
    review(peak.i);
    note(joints[peak.k]+' · '+Math.round(peak.gap)+' pixels between the trace and the 3D fit at pose '+(peak.i+1)+'. Check the picture before adjusting.');
  };
  let peak;
  return {
    mark,
    inspect(fit,k){
      const focus=worstFit(current(),fit.projection,[k]);
      if(!focus){note(joints[k]+' is hidden or uncertain throughout this section. Check the picture.');return;}
      desk.open=true;
      inspect(focus);
      joint.focus({preventScroll:true});
      canvas.scrollIntoView({block:'center'});
    },
    compare(fit){
      peak=fit&&worstFit(current(),fit.projection);
      el('gap').hidden=!peak;
      if(peak)el('gap').textContent='Largest gap · '+(peak.i+1);
    },
    reset(){desk.open=false;undo.length=0;mark();}
  };
}
