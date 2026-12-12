import * as T from 'three';

// Optional animated sets. All objects belong to the current scene and disappear on restart.
export function scenery(g) {
  const { scene } = g;
  let seed = 6981;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tau = Math.PI * 2;
  const animations = [];
  const group = (parent, x=0, y=0, z=0) => {
    const obj = new T.Group();
    obj.position.set(x,y,z);
    parent.add(obj);
    return obj;
  };
  function shape(parent, geometry, color, x,y,z, lit = true) {
    const material = lit ? new T.MeshStandardMaterial({color, roughness:.81, flatShading:true}) :
      new T.MeshBasicMaterial({color});
    const obj = new T.Mesh(geometry, material);
    obj.position.set(x,y,z);
    obj.castShadow = obj.receiveShadow = lit;
    parent.add(obj);
    return obj;
  }
  const stone = (parent,x,y,z,r,color) => shape(parent,new T.DodecahedronGeometry(r),color,x,y,z);
  const post = (parent,x,y,z,a,b,h,color,n=9) => shape(parent,new T.CylinderGeometry(a,b,h,n),color,x,y,z);
  function branch(parent, a, b, radius, color) {
    const start = new T.Vector3(...a), end = new T.Vector3(...b);
    const mid = start.clone().lerp(end,.5);
    const obj = post(parent,mid.x,mid.y,mid.z,radius*.72,radius,start.distanceTo(end),color,7);
    obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
  }
  function clouds() {
    for (let i=0;i<6;i++) {
      const x = (i%2 ? 1 : -1)*(3.9+random()*4);
      const cloud = group(scene,x,random()*3,-2.6-random()*6);
      const r=.42+random()*.5;
      for (let j=0;j<5;j++) {
        stone(cloud,(j-2)*r*.77,j===2 ? r*.28 : 0,random()*.4,r*(1-Math.abs(j-2)*.21),0xf6f1ff).scale.y=.65;
      }
      animations.push((dt,t) => { cloud.position.x=x+Math.sin(i+t*.21)*1.3; });
    }
  }
  function grove() {
    clouds();
    const land = group(scene,0,.72,0);
    post(land,0,-1.12,0,2.8,.52,1.8,0x584367,13);
    post(land,0,-.23,0,2.95,2.75,.48,0x529d70,13);
    post(land,0,-.05,0,2.85,2.96,.22,0xa0cf65,13);
    for (let i=0;i<20;i++) {
      const a=i*tau/20, x=Math.cos(a), z=Math.sin(a);
      const rock=stone(land,x*2.31,-.78,z*2.31,.59+random()*.22,[0x5f4967,0x704761,0x935d6a][i%3]);
      rock.scale.y=.74+random()*.35;
      if (i>2 && i<9) continue;
      const shrub=stone(land,x*2.56,.13,z*2.56,.23+random()*.37,i%2 ? 0x279374 : 0x5fb757);
      shrub.rotation.y=a;
      if (i%2) stone(shrub,0,.3,.06,.12,0xffcb67);
    }
    for (let i=0;i<11;i++) {
      const a=i*1.27, r=1.55+random();
      const x=Math.cos(a)*r, z=Math.sin(a)*r;
      if (x>0 && z>-.5) continue;
      post(land,x,.19,z,.05,.08,.3,0xffebb4);
      post(land,x,.35,z,.065,.21,.19,0xe85044);
    }
    const pond=group(land,1,.08,.65);
    pond.scale.set(1.28,1,1.03);
    post(pond,0,.02,0,1,.95,.08,0x977664,17);
    for(let i=0;i<14;i++) {
      const a=i*tau/14;
      stone(pond,Math.cos(a),.1,Math.sin(a),.1+random()*.16,0xbfb7aa).scale.y=.8;
    }
    const water=shape(pond,new T.PlaneGeometry(2,2,16,16),0x38d3ea,0,.125,0);
    water.rotation.x=-Math.PI/2;
    const points=water.geometry.attributes.position;
    for (let i=0;i<points.count;i++) {
      const x=points.getX(i), y=points.getY(i);
      points.setXY(i,x*Math.sqrt(1-y*y/2),y*Math.sqrt(1-x*x/2));
    }
    const trunk=group(land,-.75,.05,-.51);
    branch(trunk,[0,0,0],[.21,1.05,0],.38,0x784441);
    branch(trunk,[.21,1,0],[-.17,2.45,0],.27,0x873d38);
    for(let i=0;i<5;i++) {
      branch(trunk,[0,.28,0],[Math.cos(i*1.25)*.82,.02,Math.sin(i*1.25)*.82],.18,0x784441);
    }
    const crowns=[], flowers=[];
    for(const [i,tip] of [[-1.14,1.96,.16],[.94,2.25,.1],[-.14,2.96,-.32]].entries()) {
      const [x,y,z]=tip;
      branch(trunk,[.12,1.14+i*.35,0],tip,.17,0x784441);
      const crown=group(trunk,x,y,z);
      const leaves=group(crown);
      crowns.push(leaves);
      for(let n=0;n<6;n++){
        const a=n*tau/6;
        stone(leaves,.5*Math.cos(a),random()*.4,Math.sin(a)*.46,.55+random()*.37,
          [0x75bf43,0x43ad51,0x108865,0xa9d846][(i+n)%4]);
      }
      const petals=group(leaves);
      flowers.push(petals);
      for(let n=0;n<13;n++){
        const a=n*2.4;
        const pos = new T.Vector3(Math.sin(a),.28+random(),Math.cos(a)).normalize().multiplyScalar(1.18);
        stone(petals,pos.x,pos.y+.08,pos.z,.22,n%2 ? 0xff72ab : 0xffb1c9);
      }
      stone(crown,0,0,0,.24,0xe6be44);
    }
    const rain = new T.InstancedMesh(new T.CylinderGeometry(.012,.018,.22,4),
      new T.MeshBasicMaterial({color:0xcaffff}),80);
    rain.frustumCulled=false;
    land.add(rain);
    const streak = new T.Matrix4();
    let wet=0;
    animations.push((dt,t)=>{
      trunk.rotation.z=.037*Math.sin(t*1.64)+.016*Math.sin(t*4.05);
      for(let i=0;i<points.count;i++){
        const x=points.getX(i),y=points.getY(i);
        points.setZ(i,.046*Math.sin(x*7+t*3.2)*Math.cos(y*5+t*3));
      }
      points.needsUpdate=true;
      water.geometry.computeVertexNormals();
      if(wet){
        for (let i=0;i<rain.count;i++) {
          const h=1-((i*.372+t*(.86+i%3*.12))%1);
          streak.makeTranslation(2.6*Math.sin(i*2.18)+h*.4,h*4.4,2*Math.cos(i*6.7));
          rain.setMatrixAt(i,streak);
        }
        rain.instanceMatrix.needsUpdate=true;
      }
    });
    return (level, leaves, bloom) => {
      wet=Number(level);
      rain.visible=wet>0;
      water.position.y=wet>=2 ? .36 : .125;
      water.scale.setScalar(wet>=2 ? 2.72 : wet ? .98 : .32);
      crowns.forEach((c,i)=>{ c.visible = leaves>=(i===2 ? 2 : 1); });
      for(const petals of flowers) petals.visible=Boolean(bloom);
    };
  }

  function summit() {
    clouds();
    for(let i=0;i<16;i++) {
      const x=(i%2?-1:1)*(1+random()*10), z=-3-random()*7;
      const h=2.8+random()*6;
      const base=group(scene,x,-6,z);
      base.rotation.y=i;
      post(base,0,h/2,0,.04,h*.53,h,i%2 ? 0x62508a : 0x50477a,6);
      post(base,0,h*.81,0,.02,h*.22,h*.44,0xf8f7ff,6);
    }
    for (let i=0;i<3;i++) {
      const ridge=group(scene,(i-1)*2.35,-.28,-1.4);
      post(ridge,0,-1.9,0,.86,2,3.8,0x403966,7);
      post(ridge,0,-.18,0,.88,1.03,.55,0xd9dafa,7);
      for (let j=0;j<4;j++) {
        const x=Math.sin(j*1.58)*.64, z=Math.cos(j*1.58)*.64;
        const h=.5+random()*.65;
        post(ridge,x,h*.5,z,0,.26,h,0x214066,7);
        post(ridge,x,h*.73,z,0,.19,h*.7,0xeeeeff,7);
      }
    }
    const beacon=group(scene,-2.35,1,-1.4);
    post(beacon,0,-.53,0,.19,.33,1.4,0xe46048);
    post(beacon,0,.5,0,.035,.39,.35,0x343256);
    shape(beacon,new T.CylinderGeometry(.24,.24,.33,9),0xffe475,0,.18,0,false);
    const halo=shape(beacon,new T.TorusGeometry(.74,.045,7,48),0xffce49,0,.35,0,false);
    halo.rotation.x=-.35;
    const glow=new T.PointLight(0xffca35,4,3);
    beacon.add(glow);
    const craft=group(scene,0,1.1,1.25);
    for(let i=0;i<14;i++){
      const a=i*tau/14;
      const silk=shape(craft,new T.SphereGeometry(.82,5,20,a,tau/14),i%2 ? 0xe02a39 : 0xffc26c,0,.33,0);
      silk.scale.y=1.12;
      if(i%2===0) branch(craft,[Math.sin(a)*.51,-.31,Math.cos(a)*.51],
        [Math.sin(a)*.19,-.99,Math.cos(a)*.19],.022,0x422241);
    }
    post(craft,0,1.25,0,.08,.19,.09,0xaa2a40);
    post(craft,0,-.55,0,.35,.18,.29,0xbe2f39);
    post(craft,0,-1.15,0,.25,.19,.34,0x9c5026);
    post(craft,0,-1,0,.28,.28,.1,0xffbb53);
    const fire=shape(craft,new T.OctahedronGeometry(.11),0xffdc69,0,-.85,0,false);
    const flakes = new T.BufferGeometry();
    const points=new T.BufferAttribute(new Float32Array(320*3),3);
    for(let i=0;i<points.count;i++) points.setXYZ(i,random()*22-11,random()*10-2,random()*9-5);
    flakes.setAttribute('position',points);
    scene.add(new T.Points(flakes,new T.PointsMaterial({color:0xffefff,size:.046})));
    let targetX=0,targetY=1.1,vx=0,vy=0;
    animations.push((dt,t)=>{
      const gust=Math.sin(t*2)*.44+.45;
      for (let i=0;i<points.count;i++) {
        const x=points.getX(i)+dt*(.41+gust+i%3*.14), y=points.getY(i)-dt*(.4+i%4*.1);
        points.setXY(i,x>11 ? x-22 : x,y< -3 ? y+11 : y);
      }
      points.needsUpdate=true;
      vx+=(targetX-craft.position.x)*dt*95;
      vy+=(targetY+.075*Math.sin(t*2)-craft.position.y)*dt*95;
      vx*=Math.exp(-12*dt); vy*=Math.exp(-12*dt);
      craft.position.x+=vx*dt; craft.position.y+=vy*dt;
      craft.rotation.z=.08*gust-.024*vx;
      craft.rotation.y=t*.18;
      fire.scale.y=1.3+.45*Math.sin(31*t);
      halo.scale.setScalar(1+.1*Math.cos(3*t));
    });
    return (lane,height,target) => {
      targetX=lane*2.35; targetY=1.1+height*1.13;
      beacon.position.x=target*2.35;
    };
  }

  // Add the art only if the game asks for it.
  const status = document.getElementById('scene');
  status.textContent = '';
  const island = { water:0, leaves:0, flowers:false };
  const flight = { lane:0, height:0, target:-1 };
  let garden, balloon;
  Object.defineProperties(g, {
    island: { get() { garden ??= grove(); return island; } },
    flight: { get() { balloon ??= summit(); return flight; } }
  });
  const laneName = n => n < 0 ? 'West' : n > 0 ? 'East' : 'Center';
  return {
    get moving() { return animations.length>0; },
    sync() {
      const lines=[];
      if (garden) {
        const {water, leaves, flowers} = island;
        garden(water,leaves,flowers);
        const pond = water>=2 ? 'Flood' : water ? 'Rain' : 'Dry';
        const tree = flowers && leaves>=1 ? 'In bloom' : leaves===1 ? '1 leaf' : leaves+' leaves';
        lines.push(pond+' · '+tree);
      }
      if (balloon) {
        const {lane, height, target} = flight;
        balloon(lane,height,target);
        lines.push(laneName(lane)+' · Level '+height+' · Beacon '+laneName(target));
      }
      const text=lines.join(' / ');
      if (status.textContent!==text) status.textContent=text;
    },
    animate(dt,t) { for (const fn of animations) fn(dt,t); }
  };
}
