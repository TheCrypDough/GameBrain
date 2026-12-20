import * as T from './vendor/three.module.js';

const pi=Math.PI;
function ease(t){const v=Math.min(1,Math.max(0,t));return v*v*(3-2*v)}
function paintMetal(color){
  const paper=document.createElement('canvas');
  paper.width=paper.height=256;
  const c=paper.getContext('2d');
  c.fillStyle=color;c.fillRect(0,0,256,256);
  let k=30001;
  const rng=()=>{k=Math.imul(k,48271)>>>0;return k/4294967296};
  for(let i=0;i<14000;i++){
    c.fillStyle=rng()>.4?'#eaf9f615':'#02060321';
    c.fillRect(rng()*256,rng()*256,1+rng()*1.3,1+rng()*3.1);
  }
  for(let i=0;i<50;i++){
    c.fillStyle='#12060810';c.fillRect(rng()*256,0,.2+rng(),256);
  }
  const map=new T.CanvasTexture(paper);map.colorSpace=T.SRGBColorSpace;
  return map;
}

export function signalRoom(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(1.7,devicePixelRatio||1));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.18;
  const camera=new T.PerspectiveCamera(42,1,.045,90);
  const room=new T.Scene();
  room.background=new T.Color('#11222c');
  room.fog=new T.FogExp2('#172431',.045);
  const boxGeo=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,20);
  const painted=(color,metalness=.25)=>new T.MeshStandardMaterial({map:paintMetal(color),metalness,roughness:.6});
  const solid=(color,metalness=.15,roughness=.5)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const lit=color=>new T.MeshBasicMaterial({color,toneMapped:false});
  const blue=painted('#294657'),doorPaint=painted('#37676a'),black=solid('#152532'),
    steel=solid('#66848a',.34,.41),brass=solid('#cb924d',.46,.32),red=painted('#ae4834'),ash=painted('#43505a'),
    yellow=lit('#ffd491'),aqua=lit('#75e8ef'),warm=lit('#fff6c1');
  const part=(group,g,material,x,y,z,w,h,d)=>{
    const item=new T.Mesh(g,material);item.position.set(x,y,z);item.scale.set(w,h,d);group.add(item);return item;
  };
  const box=(group,mat,...dims)=>part(group,boxGeo,mat,...dims);
  const rod=(group,mat,x,y,z,r,h)=>part(group,cylinder,mat,x,y,z,r,h,r);
  const ring=(group,mat,x,y,z,r,t)=>part(group,new T.TorusGeometry(r,t,8,38),mat,x,y,z,1,1,1);
  const cap=(group,mat,x,y,z,r,h)=>{
    const obj=rod(group,mat,x,y,z,r,h);obj.rotation.x=pi/2;return obj;
  };
  const boltPattern=(group,x,y,z,r,n)=>{
    for(let i=0;i<n;i++)cap(group,brass,x+r*Math.sin(i*2*pi/n),y+r*Math.cos(i*2*pi/n),z,.023,.035);
  };
  // The wall has an actual opening. The door rotates about its hinge.
  for(const side of [-1,1]){
    box(room,blue,side*3.67,2.6,0,5.36,5.4,.24);
    box(room,ash,side*3.66,.55,.14,5.35,1.12,.075);
    box(room,steel,side*3.76,1.12,.17,5.55,.052,.12);
    box(room,black,side*1.077,1.65,.125,.17,3.39,.3);
    box(room,steel,side*1.165,1.65,.221,.048,3.35,.1);
    for(let j=0;j<10;j++)cap(room,brass,side*1.064,.16+.32*j,.29,.028,.022);
    for(let i=0;i<7;i++){
      box(room,i%2?black:blue,side*3,2.46+i*.22,.133,3.53,.024,.05);
    }
    for(let j=0;j<4;j++){
      const x=side*(1.73+j*.205),r=j===0?.09:.059;
      rod(room,j===1?brass:j===3?red:steel,x,2.4,.29,r,4.8);
      for(const y of [.38,1.7,2.81,3.52])rod(room,black,x,y,.29,r*1.29,.095);
    }
  }
  box(room,blue,0,4.15,0,3,1.96,.28);
  box(room,black,0,3.24,.18,2.26,.17,.22);
  box(room,brass,0,.04,.2,2.23,.075,.35);
  for(let i=0;i<17;i++){
    const x=(i-8)*.59;
    box(room,i%3===0?steel:ash,x,-.077,4,.575,.15,9);
    box(room,black,x+.291,-.055,4,.016,.16,9);
  }
  for(const side of [-1,1]){
    box(room,brass,side*1.12,.006,2,.043,.012,4.2);
    for(let j=0;j<13;j++)cap(room,black,side*1.42,.23+.2*j,.237,.023,.022);
  }
  const hinge=new T.Group();hinge.position.set(-.985,0,.193);room.add(hinge);
  box(hinge,doorPaint,.984,1.65,.02,1.95,3.074,.155);
  for(const y of [.29,1.33,2.94])box(hinge,blue,.98,y,.13,1.75,.085,.099);
  for(const x of [.14,1.825])box(hinge,steel,x,1.64,.12,.072,2.86,.076);
  for(let j=0;j<4;j++){
    rod(hinge,brass,.005,.43+.71*j,.15,.065,.29);
    box(hinge,black,.16,.43+.71*j,.15,.29,.083,.086);
  }
  const glass=lit('#2e5262');
  ring(hinge,black,.99,2.16,.132,.543,.096);
  ring(hinge,brass,.99,2.16,.196,.52,.081);
  cap(hinge,glass,.99,2.16,.201,.457,.055);
  boltPattern(hinge,.99,2.16,.28,.52,12);
  ring(hinge,steel,.99,2.16,.233,.447,.017);
  box(hinge,black,.99,2.16,.254,.044,.888,.06);
  box(hinge,black,.99,2.16,.254,.878,.044,.06);
  const wheel=new T.Group();wheel.position.set(1.08,.9,.28);hinge.add(wheel);
  cap(wheel,brass,0,0,0,.115,.27);
  ring(wheel,red,0,0,.12,.34,.043);
  for(let j=0;j<3;j++)box(wheel,red,0,0,.12,.046,.67,.04).rotation.z=j*pi/3;
  const bar=box(hinge,brass,1.49,1.31,.275,1.1,.085,.1);
  const glow=new T.PointLight(0xff8238,0,4.9,1.55);
  glow.position.set(.17,.22,.54);room.add(glow);
  const strip=box(room,warm,0,.104,.218,1.93,.054,.057);
  const lampGlow=new T.PointLight('#ff903f',3.8,5,1.85);
  lampGlow.position.set(-1.32,2.6,.84);room.add(lampGlow);
  box(room,black,-1.42,2.75,.32,.48,.12,.43);
  rod(room,yellow,-1.42,2.49,.4,.129,.39);
  for(let i=0;i<3;i++)rod(room,brass,-1.42,2.32+.15*i,.4,.15,.033);
  const consoleBox=box(room,blue,2.41,1.06,.47,1.26,1.54,.46);
  consoleBox.rotation.y=-.1;
  for(let j=0;j<2;j++){
    const x=2.08+.58*j;
    cap(room,black,x,1.52,.78,.216,.094);
    cap(room,yellow,x,1.52,.84,.17,.016);
    box(room,red,x,1.54,.865,.015,.23,.025).rotation.z=j?.36:-.48;
    for(let k=0;k<4;k++)box(room,k===0?aqua:black,x,1.16-k*.125,.763,.42,.03,.05);
  }
  const key=new T.DirectionalLight('#a7d5ff',2.26);key.position.set(3,5,4);room.add(key);
  room.add(new T.HemisphereLight('#96c8eb','#343141',.91));
  const back=new T.Group();room.add(back);
  box(back,lit('#c47449'),0,1.6,-2.5,8,8,.13);
  for(let i=0;i<14;i++)box(back,lit(i%3?'#ffd67b':'#ffebb1'),0,i*.13,-2,4,.04,.1);
  const windowBar=box(hinge,black,.99,2.16,.294,1,.03,.05);
  // A physical light path across the deck and fine spray in the lamp beam.
  const beam=new T.Mesh(new T.PlaneGeometry(2.2,5.3),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{power:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;uniform float power;
      void main(){float d=abs(v.x-.48);float ed=1.-smoothstep(.26,.48,d);
      float scratch=.78+.22*sin(v.y*320.+6.*sin(v.x*66.));gl_FragColor=vec4(1.,.47,.13,ed*scratch*power*v.y*v.y);}`
  }));
  beam.rotation.x=-pi/2;beam.position.set(.06,.025,2.8);room.add(beam);
  const dustGeo=new T.BufferGeometry(),dots=[];
  for(let i=0;i<210;i++)dots.push(Math.sin(i*43.73)*2.78,(i%39)*.08+.08,(i%53)*.066+.28);
  dustGeo.setAttribute('position',new T.Float32BufferAttribute(dots,3));
  const particles=new T.Points(dustGeo,new T.PointsMaterial({size:.008,color:'#f2bb82',transparent:true,opacity:.64}));
  room.add(particles);
  const dawn=new T.Scene();dawn.background=new T.Color('#ebb484');
  dawn.fog=new T.FogExp2('#f8c186',.09);
  dawn.add(new T.HemisphereLight('#ffd596','#13283c',1.15));
  const sea=box(dawn,solid('#255368',.07,.08),0,-.17,-5,38,.3,30);
  const sun=cap(dawn,lit('#fff0b9'),2.4,1.28,-11,1.5,.24);
  for(let i=0;i<75;i++){
    const x=Math.sin(i*4.32)*(1+(i%11)*.36)+1.5;
    box(dawn,i%4===0?lit('#ffeabc'):lit('#8d9b94'),x,.006,3.4-(i%41)*.37,.22+i%7*.11,.014,.035);
  }
  const silhouette=solid('#142f41');
  for(let i=0;i<17;i++){
    const x=i%2===0?-1:1;
    const cliff=box(dawn,silhouette,x*(5+i%6*1.6),-.1,-i*.47,1.3,2+i%5*.79,2);
    cliff.rotation.z=.35*i;
  }
  function vessel(x,z){
    const hull=new T.Group();dawn.add(hull);
    box(hull,silhouette,0,.1,0,1.74,.27,.53);
    box(hull,ash,0,.41,0,.73,.39,.45);
    box(hull,brass,0,.63,0,.88,.045,.6);
    box(hull,yellow,0,.49,.232,.55,.15,.03);
    rod(hull,silhouette,.45,.86,0,.018,1.67);
    box(hull,red,.62,1.46,0,.34,.19,.056);
    hull.position.set(x,0,z);return hull;
  }
  const lead=vessel(-.8,1.75),follower=vessel(1.4,-.9);
  let width=0,height=0;
  return {draw({frame,scene:p,view,branch,reduced}){
    if(canvas.hidden)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    if(w!==width||h!==height){
      width=w;height=h;renderer.setSize(w,h,false);
      camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    const t=frame/24;
    if(view==='payoff'){
      const u=reduced?.35:ease((frame-p.handoff-p.reaction)/p.payoff);
      follower.visible=branch==='left';
      lead.position.x=-1.5+u*1.15;
      lead.rotation.z=reduced?0:Math.sin(t*2.5)*.045;
      follower.rotation.z=-lead.rotation.z*.7;
      camera.position.set(0,1.8,7.5-.7*u);
      camera.lookAt(.08,.44,-.8);
      renderer.render(dawn,camera);return;
    }
    const after=frame>=p.reveal;
    const reacting=view==='reaction';
    const f=frame-p.reveal;
    const pulse=f<5||f>=9&&f<14||f>=19;
    const lit=after&&(pulse||reduced||view==='choice');
    const u=reacting?(reduced?1:ease((frame-p.handoff)/45)):0;
    const open=branch==='left'?u:0;
    const answer=branch==='right'?u:0;
    hinge.rotation.y=-open*1.32;
    wheel.rotation.z=-open*2.64;
    bar.rotation.z=open*1.32;
    windowBar.rotation.z=answer*1.41;
    glass.color.set(answer>.28?'#ffd677':lit?'#527679':'#294451');
    glow.intensity=lit?3.3+open*4.7:.06;
    beam.material.uniforms.power.value=lit?.92:0;
    strip.visible=lit;
    particles.position.y=reduced?0:Math.sin(t*.3)*.14;
    if(reacting){
      camera.position.set(1.3-u*.86,1.55,4.15+u*.33);
      camera.lookAt(.15,1.37,.08);
    }else if(after){
      const s=reduced?.5:ease(f/(p.handoff-p.reveal));
      camera.position.set(-.87+.45*s,.58,.05+3.53-.64*s);
      camera.lookAt(.03,.13,.17);
    }else{
      const s=reduced?.5:ease(frame/p.reveal);
      camera.position.set(.66-.62*s,1.6-.31*s,6.8-1.62*s);
      camera.lookAt(0,1.3,.2);
    }
    renderer.render(room,camera);
  }};
}
