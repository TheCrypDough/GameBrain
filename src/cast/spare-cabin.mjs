import * as T from './vendor/three.module.js';
const {sin,cos,PI}=Math;
const tau=2*PI;

function chart(p) {
  const {canvas,random}=p;
  return canvas(1024,512,(c,w,h)=>{
    c.fillStyle='#d6c392';c.fillRect(0,0,w,h);
    const coast=(x,y,a,b)=>{
      for(let k=0;k<=9;k++){
        c.beginPath();
        for(let j=0;j<202;j++){
          const t=j/201*tau;
          const radius=.74+.23*cos(t*3)+.06*cos(8*t)+.047*sin(11*t)+.021*sin(23*t)+k*.033;
          const u=x+radius*a*cos(t),v=y+radius*b*sin(t);
          if(!j)c.moveTo(u,v);else c.lineTo(u,v);
        }
        c.closePath();
        if(!k){c.fillStyle='#718172';c.fill();}
        c.strokeStyle=k?'#778a7b':'#444941';c.lineWidth=k?.85:2;c.stroke();
      }
    };
    coast(55,104,352,296);coast(829,472,252,246);coast(436,318,35,64);coast(827,30,116,148);
    c.fillStyle='#514331';c.font='bold 24px monospace';
    c.fillText('N O R T H   S O U N D',36,58);
    c.font='italic 22px serif';
    c.fillText('Lower Reach',249,443);c.fillText('Lantern Rock',717,162);
    c.strokeStyle='#716f5b';c.lineWidth=.65;
    for(let i=0;i<12;i++) {
      c.beginPath();c.moveTo(i*91,0);c.lineTo(i*91,h);c.stroke();
      c.beginPath();c.moveTo(0,i*91);c.lineTo(w,i*91);c.stroke();
    }
    c.fillStyle='#51584d';
    c.font='12px monospace';
    for(let i=0;i<188;i++)c.fillText(String(3+Math.floor(random()*34)),random()*w,random()*h);
    c.lineWidth=3;c.strokeStyle='#ac3224';c.setLineDash([13,10]);
    c.beginPath();c.moveTo(69,392);c.lineTo(289,336);c.lineTo(369,251);
    c.lineTo(656,220);c.lineTo(820,99);c.stroke();c.setLineDash([]);
    c.beginPath();c.ellipse(656,220,47,41,.007,0,tau);c.stroke();
    c.strokeStyle='#463e33';c.strokeRect(12,12,w-24,h-24);
  });
}

