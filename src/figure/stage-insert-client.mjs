import {props} from './stage-dressing.mjs';
import {findAngle} from './stage-angle.mjs';
import {insertView,cutToObject} from './stage-insert.mjs';

// Preview with the existing WebGL renderer. Returning to the edit,
// even after a failed render, leaves the original monitor and clock.
export function cutawayDesk(dialog,{plan,frame,index,start,select,measure,angles,render,restore,apply}){
  const find=k=>dialog.querySelector('[data-in-'+k+']');
  const object=find('object'),size=find('size'),angle=find('height'),orbit=find('yaw'),time=find('time');
  const view=find('view'),submit=find('apply'),reading=find('read');
  const source=plan.shots[index],local=frame-start,remaining=source.frames-local;
  object.replaceChildren(...plan.dressing.map((item,i)=>new Option((i+1)+' · '+props[item.kind],i)));
  object.selectedIndex=Math.max(0,Math.min(plan.dressing.length-1,select));
  size.value='full';angle.value='high';orbit.value='0';
  const search=find('find'),report=find('result');
  let result,chosen;
  function lengths(){
    time.replaceChildren();
    const choice=(n,label)=>{
      if(cutToObject(plan.shots,index,source,local,n).shots)time.add(new Option(label,n));
    };
    for(const n of [12,24,6,48,3])if(remaining>n)choice(n,n+' frames · '+(n/24)+' s');
    if(local)choice(remaining,'To the cut · '+remaining+' frames');
    time.add(new Option('Entire shot · '+source.frames+' frames','all'));
  }
  function preview(){
    report.hidden=true;
    search.disabled=true;
    const all=time.value==='all',first=all?0:local,count=all?source.frames:Number(time.value);
    const yaw=orbit.valueAsNumber;
    find('value').textContent=(yaw>0?'+':'')+yaw+'°';
    submit.disabled=true;
    submit.textContent=all?'Reframe this shot':'Insert cutaway';
    try{
      const target=measure(object.selectedIndex);
      const shot=insertView(source,target,{size:size.value,height:angle.value,yaw});
      const trial=cutToObject(plan.shots,index,shot,first,count);
      if(!trial.shots)throw Error();
      const image=render({...plan,shots:trial.shots});
      view.width=image.width;view.height=image.height;
      view.getContext('2d').drawImage(image,0,0);
      const back=start+first+count;
      const end=first+count<source.frames?' · Back at '+(back+1):'';
      reading.textContent='Shot '+(index+1)+' · Frames '+(start+first+1)+'–'+back+end+
        (all?' · Replaces this shot’s camera.':'');
      result=trial.shots;
      chosen=shot;
      search.disabled=false;
      submit.disabled=false;
    }catch{
      view.width=view.width;
      reading.textContent='Could not show that object. Close and check the original shot.';
    }
  }
  search.onclick=()=>{
    const best=angles(object.selectedIndex,(...args)=>findAngle(...args,plan,chosen,view.width,view.height));
    if(best.score>best.initial){
      angle.value=best.height;orbit.value=best.yaw;
      preview();
    }
    report.hidden=false;
    report.textContent=(best.score>best.initial?'Found a clearer angle. ':
      best.score===1?'No obstruction detected. ':'Try moving the object or the cast. ')+
      'Estimate for this frame, using stage objects and built-in performers.';
  };
  lengths();
  for(const field of [object,size,angle,orbit,time])field.oninput=preview;
  let kept=false;
  find('cancel').onclick=()=>dialog.close();
  submit.onclick=()=>{if(!submit.disabled){kept=true;dialog.close();}};
  dialog.onclose=()=>{
    for(const field of [object,size,angle,orbit,time])field.oninput=null;
    dialog.onclose=search.onclick=find('cancel').onclick=submit.onclick=null;
    view.width=view.height=1;
    restore();
    if(kept)apply(result);
  };
  dialog.showModal();
  preview();
}
