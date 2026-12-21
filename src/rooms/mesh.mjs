import { degree,range } from './geometry.mjs';
import { finishes } from './surface.mjs';
import { parts } from './shell.mjs';

function floor(T,f){
  const position=[],uv=[],indices=[];
  function face(x,n,y,u,v){
    position.push(x,y,-n);uv.push(u,v);
    return position.length/3-1;
  }
  const z=f.base,h=f.height,points=f.points;
  for(const [x,n] of points){
    face(x,n,z+h,x,n);
    face(x,n,z,x,n);
  }
  let signed=0;
  for(const [a,b,c] of f.faces)indices.push(a*2,b*2,c*2,c*2+1,b*2+1,a*2+1);
  for(let i=0;i<points.length;i++){
    const [x,y]=points[i],[u,v]=points[(i+1)%points.length];signed+=x*v-u*y;
  }
  const loop=signed>=0?points:points.toReversed();
  for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length],len=range(a,b);
    const k=face(...a,z,0,0);
    face(...b,z,len,0);face(...b,z+h,len,h);face(...a,z+h,0,h);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

function kit(T,quality){
  const n=quality==='full'?24:12;
  return {
    box:new T.BoxGeometry(),tube:new T.CylinderGeometry(.5,.5,1,n),
    shade:new T.CylinderGeometry(.18,.5,1,n),pot:new T.CylinderGeometry(.5,.35,1,n),
    orb:new T.SphereGeometry(.5,n,n/2),ring:new T.TorusGeometry(.48,.012,8,n*2),
  };
}

function bake(T,items,name){
  let nv=0,ni=0;
  for(const {geometry:g} of items){nv+=g.attributes.position.count;ni+=g.index.count;}
  const pos=new Float32Array(nv*3),normal=new Float32Array(nv*3),uv=new Float32Array(nv*2);
  const color=new Float32Array(nv*3),index=new (nv>65535?Uint32Array:Uint16Array)(ni);
  const spans=[];
  const scale=finishes[name][4],p=new T.Vector3(),q=new T.Vector3();
  const m=new T.Matrix4(),norm=new T.Matrix3();
  let i=0,k=0;
  for(const {value:v,geometry:g} of items){
    const begin=i,first=k;
    const {position,normal:n,uv:tex}=g.attributes;
    const tint=new T.Color(v.tint??finishes[name][0]);
    const [w,h,d]=v.size||[1,1,1];
    if(v.xyz){
      const [x,y,z]=v.rotation;
      m.makeRotationFromEuler(new T.Euler(x*degree,y*degree,z*degree,'YXZ'));
      m.scale(new T.Vector3(w,h,d));m.setPosition(...v.xyz);
    }else m.identity();
    norm.getNormalMatrix(m);
    for(let j=0;j<position.count;j++,i++){
      p.fromBufferAttribute(position,j).applyMatrix4(m).toArray(pos,i*3);
      q.fromBufferAttribute(n,j);
      const up=Math.abs(q.y)>.5;
      let u=tex.getX(j),t=tex.getY(j);
      if(v.shape==='box'){
        const sideways=Math.abs(q.x)>.5;
        u*=sideways?d:w;t*=up?d:h;
        // Anchor adjacent sections to common world axes where possible.
        if(!up){
          if(sideways)u+=v.xyz[2]*Math.cos(v.rotation[1]*degree)-v.xyz[0]*Math.sin(v.rotation[1]*degree);
          else u+=v.xyz[0]*Math.cos(v.rotation[1]*degree)-v.xyz[2]*Math.sin(v.rotation[1]*degree);
          t+=v.xyz[1]-h/2;
        }
      }
      uv[i*2]=u/scale;uv[i*2+1]=t/scale;
      q.applyNormalMatrix(norm).toArray(normal,i*3);
      tint.toArray(color,i*3);
    }
    for(let j=0;j<g.index.count;j++)index[k++]=g.index.array[j]+begin;
    spans.push({id:v.id,first,count:k-first,begin,vertices:i-begin});
  }
  return {name,pos,normal,color,uv,index,spans};
}

// The editor and engine writers consume the same real geometry. Spans
// retain ownership after batching, including a door frame inside a wall.
export function meshes(T,plan,quality='full',geometry=parts(plan,quality)){
  const shapes=kit(T,quality),groups=new Map();
  for(const value of geometry){
    const name=value.surface;
    if(!groups.has(name))groups.set(name,[]);
    const geometry=value.shape==='floor'?floor(T,value):shapes[value.shape];
    groups.get(name).push({value,geometry});
  }
  return Array.from(groups,([name,items])=>bake(T,items,name));
}