export function cabin(scene,p) {
  const {random,group,box,disc,tube,wire,cyl,canvas,make,hoop,glow,plaque,enamel,receiver,
    standard,desk,lining,gold,copper,paint,cream,metal,rubber,yellow,black,dark,white}=p;
  const timber=standard(0x462e21,.54),seal=standard(0x222a26,.61);
  box(scene,desk,0,.767,-1.535,4.43,.112,1.775,.023);
  box(scene,timber,0,.671,-.729,4.423,.13,.158,.014);
  box(scene,lining,0,.487,-2.193,5.24,1.13,.143);
  box(scene,desk,0,1.035,-2.04,5.27,.09,.359,.012);
  box(scene,timber,0,1.07,-2.123,5.27,.05,.118);
  box(scene,lining,0,-.018,.288,5.43,.071,5.44);
  box(scene,lining,0,3.106,.388,5.48,.082,5.75);
  for(const x of [-2.382,-1.291,.779,1.924,2.382]){
    box(scene,seal,x,2.06,-2.149,.097,2.156,.056);
    box(scene,timber,x,2.06,-2.094,.068,2.18,.138,.009);
    box(scene,paint,x,2.06,-2.025,.03,2.18,.016);
    box(scene,gold,x,1.151,-2.023,.08,.115,.031);
    disc(scene,copper,x,1.156,-1.999,.011,.008);
  }
  box(scene,seal,0,2.324,-2.135,5.251,.079,.079);
  box(scene,timber,0,2.321,-2.093,5.25,.055,.097);
  for(const sign of [-1,1]){
    const wall=group(scene,sign*2.411,1.48,.305);
    wall.rotation.y=-sign*PI/2;
    box(wall,lining,0,0,0,5.372,3.346,.106);
    for(let k=-2;k<=2;k++){
      box(wall,timber,k*1.103,0,.094,.113,3.34,.148,.008);
      box(wall,paint,k*1.103,.005,.178,.082,.385,.02);
      disc(wall,metal,k*1.103,.143,.195,.012,.023);
    }
    box(wall,timber,0,-.517,.074,5.52,.113,.097);
    const pane=group(wall,.538,.31,.057);
    box(pane,dark,0,0,.031,.891,1.19,.082);
    const notice=new T.MeshBasicMaterial({color:0x284654});
    box(pane,notice,0,0,.064,.818,1.12,.049);
    for(let k=-2;k<=2;k++)box(pane,black,0,k*.19,.092,.839,.012,.03);
    box(pane,timber,0,0,.102,.021,1.14,.027);
    tube(wall,rubber,[[-2.148,1.122,.21],[-1.46,.771,.26],[-.785,1.14,.28],[0,1.23,.21],[.762,1.059,.246],[1.667,1.206,.202]],.02);
  }
  // Analog clock and a station plate on the return wall.
  const clock=group(scene,2.187,1.806,-.773);
  clock.rotation.y=-PI/2;
  disc(clock,paint,0,0,0,.296,.101);
  disc(clock,cream,0,0,.056,.26,.031);
  hoop(clock,gold,0,0,.072,.267,.019);
  for(let i=0;i<12;i++) {
    const a=tau*i/12;
    box(clock,black,.22*sin(a),.22*cos(a),.075,.014,.049,.006).rotation.z=-a;
  }
  wire(clock,black,[0,0,.086],[.093,.139,.086],.008);
  wire(clock,black,[0,0,.086],[-.109,.012,.086],.012);
  disc(clock,copper,0,0,.088,.024,.008);
  const nameplate=plaque(scene,2.128,1.407,-.778,.635,.104,enamel('#273d39','STATION   07','#d1ceb1'));
  nameplate.rotation.y=-PI/2;
  // Paper chart, a soft pencil, rolled cable, log book and enamel mug.
  const log=group(scene,.915,.829,-1.352);log.rotation.y=-.24;
  for(const j of [0,1]){
    const book=group(log,(j-.5)*.064,j*.077,-.005);
    book.rotation.y=j*.221;
    const cover=j?paint:copper;
    box(book,cover,0,.01,0,.411,.014,.483,.004);
    box(book,cream,0,.04,0,.393,.045,.468);
    box(book,cover,0,.068,0,.411,.015,.483,.005);
    box(book,cover,-.196,.036,0,.023,.068,.482,.005);
    plaque(book,0,.077,.025,.317,.058,enamel('#ccb686','WATCH   LOG')).rotation.x=-PI/2;
  }
  const paper=group(scene,-.471,.826,-1.112);paper.rotation.y=-.147;
  box(paper,cream,0,0,0,.99,.005,.578);
  plaque(paper,0,.003,0,.987,.574,chart(p)).rotation.x=-PI/2;
  wire(paper,yellow,[-.288,.016,.159],[.139,.016,.221],.012);
  wire(paper,timber,[.139,.016,.221],[.173,.016,.226],.009);
  wire(paper,dark,[.173,.016,.226],[.181,.016,.227],.003);
  const mug=group(scene,-.482,.831,-1.209);
  cyl(mug,white,0,.094,0,.102,.188,.09);
  hoop(mug,paint,0,.187,0,.099,.008).rotation.x=PI/2;
  cyl(mug,standard(0x281811,.41),0,.192,0,.088,.005);
  tube(mug,white,[[-.086,.137,0],[-.142,.15,0],[-.177,.107,0],[-.144,.042,0],[-.075,.038,0]],.014);
  cyl(mug,paint,0,.038,0,.095,.016,.095);
  const pool=canvas(256,256,c=>{
    const r=c.createRadialGradient(128,128,36,128,128,128);
    r.addColorStop(0,'#000');r.addColorStop(.44,'#0009');r.addColorStop(1,'#0000');
    c.fillStyle=r;c.fillRect(0,0,256,256);
  });
  const shade=new T.MeshBasicMaterial({map:pool,transparent:true,depthWrite:false,opacity:.75});
  for(const [x,y,z,w,h]of [[-.486,.831,-1.208,.436,.372],[-.92,.824,-1.53,.765,.681],
      [.213,.832,-1.29,1.68,.81],[.965,.824,-1.37,.796,.938],[.916,.824,-1.01,.372,.31]]){
    const plane=make(scene,new T.PlaneGeometry(w,h),shade,x,y,z);
    plane.rotation.x=-PI/2;plane.castShadow=plane.receiveShadow=false;
  }
  const receiverAt=receiver(scene,.204,.826,-1.361,-.066);
  const cord=[];
  for(let i=0;i<288;i++){
    const t=i/287,a=t*tau*24;
    cord.push([.91-.115*cos(t*PI)+.034*cos(a),.863+.034*sin(a),-.943-.312*t]);
  }
  tube(scene,rubber,cord,.009,286,5);
  tube(scene,rubber,[[.603,.896,-1.216],[.692,.86,-.952],[.735,.854,-.905],cord[0]],.013);
  tube(scene,rubber,[cord.at(-1),[1.157,.844,-1.318],[1.07,.878,-1.642],[.717,.891,-1.614],[.57,.89,-1.496]],.016);
  const lamp=group(scene,-.929,.827,-1.509);
  cyl(lamp,rubber,0,.021,0,.209,.043);
  cyl(lamp,paint,0,.054,0,.184,.056,.201);
  cyl(lamp,gold,0,.096,0,.062,.145,.091);
  for(const z of [-.025,.025]){
    wire(lamp,gold,[0,.125,z],[-.15,.587,z],.011);
    wire(lamp,gold,[-.15,.587,z],[.143,.786,z],.011);
  }
  for(const [x,y]of [[-.15,.587],[.132,.78],[0,.154]]){
    disc(lamp,paint,x,y,0,.039,.109);
    disc(lamp,gold,x,y,.062,.02,.021,undefined,6);
  }
  const hood=group(lamp,.186,.704,0);hood.rotation.z=.498;
  cyl(hood,paint,0,.103,0,.071,.133,.093);
  cyl(hood,paint,0,-.004,0,.093,.121,.192);
  hoop(hood,gold,0,-.061,0,.192,.008).rotation.x=PI/2;
  const bulb=new T.MeshBasicMaterial({color:0xffeb9c,toneMapped:false});
  cyl(hood,bulb,0,-.067,0,.181,.007);
  cyl(hood,bulb,0,-.089,0,.056,.046,.043);
  glow(hood,0xffae43,0,-.109,.014,.575,.479,.42);
  glow(hood,0xff9533,0,-.141,.013,1.22,1.22,.121);
  glow(scene,0xff9743,-1.519,1.597,-2.14,.38,.114,.28);
  glow(scene,0xffc98d,-1.519,1.597,-2.14,.866,.719,.153);
  const warm=new T.PointLight(0xffb665,2.05,3.12,1.73);
  hood.add(warm);warm.position.set(.024,-.203,.094);
  for(let j=0;j<4;j++) {
    const y=1.104+j*.074,x=-1.723+.076*random();
    box(scene,j%2?paint:timber,x,y,-2.012,.361,.066,.24,.011).rotation.y=-.22+j*.146;
  }
  return receiverAt;
}
