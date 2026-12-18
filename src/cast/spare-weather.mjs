import * as T from './vendor/three.module.js';

const view=`
varying vec3 where;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  where=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;

// A broken swell under a cold bank of low cloud. Keep the beam and the
// reflection on the same bearing as the light on the headland.
const coast=`
varying vec3 where;
uniform float time;
uniform float light;
uniform vec3 beacon;
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 q=floor(p),v=fract(p);
  v=v*v*(3.-2.*v);
  return mix(mix(hash(q),hash(q+vec2(1.,0.)),v.x),
    mix(hash(q+vec2(0.,1.)),hash(q+1.),v.x),v.y);
}
float air(vec2 p){
  return noise(p)*.67+noise(p*2.8)*.23+noise(p*6.9)*.1;
}
void main(){
  vec3 d=normalize(where-cameraPosition);
  vec3 l=normalize(beacon-cameraPosition);
  float a=atan(d.x,-d.z),b=atan(l.x,-l.z);
  float y=d.y;
  float x=abs(a-b);
  vec3 haze=vec3(.087,.246,.336);
  vec3 deep=vec3(.007,.036,.089);
  vec3 warm=vec3(1.,.51,.15);
  vec2 p=vec2(a*3.4-.05*time,16.*y);
  float clouds=air(p+3.9);
  vec3 col=mix(haze,deep,smoothstep(.0,.50,y+.11*clouds));
  col*=.36+.69*clouds;
  col+=vec3(.062,.084,.111)*smoothstep(.3,.66,clouds)*exp(-10.*abs(y-.093));
  float ridge=.022+.029*noise(vec2(13.*a,4.))+.011*noise(vec2(62.*a,34.));
  col=mix(deep*1.6+.15*haze,col,smoothstep(ridge-.005,ridge+.002,y));
  float head=.057-.42*x+.022*noise(vec2(36.*a,9.))+.005*noise(vec2(312.*a,0.));
  col=mix(deep*.48,col,smoothstep(head-.002,head+.002,y));
  if(y<-.017) {
    vec2 sea=vec2(a*19.,log(.018-y)*10.);
    float wave=air(sea*vec2(.44,1.)+time*vec2(.36,-.468));
    float h=sin(sea.y*2.2+2.1*time+wave*7.+sea.x*.66)*.5+.5;
    vec3 water=mix(deep*.55,haze*.32,smoothstep(.32,1.02,.48*h+wave*.6));
    water+=.18*haze*pow(h,7.)*wave;
    water+=warm*pow(h,6.)*(.115+.71*light)*exp(-81.*x/(.55+2.*wave));
    col=mix(col,water,smoothstep(.017,.036,-y));
  }
  float flare=length(vec2(a-b,y-l.y));
  float beam=abs(y-l.y+.021*x)/(.009+.115*x);
  col+=warm*light*(.85*exp(-19.*flare)+.34*exp(-beam*beam-4.*x))*(.33+.84*clouds);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rain=`
varying vec3 where;
uniform float time;
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1891,.11369,.15787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
vec2 drop(vec2 p,float s){
  vec2 cell=floor(p);
  vec2 v=fract(p)-.5;
  float seed=hash(cell);
  v.x+=.58*(seed-.5);
  v.y+=.46*(hash(cell+3.)-.5);
  float a=length(v*vec2(1.,s))/(.04+.09*seed);
  float bead=1.-smoothstep(.27,1.2,a);
  float edge=smoothstep(.16,.7,a);
  return vec2(bead,bead*(.12+edge*step(0.,v.y+.34*v.x)))*smoothstep(.1,.33,seed);
}
void main(){
  vec2 g=where.xy;
  vec2 v=vec2(g.x-.135*g.y,g.y);
  vec2 r=drop(g*vec2(32.,28.),.75)*.67+drop(g*vec2(68.,65.),.89)*.52;
  float k=hash(vec2(floor(v.x*13.),1.));
  v.y+=time*(.061+.26*k)+.05*sin(time*2.2+5.*k);
  r+=drop(v*vec2(13.,9.),.59);
  float track=fract(v.x*13.)-.5;
  float film=.35*pow(1.-abs(track),24.)*step(.7,k)*smoothstep(.2,.72,fract(v.y*1.35));
  float fall=pow(1.-abs(fract((g.x-.26*g.y)*25.)-.5),61.)*
    smoothstep(.67,.95,fract(3.1*g.y+3.9*time+17.*k))*.47;
  float fog=(1.-smoothstep(1.07,1.58,g.y))*.21;
  vec3 tint=mix(vec3(.007,.029,.045),vec3(.43,.8,.95),clamp(r.y+.64*fall,0.,1.));
  gl_FragColor=vec4(tint,.073+fog+film+.69*fall+.51*r.x);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function weather(scene,p) {
  const {make,group,glow,cyl,box,metal,dark,hoop,standard}=p;
  const beacon=new T.Vector3(-5.18,4.174,-20);
  const uniforms={time:{value:0},light:{value:1},beacon:{value:beacon}};
  const outside=make(scene,new T.SphereGeometry(88,32,24),new T.ShaderMaterial({
    side:T.BackSide,uniforms,vertexShader:view,fragmentShader:coast,depthWrite:false
  }));
  outside.castShadow=outside.receiveShadow=false;
  const pane=make(scene,new T.PlaneGeometry(5.7,2.32),new T.ShaderMaterial({
    uniforms,vertexShader:view,fragmentShader:rain,transparent:true,depthWrite:false
  }),0,2.18,-2.166);
  pane.castShadow=pane.receiveShadow=false;
  const light=group(scene,beacon.x,beacon.y,beacon.z);
  const stone=standard(0x91afbd,.87);
  const stripe=standard(0x6b342a,.82);
  cyl(light,stone,0,-2.024,0,.43,3.491,.696,16);
  const rock=standard(0x102532,.89);
  for(let j=0;j<11;j++) {
    const m=make(light,new T.DodecahedronGeometry(1,0),rock,(j-5)*.356,-3.59,-.05+p.random()*.15);
    m.scale.set(.99,.49+.33*Math.cos((j-5)*.456),1.2);
    m.rotation.y=j*.752;
  }
  cyl(light,stripe,0,-1.08,0,.462,.64,.508,16);
  cyl(light,metal,0,-.35,0,.64,.14);
  cyl(light,dark,0,.391,0,.05,.295,.69,12);
  cyl(light,metal,0,.65,0,.021,.36);
  for (let i=0;i<8;i++){
    const a=Math.PI*i/4;
    cyl(light,dark,.45*Math.sin(a),-.012,.45*Math.cos(a),.044,.55);
  }
  hoop(light,metal,0,.218,0,.52,.037).rotation.x=Math.PI/2;
  const glass=new T.MeshBasicMaterial({color:0xffd47b,toneMapped:false});
  cyl(light,glass,0,-.021,0,.421,.47);
  for(let i=0;i<3;i++)box(light,glass,-.154,-.83-i*.71,.497+i*.051,.098,.209,.025);
  const flash=glow(light,0xffbe65,0,0,.52,4.8,3.8);
  const streak=glow(light,0xffd486,0,0,.53,8.5,.261);
  return seconds=>{
    const beam=.14+Math.pow(Math.max(0,Math.cos((seconds-1.22)*1.24)),12);
    uniforms.time.value=seconds;
    uniforms.light.value=beam;
    glass.color.setRGB(1.11,.5,.128).multiplyScalar(.57+.9*beam);
    flash.material.opacity=beam;
    streak.material.opacity=.81*beam;
  };
}
