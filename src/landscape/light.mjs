import * as T from '../cast/three.module.js';
import {snowAt} from './plan.mjs';
import {habitat} from './surfaces.mjs';
import {environmentWaves} from '../environment/sampler.mjs';

export const moods={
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
  for(const k of ['terrainMode','snowLine','strata','luminous'])values[k]={value:0};
  values.geology={value:Array.from({length:5},()=>new T.Vector3())};
  values.swimmer={value:new T.Vector4(0,0,0,0)};
  values.reflected={value:0};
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
  // Cloud cover and sun attenuation, never the water sampler's rain measurement.
  u.rain.value=plan.snow?snowAt(plan,state.time):state.rain/78;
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
  uniform float reflected,energy,rain,visibility,time,level,seed,overhead;
  uniform vec4 bands[3],swimmer;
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

export function terrainPaint(u,key){
  const data=habitat[key];
  u.terrainMode.value=data?1:0;
  u.luminous.value=0;
  if(!data)return;
  for(let i=0;i<5;i++)u.geology.value[i].copy(tone(data[i]));
  u.snowLine.value=data[9];
  u.strata.value=data[10];
  u.luminous.value=key==='lunar'?1:0;
}

const cover=`
  uniform float terrainMode,snowLine,strata;
  uniform vec3 geology[5];
  varying vec3 groundPoint,ink;
  varying float exposed;
`;

export function groundShader(u){
  return new T.ShaderMaterial({uniforms:u,
    vertexShader:air+cover+`
      attribute float detail,shade;
      void main(){
        groundPoint=position;
        float steep=1.-normal.y;
        float height=position.y-level;
        exposed=0.;
        if(terrainMode<.5){
          float band=smoothstep(1.,6.8,height+detail*1.4);
          vec3 sand=vec3(1.,.84,.55),rock=mix(vec3(.31,.34,.48),vec3(.72,.59,.48),detail);
          vec3 moss=mix(vec3(.16,.47,.39),vec3(.86,.84,.33),detail);
          vec3 color=mix(sand,moss,band);
          color=mix(color,rock,smoothstep(.11,.37,steep+.06*detail));
          color=mix(color,vec3(.98,.98,1.),smoothstep(62.,83.,height+detail*20.-steep*26.));
          ink=haze(position,lit(color,normal,(.88+detail*.37)*shade));
        }else{
          // Low frequencies set the habitat. Break their direction at
          // every octave to avoid parallel stripes across different hills.
          vec2 p=position.xz+vec2(seed,-.56*seed);
          float broad=noise2d(p*.043);
          float dapple=noise2d(p*.119+vec2(broad,-broad)*2.1);
          float grain=noise2d(p*.235+position.y*.07);
          float growth=smoothstep(.18,.89,broad*.57+dapple*.34+grain*.09+normal.z*.11);
          exposed=smoothstep(.054,.25,steep+.12*(dapple-.5)+.14*(grain-.5));
          vec3 greens=mix(geology[1],geology[2],growth);
          vec3 rock=mix(geology[3],geology[4],.34*dapple+.66*grain);
          float dry=smoothstep(.66,5.2,height+grain*1.5-1.);
          vec3 color=mix(geology[0],greens,dry);
          color=mix(color,rock,exposed);
          float high=height+dapple*8.+grain*7.-steep*34.;
          float snow=smoothstep(snowLine-2.,snowLine+7.,high);
          color=mix(color,vec3(.97,.985,1.05),snow);
          exposed*=1.-snow;
          ink=haze(position,lit(color,normal,shade*(.85+.24*dapple+.21*grain)));
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:air+cover+`
      void main(){
        if(reflected>.5&&groundPoint.y<level)discard;
        if(overhead>.5&&max(abs(groundPoint.x),abs(groundPoint.z))>256.)discard;
        float fleck=noise2d(groundPoint.xz*1.67);
        if(terrainMode<.5){
          gl_FragColor=vec4(ink*(.95+fleck*.10),1.);
          return;
        }
        vec2 p=groundPoint.xz+vec2(seed,-seed);
        float nearEye=1.-smoothstep(90.,360.,distance(groundPoint,cameraPosition));
        float height=groundPoint.y-level;
        float warp=noise2d(p*.325);
        float layer=groundPoint.y*.66+warp*.73+p.x*.026;
        float stone=noise2d(vec2(groundPoint.x*.31+groundPoint.z*.18,layer*3.));
        float seam=1.-smoothstep(.02,.19,abs(fract(layer)-.5));
        float strataShade=(stone-.57)*.5-seam*.34;
        float soil=(fleck-.47)*.19+(warp-.5)*.23;
        float wet=1.-smoothstep(.12,1.17,height+warp*.33);
        float wash=(1.-smoothstep(.0,.7,abs(height-.56+warp*.4)))*.18;
        float value=mix(soil,strataShade*strata,exposed);
        vec3 grain=ink*(1.+value*nearEye-.23*wet);
        grain+=sunColor*energy*wash*(.21+fleck*.38);
        gl_FragColor=vec4(grain,1.);
      }`});
}

// The simulator keeps all three wave bands. Resolve only the swell on
// the two-metre terrain grid and shade shorter ripples per pixel.
export function seaShader(u,mirror,projector){
  return new T.ShaderMaterial({uniforms:{...u,shore:{value:mirror},projector:{value:projector}},side:T.DoubleSide,
    vertexShader:air+`
      varying vec3 point;
      varying float depth;
      void main(){
        depth=level-position.y;
        point=vec3(position.x,level,position.z);
        vec2 q=point.xz-drift.xz;
        vec4 swell=bands[0];
        float edge=max(abs(point.x),abs(point.z));
        float fade=(1.-smoothstep(240.,310.,edge))*clamp(depth*.39/max(.001,swell.w),0.,1.);
        vec2 advect=q-offset.xz*.058;
        vec2 along=normalize(swell.xy);
        float arc=noise2d(advect*.054+seed)*4.+noise2d(advect*.108)*1.2;
        float wave=sin(dot(q,swell.xy)+swell.z+arc);
        float rolling=sin(dot(q.xy,along)*.203+swell.z*.54+arc*.8);
        point.y+=swell.w*(.23*wave+.31*rolling)*fade;
        if(swimmer.w>.5)point.y=mix(level+swimmer.z,point.y,smoothstep(3.,6.,distance(point.xz,swimmer.xy)));
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:air+`
      uniform sampler2D shore;
      uniform mat4 projector;
      varying vec3 point;
      varying float depth;
      void main(){
        vec2 q=point.xz-drift.xz;
        float texel=max(length(dFdx(q)),length(dFdy(q)));
        if(depth<=0.||(overhead>.5&&max(abs(point.x),abs(point.z))>256.))discard;
        vec2 windDir=wind.xz/max(length(wind.xz),1.);
        vec2 blown=q-offset.xz*.058;
        vec2 ripples=vec2(dot(blown,vec2(-windDir.y,windDir.x)),dot(blown,windDir));
        float gust=noise2d(.054*blown+seed)+.3*noise2d(.108*blown);
        float arc=gust*4.;
        float pattern=noise2d(blown*.23+arc*.24+seed);
        float pulse=noise2d(q*.092-blown.yx*.037+time*.11);
        float rough=clamp(bands[0].w+.13*length(wind.xz),0.,1.);
        float breakup=noise2d(.58*blown+time*.17+gust*2.);
        float detail=noise2d(vec2(1.2,3.6)*ripples+breakup+time*.23);
        float skin=1.-smoothstep(.13,1.2,texel);
        vec2 side=vec2(noise2d(blown*.74+time*.13),breakup)-.5;
        vec2 slope=vec2(0.);
        float crest=0.;
        float height=0.;
        for(int k=0;k<3;k++){
          vec4 b=bands[k];
          float phase=dot(q,b.xy)+b.z+arc*(1.+float(k)*1.3)
            +(pattern-.5)*3.4+breakup*(.61+float(k)*1.3);
          float weight=1.-smoothstep(1.3,5.9,texel*length(b.xy));
          slope+=b.w*b.xy*cos(phase)*weight;
          crest+=b.w*sin(phase)*weight;
          height+=b.w;
        }
        slope*=(.068+.26*pulse)/(1.+height*.33);
        vec2 flow=normalize(bands[0].xy);
        float swell=dot(q,flow)*.203+bands[0].z*.54+arc*.8;
        slope+=flow*(.072*height*cos(swell));
        slope+=side*(.043+rough*.298)*(.38+.62*skin);
        slope+=windDir*(detail-.5)*(.06+rough*.38)*skin;
        slope*=smoothstep(.0,.58,depth);
        vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
        vec3 eye=normalize(cameraPosition-point);
        vec3 ray=reflect(-eye,n);
        float fresnel=.04+.86*pow(1.-clamp(dot(n,eye),0.,1.),4.);
        float glint=pow(max(dot(sun,ray),0.),218.);
        float change=smoothstep(.0,17.,depth+breakup*2.5);
        vec3 deep=mix(vec3(.018,.25,.32),vec3(.015,.105,.205),.67+.14*gust);
        vec3 sea=mix(vec3(.1,.78,.66),deep,change)*energy;
        vec4 xy=projector*vec4(point.x,level,point.z,1.);
        vec2 uv=.5+.5*xy.xy/max(.01,xy.w);
        uv+=vec2(slope.x-slope.y,slope.x+slope.y)*vec2(.057,.15);
        float border=1.-smoothstep(.445,.495,max(abs(uv.x-.5),abs(uv.y-.5)));
        vec3 reflection=mix(horizon,skyColor,smoothstep(.0,.45,ray.y));
        reflection=mix(clouded(reflection),texture2D(shore,uv).rgb,border*(1.-overhead));
        vec3 water=mix(sea,reflection,.11+.81*fresnel);
        water+=sunColor*glint*(1.-rain)*energy;
        float wash=depth+breakup*1.3+sin(depth*3.9-time*1.7+gust*3.)*.42;
        float foam=(1.-smoothstep(.4,2.3,wash))*(.62+.36*detail);
        float spray=breakup*.6+detail*.24+.41*pattern;
        float whitecap=smoothstep(.54,.98,crest/max(.001,height)*.78+spray+pulse*.63-.96);
        foam+=whitecap*smoothstep(.24,1.45,height)*(.39+.37*detail);
        if(swimmer.w>.5){
          float wake=distance(point.xz,swimmer.xy);
          float rings=.5+.5*sin(wake*23.-time*6.+pattern*2.);
          foam+=(1.-smoothstep(.25,1.7,wake))*(.09+.45*rings*rings);
        }
        water=mix(water,vec3(.93,1.,.98)*energy,clamp(foam,0.,.9));
        gl_FragColor=vec4(haze(point,water),1.);
      }`});
}

export function plantShader(u){
  return new T.ShaderMaterial({uniforms:u,vertexColors:true,
    vertexShader:air+`
      uniform float luminous;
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
        float glow=luminous*(1.-smoothstep(.32,1.,energy))*.88*smoothstep(.12,.8,reach);
        ink=haze(p,lit(color,normal,.71+min(1.,reach)*.29)+color*glow);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 ink;
      void main(){gl_FragColor=vec4(ink,1.);}`});
}
