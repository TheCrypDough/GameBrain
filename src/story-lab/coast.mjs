import * as T from './vendor/three.module.js';

// A sea at the bottom of the steps, then the same inlet from the quay at dawn.
export function inlet(scene,day,tools){
  const {rod,box,lit}=tools;
  const time={value:0};
  const uniforms={time,day:{value:day?1:0}};
  const sky=new T.Mesh(new T.SphereGeometry(61,36,22),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 positionV;
      void main(){positionV=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec3 positionV;
      uniform float day;uniform float time;
      void main(){
        vec3 dir=normalize(positionV-cameraPosition);
        float sun=length(dir-normalize(vec3(.13,.085,-1.)));
        float elevation=max(dir.y,0.);
        vec3 dawn=mix(vec3(1.,.69,.43),vec3(.21,.32,.53),pow(smoothstep(.01,.65,elevation),.4));
        vec3 dusk=mix(vec3(.40,.40,.51),vec3(.016,.047,.13),pow(smoothstep(0.,.39,elevation),.29));
        vec3 c=mix(dusk,dawn,day);
        float v=dir.x+.008*time;
        float cloud=sin(v*19.+sin(v*9.2+dir.y*48.))*1.1+sin(dir.y*151.+v*7.)+sin(dir.y*54.-v*3.1);
        c-=.082*smoothstep(.3,1.9,cloud)*smoothstep(.016,.09,elevation);
        c+=vec3(.26,.225,.095)*day*exp(-sun*7.);
        c=mix(c,vec3(1.,.988,.819),day*(1.-smoothstep(.0395,.0415,sun)));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  sky.renderOrder=-4;
  scene.add(sky);
  const y=day?0:-.38;
  const surface=new T.PlaneGeometry(64,42,140,180);
  surface.rotateX(-Math.PI/2);
  const water=new T.Mesh(surface,new T.ShaderMaterial({
    uniforms,
    vertexShader:`uniform float time;varying vec3 world;
      void main(){
        vec3 p=position;
        p.y+=.027*sin(p.z*4.1+time*2.+p.x*.7)+.018*sin(p.x*2.1-p.z*6.5+time*2.7);
        world=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`uniform float day;uniform float time;varying vec3 world;
      void main(){
        vec3 dir=normalize(world-cameraPosition);
        float x=world.x,z=world.z,t=time;
        float glint=sin(z*26.+x*2.+sin(x*5.+t*1.4)+t*3.8)
                    +sin(z*7.1-x*.9+t*3.6)+.48*cos(z*53.+x*8.+t*2.1);
        float stripe=sin(7.5*z+sin(x*2.-t)+t*2.1);
        float a=dir.x-.13+.03*sin(29.*z+.43*t);
        float radius=.055+.21*abs(dir.y);
        float shine=exp(-a*a/(radius*radius));
        float far=1.-smoothstep(.01,.14,-dir.y);
        vec3 blue=mix(vec3(.014,.065,.122),vec3(.061,.164,.231),day);
        vec3 c=mix(blue,mix(vec3(.139,.241,.309),vec3(.69,.49,.368),day),far);
        c+=.038*glint+.041*stripe;
        c+=vec3(.28,.27,.26)*smoothstep(1.84,2.31,glint);
        c+=day*vec3(1.,.76,.4)*shine*(.23+.88*smoothstep(.49,1.19,glint));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  water.position.set(0,y,day?-12:-21.5);
  scene.add(water);
  const farRock=lit(day?'#574c55':'#192638'),rock=lit(day?'#213541':'#0d1921');
  for(const side of [-1,1])for(let i=0;i<13;i++){
    const d=-21+i*1.24;
    const cliff=new T.Mesh(new T.DodecahedronGeometry(1),i>6?rock:farRock);
    const coast=4.55+.48*i+.85*Math.cos(i*.97);
    cliff.position.set(side*coast,y-.32,d);
    cliff.scale.set(3,1.66+.43*Math.sin(1.53*i)+.12*i,2.9);
    cliff.rotation.set(.21,.69*i,.13*side);
    scene.add(cliff);
  }
  const x=day?-4.82:-3.23,z=-10;
  box(scene,rock,x,y+.14,z,2,.4,1.2);
  rod(scene,rock,x,y+1.34,z,.26,2.34);
  rod(scene,rock,x,y+2.51,z,.42,.17);
  rod(scene,rock,x,y+2.99,z,.4,.12);
  const lens=lit('#ffdf96');
  rod(scene,lens,x,y+2.74,z,.23,.38);
  for(let i=0;i<10;i++){
    const u=x-(i+1)*.37;
    box(scene,rock,u,y+.42,z+.9,.3,.35+i%3*.18,.32);
    box(scene,i%2?lens:rock,u,y+.47,z+1.08,.087,.073,.033);
  }
  const haze=new T.Sprite(new T.SpriteMaterial({map:glimmer(),transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  haze.position.set(x,y+2.74,z+.26);haze.scale.set(2.36,2.36,1);scene.add(haze);
  return (seconds,blink)=>{
    time.value=seconds;
    haze.material.opacity=blink?.85:.05;
    lens.color.set(blink?'#ffe49b':'#8d795e');
  };
}

function glimmer(){
  const paper=document.createElement('canvas');paper.width=paper.height=96;
  const ctx=paper.getContext('2d'),fill=ctx.createRadialGradient(48,48,0,48,48,48);
  fill.addColorStop(0,'#fff9d6');fill.addColorStop(.15,'#ffbb75bb');
  fill.addColorStop(.45,'#ff893435');fill.addColorStop(1,'#ff641100');
  ctx.fillStyle=fill;ctx.fillRect(0,0,96,96);
  const texture=new T.CanvasTexture(paper);texture.colorSpace=T.SRGBColorSpace;return texture;
}

export function swingLamp(room,{rod,box,ring,lit,brass,black}){
  const arm=new T.Group();arm.position.set(.97,2.77,-.28);room.add(arm);
  box(arm,brass,.52,0,0,1.04,.064,.073);
  const frame=new T.Group();frame.position.x=1;arm.add(frame);
  rod(frame,black,0,-.23,0,.022,.46);
  ring(frame,brass,0,-.42,0,.103,.019);
  rod(frame,black,0,-.58,0,.22,.11);
  rod(frame,brass,0,-1.05,0,.215,.075);
  const glass=lit('#ffefbe');
  rod(frame,glass,0,-.8,0,.156,.412);
  for(let j=0;j<4;j++){
    const angle=j*Math.PI/2;
    rod(frame,black,.163*Math.cos(angle),-.81,.163*Math.sin(angle),.014,.425);
  }
  const light=new T.PointLight('#ff8c31',2.5,3.2,1.6);
  light.position.set(0,-.8,0);frame.add(light);
  const flare=new T.Sprite(new T.SpriteMaterial({map:glimmer(),transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  flare.position.set(0,-.8,.205);flare.scale.set(1.7,1.7,1);frame.add(flare);
  return (open,t)=>{
    arm.rotation.y=Math.PI*open*.982;
    arm.visible=open>0;
    frame.rotation.z=.31*Math.sin(t*5.2)*Math.exp(-t*.9)*open;
    flare.material.opacity=.54+.07*Math.sin(t*13);
  };
}
