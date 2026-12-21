import { aligned } from '../splats/align.mjs';
import { lighting,receive } from '../splats/radiance.mjs';
import { viewer } from '../splats/renderer.mjs';
import { matchedBasis } from './compare.mjs';
import { diagram } from './guide.mjs';

function overhead(canvas,marks,current){
  const {w,h,stroke,station}=diagram(canvas);
  const extent=k=>{
    const values=marks.map(p=>p[k]);
    const a=Math.min(...values),b=Math.max(...values);
    return {mid:(b+a)/2,size:b-a};
  };
  const x=extent('east'),y=extent('north');
  const pixels=Math.min((w-126)/Math.max(.01,x.size),(h-130)/Math.max(.01,y.size));
  const dots=marks.map(p=>[w/2+(p.east-x.mid)*pixels,h/2-(p.north-y.mid)*pixels]);
  for(let i=1;i<dots.length;i++){
    if(marks[i].index===marks[i-1].index+1)stroke([dots[i-1],dots[i]],null,'#54817e',4);
  }
  for(const [i,p] of marks.entries())if(i!==current)station(...dots[i],p.heading*Math.PI/180,false,31);
  station(...dots[current],marks[current].heading*Math.PI/180,true,56);
  return dots;
}
export async function inspect(root){
  const by=name=>root.querySelector('[data-'+name+']');
  const {poses,marks,scale,urls,points}=JSON.parse(root.dataset.values);
  const canvas=by('compare'),map=by('map'),select=by('camera'),wipe=by('wipe'),notice=by('compare-state');
  const {width,height}=canvas;
  const ctx=canvas.getContext('2d');
  const plate=document.createElement('canvas');
  plate.width=width;plate.height=height;
  const still=document.createElement('canvas');
  still.width=width;still.height=height;
  let camera=0,image,dots,gpu,picture=false,problem='',sourceProblem='',loading=false;
  function paint(){
    ctx.fillStyle='#0e1c21';ctx.fillRect(0,0,width,height);
    if(picture)ctx.drawImage(still,0,0);
    if(image){
      const size=picture?width*Number(wipe.value)/100:width;
      if(size>0){
        ctx.save();
        ctx.beginPath();ctx.rect(0,0,size,height);ctx.clip();
        ctx.drawImage(image,0,0,width,height);ctx.restore();
        if(size<width){ctx.fillStyle='#ffcf7b';ctx.fillRect(size-1,0,3,height);}
      }
    }
    wipe.disabled=!image||!picture;
    notice.textContent=problem||sourceProblem||(loading?'Loading this photo…':!picture?'Preparing the model…':'');
  }
  function render(){
    picture=false;
    if(gpu)try{
      gpu.draw(marks[camera],matchedBasis(poses[camera],marks[camera]));
      still.getContext('2d').drawImage(plate,0,0);
      picture=true;
    }catch{problem='The model view needs WebGL 2. The camera map still works.';}
    paint();
  }
  let pending;
  function choose(i){
    camera=(i+poses.length)%poses.length;
    select.value=String(camera);
    dots=overhead(map,marks,camera);
    const n=poses[camera].index,url=urls[n];
    by('view-label').textContent='Gold camera · Photo '+(n+1)+' of '+urls.length+' · Tap a position to inspect it.';
    if(pending){pending.onload=pending.onerror=null;pending.removeAttribute('src');}
    image=null;
    loading=!!url;
    sourceProblem=url?'':'Pin this original again to compare views.';
    render();
    if(!url)return;
    const photo=new Image();
    pending=photo;
    photo.onload=()=>{if(pending===photo){image=photo;loading=false;paint();}};
    photo.onerror=()=>{if(pending===photo){loading=false;sourceProblem='Check the original in your private Library.';paint();}};
    photo.src=url;
  }
  select.addEventListener('change',()=>choose(Number(select.value)));
  by('prev').addEventListener('click',()=>choose(camera-1));
  by('next').addEventListener('click',()=>choose(camera+1));
  wipe.addEventListener('input',paint);
  function slide(event){
    if(wipe.disabled)return;
    const box=canvas.getBoundingClientRect();
    wipe.value=String(Math.round(100*(event.clientX-box.left)/box.width));
    paint();
  }
  canvas.addEventListener('pointerdown',event=>{
    if(wipe.disabled||!event.isPrimary||event.button!==0)return;
    canvas.setPointerCapture(event.pointerId);
    slide(event);
  });
  canvas.addEventListener('pointermove',event=>{if(canvas.hasPointerCapture(event.pointerId))slide(event);});
  map.addEventListener('click',event=>{
    const rect=map.getBoundingClientRect();
    const x=(event.clientX-rect.left)*map.width/rect.width,y=(event.clientY-rect.top)*map.height/rect.height;
    const distances=dots.map(([a,b])=>Math.hypot(a-x,b-y));
    choose(distances.indexOf(Math.min(...distances)));
  });
  choose(0);
  if(!points){problem='Pin the model in this project to see the comparison.';paint();return;}
  try{
    const r=await fetch(points+'&color=sh',{redirect:'error',cache:'no-store'});
    const file=await receive(r);
    gpu=viewer(plate,file.degree?3:2);
    gpu.use(aligned(file.points,scale).data,lighting(file,scale));
    render();
  }catch{
    problem='Check the pinned model and WebGL 2 support, then reopen this pass.';
    paint();
  }
}
