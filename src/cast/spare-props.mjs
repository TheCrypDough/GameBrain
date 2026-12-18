import * as T from './vendor/three.module.js';
const {min,max,sin,cos,PI}=Math;
const tau=2*PI;
export function props() {
  const up=new T.Vector3(0,1,0);
  let seed=1742;
  const random=()=>(seed=(1664525*seed+1013904223)>>>0)/4294967296;
  const standard=(color,roughness=.74,metalness=0,other={})=>new T.MeshStandardMaterial({color,roughness,metalness,...other});
  const metal=standard(0x666868,.41,.42);
  const gold=standard(0xd19a51,.35,.63);
  const copper=standard(0x995035,.54,.51);
  const paint=standard(0x236064,.42,.28);
  const cream=standard(0xeace99,.64,.07);
  const black=standard(0x202d2e,.42,.14);
  const rubber=standard(0x0f1618,.93);
  const tape=standard(0x454740,.91);
  const white=standard(0xf1ebd8,.7);
  const yellow=standard(0xffaa1a,.47,.08);
  const dark=standard(0x071518,.61);
  function make(group,geometry,material,x=0,y=0,z=0) {
    const item=new T.Mesh(geometry,material);
    item.position.set(x,y,z);
    item.castShadow=item.receiveShadow=true;
    group.add(item);
    return item;
  }
  function group(parent,x=0,y=0,z=0) {
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  // Rounded edges pick up narrow highlights from the window and lamp.
  function box(g,m,x,y,z,w,h,d,r=0) {
    const n=r>0?6:1;
    const geo=new T.BoxGeometry(w,h,d,n,n,n);
    if (r) {
      const {position,normal}=geo.attributes;
      r=min(r,w*.49,h*.49,d*.49);
      const v=new T.Vector3(),core=new T.Vector3(),delta=new T.Vector3();
      const edges=[w/2,h/2,d/2];
      for(let i=0;i<position.count;i++) {
        v.fromBufferAttribute(position,i);
        for(let j=0;j<3;j++){
          const b=edges[j],p=v.getComponent(j);
          const steps=Math.round(p*3/b);
          const q=Math.sign(steps)*(max(0,Math.abs(steps)-1)*r/2+(steps===0?0:b-r));
          v.setComponent(j,q);
          core.setComponent(j,T.MathUtils.clamp(q,-b+r,b-r));
        }
        delta.subVectors(v,core).normalize();
        v.copy(core).addScaledVector(delta,r);
        position.setXYZ(i,v.x,v.y,v.z);normal.setXYZ(i,delta.x,delta.y,delta.z);
      }
    }
    return make(g,geo,m,x,y,z);
  }
  const tube=(g,m,points,r,n=24,s=8)=>make(g,new T.TubeGeometry(
    new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),n,r,s,false),m);
  const hoop=(g,m,x,y,z,r,t)=>make(g,new T.TorusGeometry(r,t,9,48),m,x,y,z);
  const cyl=(g,m,x,y,z,r,h,r2=r,n=28)=>make(g,new T.CylinderGeometry(r,r2,h,n),m,x,y,z);
  function disc(g,m,x,y,z,r,h,r2=r,n=36) {
    const d=cyl(g,m,x,y,z,r,h,r2,n);d.rotation.x=PI/2;return d;
  }
  function wire(g,m,a,b,r) {
    const v=new T.Vector3(...a),w=new T.Vector3(...b),mid=v.clone().lerp(w,.5);
    const part=cyl(g,m,mid.x,mid.y,mid.z,r,v.distanceTo(w),r,10);
    part.quaternion.setFromUnitVectors(up,w.sub(v).normalize());
    return part;
  }
  function canvas(w,h,paint) {
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    const ctx=c.getContext('2d');paint(ctx,w,h);
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }
  function plaque(g,x,y,z,w,h,map,glow=0) {
    const m=glow ? new T.MeshBasicMaterial({map,color:new T.Color().setScalar(glow),toneMapped:false}) :
      standard(0xffffff,.61,0,{map});
    const mesh=make(g,new T.PlaneGeometry(w,h),m,x,y,z);
    mesh.castShadow=false;
    return mesh;
  }
  function glow(g,color,x,y,z,w,h=w,power=.65) {
    const map=canvas(128,128,c=>{
      const l=c.createRadialGradient(64,64,0,64,64,64);
      for(const [stop,alpha]of [[0,1],[.14,.68],[.42,.17],[1,0]])l.addColorStop(stop,'rgba(255,255,255,'+alpha+')');
      c.fillStyle=l;c.fillRect(0,0,128,128);
    });
    const mat=new T.SpriteMaterial({map,color,opacity:power,depthWrite:false,transparent:true,
      blending:T.AdditiveBlending,toneMapped:false});
    const s=new T.Sprite(mat);g.add(s);s.position.set(x,y,z);s.scale.set(w,h,1);
    return s;
  }
  function enamel(background,text,ink='#30251e',size=63) {
    return canvas(640,96,(c,w,h)=>{
      c.fillStyle=background;c.fillRect(0,0,w,h);
      c.textAlign='center';c.textBaseline='middle';
      c.fillStyle=ink;c.font='700 '+size+'px monospace';
      c.fillText(text,w*.5,h*.55,w*.955);
      for(let i=0;i<700;i++){
        c.fillStyle='rgba(50,32,17,'+random()*.28+')';
        c.fillRect(random()*w,random()*h,random()*3+.3,1+random());
      }
    });
  }
  function timber() {
    const map=canvas(1024,512,(ctx,w,h)=>{
      ctx.fillStyle='#794835';ctx.fillRect(0,0,w,h);
      for(let k=0;k<6;k++) {
        const y=h*k/6;
        ctx.fillStyle='rgba(27,12,5,'+random()*.25+')';ctx.fillRect(0,y,w,h/6);
        ctx.fillStyle='#1f1512';ctx.fillRect(0,y,w,3);
        ctx.fillStyle='#d6975a';ctx.fillRect(0,y+3,w,1.5);
        for(let i=0;i<550;i++){
          ctx.beginPath();const u=w*random(),v=y+5+random()*(h/6-7);
          ctx.strokeStyle=i%3?'#321c12':'#ffca89';
          ctx.globalAlpha=random()*.28;ctx.lineWidth=random()*1.9+.1;
          ctx.moveTo(u,v);ctx.bezierCurveTo(u+75,v+2,u+167,v-7,u+random()*525,v+1.6);ctx.stroke();
        }
        ctx.globalAlpha=1;
        for(let j=0;j<2;j++){
          const x=34+j*(w-68);
          ctx.fillStyle='#2e201c';ctx.beginPath();ctx.arc(x,y+40,5,0,tau);ctx.fill();
          ctx.strokeStyle='#9e6745';ctx.stroke();
        }
      }
      for(let i=0;i<18000;i++){
        ctx.fillStyle=i%2?'rgba(229,202,152,.18)':'rgba(41,24,17,.26)';
        ctx.fillRect(random()*w,random()*h,1+random()*2,1);
      }
    });
    return standard(0xffffff,.63,.02,{map,bumpMap:map,bumpScale:.007});
  }
  const desk=timber(),lining=desk.clone();
  lining.color.set(0x789394);
  const dialFace=canvas(960,184,(c,w,h)=>{
    const g=c.createRadialGradient(560,91,62,460,86,502);
    g.addColorStop(0,'#fff1a6');g.addColorStop(.72,'#ffc464');g.addColorStop(1,'#b16125');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.fillStyle='#352111';c.textAlign='center';c.font='bold 36px monospace';
    for(let i=0;i<=70;i++) {
      const x=33+12.7*i;
      c.fillRect(x,12,3,i%5?24:47);
      if(i%10===0)c.fillText(String(12+i/10),x,104);
      c.fillRect(x,135,3,i%5?14:26);
    }
    c.fillStyle='#da3523';c.fillRect(536,0,8,h);
  });
  const call=enamel('#dcc8a2','NORTH SOUND   /   07','#182326',53);
  const unit=canvas(288,244,(c,w,h)=>{
    c.fillStyle='#aa3923';c.fillRect(0,0,w,h);
    c.strokeStyle='#ffe0aa';c.lineWidth=9;c.strokeRect(10,10,w-20,h-20);
    c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#ffeed1';c.font='bold 176px monospace';
    c.fillText('07',w*.5,h*.54);
    for(let i=0;i<554;i++){
      c.fillStyle='rgba(84,32,11,'+random()*.43+')';c.fillRect(random()*w,random()*h,.5+random()*3,.5+random()*2);
    }
  });
  const channel=enamel('#442617','CH   16','#ffd472',80);
  const grill=canvas(640,400,(c,w,h)=>{
    c.fillStyle='#202828';c.fillRect(0,0,w,h);
    for(let j=0;j<19;j++)for(let i=0;i<32;i++){
      c.fillStyle='#53504a';c.beginPath();c.arc(8+20*i+(j%2)*9,14+21*j,7,0,tau);c.fill();
      c.fillStyle='#080d10';c.beginPath();c.arc(8+20*i+(j%2)*9,12+21*j,7,0,tau);c.fill();
    }
  });
  function receiver(parent,x,y,z,angle=0,scale=1) {
    const g=group(parent,x,y,z);g.rotation.y=angle;g.scale.setScalar(scale);
    box(g,black,0,.29,0,1.075,.555,.47,.055);
    box(g,paint,0,.296,.004,1.083,.534,.439,.047);
    box(g,metal,0,.29,.24,1.034,.505,.034,.015);
    box(g,black,0,.29,.258,1.009,.489,.027,.013);
    box(g,gold,-.086,.387,.276,.686,.162,.019,.008);
    box(g,dark,-.086,.387,.29,.668,.145,.016,.007);
    plaque(g,-.086,.387,.299,.643,.121,dialFace,1.16);
    box(g,paint,-.252,.182,.289,.387,.199,.021,.01);
    plaque(g,-.252,.182,.301,.346,.17,grill);
    for(let i=-2;i<=2;i++)box(g,metal,-.252,.182+i*.035,.304,.36,.006,.01,.002);
    box(g,metal,.366,.411,.282,.205,.086,.026,.011);
    plaque(g,.366,.411,.296,.185,.056,channel,1.32);
    plaque(g,.113,.238,.286,.271,.041,call);
    box(g,gold,-.334,.18,.315,.141,.119,.012,.005);
    plaque(g,-.334,.18,.322,.135,.112,unit,.92);
    box(g,cream,-.108,.503,.275,.54,.012,.008);
    for(const [xx,yy,s]of [[.375,.214,1],[.021,.139,.53],[.184,.139,.54]]){
      const k=group(g,xx,yy,.285);k.scale.setScalar(s);
      disc(k,gold,0,0,.012,.108,.034);
      disc(k,black,0,0,.052,.083,.07,.092);
      hoop(k,metal,0,0,.087,.07,.004);
      disc(k,tape,0,0,.089,.059,.008);
      box(k,cream,-.018,.049,.097,.01,.055,.007).rotation.z=.37;
      for(let i=0;i<19;i++){
        const a=-2.2+i*4.4/18;
        box(k,cream,.119*sin(a),.119*cos(a),.027,.0035,i%3?.009:.017,.004).rotation.z=-a;
      }
    }
    for(const a of [-1,1]){
      for(const b of [-1,1]){
        disc(g,metal,.477*a,.29+b*.211,.279,.01,.011,.01,12);
        box(g,black,.477*a,.29+b*.211,.285,.016,.002,.002).rotation.z=b*.75;
        box(g,rubber,a*.394,.021,b*.14,.121,.042,.092,.01);
      }
      box(g,black,a*.537,.29,.031,.023,.409,.27,.01);
      box(g,metal,a*.395,.572,0,.106,.025,.14,.007);
    }
    tube(g,tape,[[-.413,.573,0],[-.375,.639,0],[-.201,.659,0],[.201,.659,0],[.38,.636,0],[.412,.573,0]],.022);
    box(g,rubber,0,.662,0,.49,.051,.053,.018);
    disc(g,metal,.204,.505,.287,.028,.033);
    const lamp=new T.MeshBasicMaterial({color:0xff652e,toneMapped:false});
    disc(g,lamp,.204,.505,.308,.017,.013);
    const halo=glow(g,0xff5b1d,.204,.505,.333,.223,.209,.53);
    return {g,lamp,halo};
  }
  return {random,make,group,standard,box,tube,disc,cyl,hoop,wire,canvas,plaque,glow,enamel,receiver,
    metal,gold,copper,paint,cream,black,rubber,tape,white,yellow,dark,desk,lining};
}
