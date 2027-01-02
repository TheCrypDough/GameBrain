import {props} from './stage-dressing.mjs';
import {findAngle,visibility,searchInterval} from './stage-angle.mjs';
import {insertView,cutToObject} from './stage-insert.mjs';

// Preview with the existing WebGL renderer. Returning to the edit,
// even after a failed render, leaves the original monitor and clock.
export function cutawayDesk(dialog,{plan,frame,index,start,select,measure,angles,pose,render,restore,apply}){
  const find=k=>dialog.querySelector('[data-in-'+k+']');
  const object=find('object'),size=find('size'),angle=find('height'),orbit=find('yaw'),time=find('time');
  const view=find('view'),submit=find('apply'),reading=find('read');
  const source=plan.shots[index],local=frame-start,remaining=source.frames-local;
  object.replaceChildren(...plan.dressing.map((item,i)=>new Option((i+1)+' · '+props[item.kind],i)));
  object.selectedIndex=Math.max(0,Math.min(plan.dressing.length-1,select));
  size.value='full';angle.value='high';orbit.value='0';
  const search=find('find'),report=find('result');
  const slider=find('frame'),meter=find('meter'),summary=find('summary'),scan=find('scan'),worst=find('worst');
  // Hold the original world mark while scrubbing, even when a moving
  // object changes size or position. The actual camera does the same.
  const compare=find('compare');
  let other;
  const marks=plan.dressing.map((_,i)=>{try{return measure(i)}catch{return null}});
  let result,chosen,trial,samples,bad,job=0,checking=false;
  function reset(){
    job++;
    cache=null;
    checking=false;
    scan.textContent='Check movement';
    summary.textContent=find('step').textContent='';
    samples=null;
    other=null;
    compare.hidden=worst.hidden=meter.hidden=true;
  }
  function showEstimate(n){
    if(!samples)return;
    const i=n+1-Number(slider.min),item=samples[i];
    const words=item.cause?'Check · '+item.cause:'Clear at sampled points';
    find('step').textContent=words;
    const g=meter.getContext('2d'),width=meter.width/samples.length;
    g.fillStyle='#0b1412';g.fillRect(0,0,meter.width,40);
    samples.forEach(({score},j)=>{
      g.fillStyle=score<1?'#f5b35d':'#74e1bc';
      const height=5+Math.round(score*30);
      g.fillRect(width*j,40-height,Math.max(2,width-2),height);
    });
    g.fillStyle='#fff';
    g.fillRect(width*(i+.5)-2,0,4,40);
    meter.hidden=false;
  }
  function showFrame(){
    const n=slider.valueAsNumber-1;
    const image=render(trial,n);
    if(view.width!==image.width)view.width=image.width;
    if(view.height!==image.height)view.height=image.height;
    const ctx=view.getContext('2d');
    ctx.clearRect(0,0,view.width,view.height);
    ctx.drawImage(image,0,0);
    find('at').textContent='· Frame '+(n+1);
    slider.setAttribute('aria-valuetext','Frame '+(n+1));
    showEstimate(n);
  }
  function failed(){
    reset();
    search.disabled=submit.disabled=scan.disabled=slider.disabled=true;
    view.width=view.width;
    reading.textContent='Could not show that object. Close and check the original shot.';
  }
  function seek(){
    report.hidden=true;
    try{showFrame()}catch{failed()}
  }
  let cache;
  function at(i){
    pose(trial,+slider.min-1+i);
    return angles(object.selectedIndex,(...args)=>visibility(...args,plan,chosen,view.width,view.height,cache));
  }
  function* sampleInterval(count){
    const rows=[];
    for(let i=0;i<count;i++){
      rows.push(at(i)(chosen.yaw,chosen.height));
      yield i+1;
    }
    return rows;
  }
  function showReport(rows,lead=''){
    samples=rows;
    const count=rows.filter(s=>s.score<1).length;
    bad=+slider.min-1+rows.reduce((j,s,i)=>s.score<rows[j].score?i:j,0);
    worst.hidden=!count;
    worst.textContent='Check frame '+(bad+1);
    compare.hidden=!count&&!other;
    compare.textContent=other?'Show '+other.name+' angle':'Compare angles for this cut';
    summary.textContent=lead+(count?count+' of '+rows.length+' frames to check. A shorter amber bar means less was clear.':
      'No obstruction detected in '+rows.length+' frames.')+
      ' Estimate for stage props and built-in performers. Check scenery and imports yourself.';
    showEstimate(slider.valueAsNumber-1);
  }
  function switchAngle(to){
    const previous={name:to.name==='original'?'suggested':'original',rows:samples,height:chosen.height,yaw:chosen.yaw};
    angle.value=to.height;
    orbit.value=to.yaw;
    preview();
    if(submit.disabled)return;
    other=previous;
    showReport(to.rows,(to.name==='original'?'Original':'Suggested')+' angle · ');
  }
  function progress(compareAngles){
    if(checking){
      const before=samples;
      reset();
      if(before)showReport(before);
      return;
    }
    if(!compareAngles)reset();
    const ticket=job,count=+slider.max-Number(slider.min)+1;
    cache=new Map();
    const steps=compareAngles?searchInterval(chosen,samples,at):sampleInterval(count);
    checking=true;
    scan.textContent='Stop check';
    report.hidden=compare.hidden=worst.hidden=true;
    function step(){
      if(job!==ticket||!dialog.open)return;
      const until=performance.now()+10;
      let tick;
      try{
        do{tick=steps.next()}while(!tick.done&&performance.now()<until);
        // Never leave the shared rig on the last frame of a batch.
        pose(trial,slider.valueAsNumber-1);
      }catch{
        reset();
        summary.textContent='Could not check the whole cut. Use Preview to check it by eye.';
        seek();
        return;
      }
      if(!tick.done){
        summary.textContent=(compareAngles?'Compared angles on ':'Checked ')+tick.value+' of '+count+' frames…';
        requestAnimationFrame(step);
        return;
      }
      checking=false;
      cache=null;
      scan.textContent='Check movement';
      if(!compareAngles)showReport(tick.value);
      else if(tick.value)switchAngle({...tick.value,name:'suggested'});
      else showReport(samples,'No better angle found across the whole cut. ');
    }
    requestAnimationFrame(step);
  }
  scan.onclick=()=>progress(false);
  compare.onclick=()=>{if(other)switchAngle(other);else if(samples)progress(true)};
  worst.onclick=()=>{slider.value=bad+1;seek()};
  slider.oninput=seek;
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
    reset();
    report.hidden=true;
    search.disabled=true;
    const all=time.value==='all',first=all?0:local,count=all?source.frames:Number(time.value);
    const yaw=orbit.valueAsNumber;
    find('value').textContent=(yaw>0?'+':'')+yaw+'°';
    submit.disabled=true;
    submit.textContent=all?'Reframe this shot':'Insert cutaway';
    try{
      const target=marks[object.selectedIndex];
      if(!target)throw Error();
      const shot=insertView(source,target,{size:size.value,height:angle.value,yaw});
      const edit=cutToObject(plan.shots,index,shot,first,count);
      if(!edit.shots)throw Error();
      const back=start+first+count;
      const at=slider.valueAsNumber;
      slider.min=start+first+1;
      slider.max=back;
      slider.value=at>=start+first+1&&at<=back?at:frame+1;
      slider.disabled=scan.disabled=false;
      trial={...plan,shots:edit.shots};
      showFrame();
      const end=first+count<source.frames?' · Back at '+(back+1):'';
      reading.textContent='Shot '+(index+1)+' · Frames '+(start+first+1)+'–'+back+end+
        (all?' · Replaces this shot’s camera.':'');
      result=edit.shots;
      chosen=shot;
      search.disabled=false;
      submit.disabled=false;
    }catch{failed()}
  }
  search.onclick=()=>{
    if(checking)reset();
    pose(trial,slider.valueAsNumber-1);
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
  slider.min=1;slider.max=start+source.frames;slider.value=frame+1;
  reset();
  lengths();
  for(const field of [object,size,angle,orbit,time])field.oninput=preview;
  let kept=false;
  find('cancel').onclick=()=>dialog.close();
  submit.onclick=()=>{if(!submit.disabled){kept=true;dialog.close();}};
  dialog.onclose=()=>{
    for(const field of [object,size,angle,orbit,time])field.oninput=null;
    dialog.onclose=search.onclick=find('cancel').onclick=submit.onclick=null;
    reset();
    slider.oninput=scan.onclick=compare.onclick=worst.onclick=null;
    view.width=view.height=1;
    restore();
    if(kept)apply(result);
  };
  dialog.showModal();
  preview();
}
