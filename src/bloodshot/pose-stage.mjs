import {bones} from './pose-take.mjs';

const baseColor='#95ebd4',highlight='#ffd487';
const left=[1,3,5,7,9,11,13,15];
import {fitMap} from './pose-adjust.mjs';

export function drawPose(canvas,row,{practice=false,projected,trail,active,mirrored=false}={}){
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
  const unit=Math.max(w,h)/800;
  ctx.clearRect(0,0,w,h);
  ctx.save();
  ctx.lineCap=ctx.lineJoin='round';
  function line(a,b,color,width){
    ctx.beginPath();ctx.lineWidth=width*unit;ctx.strokeStyle=color;
    ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
  }
  function dot(x,y,r,fill){
    ctx.beginPath();ctx.fillStyle=fill;ctx.arc(x,y,r*unit,0,Math.PI*2);ctx.fill();
  }
  if(practice){
    for(let x=0;x<=w;x+=50)line([x,0],[x,h],'#b0d4c316',1.5);
    for(let y=0;y<=h;y+=50)line([0,y],[w,y],'#b0d4c316',1.5);
    line([w*.21,669],[w*.79,669],'#8aa89a80',2);
    ctx.fillStyle='#061b18a0';
    ctx.beginPath();ctx.ellipse(w/2,664,124,15,0,0,Math.PI*2);ctx.fill();
    for(const [i,point] of (trail??[]).entries()){
      ctx.globalAlpha=.12+.5*i/trail.length;
      dot(...point.slice(0,2),3.8,highlight);
    }
    ctx.globalAlpha=1;
  }
  if(row){
    const visible=p=>p[5]>=.65;
    const weight=practice?12:4;
    const accent=k=>k>0&&(left.includes(k)!==mirrored)?highlight:baseColor;
    for(const [a,b] of bones){
      const strong=visible(row[a])&&visible(row[b]);
      const color=strong?accent(b):'#f5856c';
      if(!practice)line(row[a],row[b],'#050c10cc',weight+3);
      if(!strong)ctx.setLineDash([6*unit,6*unit]);
      line(row[a],row[b],color,weight);
      ctx.setLineDash([]);
    }
    row.forEach(([x,y,,,,confidence],i)=>{
      const r=practice?(i===0?35:i<13?13:7):5.5;
      dot(x,y,r+2.5,'#12201f');
      dot(x,y,r,confidence<.65?'#ff8565':accent(i));
      if(practice&&i<13)dot(x,y,i===0?24:5,'#18312e');
    });
  }
  if(projected){
    for(const k of fitMap)if(k!==null){
      const [x,y]=projected[k];
      ctx.beginPath();ctx.arc(x,y,(practice?17:9)*unit,0,Math.PI*2);
      ctx.strokeStyle='#fffdeb';ctx.lineWidth=2*unit;ctx.stroke();
    }
  }
  if(row&&active){
    const [x,y]=row[active];
    ctx.beginPath();ctx.arc(x,y,24*unit,0,Math.PI*2);
    ctx.strokeStyle='#0a1c2b';ctx.lineWidth=9*unit;ctx.stroke();
    ctx.strokeStyle='#ffb44e';ctx.lineWidth=5*unit;ctx.stroke();
  }
  ctx.restore();
}

export async function actorStage(canvas){
  const [T,{GLTFLoader}]=await Promise.all([import('/cast/three.module.js'),import('/figure/GLTFLoader.js')]);
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,30);
  const fill=new T.HemisphereLight(0xfff7ef,0x91a5ba,1.55);
  const key=new T.DirectionalLight(0xffdbac,2.2),rim=new T.DirectionalLight(0x8fdccc,2);
  key.position.set(3,5,4);rim.position.set(-3,2,-4);
  const floor=new T.GridHelper(8,32,0x89988e,0x56695e);
  floor.material.transparent=true;floor.material.opacity=.44;
  scene.add(fill,key,rim,floor);
  let model,mixer,animation,side=false,pose=0,center=new T.Vector3(),span=2.5,width=1.55,depth=1.55;
  const release=node=>{
    node.traverse(v=>{
      v.geometry?.dispose();v.skeleton?.dispose();
      if(v.material)for(const m of [v.material].flat())m.dispose();
    });
  };
  function clear(){
    if(model){
      mixer.stopAllAction();mixer.uncacheRoot(model);
      scene.remove(model);release(model);model=mixer=animation=null;
    }
  }
  function draw(seconds=pose){
    pose=seconds;
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!model||!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,1.5,1350/Math.max(w,h));
    const x=Math.ceil(w*ratio),y=Math.ceil(h*ratio);
    if(canvas.width!==x||canvas.height!==y)renderer.setSize(x,y,false);
    const aspect=w/h;
    const half=.5*Math.max(span,(side?depth:width)/aspect);
    camera.top=half;camera.bottom=-half;
    camera.left=-half*aspect;camera.right=half*aspect;
    camera.position.set(side?5:.1,.53,side?.3:5).add(center);
    camera.lookAt(center);camera.updateProjectionMatrix();
    animation.paused=false;
    mixer.setTime(seconds);
    renderer.render(scene,camera);
  }
  const resize=new ResizeObserver(()=>draw());
  resize.observe(canvas);
  return {
    async show(bytes){
      const manager=new T.LoadingManager();
      manager.setURLModifier(()=>{throw new Error('Use an embedded rig.');});
      const result=await new GLTFLoader(manager).parseAsync(bytes,'');
      clear();
      model=result.scene;
      const clip=result.animations[0];
      scene.add(model);
      mixer=new T.AnimationMixer(model);
      const action=animation=mixer.clipAction(clip);
      action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();
      const bounds=new T.Box3(),box=new T.Box3();
      for(let i=0;i<9;i++){
        mixer.setTime(clip.duration*i/9);
        model.updateMatrixWorld(true);bounds.union(box.setFromObject(model,true));
      }
      bounds.getCenter(center);
      span=Math.max(2.2,bounds.max.y-bounds.min.y+.4);
      width=Math.max(1.55,bounds.max.x-bounds.min.x+.28);
      depth=Math.max(1.55,bounds.max.z-bounds.min.z+.28);
      floor.position.y=bounds.min.y-.02;
      draw();
    },
    draw,
    turn(){side=!side;draw();return side;},
    clear,
    close(){resize.disconnect();clear();release(floor);renderer.dispose();}
  };
}
