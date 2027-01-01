import * as T from '../cast/three.module.js';
import {buildActor} from './mesh.mjs';
import {mouth} from '../cast/model.mjs';
import {action} from './action.mjs';

import {lighting} from './recipe.mjs';
export {lighting};

function dispose(root){
  const materials=new Set(),geometry=new Set();
  root.traverse(node=>{
    if(node.isSkinnedMesh)node.skeleton.dispose();
    if(node.material)materials.add(node.material);
    if(node.geometry)geometry.add(node.geometry);
  });
  for(const geo of geometry)geo.dispose();
  for(const mat of materials)mat.dispose();
}

function plinth(){
  const floor=new T.Group();
  const shadow=new T.Mesh(new T.PlaneGeometry(20,20),new T.ShadowMaterial({opacity:.22,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;
  shadow.receiveShadow=true;
  floor.add(shadow);
  const marks=new T.Group();
  floor.add(marks);
  const material=new T.MeshBasicMaterial({color:'#ffffff',opacity:.34,transparent:true,depthWrite:false});
  for(const radius of [.66,.7]){
    const ring=new T.Mesh(new T.RingGeometry(radius,radius+.002,100),material);
    ring.rotation.x=-Math.PI/2;
    marks.add(ring);
  }
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    const tick=new T.Mesh(new T.PlaneGeometry(.004,i%4 ? .023 : .066),material);
    tick.position.set(.68*Math.sin(a),0,.68*Math.cos(a));
    tick.rotation.set(-Math.PI/2,a,0,'YXZ');
    marks.add(tick);
  }
  const contact=new T.Mesh(new T.PlaneGeometry(1.36,1.37),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec2 v;void main(){vec2 p=v-.5;gl_FragColor=vec4(.055,.06,.08,.42*exp(-26.*dot(p,p)));}'
  }));
  contact.rotation.x=-Math.PI/2;
  floor.add(contact);
  return {floor,marks};
}

