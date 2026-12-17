import { columns, rows, clothTrack, rim, jaw } from './gust-motion.mjs';

const {sin,cos,PI} = Math;
const cloth = new Map();
const point = (i,j) => i*columns+j;
function geometry(T,points, side, material) {
  const surface=new T.BufferGeometry();
  const count=points.length;
  const vertices=new T.BufferAttribute(new Float32Array(3*count*side),3);
  surface.setAttribute('position',vertices);
  const indices=[];
  for(let i=1;i<count;i++) for(let j=0;j<side;j++){
    const a=side*(i-1)+j, b=side*(i-1)+(j+1)%side;
    indices.push(a,b,b+side,a,b+side,a+side);
  }
  surface.setIndex(indices);
  const line=new T.Mesh(surface,material);
  line.frustumCulled=false;
  return {line,vertices,surface};
}

function piping(T,rig,indices,width,tint) {
  const sides=7;
  const tube=geometry(T,indices,sides,new T.MeshStandardMaterial({color:tint,roughness:.53,side:T.DoubleSide}));
  rig.add(tube.line);
  const tangent=new T.Vector3(), normal=tangent.clone(), second=tangent.clone(), origin=tangent.clone(), pt=tangent.clone();
  function update(pos,normals) {
    for(let i=0;i<indices.length;i++){
      const start=indices[i-1] ?? indices[i], end=indices[i+1] ?? indices[i];
      const id=indices[i];
      origin.fromBufferAttribute(pos,id);
      tangent.fromBufferAttribute(pos,end).sub(pt.fromBufferAttribute(pos,start)).normalize();
      normal.fromBufferAttribute(normals,id);
      second.crossVectors(normal,tangent).normalize();
      normal.crossVectors(tangent,second).normalize();
      for(let j=0;j<sides;j++){
        pt.copy(origin).addScaledVector(normal,width*cos(j*2*PI/sides)).addScaledVector(second,width*sin(j*2*PI/sides));
        tube.vertices.setXYZ(i*sides+j,pt.x,pt.y,pt.z);
      }
    }
    tube.vertices.needsUpdate=true;
    tube.surface.computeVertexNormals();
  }
  return { mesh:tube.line, update };
}

export function rainHood(T,head) {
  const fabric=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(3*columns*rows),3);
  fabric.setAttribute('position',pos);
  const palette=[], colors=[];
  for(let i=0;i<rows;i++) for(let j=0;j<columns;j++){
    const a=point(i,j);
    const tint=new T.Color(j===1 || j===columns-2 ? '#ed9627' : '#ffaf2d');
    const facing=Math.min(j,columns-1-j);
    const blend=.95-.17*Math.cos(i*.57+j*.92)*Math.exp(-i/8);
    tint.multiplyScalar(blend*(facing===0 && i<22 ? 1.08 : 1));
    colors.push(tint.r,tint.g,tint.b);
    if(i<rows-1 && j<columns-1) palette.push(a,a+1,a+columns,a+1,a+columns+1,a+columns);
  }
  fabric.setIndex(palette);
  fabric.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const shell=new T.Mesh(fabric,new T.MeshStandardMaterial({vertexColors:true,roughness:.44,metalness:.06,side:T.FrontSide}));
  const lining=new T.Mesh(fabric,new T.MeshStandardMaterial({color:'#753712',roughness:.85,side:T.BackSide}));
  shell.frustumCulled=lining.frustumCulled=false;
  shell.name='Oilskin'; lining.name='Lining';
  head.add(shell,lining);
  const seams=[piping(T,head,rim,.031,'#ffb635')];
  const toggles=[];
  for(const side of [0,columns-1]){
    const edge=side===0 ? 1 : -1;
    const crease=Array.from({length:20},(_,i)=>point(i+1,side+edge));
    const dart=Array.from({length:29},(_,i)=>point(i+1,side+edge*(6+Math.round(i/9))));
    seams.push(piping(T,head,crease,.008,'#c67e27'),piping(T,head,dart,.012,'#ec921f'));
    const grip=new T.Group();
    const ring=new T.Mesh(new T.TorusGeometry(.047,.012,8,18),new T.MeshStandardMaterial({color:'#bc863d',metalness:.66,roughness:.43}));
    const stop=new T.Mesh(new T.CylinderGeometry(.035,.037,.088,12),
      new T.MeshStandardMaterial({color:'#283241',roughness:.61}));
    stop.rotation.z=side ? -.43 : .43;
    stop.position.z=.032;
    grip.add(ring,stop);
    toggles.push({grip,at:jaw+side});
    head.add(grip);
  }
  let previous;
  function drape(index,secured) {
    if (!cloth.has(secured)) cloth.set(secured,clothTrack(secured));
    const next=cloth.get(secured)[index];
    if(next===previous)return;
    previous=next;
    pos.array.set(next);
    pos.needsUpdate=true;
    fabric.computeVertexNormals();
    for (const seam of seams) seam.update(pos,fabric.attributes.normal);
    for (const {grip,at} of toggles) {
      grip.position.fromBufferAttribute(pos,at);
      grip.position.z+=.029;
      grip.visible=secured;
    }
  }
  return {drape,shell,lining,seams:seams.map(s=>s.mesh)};
}
