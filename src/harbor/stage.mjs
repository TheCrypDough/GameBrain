import * as T from './vendor/three.module.js';
import {sites,revealed} from './rules.mjs';
import * as models from './models.mjs';

const palette={
  morning:['#ffefc0','#76d6df','#44a8a6','#16708d','#f9e3af','#8bdde8'],
  dusk:['#ffac78','#955c89','#287c8e','#143d61','#ffcb8b','#d8cbe1'],
  night:['#3a5982','#10152d','#195169','#0c2446','#a8c8ee','#6784ac']
};
function water(){
  const uniforms={time:{value:0},nearTint:{value:new T.Color()},farTint:{value:new T.Color()},
    sky:{value:new T.Color()},glint:{value:new T.Color()},locations:{value:Array.from({length:4},()=>new T.Vector2())}};
  const material=new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      uniform float time;
      varying vec3 sea;
      void main(){
        sea=(modelMatrix*vec4(position,1.)).xyz;
        sea.y+=.045*sin(sea.x*2.1+time*1.5)+.061*sin(sea.z*2.5-sea.x-time*1.1);
        gl_Position=projectionMatrix*viewMatrix*vec4(sea,1.);
      }`,
    fragmentShader:`
      uniform vec3 nearTint,farTint,sky,glint;
      uniform float time;
      uniform vec2 locations[4];
      varying vec3 sea;
      void main(){
        vec2 p=sea.xz;
        p.y+=.105*cos(p.x*1.15+sin(p.y+time*.7))+.058*sin(p.x*3.2-time*.4);
        float h=sin(p.x*2.1+time*1.5)+.7*cos(p.y*2.5-p.x-time*1.1);
        float u=sin(p.y*8.4+h+time*1.2)+.6*sin(11.*p.y+time*1.6+p.x*1.4);
        float v=cos(p.y*17.+p.x*2.+time*2.5+h)*.5+.5;
        float ring=0.,shade=0.,shallows=0.;
        for(int i=0;i<4;i++){
          vec2 diff=p-locations[i];
          float d=length(diff);
          float b=sin(9.*d+h*.9-time*1.7+u*.55);
          ring+=smoothstep(.855,.982,b)*(1.-smoothstep(1.6,3.35,d));
          shade+=1.-smoothstep(1.,2.4,length(diff-vec2(.33,.34)));
          shallows+=1.-smoothstep(1.,3.9,d);
        }
        float reflected=exp(-abs(p.x+.34*p.y+2.5+.7*u)*.58);
        float strength=smoothstep(0.,1.,.41+.10*h+.08*u+.09*v-.016*p.y);
        vec3 col=mix(farTint,nearTint,strength)+vec3(.02,.24,.19)*shallows;
        col=mix(col,col*.41,min(shade,1.));
        col+=vec3(.42,.56,.54)*ring*.78;
        float spec=smoothstep(.69,.96,v)*smoothstep(.15,1.4,u);
        col+=glint*(reflected*(.16+1.12*spec)+.12*spec+.014*v);
        col=mix(col,sky,smoothstep(11.,52.,-p.y));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(130,130,145,145).rotateX(-Math.PI/2),material);
  mesh.position.z=-30;
  return mesh;
}
function softLight(){
  const pixels=document.createElement('canvas');
  pixels.width=pixels.height=96;
  const cx=pixels.getContext('2d'),fade=cx.createRadialGradient(48,48,0,48,48,48);
  fade.addColorStop(0,'#fff');fade.addColorStop(.3,'#ffffff80');fade.addColorStop(1,'#ffffff00');
  cx.fillStyle=fade;cx.fillRect(0,0,96,96);
  return new T.CanvasTexture(pixels);
}
function clear(node){
  while(node.children.length){
    const child=node.children[0];
    child.traverse(o=>{
      if(!o.isMesh)return;
      o.geometry.dispose();o.material.dispose();
    });
    node.remove(child);
  }
}

