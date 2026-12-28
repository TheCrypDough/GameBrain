import * as T from '../cast/three.module.js';
import {environmentWaves} from '../environment/sampler.mjs';

const moods={
  day:['5aaaae','ffe7bc','fff8d7',0.8,1],
  dawn:['488cc8','ffb689','fff0ce',0.135,1.02],
  dusk:['534d87','ff9364','ffc389',0.16,0.83],
  moon:['0d1a39','446885','c7e8ff',0.36,0.36]
};
const tone=hex=>new T.Vector3(...hex.match(/../g).map(c=>parseInt(c,16)/255));

export function uniforms(){
  const vectors=['skyColor','horizon','sunColor','sun','wind','breeze','drift','offset'];
  const values=Object.fromEntries(vectors.map(k=>[k,{value:new T.Vector3()}]));
  for(const k of ['energy','rain','visibility','time','level','seed','overhead'])values[k]={value:0};
  values.bands={value:[new T.Vector4(),new T.Vector4(),new T.Vector4()]};
  return values;
}

export function light(u,land,plan,state){
  const [sky,air,beam,y,strength]=moods[land.light];
  u.skyColor.value.copy(tone(sky));
  u.horizon.value.copy(tone(air));
  u.sunColor.value.copy(tone(beam));
  u.sun.value.set(.61,y,-1).normalize();
  u.energy.value=strength;
  u.wind.value.set(state.windEast,0,-state.windNorth);
  u.breeze.value.set(state.baseWindEast,state.gustStrength,-state.baseWindNorth);
  u.offset.value.set(state.windDriftEast,0,-state.windDriftNorth);
  u.drift.value.set(state.driftEast,0,-state.driftNorth);
  u.rain.value=state.rain/78;
  u.visibility.value=state.visibility;
  u.level.value=plan.water;
  u.time.value=state.time;
  u.seed.value=plan.profile.seed%997;
  environmentWaves(plan.profile.seed).forEach((wave,i)=>{
    u.bands.value[i].set(wave.east*wave.waveNumber,-wave.north*wave.waveNumber,
      wave.phase-state.time*wave.radiansPerSecond,(wave.share*state.waveHeight+(i===2?state.windChop:0))/2);
  });
}
const air=`
  uniform vec3 skyColor,horizon,sunColor,sun,wind,breeze,drift,offset;
  uniform float energy,rain,visibility,time,level,seed,overhead;
  uniform vec4 bands[3];
  float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
    a+=dot(a,a.yzx+19.19);
    return fract((a.x+a.y)*a.z);
  }
  float noise2d(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
      mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  vec3 clouded(vec3 c){
    return mix(c,vec3(.43,.54,.62)*energy,.82*rain);
  }
  vec3 haze(vec3 p,vec3 color){
    vec3 ray=p-cameraPosition;
    float d=length(ray);
    float f=(1.-exp(-d*(.00045+1.16/visibility)))*(1.-.92*overhead);
    f=mix(f,1.,smoothstep(510.,895.,max(abs(p.x),abs(p.z)))*(1.-overhead));
    float halo=pow(max(dot(normalize(ray),sun),0.),6.);
    vec3 distant=mix(skyColor,horizon,clamp(.94-p.y*.003,.5,1.));
    return mix(color,clouded(distant+halo*sunColor*.28),f);
  }
  vec3 lit(vec3 color,vec3 n,float occlusion){
    float diffuse=max(dot(n,sun),0.);
    float rim=max(0.,dot(n,normalize(vec3(.7,.12,.42))));
    vec3 ambient=vec3(.29,.33,.44)+skyColor*.19;
    return color*(ambient+sunColor*(diffuse*.72+rim*.15)*(1.-rain*.78))*energy*occlusion;
  }
`;

export function skyDome(u){
  const material=new T.ShaderMaterial({uniforms:u,side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
    fragmentShader:air+`
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        float high=smoothstep(-.03,.52,d.y);
        vec3 c=mix(horizon,skyColor,pow(high,.53));
        float s=clamp(dot(d,sun),0.,1.);
        c+=sunColor*(.19*pow(s,7.)+.48*pow(s,90.));
        c=mix(c,sunColor*1.32,smoothstep(.9981,.9985,s));
        vec2 p=d.xz/max(.12,d.y+.08)*1.7-offset.xz*.003;
        float billow=noise2d(p+seed)*.57+noise2d(p*2.8)*.26+noise2d(p*7.7)*.17;
        float cover=smoothstep(.47,.74,billow+.21*rain)*smoothstep(-.004,.19,d.y);
        c=mix(c,mix(horizon*.7,sunColor,billow)*energy,cover*.78);
        for(int i=0;i<3;i++){
          float z=float(i);
          vec2 ridge=d.xz*3.1+vec2(seed+z*63.,z*37.);
          float rise=.014-z*.015+noise2d(ridge)*.073+noise2d(ridge*3.2)*.025+noise2d(ridge*12.)*.008;
          float distant=smoothstep(-.004,.003,rise-d.y);
          vec3 hue=mix(horizon,vec3(.14,.27,.51)*energy,.31+.12*z);
          c=mix(c,hue,distant* smoothstep(-.025,.075,d.y)*(1.-overhead)*(.88-.68*pow(s,96.)));
        }
        float stars=step(.993,hash(floor(d.xy*470.)))*high*(1.-smoothstep(.35,.55,energy));
        gl_FragColor=vec4(clouded(c+stars*.62),1.);
      }`});
  const dome=new T.Mesh(new T.SphereGeometry(1500,28,16),material);
  dome.frustumCulled=false;
  dome.renderOrder=-2;
  return dome;
}

