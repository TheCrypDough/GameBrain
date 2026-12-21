import * as T from './vendor/three.module.js';

const palettes = {
  morning:[0xf1f3df,0x468fc1,0xe4f0ee,0xffdfaa,1.88,2.3,0x308394],
  sunset:[0xffcb90,0x6788b6,0xd2cce0,0xffb475,1.52,3.02,0x286e7f],
  blue:[0x776683,0x0c193e,0x749adc,0xa9c9ff,.87,1.3,0x142747]
};

const vertex=`varying vec3 place;
  void main(){
    vec4 pt=modelMatrix*vec4(position,1.);
    place=pt.xyz;
    gl_Position=projectionMatrix*viewMatrix*pt;
  }`;
const color=val=>new T.Color(val);
const field=value=>({ value });
const noise=`float grain(vec2 p){
  return fract(52.982*fract(dot(p,vec2(.06711,.005838))));
}
float cloud(vec2 p) {
  vec2 i=floor(p),v=smoothstep(vec2(0.),vec2(1.),fract(p));
  return mix(mix(grain(i),grain(i+vec2(1.,0.)),v.x),
             mix(grain(i+vec2(0.,1.)),grain(i+vec2(1.,1.)),v.x),v.y);
}`;

export function daylight(scene,time,small) {
  const [low,high,sky,sun,fill,key,sea]=palettes[time], night=time==='blue';
  const fog=color(low).lerp(color(sky),.31);
  scene.fog=new T.FogExp2(fog,night?.017:.012);
  scene.background=color(low);
  const clock=field(0);
  const uniforms={low:field(color(low)),high:field(color(high)),sea:field(color(sea)),clock,night:field(night?1:0)};
  const skybox=new T.Mesh(new T.SphereGeometry(420,28,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,vertexShader:vertex,uniforms,fragmentShader:`
    varying vec3 place;
    uniform vec3 low,high;
    uniform float clock,night;
    ${noise}
    void main(){
      vec3 ray=normalize(place-cameraPosition);
      float h=max(0.,ray.y), v=pow(h,.7);
      vec3 light=normalize(vec3(-.305,.215,-1.));
      float dist=length(ray-light);
      vec3 tint=mix(low,high,smoothstep(.01,.88,v));
      vec2 uv=ray.xz/max(.02,h+.1);
      uv.x+=clock*.014;
      float a=cloud(uv*2.)*.7+cloud(uv*5.)*.2+cloud(uv*10.)*.1;
      tint=mix(tint,mix(low,vec3(1.),.22),smoothstep(.63,.9,a)*smoothstep(.03,.27,h)*.49);
      tint+=vec3(1.,.65,.27)*.43*exp(-7.*dist);
      tint=mix(tint,vec3(1.4,1.2,.91),1.-smoothstep(.055,.057,dist));
      float sparkle=step(.997,grain(floor(uv*110.)))*night;
      gl_FragColor=vec4(tint+sparkle*.45,1.);
      #include <colorspace_fragment>
    }` }));
  skybox.renderOrder=-5;
  const ocean=new T.Mesh(new T.PlaneGeometry(550,550),new T.ShaderMaterial({
    uniforms,vertexShader:vertex,fragmentShader:`
      varying vec3 place;
      uniform float clock;
      uniform vec3 low,sea;
      ${noise}
      void main(){
        vec3 p=place-cameraPosition;
        vec2 q=place.xz*vec2(.28,1.92);
        q.x+=.44*sin(q.y*.64+clock*.62);
        float f=.68*cloud(q+clock*.55)+.32*cloud(q*.56-clock*.38);
        float coast=smoothstep(44.,219.,length(p));
        float sun=exp(-abs(normalize(p).x+.281)*11.);
        vec3 base=mix(sea,low,.18*f+.46*coast);
        vec3 light=vec3(1.,.94,.72)*(sun*.73+.06)*smoothstep(.62,.82,f);
        gl_FragColor=vec4(base+light,1.);
        #include <colorspace_fragment>
      }`
  }));
  ocean.position.y=-2.6;
  ocean.rotation.x=-Math.PI/2;
  const lamp=new T.DirectionalLight(sun,key);
  lamp.position.set(-42,54,-24);
  lamp.castShadow=!small;
  const view=lamp.shadow.camera;
  Object.assign(view,{left:-44,right:44,top:42,bottom:-42,near:1,far:153});
  view.updateProjectionMatrix();
  lamp.shadow.mapSize.set(2048,2048);
  lamp.shadow.normalBias=.042;
  lamp.shadow.bias=-.00028;
  scene.add(new T.HemisphereLight(sky,night?0x836980:0xd0a693,fill),lamp,lamp.target,skybox,ocean);
  return { clock, lamp, skybox, ocean };
}

export function glowTexture() {
  const size=64, pixels=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++) {
    const r=Math.hypot(i-31.5,j-31.5)/32,k=4*(i+size*j);
    pixels.set([255,255,255,Math.round(242*Math.max(0,1-r)**2.7)],k);
  }
  const image=new T.DataTexture(pixels,size,size,T.RGBAFormat);
  image.magFilter=image.minFilter=T.LinearFilter;
  image.needsUpdate=true;
  return image;
}
