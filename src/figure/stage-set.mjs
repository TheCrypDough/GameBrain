// The preview and native export provide their own Three.js module.

export function discard(root){
  const mats=new Set(),geos=new Set();
  root.traverse(node=>{
    if(node.geometry)geos.add(node.geometry);
    if(node.material)mats.add(node.material);
    if(node.isSkinnedMesh)node.skeleton.dispose();
    if(node.isInstancedMesh)node.dispose();
  });
  for(const g of geos)g.dispose();
  for(const m of mats)m.dispose();
}

// Keep the two original sets intact even when their actors have cool lighting.
// Coordinates are Three.js metres, shared by the editor and native handoffs.
export function nightSet(set){
  if(set!=='nightcourt'&&set!=='nightroof')return null;
  const court=set==='nightcourt';
  return {zenith:'#0b1130',horizon:court?'#465781':'#563d70',
    lanterns:court?[[-2.96,1.63,-3.91],[2.96,1.63,-3.91]]:[]};
}

export function stageLight({set,light},rigs){
  const rig=rigs[light];
  if(set!=='nightcourt'&&set!=='nightroof')return rig;
  const [sky,ground,fill,key,power,rim,edge]=rig;
  return [sky,ground,fill*.74,key,power*.81,rim,edge*.79];
}

