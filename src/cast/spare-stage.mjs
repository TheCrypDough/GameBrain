import * as T from './vendor/three.module.js';
import { weather } from './spare-weather.mjs';
import { coat } from './spare-coat.mjs';
import { cabin } from './spare-cabin.mjs';
import { props } from './spare-props.mjs';
import { shot, rate, pulse, line } from './spare-clock.mjs';

// Combine small fixed parts by finish once. Glass, rain, drops, lit dials
// and moving parts retain their own materials or transforms.
function combine(root) {
  const bins=new Map();
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!o.isMesh||!o.material.isMeshStandardMaterial||o.material.transparent||
       !o.castShadow||!o.geometry.index)return;
    if(!bins.has(o.material))bins.set(o.material,[]);
    bins.get(o.material).push(o);
  });
  for(const [m,parts] of bins) {
    if(parts.length<3) continue;
    const geo=new T.BufferGeometry();
    const total=parts.reduce((n,o)=>n+o.geometry.attributes.position.count,0);
    for(const field of ['position','normal','uv']) {
      const count=field==='uv'?2:3;
      geo.setAttribute(field,new T.BufferAttribute(new Float32Array(count*total),count));
    }
    const indices=[];
    let offset=0;
    for(const part of parts){
      const g=part.geometry;
      g.applyMatrix4(part.matrixWorld);
      for(const field of ['position','normal','uv']) {
        const a=g.attributes[field];geo.attributes[field].array.set(a.array,offset*a.itemSize);
      }
      for(const n of g.index.array)indices.push(n+offset);
      offset+=g.attributes.position.count;
      part.removeFromParent();g.dispose();
    }
    geo.setIndex(indices);
    const mesh=new T.Mesh(geo,m);mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  }
}

function focus(scene,color,energy,from,to,width) {
  const spot=new T.SpotLight(color,energy,6,width,.72,1.82);
  spot.position.set(...from);
  spot.target.position.set(...to);
  spot.castShadow=true;
  spot.shadow.mapSize.set(768,768);
  spot.shadow.bias=-.00027;
  spot.shadow.normalBias=.004;
  spot.shadow.camera.near=.16;
  scene.add(spot,spot.target);
}

function signal(radio,frame,second=false) {
  const dx=frame-(second?pulse:line);
  const power=dx>=0 && (second ? dx<4 || dx>=7&&dx<12 : dx<17) ? 1 : .019;
  radio.lamp.color.setRGB(.11+power,.012+.28*power,.003+.019*power);
  radio.halo.material.opacity=.075+1.17*power;
  radio.halo.scale.setScalar(.167+.18*power);
}

export function spareStage(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.04;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(44,16/9,.047,125);
  scene.background=new T.Color(0x071418);
  scene.fog=new T.FogExp2(0x284354,.046);
  const p=props();
  const air=weather(scene,p),desk=cabin(scene,p),wall=coat(scene,p);
  scene.add(new T.HemisphereLight(0x97c9f7,0x9d6140,.76));
  focus(scene,0x94deff,12,[-.13,2.24,-2.05],[.18,1,-.98],1.16);
  focus(scene,0xffcf8e,6.71,[1.52,2.73,1.02],[.03,1.38,2.48],1.02);
  const edge=new T.PointLight(0x7ecbf3,3.1,3.2);
  edge.position.set(-1.17,1.61,2.12);
  const lamp=new T.PointLight(0xffa849,.064,.98);
  lamp.position.set(.148,1.176,-.914);
  const bounce=new T.PointLight(0xffca8b,1.57,2.48,1.78);
  bounce.position.set(-.213,1.692,-.145);
  const fill=new T.PointLight(0x8ddaff,2.37,3.42);
  fill.position.set(1.28,1.802,.396);
  scene.add(edge,lamp,bounce,fill);
  combine(scene);
  const {sin,cos,PI}=Math;
  function frame(number,outcome,cut=false) {
    const t=number/rate,{view,behind}=shot(number,outcome,cut);
    const wide=camera.aspect>1.23;
    const u=Math.min(1,Math.max(0,(camera.aspect-.52)/.88));
    const forward=1-view;
    const fly=cut?0:1.4*Math.sin(view*PI);
    const emphasis=Math.min(1,Math.max(0,(t-8.05)/3.71));
    const push=cut?0:Math.sin(.5*emphasis*PI)*.149;
    const sway=cut?0:.009*cos(t*1.123);
    const drift=cut?0:Math.min(t,6)/6;
    camera.position.set(
      (.379-.257*(1-u)-.166*drift)*forward+(.146+.163*push)*view+sway,
      (1.528+.061*drift)*forward+1.587*view+.055*fly+sway,
      (.809+.354*(1-u)-drift*.173-push*.62)*forward+(.551+.48*push+u*.137)*view-.073*fly
    );
    const a0=-.211+.187*(1-u)+.087*drift;
    const theta=a0*forward+(PI+.042)*view;
    const tilt=(wide?.163:.113)*forward+.077*view+fly*.026;
    camera.lookAt(camera.position.x+sin(theta),camera.position.y-tilt,camera.position.z-cos(theta));
    camera.rotation.z+=cut?0:.0033*sin(t*.71)+.016*fly;
    signal(desk,number);
    signal(wall.radio,number,true);
    air(cut?1:t);
    wall.drip(cut?1:t);
    renderer.render(scene,camera);
    return behind;
  }
  function size(w,h,scale=1) {
    const a=Math.max(.26,w/Math.max(1,h));
    renderer.setPixelRatio(Math.min(scale,Math.sqrt(2260000/Math.max(1,w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=a;
    camera.fov=Math.min(76,42+Math.max(0,1.12-a)*41);
    camera.updateProjectionMatrix();
  }
  return {frame,size};
}