export function viewer(canvas,lensPass){
  let finish;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.19;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(25,1,.02,30);
  // Fixed scale across all rows and takes. The floor moves only with
  // camera pitch so the nearest foot has space in an overhead run.
  const spanY=2.96;
  const spriteCamera=new T.OrthographicCamera(-spanY/2,spanY/2,spanY,0,.01,30);
  const environment=new T.HemisphereLight();
  const key=new T.DirectionalLight(),rim=new T.DirectionalLight();
  key.position.set(-2.7,4.5,3.2);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias=.004;key.shadow.bias=-.00016;
  Object.assign(key.shadow.camera,{left:-1.6,right:1.6,top:2.55,bottom:-.88,near:.1,far:14});
  key.shadow.camera.updateProjectionMatrix();
  rim.position.set(2.4,3.1,-4.3);
  const {floor,marks}=plinth();
  const black=new T.MeshBasicMaterial({color:'#142029'});
  const carrier=new T.Group();
  scene.add(environment,key,rim,floor,carrier);
  let rig,mixer,clip,span,target,focus=0;
  function clear(){
    if(!rig)return;
    mixer.stopAllAction();
    mixer.uncacheRoot(rig.base);
    carrier.remove(rig.base);
    dispose(rig.base);
    rig=null;
  }
  function build(data){
    clear();
    rig=buildActor(T,data);
    rig.base.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
    carrier.add(rig.base);
    mixer=new T.AnimationMixer(rig.base);
    retime(data);
  }
  function retime(data){
    mixer.stopAllAction();
    mixer.uncacheRoot(rig.base);
    clip=action(T,rig,data);
    mixer.clipAction(clip).setLoop(T.LoopOnce,1).play().clampWhenFinished=true;
    const top=new T.Box3().setFromObject(rig.base,true).max.y;
    span=top+(data.motion==='jump' ? .45 : data.motion==='run' ? .17 : .09);
    target=span*.463;
  }
  function draw(data,{time,yaw,pitch,zoom,guides,ink,shift=0,rise=0,sprite=false,portrait=false,style,jaw,lipWidth=1},size,transparent=false){
    const w=size?.w??Math.max(1,Math.round(canvas.clientWidth*Math.min(2,devicePixelRatio)));
    const h=size?.h??Math.max(1,Math.round(canvas.clientHeight*Math.min(2,devicePixelRatio)));
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const [sky,earth,ambient,main,intensity,rimColor,rimLevel]=lighting[data.light];
    environment.color.setHex(sky);environment.groundColor.setHex(earth);environment.intensity=ambient;
    key.color.setHex(main);key.intensity=intensity;rim.color.setHex(rimColor);rim.intensity=rimLevel;
    mixer.setTime(Math.min(time,clip.duration-.000001));
    if(jaw!==undefined){
      rig.lipFrame.scale.set(...mouth.frame(lipWidth));
      rig.opening.scale.set(...mouth.opening(jaw));
      rig.lower.position.set(...mouth.position(jaw));
      rig.lower.scale.set(...mouth.lower(jaw));
    }
    carrier.position.z=-rig.frame.position.z;
    floor.visible=!transparent;
    marks.visible=guides;
    camera.aspect=w/h;
    const close=zoom>1?(zoom-1)/2:0;
    rig.head.getWorldPosition(camera.position);
    focus=target+(camera.position.y-target)*Math.min(.97,close*1.29);
    const r=(span+.42)*.5/(zoom*Math.tan(camera.fov*Math.PI/360))*Math.max(1,.71/camera.aspect);
    const theta=yaw*Math.PI/180,angle=pitch*Math.PI/180;
    camera.position.set(r*Math.sin(theta)*Math.cos(angle),focus+r*Math.sin(angle),r*Math.cos(theta)*Math.cos(angle));
    camera.lookAt(0,focus,0);
    if(portrait){
      // The glance, hair and headwear all change the limits of a close view.
      // Keep the eight corners of the head bounds inside the camera frustum.
      const bounds=new T.Box3().setFromObject(rig.head,true);
      const center=bounds.getCenter(new T.Vector3());
      center.y-=(bounds.max.y-bounds.min.y)*.075;
      const inverse=camera.quaternion.clone().invert();
      const slope=Math.tan(camera.fov*Math.PI/360);
      let distance=.1;
      for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y]){
        for(const z of [bounds.min.z,bounds.max.z]){
          const offset=new T.Vector3(x,y,z).sub(center).applyQuaternion(inverse);
          const reach=Math.max(Math.abs(offset.y),Math.abs(offset.x)/camera.aspect);
          distance=Math.max(distance,offset.z+1.15*reach/slope);
        }
      }
      camera.position.set(0,0,distance).applyQuaternion(camera.quaternion).add(center);
    }
    if(shift||rise)camera.setViewOffset(w,h,-w*shift,-h*rise,w,h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if(sprite){
      spriteCamera.top=spanY*sprite.pivotY/100;
      spriteCamera.bottom=spriteCamera.top-spanY;
      spriteCamera.updateProjectionMatrix();
      spriteCamera.position.set(6*Math.sin(theta)*Math.cos(angle),6*Math.sin(angle),6*Math.cos(theta)*Math.cos(angle));
      spriteCamera.lookAt(0,0,0);
    }
    const swapped=[];
    if(ink)rig.base.traverse(node=>{
      if(!node.isMesh)return;
      swapped.push([node,node.material]);
      node.material=black;
    });
    try{
      if(lensPass&&style&&!ink&&!sprite){
        finish??=lensPass(renderer);
        scene.background=new T.Color({amber:'#d6a579',graphic:'#cddfe2',frost:'#566990',atelier:'#91a7a5'}[data.light]);
        finish.render(scene,camera,w,h,1,0,style,false);
      }else renderer.render(scene,sprite?spriteCamera:camera);
    }finally{
      scene.background=null;
      for(const [node,material] of swapped)node.material=material;
    }
  }
  return {build,retime,draw,close(release=false){
    clear();finish?.dispose();black.dispose();dispose(floor);key.shadow.dispose();renderer.dispose();
    if(release)renderer.forceContextLoss();
  }};
}
