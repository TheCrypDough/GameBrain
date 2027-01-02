import * as T from './vendor/three.module.js';
import { degree,range,bearing } from './geometry.mjs';
import { roomLight } from './daylight.mjs';
import { finishes,tile,profiles } from './surface.mjs';
import { meshes } from './mesh.mjs';

function raw(bytes,size,srgb){
  const map=new T.DataTexture(bytes,size,size);
  if(srgb)map.colorSpace=T.SRGBColorSpace;
  map.wrapT=map.wrapS=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
  return map;
}
function material(name,maps,quality){
  const [,kind,roughness,metalness]=finishes[name],extra={};
  if(kind!=='plain'&&quality!=='blockout'){
    if(!maps.has(kind)){
      const {d,normal,size}=tile(kind,quality==='full'?512:192);
      maps.set(kind,{map:raw(d,size,true),...(quality==='full'&&{normalMap:raw(normal,size,false)})});
    }
    Object.assign(extra,maps.get(kind));
  }
  if(name==='glass')Object.assign(extra,{opacity:.155,transparent:true,depthWrite:false});
  if(name==='lamp')Object.assign(extra,{emissive:0xffac35,emissiveIntensity:2.2});
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness,metalness,...extra});
  // The room's sky light was authored as diffuse fill. Three r188 adds a
  // reflection to this light. Keep the earlier response on the room mesh
  // only. Direct lights, actor materials and environment maps are separate.
  material.onBeforeCompile=shader=>{
    const start='#include <lights_fragment_begin>';
    shader.fragmentShader=shader.fragmentShader.replace(start,start+'\n#if defined(RE_IndirectSpecular) && !defined(USE_ENVMAP)\n radiance=vec3(0.0);\n#endif\n');
  };
  return material;
}
function build(scene,plan,quality,maps,highlight,geometry){
  const lookup=new Map();
  for(const item of meshes(T,plan,quality,geometry)){
    const {pos,normal,color,uv,index,spans,name}=item,g=new T.BufferGeometry();
    if(highlight)for(const span of spans)if(span.id===highlight){
      for(let i=span.begin;i<span.begin+span.vertices;i++)color.set([1.8,.33,.025],i*3);
    }
    const set=(key,data,n=3)=>g.setAttribute(key,new T.BufferAttribute(data,n));
    set('position',pos);set('normal',normal);set('color',color);set('uv',uv,2);
    g.setIndex(new T.BufferAttribute(index,1));
    const node=new T.Mesh(g,material(name,maps,quality));
    node.receiveShadow=true;node.castShadow=name!=='glass';
    scene.add(node);lookup.set(node,spans);
  }
  return lookup;
}

