import * as T from './vendor/three.module.js';

// Finishing details for the original practice scene only. They are batched into
// two draws, and never stamped on a creator's geographic model.
export function festival(world,scene) {
  const p=[],c=[],color=new T.Color();
  const temp=new T.Vector3();
  function put(shape,x,y,z,hex,ry=0,rz=0){
    const g=shape.index?shape.toNonIndexed():shape;
    g.rotateZ(rz);g.rotateY(ry);g.translate(x,y,z);
    const pos=g.attributes.position;
    color.set(hex);
    for(let i=0;i<pos.count;i++){
      temp.fromBufferAttribute(pos,i);
      p.push(temp.x,temp.y,temp.z);
      c.push(color.r,color.g,color.b);
    }
    g.dispose();shape.dispose();
  }
  function bake(shadow){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(c,3));
    geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
    mesh.castShadow=shadow;mesh.receiveShadow=shadow;
    world.add(mesh);p.length=0;c.length=0;
  }
  const box=(a,b,c)=>new T.BoxGeometry(a,b,c);
  const disk=(r,h=.09)=>new T.CylinderGeometry(r,r,h,32).rotateX(Math.PI*.5);
  const h=scene.bellBase, z=-scene.landmark.north;
  const gold=0xffb43b, warm=0xffdf89, ink=0x18414c, red=0x952f21, stone=0xffcb90;
  const curve=[[.12,2.58],[.5,2.55],[.64,2.37],[.85,2.18],[.97,1.1],[1.11,.7],
    [1.27,.63],[1.28,.54],[1.64,.18],[1.65,0],[1.45,.03],[1.11,.38],[.7,1.11],[.36,1.65],[0,1.76]];
  put(new T.LatheGeometry(curve.map(([x,y])=>new T.Vector2(x,y)),28),0,h+18.63,z,gold);
  put(new T.CylinderGeometry(.2,.2,1.5,12),0,h+21.41,z,red);
  put(box(5.6,.38,.46),0,h+21.56,z,ink);
  put(new T.SphereGeometry(.38,16,10),0,h+18.5,z,red);
  for(const y of [1.38,6.6,10.66,16.3,21.94,22.49])
    put(box(y>15?8.83:7.86,.24,y>15?8.83:7.86),0,h+y,z,stone);
  put(new T.CylinderGeometry(.07,.1,2,8),0,h+30.7,z,ink);
  put(new T.SphereGeometry(.45,12,8),0,h+30,z,gold);
  put(box(2,.82,.05),1,h+31.33,z,red);
  for (let face=0;face<4;face++) {
    const turn=face*Math.PI/2;
    const panel=(g,l,y,depth,hex,roll=0)=>put(g,Math.cos(turn)*l+Math.sin(turn)*depth,h+y,
      z+Math.cos(turn)*depth-Math.sin(turn)*l,hex,turn,roll);
    for (const left of [-3.35,3.35])panel(box(.32,14.92,.27),left,8.87,3.72,stone);
    for(const [depth,r,paint] of [[3.83,2.44,ink],[3.92,2.3,gold],[4.01,2.1,ink]])panel(disk(r),0,13.53,depth,paint);
    for(let k=0;k<12;k++){
      const a=k*Math.PI/6;
      panel(box(.12,.3,.08),1.83*Math.sin(a),13.53+1.83*Math.cos(a),4.1,warm,-a);
    }
    for(const [a,len] of [[1.15,1.05],[-.95,1.66]])
      panel(box(.13,len,.1),-.5*len*Math.sin(a),13.53+.5*len*Math.cos(a),4.14,0xffedbf,a);
    panel(disk(.22),0,13.53,4.2,gold);
    for(const left of [-1.76,0,1.76]){
      panel(disk(.52),left,9.18,3.78,ink);
      panel(box(1.04,1.45,.11),left,8.46,3.78,ink);
      panel(box(1.2,.15,.22),left,7.7,3.86,stone);
    }
    panel(disk(1.66),0,4.18,3.79,stone);panel(box(3.32,3,.1),0,2.7,3.8,stone);
    panel(disk(1.36),0,4.18,3.9,ink);panel(box(2.72,3,.13),0,2.69,3.91,ink);
    for(const side of [-1,1])panel(box(.09,3.82,.09),side*.24,3.31,4,gold);
  }
  for(const {east,north,base,height} of scene.trees) {
    const l=height-1.8;
    put(new T.CylinderGeometry(.18,.26,2.2,9),east,base+1.64,-north,0x634832);
    put(new T.IcosahedronGeometry(1,1).scale(1.06,l*.57,1.06),east,base+height-l*.54,-north,0x245d49,height);
    put(new T.IcosahedronGeometry(1,0).scale(.91,l*.39,.91),east-.18,base+height-l*.31,-north,0x66853a,east*north);
  }
  bake(true);
  for(let ring=0;ring<3;ring++){
    const radius=106+ring*71;
    for(let i=0;i<34;i++){
      const angle=i*2*Math.PI/34;
      const top=(.115+.085*Math.sin(i*1.91+ring*4)+.045*ring)*radius;
      put(new T.IcosahedronGeometry(1,1).scale(radius*.27,top+34,radius*.23),
        radius*Math.sin(angle),-34,radius*Math.cos(angle),[0x568679,0x3f7477,0x668e91][ring],angle);
    }
  }
  bake(false);
}
