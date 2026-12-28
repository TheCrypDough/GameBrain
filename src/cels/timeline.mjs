import {surface,renderer,setSize} from './paint.mjs';
import {freshPose,between} from './model.mjs';

export function timeline({get,state,seek,apply,notice,stop,play}){
  const draw=renderer();
  const items=[];
  let current=-1;
  function update(){
    const {clip,index,clock,time,running}=state();
    const strip=get('strip');
    const start=clock.poses[index].start;
    get('clock').textContent=`${time+1} / ${clock.frames}f · ${(clock.frames/clip.fps).toFixed(2)} s`;
    get('seek').max=clock.frames;get('seek').value=time+1;
    get('play').setAttribute('aria-label',running?'Pause':'Play');
    get('prev').disabled=index===0;
    get('next').disabled=index===clip.poses.length-1;
    get('left').disabled=index===0;
    get('right').disabled=index===clip.poses.length-1;
    get('remove').disabled=clip.poses.length===1;
    get('tween').disabled=index===clip.poses.length-1;
    if(current!==index||items.length!==clip.poses.length||items[index]?.pose!==clip.poses[index]){
      set('hold',clip.poses[index].hold);
      set('note',clip.poses[index].note);
    }
    if(running&&index===current&&time!==start)return;
    while(items.length>clip.poses.length)items.pop().button.remove();
    for(const {index:i,start,hold} of clock.poses){
      const pose=clip.poses[i];
      let item=items[i];
      if(!item){
        const button=document.createElement('button'),image=surface(1,1),label=document.createElement('span');
        button.onclick=()=>{stop();seek(state().clock.poses[i].start);};
        button.append(image,label);strip.append(button);
        item={image,label,button};items.push(item);
      }
      const {image,label,button}=item;
      button.setAttribute('aria-pressed',i===index);
      if(item.pose!==pose||item.back!==clip.back||item.paper!==clip.paper||item.size!==clip.size){
        setSize(image,clip.size,144);
        draw(image,clip,i,{paper:true});
        Object.assign(item,{pose,back:clip.back,paper:clip.paper,size:clip.size});
      }
      label.textContent=String(i+1).padStart(2,'0')+' · '+hold+'f';
      button.title=`Drawing ${i+1} · frames ${start+1}–${start+hold} ${pose.note}`;
      button.setAttribute('aria-label',button.title);
    }
    if(index!==current){
      const button=items[index].button;
      const diff=button.offsetLeft-strip.scrollLeft;
      if(diff<0||diff+button.offsetWidth>strip.clientWidth)strip.scrollLeft+=diff-(strip.clientWidth-button.offsetWidth)/2;
    }
    current=index;
  }
  function set(key,value){
    get(key).defaultValue=String(value);get(key).value=value;
  }
  function jump(delta){
    stop();
    const {clock,index}=state();
    if(clock.poses[index+delta])seek(clock.poses[index+delta].start);
  }
  get('play').onclick=play;
  get('prev').onclick=()=>jump(-1);
  get('next').onclick=()=>jump(1);
  get('seek').oninput=function(){
    const at=Number(this.value)-1;
    stop();seek(at);
  };
  function change(operation){
    stop();
    const {clip,index:i}=state(),poses=clip.poses.slice();
    try{
      const j=operation(poses,i);
      apply({...clip,poses},j??i);
    }catch(err){notice(err.message);}
  }
  get('add').onclick=()=>change((rows,i)=>{rows.splice(i+1,0,freshPose());return i+1;});
  get('copy').onclick=()=>change((rows,i)=>{rows.splice(i+1,0,{...rows[i]});return i+1;});
  get('remove').onclick=()=>change((rows,i)=>{rows.splice(i,1);return Math.min(i,rows.length-1);});
  const shift=d=>change((rows,i)=>{rows.splice(i+d,0,rows.splice(i,1)[0]);return i+d;});
  get('left').onclick=()=>shift(-1);
  get('right').onclick=()=>shift(1);
  for(const key of ['note','hold'])get(key).onchange=()=>{
    const value=key==='hold'?Number(get(key).value):get(key).value;
    change((rows,i)=>{rows[i]={...rows[i],[key]:value};});
    set(key,state().clip.poses[state().index][key]);
  };
  get('tween').onclick=()=>change((rows,i)=>{
    rows.splice(i+1,0,...between(rows[i],rows[i+1],Number(get('count').value),get('ease').value));
  });
  return {update,jump,set};
}
