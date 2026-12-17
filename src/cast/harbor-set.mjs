// Editable stand-ins for the browser-only water, sky and rain shaders.
// Everything is geometry, vertex color, a standard material or a light.
export function harborSet(T) {
  const group=new T.Group();
  group.name='NorthSound';
  const box=new T.BoxGeometry();
  function add(name,geometry,material,x,y,z) {
    const node=new T.Mesh(geometry,material);
    node.name=name;
    node.position.set(x,y,z);
    group.add(node);
    return node;
  }
  function beam(name,material,w,h,d,x,y,z,tilt=0) {
    const node=add(name,box,material,x,y,z);
    node.scale.set(w,h,d);
    node.rotation.z=tilt;
  }
  const frame=new T.MeshStandardMaterial({color:'#122c3c',roughness:.63});
  const metal=new T.MeshStandardMaterial({color:'#bc7a4d',metalness:.29,roughness:.51});
  beam('BridgeLowerWall',frame,34,5,.15,0,-2.25,-1.69);
  beam('Sill',frame,34,.18,.29,0,.31,-1.62);
  beam('Trim',metal,34,.035,.3,0,.4,-1.62);
  beam('Lintel',frame,34,.16,.25,0,3.69,-1.9);
  for (const x of [-8,-4.7,-1.66,1.66,4.7,8]) {
    beam('Window',frame,.16,5,.18,x,1.82,-1.93,-.093);
    beam('Trim',metal,.023,5,.2,x+.068,1.82,-1.93,-.093);
  }

  // Horizontal bands facing the camera. The skyline has two layers so
  // that the head, window, lighthouse and distant shore have real parallax.
  function strip(name,z,layers,columns=1) {
    const vertices=[],colors=[],indices=[];
    for(const [i,[y,tint]] of layers.entries()) {
      const color=new T.Color(tint);
      for (let j=0;j<=columns;j++) {
        const x=58*(j/columns-.5);
        vertices.push(x,typeof y==='function'?y(x):y, z);
        colors.push(color.r,color.g,color.b);
        if(i && j) {
          const n=i*(columns+1)+j;
          indices.push(n-columns-2,n-columns-1,n, n-columns-2,n,n-1);
        }
      }
    }
    const surface=new T.BufferGeometry();
    surface.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    surface.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    surface.setIndex(indices);
    surface.computeVertexNormals();
    add(name,surface,new T.MeshBasicMaterial({vertexColors:true}),0,0,0);
  }
  const {sin,cos}=Math;
  strip('Dusk',-42,[[-12,'#ffae78'],[1.92,'#ffbd88'],[4.9,'#d37658'],[8.4,'#6f496b'],[14,'#172944']]);
  strip('Granite',-31,[[0,'#394158'],[x=>2.15+.54*cos(.63*x)+.35*sin(1.39*x)+.12*sin(7*x),'#765773']],160);
  strip('Breakwater',-22,[[-2,'#13334b'],[.19,'#12304a'],[.24,'#1a3e54'],[.38,'#0e2134'],[x=>1.38+.22*cos(.55*x)+.13*cos(2.32*x)+.06*sin(8*x),'#344764']],160);
  const chalk=new T.MeshStandardMaterial({color:'#ffe8bc'});
  const red=new T.MeshStandardMaterial({color:'#b93622'});
  const lamp=new T.MeshBasicMaterial({color:'#fff4b6'});
  add('Beacon',new T.CylinderGeometry(.104,.25,3.12,16),chalk,-2.05,1.64,-9.5);
  for (let i=0;i<11;i++) {
    const scale=.32+.27*cos(i*2.33);
    const boulder=add('Reef',new T.DodecahedronGeometry(.57),frame,
      -2.05+.84*cos(3.1+i*2.4),.19+.06*sin(i*2.73),-9.5+.66*sin(i*2.4));
    boulder.scale.set(1.14,.58+scale,.95);
    boulder.rotation.y=i*1.7;
  }
  beam('LanternDeck',red,.45,.09,.36,-2.05,3.18,-9.5);
  beam('Light',lamp,.25,.24,.22,-2.05,3.32,-9.5);
  beam('Roof',red,.35,.12,.29,-2.05,3.48,-9.5);

  const sea=new T.PlaneGeometry(58,26,158,124);
  const p=sea.attributes.position;
  const colors=[];
  const base=new T.Color('#153653'),ice=new T.Color('#48829d'),sun=new T.Color('#ffc980');
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),z=p.getY(i);
    const chop=sin(6*z+.86*sin(x*3.4+z))*.37+.24*cos(z*10.2-x)+.19*cos(z*8+sin(x*2.4));
    const light=sin(9.32*x+1.73*z)*cos(21.7*z+3.4*x);
    p.setZ(i,.074*chop);
    const reflection=Math.exp(-((x+2.05)**2)*6)*Math.max(0,.23+chop+.3*light);
    const c=base.clone().lerp(ice,.31+.45*chop+.22*light).lerp(sun,Math.min(1,reflection));
    const white=Math.max(0,(light+.53*chop)-1);
    c.addScalar(.28*white);
    colors.push(c.r,c.g,c.b);
  }
  sea.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  sea.computeVertexNormals();
  add('Water',sea,new T.MeshBasicMaterial({vertexColors:true}),0,.18,-14.94).rotation.x=-Math.PI/2;
  for(let i=0;i<39;i++) {
    beam('QuayLight',lamp,.062,.055,.047,14*sin(.92+7.83*i),.82+.081*sin(4*i),-18.42);
  }

  function light(name,color,power,x,y,z) {
    // Blender's standard glTF importer converts lux to sun strength. Godot
    // in nonphysical mode uses its own multiplier in the packaged scene.
    const node=new T.DirectionalLight(color,683*power);
    node.name=name;
    node.position.set(x,y,z);
    node.lookAt(0,0,0);
    node.target.position.set(0,0,-1);
    node.add(node.target);
    group.add(node);
  }
  light('Key','#ffdfbb',2.8,-2.9,3.5,4);
  light('Fill','#bbe2ff',1.38,3.1,1.1,4);
  light('Rim','#95e4ff',4.1,3.45,1.34,-2.88);
  light('Bounce','#ffb685',.64,-1,-2,3);
  return group;
}