function sky(T,court,night){
  const tone=night?[night.zenith,night.horizon,'#c8e7ff']:
    court?['#7baccb','#ffe5ac','#fff5d6']:['#172450','#ed9176','#fff5bb'];
  const shader=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,defines:night?{STARLIGHT:1,MOON_X:court?0.023:0.28}:{},
    uniforms:{topTint:{value:new T.Color(tone[0])},horizon:{value:new T.Color(tone[1])},
      sun:{value:new T.Color(tone[2])}},
    vertexShader:'varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 ray;
      uniform vec3 topTint,horizon,sun;
      void main(){
        vec3 v=normalize(ray);
        #ifdef STARLIGHT
          float d=distance(v,normalize(vec3(MOON_X,.115,-1.)));
        #else
          float d=distance(v,normalize(vec3(.28,.115,-1.)));
        #endif
        vec3 color=mix(horizon,topTint,smoothstep(-.03,.27,v.y));
        #ifdef STARLIGHT
          float aa=max(.0002,fwidth(d));
          color+=sun*(.12*exp(-12.*d)+1.48*(1.-smoothstep(.032-aa,.032+aa,d)));
          // A grid on the viewing sphere stays still through dolly moves and seeks.
          vec3 p=v*62.;
          vec3 cell=floor(p);
          float hash=fract(sin(dot(cell,vec3(12.9898,78.233,37.719)))*43758.5453);
          vec3 center=.29+.42*fract(hash*vec3(13.13,23.63,39.11));
          float radius=length(fract(p)-center);
          float blur=clamp(aa*62.,.03,.25);
          float star=(1.-smoothstep(.038,.06+blur,radius))*.09/blur;
          color+=sun*star*smoothstep(.4,1.,hash)*smoothstep(.005,.17,v.y);
        #else
          color+=sun*(.25*exp(-4.*d)+.92*(1.-smoothstep(.069,.072,d)));
        #endif
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome=new T.Mesh(new T.SphereGeometry(80,48,24),shader);
  dome.renderOrder=-1;
  return dome;
}

export function scenery(T,scene,set){
  const group=new T.Group();
  scene.add(group);
  const night=nightSet(set),court=set==='arcade'||set==='nightcourt',
    roof=set==='terrace'||set==='nightroof',key=set==='key';
  scene.fog=null;
  scene.background=new T.Color(key?'#00ff00':'#3c4660');
  const dispose=()=>{scene.remove(group);discard(group);};
  if(key)return {dispose,update(){}};
  const ground=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({
    color:night?(court?'#555876':'#232946'):court?'#d9ae84':roof?'#39415c':'#64687c',roughness:.87
  }));
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;
  if(roof)ground.position.z=36;
  group.add(ground);
  if(!court&&!roof){
    scene.fog=new T.FogExp2(0x3c4660,.065);
    return {dispose,update(){}};
  }
  const dome=sky(T,court,night);
  group.add(dome);
  scene.fog=new T.FogExp2(night?night.horizon:court?0xffdfa6:0x90799e,court ? .021 : .008);
  const solids=[],glow=[];
  const box=(x,y,z,w,h,d,c,list=solids)=>list.push([x,y,z,w,h,d,c]);
  function batch(data,mat){
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,data.length);
    const transform=new T.Matrix4();
    data.forEach(([x,y,z,w,h,d,c],i)=>{
      mesh.setMatrixAt(i,transform.makeScale(w,h,d).setPosition(x,y,z));
      mesh.setColorAt(i,new T.Color(c));
    });
    mesh.receiveShadow=mat.isMeshStandardMaterial===true;
    group.add(mesh);
  }
  for(let k=-16;k<=16;k++){
    const joint=night?'#222641':court?'#b98970':'#222a40';
    box(k*1.25,0,roof?8:0,.012,.003,roof?24:40,joint);
    if(!roof||k>=-3)box(0,0,k*1.25,40,.004,.012,joint);
  }
  let seed=197;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  if(roof){
    // Three rings of roofs and lit windows hold up when the camera arcs.
    for(let row=0;row<3;row++){
      const distance=9+10*row;
      for(let i=-15;i<=15;i++){
        const x=i*3.2;
        const top=random()*(row?6:3.8)-(Math.abs(x-distance*.25)<3?1.65:.4);
        const w=1.2+random()*1.6,tint=(night?['#11132a','#202849','#313359']:['#212338','#35435e','#5a5975'])[row];
        box(x,top/2-9,-distance,w,top+18,2.3,tint);
        box(x,top+.12,-distance,w*.75,.24,1.7,tint);
        if(random()>.52){
          box(x,top+.9,-distance,.046,1.8,.046,tint);
          box(x,top+1.8,-distance,.066,.08,.066,'#ff7746',glow);
        }
        for(let y=-4;y<top-.25;y+=.46)for(let k=0;k<4;k++){
          if(random()<.49)continue;
          const color=random()>.42?'#efd09a':'#6ea0d2';
          box(x+w*(k-1.5)*.206,y,1.16-distance,w*.063,.138,.02,color,glow);
        }
      }
    }
    for(let x=-16;x<=16;x+=2){
      box(x,.45,-3.8,.09,.9,.09,'#232535');
      box(x,.89,-3.8,.18,.09,.18,'#ffcc84',glow);
    }
    for(const y of [.19,.81])box(0,y,-3.8,34,.045,.065,'#293243');
    for(const z of [-1.55,-1.6])box(0,.003,z,34,.004,.018,'#e6b779');
  }else{
    const stone=night?'#5c5670':'#ac6552';
    const curve=new T.TorusGeometry(1.48,.195,10,36,Math.PI);
    const ochre=new T.MeshStandardMaterial({color:stone});
    for(let row=0;row<2;row++)for(let k=-5;k<=5;k++){
      const x=k*2.96,z=-4.5-row*4;
      const arch=new T.Mesh(curve,ochre);
      arch.position.set(x,2.12,z);
      group.add(arch);
      box(x-1.48,1.05,z,.41,2.1,.48,stone);
      for(const y of [.19,2.13])box(x-1.48,y,z,.58,.32,.62,night?'#878298':'#d89964');
      box(x-1.48,1.98,z,.64,.04,.66,night?'#382e48':'#874037');
      box(x,3.76,z,3,.33,.55,stone);
      if(!row&&Math.abs(k)===1){
        box(x,2.91,z+.5,.89,1.9,.052,k===1?'#14777a':'#a73433');
        box(x,2.07,z+.54,.89,.048,.022,'#eec489');
      }
    }
    for(const [x,y,z] of night?.lanterns??[]){
      box(x,y+.325,z,.021,.36,.021,'#4d3540');
      box(x,y,z,.16,.28,.16,'#ffd590',glow);
      for(const h of [-.16,.16])box(x,y+h,z,.19,.045,.19,'#4d3540');
      const lamp=new T.PointLight(0xffa053,2.2,3.8);
      lamp.position.set(x,y,z);
      group.add(lamp);
    }
    for(const x of [-2.24,2.24])for(let k=0;k<4;k++){
      box(x,.003,-4+k*2.45,.04,.004,2.25,'#8a5e36');
    }
  }
  batch(solids,roof?new T.MeshBasicMaterial():new T.MeshStandardMaterial({roughness:.86}));
  if(glow.length)batch(glow,new T.MeshBasicMaterial({toneMapped:false}));
  const dustPoints=[];
  for(let i=0;i<58;i++)dustPoints.push(random()*14-7,random()*5,random()*-3-1.3);
  const dust=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(dustPoints,3)),
    new T.PointsMaterial({color:night?0xb3cdff:0xffdfa9,size:court ? .024 : .016,transparent:true,opacity:.77,depthWrite:false}));
  group.add(dust);
  return {dispose,update(n,camera){
    dome.position.copy(camera.position);
    dust.position.x=Math.sin(n/131)*.63;
    dust.position.y=Math.cos(n/105)*.36;
  }};
}
