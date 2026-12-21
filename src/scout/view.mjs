import * as T from './vendor/three.module.js';

import { festival } from './festival.mjs';
const d=Math.PI/180;
const sand=new T.Color(0xe8a963);
const chalk=new T.Color(0xffecd0);
const grass=new T.Color(0xaace8b);
const slate=new T.Color(0x4e7470);

function surface(positions,kind,low,high,bell) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(positions,3));
  g.computeVertexNormals();
  const normal=g.attributes.normal.array;
  const colored=new Float32Array(positions.length);
  const color=new T.Color();
  for(let i=0;i<positions.length;i+=9) {
    const y=positions[i+1], ny=normal[i+1];
    if(kind==='terrain') {
      color.set(0x578979).lerp(grass,Math.min(1,(y-low)/Math.max(1,high-low)*1.6));
    } else if (kind==='street')color.set(0xd7bf97);
    else if(bell&&Math.abs(positions[i])<5&&Math.abs(positions[i+2]+23)<5) {
      color.set(ny>.12&&ny<.98?0x953a22:0xffbc66);
    }
    else if(ny>.98)color.set(0xe4ae73);
    else if(ny>.12)color.set(0xbe6650);
    else {
      // A face keeps its color across both triangles. Respect north/south walls.
      const plane=normal[i]*positions[i]+normal[i+2]*positions[i+2];
      const k=Math.sin(Math.round(plane*50)*.4791);
      color.copy(k<-.5?slate:k>.39?chalk:sand);
    }
    for(let j=0;j<9;j+=3)color.toArray(colored,i+j);
  }
  g.setAttribute('color',new T.BufferAttribute(colored,3));
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  if(kind==='city') {
    // Windows are only a visual rhythm on vertical surfaces. They do not
    // contribute geometry, permissions or collision to a location.
    mat.onBeforeCompile=shader=>{
      const shared='varying vec3 surveyP; varying vec3 surveyN;\n';
      shader.vertexShader=shared+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsurveyP=position; surveyN=normal;');
      shader.fragmentShader=shared+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        if (abs(surveyN.y)<0.06 ${bell?'&& (abs(surveyP.x)>5. || abs(surveyP.z+23.)>5.)':''}) {
          float x=dot(surveyP.xz,vec2(surveyN.z,-surveyN.x));
          vec2 grid=vec2(x/2.75, (surveyP.y-0.65)/3.0);
          float fade=1.0-smoothstep(0.03,0.28,length(fwidth(grid)));
          vec2 aperture=abs(fract(grid)-vec2(.5,.5));
          float pane=(1.-smoothstep(.146,.165,aperture.x))*(1.-smoothstep(.227,.244,aperture.y));
          pane*=smoothstep(.005,.023,aperture.x);
          float lit=step(.86,fract(sin(dot(floor(grid),vec2(27.7,91.913)))*1232.7));
          diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.044,.106,.132),vec3(1.25,.72,.21),lit),fade*pane*.93);
        }
      `);
    };
  }
  if(kind==='street'&&bell)mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 floorP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloorP=position.xz;');
    shader.fragmentShader='varying vec2 floorP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 tile=vec2(floorP.x*1.35,floorP.y*2.);
      tile.x+=floor(tile.y)*.5;
      vec2 seams=abs(fract(tile)-.5);
      float edge=smoothstep(.435,.5,max(seams.x,seams.y));
      float dist=length(floorP);
      float closeup=1.-smoothstep(.13,.9,length(fwidth(tile)));
      float ring=(1.-smoothstep(.21,.29,abs(dist-9.0)))+(1.-smoothstep(.12,.19,abs(dist-7.85)));
      float star=dist>0.01?cos(8.*atan(floorP.x,floorP.y)):1.;
      float center=1.-smoothstep(5.1+star*1.42,5.27+star*1.42,dist);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.275,.133),center);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,.245,.19),ring);
      diffuseColor.rgb*=1.-edge*.165*closeup;
    `);
  };
  const mesh=new T.Mesh(g,mat);
  mesh.castShadow=kind==='city';
  mesh.receiveShadow=true;
  return mesh;
}
export function preview(canvas,scene,field,{capture=false,scale=1}={}) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:capture});
  const {east,west,north,south}=scene.bounds;
  const size=Math.max(east-west,north-south,field.high-field.low);
  const center=new T.Vector3((east+west)*.5,(field.low+field.high)*.5,-(north+south)*.5);
  const far=Math.max(1200,Math.hypot(2*size,11000)+size*2);
  const camera=new T.PerspectiveCamera(50,16/9,.12,far);
  camera.rotation.order='YXZ';
  const world=new T.Scene();
  const sky=new T.Mesh(new T.SphereGeometry(far*.83,32,18),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 ray;
      void main(){
        vec3 n=normalize(ray);
        float sun=max(0.,dot(n,normalize(vec3(-.84,.64,-.48))));
        vec3 col=mix(vec3(1.,.782,.539),vec3(.093,.421,.637),smoothstep(.012,.63,n.y));
        col+=vec3(.82,.52,.312)*pow(sun,29.0)+vec3(.81)*smoothstep(.9975,.998,sun);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder=-5;sky.frustumCulled=false;
  world.add(sky);
  world.fog=new T.FogExp2(0xffdeb6,.53/Math.max(120,size));
  const sun=new T.DirectionalLight(0xffdbad,2.55);
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(new T.Vector3(-.84,.64,-.48).normalize(),size*1.5);
  world.add(sun.target,sun,new T.HemisphereLight(0xfff5e5,0xcbdbf9,1.54));
  if(scene.city.length && size<=3000) {
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.shadowMap.needsUpdate=true;
    sun.castShadow=true;
    const span=.76*size;
    Object.assign(sun.shadow.camera,{top:span,bottom:-span,left:-span,right:span,near:.1,far:size*3});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1536,1536);
    sun.shadow.normalBias=.085;
    sun.shadow.bias=-.00013;
  }
  for(const key of ['terrain','street','city'])
    if(scene[key].length)world.add(surface(scene[key],key,field.low,field.high,scene.landmark));
  if(scene.landmark)festival(world,scene);
  function draw(pose) {
    const width=capture?canvas.width:Math.min(1440,Math.ceil((canvas.clientWidth||640)*Math.min(2,window.devicePixelRatio)*scale));
    const height=capture?canvas.height:Math.round(width*9/16);
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    camera.position.set(pose.east,pose.up,-pose.north);
    camera.rotation.set(pose.pitch*d,-pose.heading*d,0,'YXZ');
    sky.position.copy(camera.position);
    camera.fov=2*Math.atan(Math.tan(pose.fov*d/2)*9/16)/d;
    const elevation=Math.max(0,pose.up-field.high);
    camera.near=Math.max(.12,elevation*.001);
    world.fog.density=.53/Math.max(120,size,elevation*2);
    camera.updateProjectionMatrix();
    renderer.render(world,camera);
  }
  return {draw,dispose(){
    world.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();obj.material.dispose();}});
    sun.shadow.dispose();
    renderer.dispose();
  }};
}