export function groundShader(u){
  return new T.ShaderMaterial({uniforms:u,
    vertexShader:air+`
      attribute float detail,shade;
      varying vec3 groundPoint,ink;
      void main(){
        groundPoint=position;
        float steep=1.-normal.y;
        float height=position.y-level;
        float band=smoothstep(1.,6.8,height+detail*1.4);
        vec3 sand=vec3(1.,.84,.55),rock=mix(vec3(.31,.34,.48),vec3(.72,.59,.48),detail);
        vec3 moss=mix(vec3(.16,.47,.39),vec3(.86,.84,.33),detail);
        vec3 color=mix(sand,moss,band);
        color=mix(color,rock,smoothstep(.11,.37,steep+.06*detail));
        color=mix(color,vec3(.98,.98,1.),smoothstep(62.,83.,height+detail*20.-steep*26.));
        ink=haze(position,lit(color,normal,(.88+detail*.37)*shade));
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:air+`
      varying vec3 groundPoint,ink;
      void main(){
        if(overhead>.5&&max(abs(groundPoint.x),abs(groundPoint.z))>256.)discard;
        float fleck=noise2d(groundPoint.xz*1.67);
        gl_FragColor=vec4(ink*(.95+fleck*.10),1.);
      }`});
}

export function seaShader(u){
  return new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
    vertexShader:air+`
      varying vec3 point;
      varying float depth;
      void main(){
        depth=level-position.y;
        point=vec3(position.x,level,position.z);
        vec2 q=point.xz-drift.xz;
        float total=bands[0].w+bands[1].w+bands[2].w;
        float wave=0.;
        for(int k=0;k<3;k++)wave+=bands[k].w*sin(dot(q,bands[k].xy)+bands[k].z);
        point.y+=wave*clamp(depth*.39/max(.001,total),0.,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:air+`
      varying vec3 point;
      varying float depth;
      void main(){
        if(depth<=0.||(overhead>.5&&max(abs(point.x),abs(point.z))>256.))discard;
        vec2 q=point.xz-drift.xz;
        vec2 slope=vec2(0.);
        for(int k=0;k<3;k++){
          vec4 b=bands[k];
          slope+=b.w*b.xy*cos(dot(q,b.xy)+b.z);
        }
        float breakup=noise2d(.53*q-time*.12);
        vec3 n=normalize(vec3(-slope.x,2.3+breakup,-slope.y));
        vec3 eye=normalize(cameraPosition-point);
        vec3 ray=reflect(-eye,n);
        float fresnel=pow(1.-max(0.,dot(n,eye)),3.);
        float glint=pow(max(dot(sun,ray),0.),96.);
        vec3 shallow=vec3(.14,.79,.70),deep=vec3(.026,.26,.39);
        vec3 sea=mix(shallow,deep,smoothstep(0.,17.,depth+breakup*2.5))*energy;
        vec3 reflection=mix(horizon,skyColor,smoothstep(.0,.45,ray.y));
        vec3 water=mix(sea,reflection,.08+.61*fresnel);
        water+=sunColor*glint*(1.-rain)*1.05;
        float wash=depth+breakup*1.6+sin(depth*4.-time*1.7)*.26;
        float foam=(1.-smoothstep(.55,2.65,wash))*.78;
        foam+=.45*smoothstep(.56,1.,point.y-level+breakup-.57);
        water=mix(water,vec3(.93,1.,.98)*energy,min(.88,foam));
        gl_FragColor=vec4(haze(point,water),1.);
      }`});
}

export function plantShader(u){
  return new T.ShaderMaterial({uniforms:u,vertexColors:true,
    vertexShader:air+`
      attribute vec2 root;
      attribute float reach;
      varying vec3 ink;
      void main(){
        vec3 p=position;
        // Wind field in the shared east/north frame, with the root held fixed.
        vec2 q=root-vec2(offset.x,-offset.z);
        float phase=seed*6.2831853/997.;
        float front=6.2831853*dot(q,vec2(.85,.53))/43.+phase;
        float eddy=6.2831853*dot(q,vec2(-.39,.92))/16.-phase;
        float surge=.5+.35*sin(front)+.15*sin(eddy);
        float scale=breeze.y/max(length(breeze.xz),1.5);
        float sideways=.24*scale*surge*sin(eddy);
        vec2 local=breeze.xz*(1.+surge*scale)+vec2(breeze.z,-breeze.x)*sideways;
        p.xz+=local*.012*reach;
        ink=haze(p,lit(color,normal,.71+min(1.,reach)*.29));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 ink;
      void main(){gl_FragColor=vec4(ink,1.);}`});
}
