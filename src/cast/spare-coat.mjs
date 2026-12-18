import * as T from './vendor/three.module.js';
const {sin,cos,PI}=Math;

// Rows give the centre, radii and depth of each ring, top to hem.
// Keep fold phase continuous where panels meet the reflective tape.
function pattern(rings,folds,phase=0) {
  const sections=48;
  const positions=[],indices=[],uv=[];
  for(const [row,[x,y,z,w,d]]of rings.entries()) {
    for(let j=0;j<sections;j++){
      const a=2*PI*j/sections;
      const u=folds*(.65*cos(7*a+y*6+phase)+.35*cos(13*a-y*4+phase)+.16*sin(19*a+phase));
      positions.push(x+(w+u)*sin(a),y+folds*.47*sin(a*5+phase),z+(d+u)*cos(a));
      uv.push(j/sections,row/(rings.length-1));
      if(row) {
        const i=row*sections+j,k=row*sections+(j+1)%sections;
        indices.push(i-sections,i,k,k,k-sections,i-sections);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function coat(scene,p) {
  const {make,group,standard,tube,box,disc,cyl,hoop,plaque,enamel,receiver,random,
    black,rubber,metal,gold,desk,lining,cream,wire,paint}=p;
  const g=group(scene,.07,1.71,2.54);
  g.rotation.y=Math.PI;
  const cloth=(color,roughness,metalness=0)=>standard(color,roughness,metalness,{side:T.DoubleSide});
  const oil=cloth(0xf8a617,.42,.09),shadow=cloth(0xc6680c,.54),trim=cloth(0x482a1a,.53);
  const reflective=cloth(0xcbd4ba,.39,.27);
  const jacket=group(g,0,.014,0);
  jacket.rotation.z=-.057;
  box(g,desk,0,.36,-.322,3.58,.225,.074,.012);
  box(g,desk,0,.246,-.312,3.61,.031,.099,.003);
  box(g,lining,0,-.242,-.42,5.8,3.72,.12);
  const nail=standard(0x694735,.52,.32);
  for(let k=-2;k<=2;k++){
    const x=k*.626;
    disc(g,nail,x,.361,-.254,.061,.061);
    tube(g,gold,[[x,.39,-.243],[x,.307,-.185],[x,.29,-.098],[x,.32,-.054],[x,.376,-.042]],.014);
    for(const a of [-1,1])disc(g,metal,x+a*.268,.359,-.278,.011,.02);
  }
  // A hanger, two shoulder panels and a collapsed hood. There is no body.
  tube(jacket,metal,[[0,.127,-.077],[.003,.29,-.069],[.035,.35,-.052],[-.021,.377,-.067],[-.05,.308,-.078]],.009);
  tube(jacket,trim,[[-.396,.003,-.086],[-.223,.098,-.082],[0,.156,-.076],[.198,.112,-.081],[.403,.014,-.087]],.032);
  const ring=(m,rows,f=.014,phase=0)=>make(jacket,pattern(rows,f,phase),m);
  ring(oil,[[0,.138,-.06,.151,.11],[0,.087,-.035,.284,.141],[0,.026,-.027,.403,.145],
    [0,-.059,-.019,.396,.137],[-.02,-.163,0,.353,.156],[0,-.27,0,.35,.135],
    [0,-.46,0,.372,.132],[0,-.626,.012,.366,.137],[-.024,-.73,.002,.387,.127],
    [-.028,-.86,.019,.411,.147],[-.034,-.933,.021,.418,.148]],.018);
  ring(reflective,[[0,-.732,.019,.391,.152],[-.021,-.789,.024,.413,.157]],.013);
  ring(shadow,[[-.033,-.916,.024,.421,.153],[-.03,-.945,.026,.418,.153]],.018);
  ring(trim,[[0,.186,-.042,.158,.131],[0,.111,-.024,.182,.13],[0,.071,.003,.159,.098]]);
  ring(oil,[[.018,.218,-.129,.07,.048],[.031,.196,-.116,.17,.058],[.033,.167,-.141,.224,.084],
    [.031,.108,-.109,.27,.117],[.015,.06,-.12,.266,.1]],.019,1.3);
  for (const sign of [-1,1]) {
    const side=rows=>rows.map(([x,...args])=>[x*sign,...args]);
    const phase=sign*1.7;
    ring(oil,side([[.238,.115,-.026,.037,.06],[.314,.09,-.024,.101,.106],[.39,.013,-.043,.127,.135],
      [.42,-.071,-.047,.125,.142],[.448,-.18,-.03,.121,.139],[.472,-.325,.016,.112,.114],
      [.477,-.354,.029,.121,.129],[.463,-.411,.038,.106,.107],[.471,-.457,.059,.112,.117],
      [.48,-.589,.072,.114,.115],[.474,-.704,.096,.093,.106],[.458,-.76,.118,.087,.094]]),.012,phase);
    ring(reflective,side([[.448,-.177,-.028,.125,.147],[.462,-.238,-.005,.126,.141]]),.012,phase);
    ring(shadow,side([[.468,-.701,.096,.105,.107],[.46,-.76,.119,.103,.102]]),.01,phase);
    ring(trim,side([[.462,-.752,.115,.089,.092],[.454,-.796,.134,.07,.079]]),.009,phase);
    tube(jacket,shadow,side([[.085,.121,.057],[.201,.11,.068],[.315,.081,.073],[.435,.029,.086],[.49,-.021,.072]]),.007,12);
    const lapel=box(jacket,oil,sign*.117,.056,.123,.229,.152,.05,.019);
    lapel.rotation.z=.82*sign;
    tube(jacket,trim,side([[.19,.186,.102],[.158,.093,.151],[.039,-.028,.15],[.022,-.073,.15]]),.007);
    tube(jacket,reflective,side([[.28,.081,.083],[.266,-.004,.122],[.258,-.133,.137],[.255,-.271,.135]]),.018);
    const pocket=group(jacket,.238*sign,-.561,.139);
    pocket.rotation.y=sign*.37;
    pocket.rotation.z=sign*.131;
    box(pocket,shadow,0,0,0,.17,.232,.043,.018);
    box(pocket,oil,0,.002,.022,.169,.223,.034,.011);
    box(pocket,trim,0,.063,.039,.176,.009,.008);
    box(pocket,oil,0,.097,.043,.176,.067,.021,.007);
    disc(pocket,metal,0,.091,.059,.014,.017);
    disc(jacket,gold,sign*.128,.052,.159,.012,.009);
  }
  tube(jacket,trim,[[.023,-.043,.141],[.013,-.169,.182],[.015,-.33,.151],[0,-.61,.173],[-.043,-.91,.202]],.019);
  for (let i=0;i<21;i++)box(jacket,gold,.014-i*.0024,-.054-i*.041,.179,.022,.009,.009,.001);
  const radio=receiver(jacket,.058,-.382,.253,-.056,.418);
  radio.g.rotation.z=-.064;
  for(const side of [-1,1]) {
    const x=.058+side*.32;
    wire(jacket,rubber,[x,-.226,.081],[.058+side*.163,-.383,.331],.028);
    box(jacket,black,.058+side*.162,-.372,.334,.049,.075,.03,.009);
    disc(jacket,gold,.058+side*.162,-.362,.351,.009,.01);
  }
  box(jacket,rubber,.062,-.394,.242,.493,.055,.229,.019);
  tube(jacket,black,[[.268,-.132,.218],[.296,-.084,.123],[.316,.106,.073],[.332,.231,.051]],.008);
  cyl(jacket,metal,.331,.223,.052,.013,.036);
  // A rolled rope and a buoy give the turn a sense of depth in wide views.
  const buoy=group(g,-1.13,-.311,-.12);
  const red=standard(0xb9371b,.7,.07);
  hoop(buoy,red,0,0,0,.374,.087);
  hoop(buoy,cream,0,0,-.057,.489,.019);
  for(let i=0;i<4;i++){
    const a=i*PI/2+.66,m=new T.TorusGeometry(.374,.092,12,12,.313);
    make(buoy,m,cream).rotation.z=a;
    box(buoy,cream,.476*cos(a+.16),.476*sin(a+.16),-.045,.071,.065,.069,.011).rotation.z=a;
  }
  for(let k=0;k<8;k++){
    const t=hoop(g,cream,.624+random()*.062,-.041,-.174+k*.017,.194+random()*.043,.014);
    t.scale.set(.64,1.56,1);t.rotation.z=-.115+random()*.24;
  }
  tube(g,cream,[[.642,-.379,-.061],[.718,-.41,.005],[.806,-.384,.016],[.883,-.503,.031],[.836,-.966,.087]],.015);
  box(g,paint,-.88,.768,-.292,.61,.183,.026,.008);
  plaque(g,-.88,.768,-.277,.575,.092,enamel('#1a4244','RESCUE    /    07','#e9e3d6',57));
  const water=standard(0xd6eaf2,.19,.35,{transparent:true,opacity:.43});
  const drops=[];
  for(let k=0;k<42;k++) {
    const side=random()>.5?1:-1,yy=-.212-random()*.456;
    const bead=make(jacket,new T.SphereGeometry(.002+random()*.005,6,5),water,
      side*(.466+random()*.077-.05),yy,.132+(-yy-.2)*.196);
    bead.scale.y=1.33+random()*.8;
    bead.castShadow=false;
    if(k%5===0)drops.push([bead,yy,random()]);
  }
  return {radio,drip(seconds){
    for(const [bead,y,phase]of drops) {
      const t=(seconds*.43+phase)%1;
      bead.position.y=y-.118*t*t;
      bead.scale.y=1.4+2.9*t;
    }
  }};
}