export function startStage(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power',alpha:false});
  renderer.setPixelRatio(Math.min(1.55,devicePixelRatio||1));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.15,165);
  const sky=new T.HemisphereLight(0xc7e2fa,0x587787,1.73);
  const key=new T.DirectionalLight(0xffbf84,2.5);
  key.position.set(-5,7,3);
  const rim=new T.DirectionalLight(0xff9049,2.6);
  rim.position.set(4,4,-7);
  const islandGroup=new T.Group(),ships=[models.skiff(0),models.skiff(1)],sea=water(),dome=models.dome();
  const lamps=[models.lamp(),models.lamp()],flareMap=softLight();
  function light(c,s){
    const sprite=new T.Sprite(new T.SpriteMaterial({color:c,map:flareMap,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,fog:false}));
    sprite.scale.set(s,s,s);
    scene.add(sprite);return sprite;
  }
  const fires=[light('#ff912e',3.65),light('#ffe981',3.65)],beacon=light('#ffcc69',3.5),bursts=[];
  const chart=light('#ffe269',1.45);
  const sun=light('#ffc083',21);
  sun.position.set(7,2,-28);
  for(let i=0;i<23;i++)bursts.push(light(i%3?'#ffb537':'#fffde8',.5));
  scene.add(sky,key,rim,sea,dome,islandGroup,...ships,...lamps);
  let layout,seed,preset,goals=[],still=false,paused=false,ready=false,height=0,width=0,top;
  let now=0,t0=0,frame=0,tracker=null,controls,currentY=0,slowFrames=0,limited=false;
  const start=new T.Vector3(),destination=new T.Vector3(),delta=new T.Vector3();
  function resize(){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    if(width!==rect.width||height!==rect.height){
      width=rect.width;height=rect.height;
      renderer.setSize(width,height,false);
      camera.aspect=width/height;camera.updateProjectionMatrix();
    }
    const depth=Math.max(1,1.37/camera.aspect);
    if(top){
      camera.position.set(0,21.2*depth,.01);
      camera.lookAt(0,0,0);
    }else{
      camera.position.set(0,10.3*depth,18.7*depth);
      camera.lookAt(0,.46,.75);
    }
    camera.updateMatrixWorld();
  }
  function build(s){
    layout=sites(s);
    clear(islandGroup);
    for(let i=0;i<4;i++){
      const {x,z}=layout[i];
      sea.material.uniforms.locations.value[i].set(x,z);
      if(i===3){
        dome.position.set(x,-4,z);
        beacon.position.set(x,.14,z);
      }else{
        const piece=models.islandSet(s.seed,i);
        piece.position.set(x,0,z);
        islandGroup.add(piece);
        if(i>0){
          lamps[i-1].position.set(x,0,z);
          fires[i-1].position.set(x,2.87,z+.34);
        }
      }
    }
    islandGroup.add(models.horizon(s.seed));
    seed=s.seed;
  }
  function lightScene(light){
    const [haze,skyColor,near,far,glow,diffuse]=palette[light];
    scene.background=new T.Color(skyColor);
    scene.fog=new T.Fog(haze,29,54);
    sky.color.set(diffuse);
    const night=light==='night';
    key.intensity=night?1.17:2.73;
    key.color.set(glow);
    rim.intensity=night?1.65:2.3;
    rim.color.set(night?'#70afff':glow);
    sun.visible=!night;
    const u=sea.material.uniforms;
    u.nearTint.value.set(near);u.farTint.value.set(far);
    u.sky.value.set(haze);u.glint.value.set(glow);
    preset=light;
  }
  function goal(port,helm){
    const {x,z}=layout[port];
    const dir=helm===0?-1:1;
    const shore=port===3?2.63:port===0?2.26:2.03;
    const angle=port===0?Math.PI*.54:port===3?.18*Math.PI:.29*Math.PI;
    const pos=new T.Vector3(x+dir*shore*Math.sin(angle),.04,z+shore*Math.cos(angle));
    return {pos,heading:dir*(port===0?2.8:.18)};
  }
  function positions(){
    return layout.map(({x,z})=>{
      const v=new T.Vector3(x,.68,z).project(camera);
      return [(v.x*.5+.5)*width,(.5-v.y*.5)*height];
    });
  }
  function draw(ts){
    frame=0;
    if(paused)return;
    if(!still&&t0&&ts-t0<30){frame=requestAnimationFrame(draw);return}
    const dt=t0?Math.min(.13,(ts-t0)/1000):.016;
    if(t0&&ts-t0>99&&++slowFrames>=6&&!limited){
      limited=true;
      renderer.setPixelRatio(.82);
      renderer.setSize(width,height,false);
    }
    t0=ts;
    if(!still)now+=dt;
    const rate=still?1:1-Math.exp(-6*dt);
    sea.material.uniforms.time.value=now;
    dome.position.y+=(currentY-dome.position.y)*rate;
    beacon.position.y=dome.position.y+4.13;
    beacon.material.opacity=.76+.17*Math.sin(now*3.9);
    for(let i=0;i<2;i++){
      const boat=ships[i],g=goals[i];
      delta.copy(g.pos).sub(boat.position);delta.y=0;
      boat.position.lerp(g.pos,rate*.94);
      if(still)boat.position.copy(g.pos);
      boat.position.y=.115+Math.sin(now*1.8+i)*.058;
      boat.rotation.y=delta.length()>.6&&!still?Math.atan2(-delta.x,-delta.z):g.heading;
      boat.rotation.x=.034*Math.sin(now*2+i);
      boat.rotation.z=.06*Math.sin(now*1.3-i);
      fires[i].material.opacity=.67+.18*Math.cos(now*3+i);
      if(controls.cargo===i)chart.position.copy(boat.position).add(start.set(0,1.49,0));
    }
    if(tracker){
      const age=now-tracker.start;
      for(const [i,burst] of bursts.entries()){
        const a=i*2.4,t=age*(1+.21*(i%3));
        burst.visible=t<1.4;
        if(!burst.visible)continue;
        burst.position.set(tracker.x+Math.sin(a)*t*1.45,tracker.y+t*(4.2+i%4*.6)-3.5*t*t,tracker.z+Math.cos(a)*t*1.45);
        burst.material.opacity=(1-t/1.4)*.95;
      }
      if(age>=1.42)tracker=null;
    }
    renderer.render(scene,camera);
    if(!still)frame=requestAnimationFrame(draw);
  }
  bursts.forEach(f=>f.visible=false);
  return {
    positions,
    set({config,state,still:hold,paused:off,fromAbove}){
      const reset=seed!==config.seed;
      controls=state;
      if(reset)build(config);
      if(preset!==config.light)lightScene(config.light);
      still=hold;paused=off;top=fromAbove;
      if(still){tracker=null;bursts.forEach(f=>f.visible=false)}
      currentY=revealed(state)?0:-4;
      if(!ready||reset||still)dome.position.y=currentY;
      goals=state.boats.map(goal);
      chart.visible=state.cargo!==null;
      for(let i=0;i<2;i++){
        if(!ready||reset||still)ships[i].position.copy(goals[i].pos);
        fires[i].visible=lamps[i].visible=state.beacons[i]!==null;
      }
      ready=true;
      if(frame)cancelAnimationFrame(frame);
      if(!paused){resize();t0=0;draw(performance.now())}
    },
    flash({helm,action}){
      if(!['flare','light','pass','recover'].includes(action))return;
      if(action==='light')destination.copy(lamps[controls.boats[helm]-1].position).setY(2.9);
      else destination.copy(ships[helm].position).setY(1);
      tracker={start:now,x:destination.x,y:destination.y,z:destination.z};
    },
    stop(){paused=true;cancelAnimationFrame(frame);clear(scene);flareMap.dispose();renderer.dispose()}
  };
}
