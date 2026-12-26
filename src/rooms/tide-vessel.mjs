// Two silhouettes. Share geometry between the life-size vessel and the
// mechanical miniature. Batch the painted parts and lit portholes separately.
export function vessel(T,ferry){
  const painted=[],lamps=[];
  function part(kind,geometry,color,x,y,z,angle=0){
    const tint=new T.Color(color);
    const mesh=geometry.index?geometry.toNonIndexed():geometry;
    mesh.rotateZ(angle).translate(x,y,z);
    const {position,normal}=mesh.attributes;
    for(let i=0;i<position.count;i++)kind.push(
      position.getX(i),position.getY(i),position.getZ(i),
      normal.getX(i),normal.getY(i),normal.getZ(i),tint.r,tint.g,tint.b);
    if(mesh!==geometry)mesh.dispose();
    geometry.dispose();
  }
  const box=(c,x,y,z,w,h,d,a=0)=>part(painted,new T.BoxGeometry(w,h,d),c,x,y,z,a);
  const mast=(c,x,y,z,r,h,a=0)=>part(painted,new T.CylinderGeometry(r*.86,r,h,12),c,x,y,z,a);
  const light=(x,y,z,w,h)=>part(lamps,new T.BoxGeometry(w,h,.055),0xffdb87,x,y,z);
  const red=0xb73525,ink=0x0b1920,milk=0xffedc9,green=0x086565,amber=0xffa20a;
  const accent=ferry?red:amber;
  // The sheer rises toward the bow. The waterline sits just above the keel.
  const hull=new T.Shape();
  hull.moveTo(-4.7,1.08);
  hull.quadraticCurveTo(.3,.9,5.4,1.45);
  hull.lineTo(4.36,.02);
  hull.lineTo(3.8,-.32);
  hull.lineTo(-4.06,-.32);
  hull.closePath();
  part(painted,new T.ExtrudeGeometry(hull,{depth:2.3,bevelSize:.08,bevelThickness:.08,bevelSegments:1,curveSegments:8}),
    ferry?red:green,0,0,-1.15);
  box(ink,-.14,.21,0,8.74,.16,2.48);
  box(milk,.04,1.055,0,9.44,.12,2.54);
  const width=ferry?7.2:7.8,top=ferry?2.13:2.58;
  box(ferry?milk:amber,-.32,(top+1)/2,0,width,top-1,2.15);
  box(ferry?ink:green,-.32,top,0,width+.34,.17,2.36);
  for(const side of [-1,1]){
    const count=ferry?9:6;
    for(let i=0;i<count;i++){
      const x=-.32+width*.87*((i+.5)/count-.5),y=(top+1.1)/2,w=width*.68/count;
      box(ink,x,y,side*1.082,w,top-1.53,.048);
      if(i%3!==1)light(x,y,side*1.116,w*.74,top-1.69);
    }
    box(accent,-.28,1.17,side*1.084,width,.14,.03);
    for(let i=0;i<4;i++)box(ink,-3.81+i*2.26,.94,side*1.24,.17,.5,.135);
  }
  if(ferry){
    // A high bridge and twin red stacks make the passenger ferry legible
    // even when the frame is small or the lights are off.
    box(milk,.42,2.46,0,5.1,.62,1.66);
    box(milk,2.28,2.91,0,1.54,1.5,1.78);
    box(ink,2.28,3.19,0,1.58,.48,1.83);
    box(red,2.28,3.63,0,1.92,.16,2.02);
    for(const s of [-1,1])for(const x of [1.86,2.29,2.72])light(x,3.19,.93*s,.31,.31);
    for(const x of [-2.35,-.68]){
      mast(red,x,3.3,0,.51,1.72,.18);
      mast(milk,x-.064,3.68,0,.51,.27,.18);
      mast(ink,x-.14,4.08,0,.54,.42,.18);
    }
  }else{
    box(green,2.72,2.48,0,1.77,.58,1.86);
    box(amber,2.64,2.97,0,1.74,.46,1.61);
    box(ink,-3.15,2.78,0,.57,.77,.55);
  }
  const x=ferry?1.09:.21,roof=ferry?4.88:4.35;
  mast(ink,x,roof-1.16,0,.067,2.44);
  box(ink,x,roof-.47,0,1.04,.08,.082);
  box(accent,x-.64,roof-.04,0,1.19,.47,.06);
  for(const s of [-1,1])light(x,roof+.13,s*.05,.16,.16);
  const ship=new T.Group();
  function layer(values,material){
    const g=new T.BufferGeometry(),data=new T.InterleavedBuffer(new Float32Array(values),9);
    for(const [i,key] of ['position','normal','color'].entries())
      g.setAttribute(key,new T.InterleavedBufferAttribute(data,3,i*3));
    ship.add(new T.Mesh(g,material));
  }
  layer(painted,new T.MeshStandardMaterial({vertexColors:true,metalness:.08,roughness:.62}));
  layer(lamps,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  return ship;
}