function horizon(scene,profile,bounds,coast){
  const sun=new T.Vector3(...profile.sun);sun.normalize();
  const sky=new T.Mesh(new T.SphereGeometry(1900,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{sun:{value:sun},shade:{value:new T.Color(profile.air)},
      light:{value:new T.Color(profile.sky)},moon:{value:profile===profiles.blue?1:0}},
    vertexShader:`varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 dir; uniform vec3 sun,shade,light; uniform float moon;
      void main(){
        vec3 n=normalize(dir);
        float a=max(0.,dot(n,sun)), h=max(n.y,0.);
        vec3 air=mix(shade*vec3(1.6,1.55,1.32),shade*vec3(.17,.4,.69),smoothstep(0.,.68,h));
        air+=light*(.15*pow(a,3.)+.8*pow(a,23.)+2.*pow(a,180.)+10.*smoothstep(.9997,.99995,a));
        air+=light*pow(max(0.,1.-abs(n.y)),10.)*.38;
        vec2 grid=floor(n.xz*324.);
        air+=moon*step(.9985,fract(21488.31*sin(dot(grid,vec2(23.84,42.614)))))*h;
        gl_FragColor=vec4(air,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder=5;
  scene.add(sky);
  const edge=bounds.maxN+2;
  if(coast){
    const sea=new T.Mesh(new T.PlaneGeometry(2800,2800),new T.ShaderMaterial({
      uniforms:{sun:{value:sun},air:{value:new T.Color(profile.air)},light:{value:new T.Color(profile.sky)}},
      vertexShader:`varying vec3 p;
        void main(){
          vec4 v=modelMatrix*vec4(position,1.);
          p=v.xyz;gl_Position=projectionMatrix*viewMatrix*v;
        }`,
      fragmentShader:`varying vec3 p; uniform vec3 sun,air,light;
        void main(){
          vec3 v=normalize(cameraPosition-p);
          float wave=sin(p.z*3.1+sin(p.x*.54)+cos(p.x*.15+p.z))+
            sin(p.z*7.1+cos(p.x*.43+p.z*1.71))*.53;
          vec3 n=normalize(vec3(.046*cos(p.x+p.z*3.),1.,wave*.085));
          float glint=pow(max(0.,dot(reflect(-sun,n),v)),72.);
          vec3 blue=mix(air*vec3(.42,.74,.88),vec3(.023,.32,.34),smoothstep(.01,.6,v.y));
          gl_FragColor=vec4(blue+light*(glint*2.7+.023*wave),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    sea.position.y=-3.2;sea.rotation.x=-Math.PI/2;scene.add(sea);
    for(let i=0;i<26;i++){
      const scale=1+.4*Math.cos(i*3.42);
      const geo=new T.IcosahedronGeometry(1,1);
      const stone=new T.Mesh(geo,new T.MeshLambertMaterial({color:i%3===0?0x42656a:0x476563,flatShading:true}));
      stone.position.set(bounds.east+Math.sin(i*2.6)*260,-8,-edge-80-(i%5)*32);
      stone.scale.set(36,Math.abs(Math.sin(i*2.6))*25*scale+5,38);stone.rotation.y=i;
      scene.add(stone);
    }
  }
  return sky;
}

function roomBounds(plan){
  const all=[...plan.walls.flatMap(w=>[w.a,w.b]),...plan.floors.flatMap(f=>f.points),
    ...plan.props.map(v=>v.at),[plan.start.east,plan.start.north]];
  const x=all.map(p=>p[0]),n=all.map(p=>p[1]);
  const minE=Math.min(...x),maxE=Math.max(...x),minN=Math.min(...n),maxN=Math.max(...n);
  return {minE,maxE,minN,maxN,east:(minE+maxE)/2,north:(minN+maxN)/2};
}
function lighting(scene,plan,bounds,profile,quality){
  const b=bounds,distance=Math.max(12,Math.hypot(b.maxE-b.minE,b.maxN-b.minN)*.72);
  const ambient=p=>p.ambient??(p===profiles.blue?.73:1.67);
  const fill=new T.HemisphereLight(profile.air,profile.bounce,ambient(profile));
  scene.add(fill);
  const sun=new T.DirectionalLight(profile.sky,profile.intensity);
  const target=sun.target;
  target.position.set(b.east,1.3,-b.north);
  sun.position.set(...profile.sun).normalize().multiplyScalar(distance*2).add(target.position);
  sun.castShadow=profile.intensity>0;
  if(Math.abs(profile.sun[1])>.9999&&profile.diameter!==undefined)sun.shadow.camera.up.set(0,0,-1);
  const size=quality==='full'?2048:1024;
  sun.shadow.mapSize.set(size,size);
  Object.assign(sun.shadow.camera,{near:.3,far:distance*4,left:-distance,right:distance,top:distance,bottom:-distance});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.011;sun.shadow.bias=-.000075;sun.shadow.radius=profile.diameter===undefined?2:Math.max(1,Math.min(5,profile.diameter*3));
  scene.add(target,sun);
  if(quality!=='blockout'){
    const hits=plan.props.filter(v=>v.kind==='lamp'||v.kind==='model');
    for(const v of hits.slice(0,quality==='full'?5:2)){
      const orb=v.kind==='model';
      const glow=new T.PointLight(orb?0xffb55e:0xffb159,orb?7.8:4.5,orb?6:4,1.8);
      glow.position.set(v.at[0],(v.levelBase??0)+v.height*(orb?.64:.876),-v.at[1]);scene.add(glow);
    }
  }
  return p=>{
    fill.color.set(p.air);fill.groundColor.set(p.bounce);fill.intensity=ambient(p);
    sun.color.set(p.sky);sun.intensity=p.intensity;sun.castShadow=p.intensity>0;
    sun.position.set(...p.sun).normalize().multiplyScalar(distance*2).add(target.position);
  };
}

// Only the optional stair lights are additional. Reuse the set materials,
// maps and geometry for every preview, including the side-by-side wipe.
function lightStairs(scene,lamps){
  const group=new T.Group();
  for(const item of lamps){
    const source=new T.SpotLight(item.color,item.watts*.19,6.5,1.1,.82,1.8);
    source.position.fromArray(item.eye);
    source.target.position.fromArray(item.forward).add(source.position);
    group.add(source.target,source);
  }
  scene.add(group);
  return group;
}

function ground(scene,bounds,coast,quality,maps){
  const size=2800,geometry=new T.PlaneGeometry(size,size);
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*size/2.4,uv.getY(i)*size/2.4);
  const mat=material('slate',maps,quality);mat.vertexColors=false;mat.color.set(0xa9a098);
  const plane=new T.Mesh(geometry,mat);
  plane.rotation.x=-Math.PI/2;plane.position.set(0,-.016,coast?size/2-bounds.maxN-2:0);
  plane.receiveShadow=true;scene.add(plane);
}
function contact(scene,plan){
  // Soft contact at the ground plane, with a hard inner edge and short
  // falloff. The actual furniture and walls cast directional shadows.
  const size=64,texture=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=Math.hypot(x-31.5,y-31.5)/32,i=4*(y*size+x);
    texture[i]=texture[i+1]=texture[i+2]=255;
    texture[i+3]=Math.round(255*Math.max(0,1-d*d)**2);
  }
  const map=raw(texture,size,false);
  map.wrapS=map.wrapT=T.ClampToEdgeWrapping;
  const shade=new T.MeshBasicMaterial({map,color:0x140f09,transparent:true,opacity:.58,depthWrite:false});
  const geometry=new T.PlaneGeometry(1,1);
  const entries=[];
  for(const p of plan.props)entries.push([p.at,p.angle,p.width*1.9+.32,p.depth*1.75+.32,p.levelBase]);
  for(const w of plan.walls){
    let edge=0;
    const a=bearing(w.a,w.b)*degree;
    function segment(end){
      const t=(end+edge)/2;
      entries.push([[w.a[0]+t*Math.cos(a),w.a[1]+t*Math.sin(a)],a/degree,(end-edge)*1.43,w.thickness+.73,w.levelBase]);
    }
    for(const o of w.openings)if(o.kind==='door'){segment(o.center-o.width/2);edge=o.center+o.width/2;}
    segment(range(w.a,w.b));
  }
  const mesh=new T.InstancedMesh(geometry,shade,entries.length),dummy=new T.Object3D();
  entries.forEach(([[x,n],angle,w,d,base=0],i)=>{
    dummy.position.set(x,base+.004,-n);dummy.rotation.set(-Math.PI/2,angle*degree,0,'YXZ');
    dummy.scale.set(w,d,1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
  });
  if(entries.length)scene.add(mesh);
}

function surveyCards(scene,cards){
  for(const {east,north,pattern,size} of cards){
    const data=new Uint8Array(100*4).fill(255);
    for(let i=0;i<64;i++)if(pattern[i]==='0'){
      const x=1+i%8,y=8-Math.floor(i/8);
      for(let k=0;k<3;k++)data[(10*y+x)*4+k]=8;
    }
    const map=new T.DataTexture(data,10,10);
    map.needsUpdate=true;
    const card=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({map,toneMapped:false}));
    card.rotation.x=-Math.PI/2;
    card.position.set(east,.008,-north);
    scene.add(card);
  }
}

export function world(canvas,plan,{cards=[],quality='full',time='afternoon',coast=false,highlight=null,action=null,geometry}={}){
  const renderer=new T.WebGLRenderer({canvas,antialias:quality==='full',preserveDrawingBuffer:true,alpha:false});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.04,2100);
  const roomTime=value=>plan.stairLights&&value==='lantern'?'blue':value;
  let profile=roomLight(plan,roomTime(time),profiles);
  const bounds=roomBounds(plan);
  bounds.maxN=Math.max(bounds.maxN,...plan.stops.map(v=>v.north));
  const maps=new Map();
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=profile.exposure;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  scene.fog=new T.FogExp2(profile.air,.0063);
  const lookup=build(scene,plan,quality,maps,highlight,geometry);
  if(cards.length)surveyCards(scene,cards);
  const sky=horizon(scene,profile,bounds,coast);
  const animate=action?.(scene);
  const resetLights=lighting(scene,plan,bounds,profile,quality);
  const stairs=plan.stairLights&&quality!=='blockout'?lightStairs(scene,plan.stairLights):null;
  if(stairs)stairs.visible=time==='lantern';
  function relight(value){
    if(!plan.stairLights||coast||time===value)return;
    const p=roomLight(plan,roomTime(value),profiles);
    time=value;
    if(stairs)stairs.visible=value==='lantern';
    if(p===profile)return;
    profile=p;
    resetLights(p);
    renderer.toneMappingExposure=p.exposure;
    renderer.shadowMap.needsUpdate=true;
    scene.fog.color.set(p.air);
    const u=sky.material.uniforms;
    u.sun.value.fromArray(p.sun).normalize();u.shade.value.set(p.air);
    u.light.value.set(p.sky);u.moon.value=p===profiles.blue?1:0;
  }
  ground(scene,bounds,coast,quality,maps);
  if(quality!=='blockout')contact(scene,plan);
  const triangles=[...lookup.keys()].reduce((sum,m)=>sum+m.geometry.index.count/3,2*cards.length);
  function draw(pose,w,h,cue){
    animate?.(cue);
    const {east,north,pitch,heading,height=1.63,fov=72}=pose;
    const width=Math.max(1,Math.round(w)),pixels=Math.max(1,Math.round(h));
    if(canvas.width!==width||canvas.height!==pixels)renderer.setSize(width,pixels,false);
    camera.aspect=width/pixels;
    // Camera marks refer to horizontal FOV on the gate, including portraits.
    camera.fov=2*Math.atan(Math.tan(fov*degree/2)/camera.aspect)/degree;
    camera.position.set(east,height,-north);
    camera.rotation.set(pitch*degree,-heading*degree,0,'YXZ');
    sky.position.copy(camera.position);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  function still(pose,[width,height]){
    draw(pose,width,height);
    const image=document.createElement('canvas');
    image.width=width;
    image.height=height;
    image.getContext('2d').drawImage(canvas,0,0);
    const lens=camera.clone(),surfaces=[...lookup.keys()].filter(m=>!m.material.transparent);
    return {image,point(x,y){
      const ray=new T.Raycaster();
      ray.setFromCamera({x:2*x/width-1,y:1-2*y/height},lens);
      return ray.intersectObjects(surfaces,false)[0]?.point.toArray();
    }};
  }
  function pick(u,v,throughGlass=false){
    const ray=new T.Raycaster();
    ray.setFromCamera({x:u*2-1,y:1-v*2},camera);
    const hit=ray.intersectObjects([...lookup.keys()],false).find(v=>!throughGlass||!v.object.material.transparent);
    if(!hit)return null;
    const i=hit.faceIndex*3;
    return lookup.get(hit.object).find(s=>i>=s.first&&i<s.first+s.count)?.id??null;
  }
  function dispose(){
    const materials=new Set(),textures=new Set();
    scene.traverse(o=>{
      o.geometry?.dispose();
      o.shadow?.dispose();
      if(o.isInstancedMesh)o.dispose();
      if(o.material)materials.add(o.material);
    });
    for(const m of materials){
      if(m.map)textures.add(m.map);
      if(m.normalMap)textures.add(m.normalMap);
      m.dispose();
    }
    for(const t of textures)t.dispose();
    renderer.dispose();
  }
  // Estimate resident source payloads, excluding driver padding, shadow
  // maps and the framebuffer. Count shared texture and attribute data once.
  function payloadBytes(){
    const arrays=new Set();
    scene.traverse(obj=>{
      const g=obj.geometry;
      if(!g)return;
      for(const a of Object.values(g.attributes))if(a.array)arrays.add(a.array);
      if(g.index)arrays.add(g.index.array);
      if(obj.instanceMatrix)arrays.add(obj.instanceMatrix.array);
      for(const map of [obj.material?.map,obj.material?.normalMap])
        if(map?.image?.data)arrays.add(map.image.data);
    });
    return [...arrays].reduce((n,v)=>n+v.byteLength,0);
  }
  return {draw,still,pick,relight,dispose,payloadBytes,edge:coast?bounds.maxN+1.7:Infinity,
    triangles:()=>triangles};
}
