import {camera,measure} from './editor-checks.mjs';

const $=id=>document.getElementById(id);
const fmt=v=>String(Number(v.toFixed(2)));
function line(ctx,path,color,width=3){
  ctx.beginPath();
  for(const p of path)ctx.lineTo(...p);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}

function map({walls,floors,props,views}){
  const c=$('route'),ctx=c.getContext('2d');
  const {width:w,height:h}=c;
  const path=views.map(v=>[v.eye[0],-v.eye[2]]);
  const points=[...path,...walls.flatMap(v=>[v.a,v.b]),...floors.flatMap(f=>f.points),...props.map(v=>v.at)];
  const span=axis=>{
    const values=points.map(p=>p[axis]),a=Math.min(...values),b=Math.max(...values);
    return [(a+b)/2,Math.max(2,b-a)];
  };
  const [cx,dx]=span(0),[cy,dy]=span(1);
  const s=Math.min((w-128)/dx,(h-108)/dy);
  const xy=([e,n])=>[w*.5+(e-cx)*s,h*.5-(n-cy)*s];
  const track=path.map(xy);
  return i=>{
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#172526';
    for(let x=18;x<w;x+=22)for(let y=18;y<h;y+=22)ctx.fillRect(x,y,3,3);
    ctx.fillStyle='#233538';
    for(const f of floors){
      ctx.beginPath();
      f.points.forEach(p=>ctx.lineTo(...xy(p)));
      ctx.fill();
    }
    for(const p of props){
      ctx.save();ctx.translate(...xy(p.at));ctx.rotate(-p.angle*Math.PI/180);
      ctx.fillStyle='#47605e';ctx.fillRect(-p.width*s/2,-p.depth*s/2,p.width*s,p.depth*s);
      ctx.restore();
    }
    for(const v of walls){
      const a=xy(v.a),b=xy(v.b),d=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const at=x=>a.map((v,i)=>v+(b[i]-v)*s*x/d);
      const stroke=Math.max(3.5,s*v.thickness);
      let start=a;
      for(const door of v.openings){
        const left=at(door.center-door.width/2),right=at(door.center+door.width/2);
        line(ctx,[start,left],'#adc7c0',stroke);
        if(door.kind==='window')line(ctx,[left,right],'#78c9f6',3);
        start=right;
      }
      line(ctx,[start,b],'#adc7c0',stroke);
    }
    const shot=views[i],[px,py]=track[i];
    line(ctx,track,'#8de7c7',4);
    line(ctx,track.slice(0,i+1),'#fffdeb',4);
    const r=132,rot=(shot.heading-90)*Math.PI/180,a=shot.horizontalFov*Math.PI/360;
    ctx.beginPath();ctx.moveTo(px,py);ctx.arc(px,py,r,rot-a,rot+a);ctx.closePath();
    ctx.fillStyle='#ffbe4461';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#f4c878';ctx.stroke();
    ctx.fillStyle='#f4c878';ctx.beginPath();ctx.arc(px,py,12,0,2*Math.PI);ctx.fill();
    ctx.font='600 26px system-ui';ctx.fillText('N ↑',18,37);
  };
}

export function cameraPanel(study,result){
  const render=map(study),last=study.views.length-1;
  const labels={x:'X · cm',y:'Y · cm',z:'Z · cm',yaw:'Yaw · °',pitch:'Pitch · °',roll:'Roll · °',lens:'Lens · mm'};
  const nodes=Object.keys(labels).map(key=>{
    const row=document.createElement('label'),value=document.createElement('span'),name=document.createElement('span');
    const input=document.createElement('input');
    row.className='compare';name.textContent=labels[key];input.type='number';input.step='any';
    input.id='reading-'+key;input.setAttribute('aria-label',labels[key]+' observed');
    input.oninput=()=>{
      result.camera=null;
      $('pose-result').textContent=practice?'Practice only. Try matching the expected numbers.':'Check your reading again after editing.';
      delete $('pose-result').dataset.error;
    };
    row.append(name,value,input);$('fields').append(row);
    return {key,value,input};
  });
  let i=0,expected,practice=false,prior;
  const output=$('pose-result'),help=output.textContent;
  function frame(n){
    i=Math.max(0,Math.min(last,Math.round(n)));
    practice=false;result.camera=null;expected=camera(study.views[i]);
    $('scrub').value=$('frame').value=i;
    $('prev').disabled=i===0;$('next').disabled=i===last;
    $('position').textContent=last?'Studio '+(i+1)+' of '+(last+1)+' · USD '+i+' · '+(i/24).toFixed(2)+' s':'Start camera · USD 0';
    for(const {key,value,input} of nodes){
      value.textContent=fmt(expected[key]);input.value='';
    }
    $('example').textContent='Try a mismatch';
    output.textContent=help;delete output.dataset.error;
    render(i);
  }
  $('scrub').max=$('frame').max=last;
  $('scrub').disabled=$('frame').disabled=!last;
  $('frame').onchange=()=>{
    const n=$('frame').valueAsNumber;
    if(!Number.isInteger(n)||n<0||n>last||n===i){$('frame').value=i;return;}
    frame(n);
  };
  $('scrub').oninput=()=>frame(Number($('scrub').value));
  $('prev').onclick=()=>frame(i-1);$('next').onclick=()=>frame(i+1);
  $('measure').onclick=()=>{
    result.camera=null;
    try{
      const values=Object.fromEntries(nodes.map(({key,input})=>[key,input.valueAsNumber]));
      const delta=measure(expected,values);
      if(!practice)result.camera={frame:i,...delta};
      output.textContent=(practice?'Practice only · ':'')+(delta.within?'Within tolerance.':'Check units, axis directions, parent transforms and lens.')+
        ' Position '+fmt(delta.cm)+' cm · angle '+fmt(delta.degrees)+'° · lens '+fmt(delta.mm)+' mm.';
      if(delta.within)delete output.dataset.error;else output.dataset.error='';
    }catch(e){output.textContent=e.message;output.dataset.error='';}
  };
  $('example').onclick=()=>{
    if(practice){
      frame(i);
      nodes.forEach(({input},n)=>{input.value=prior.fields[n];});
      result.camera=prior.result;
      output.textContent=prior.text;
      if(prior.error)output.dataset.error='';
      prior=null;
      return;
    }
    prior={fields:nodes.map(n=>n.input.value),result:result.camera,
      text:output.textContent,error:output.hasAttribute('data-error')};
    practice=true;
    for(const {input,key} of nodes)input.value=fmt(expected[key]+(key==='x'?10:0));
    $('example').textContent='Leave practice';
    $('measure').click();
  };
  frame(0);
  return ()=>practice?prior.fields.some(Boolean):nodes.some(({input})=>input.value!=='');
}
