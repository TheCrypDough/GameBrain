import {makeCharacter} from '../cast/model.mjs';
import {looks} from '../cast/look.mjs';
import {costume} from './costume.mjs';
import {dress} from './drape.mjs';
import {bodies} from './recipe.mjs';

// A rigid-part character in metres, facing +Z. Each articulated joint has a
// stable name so the same animation can be edited after importing the GLB.
export const upperLeg=.412,lowerLeg=.413,sole=.092;
export function buildActor(T,data){
  const [,size,height,width]=bodies[data.body];
  const suit=data.suit,space=suit==='orbit',formal=suit==='tailor',street=suit==='knit';
  const cape=suit==='mantle',scarf=suit==='scarf',coat=suit==='mariner';
  const cloth=data.fabric,edge=data.trim,pants=data.pants,ink='#191f30',cream='#faebcf';
  const tone=(c,v)=>new T.Color(c).multiplyScalar(v);
  const deep=tone(cloth,.53),leather=formal||cape||coat?'#4b2d29':ink,silver=space?'#9fabbe':'#cb8d48';
  const joint=(parent,name,x=0,y=0,z=0)=>{
    const o=new T.Group();
    o.name=name;o.position.set(x,y,z);
    parent?.add(o);
    return o;
  };
  const base=joint(null,'Actor');
  const frame=joint(base,'Frame');
  frame.scale.setScalar(height);
  const hips=joint(frame,'Hips',0,.876);
  const spine=joint(hips,'Spine',0,.086);
  const chest=joint(spine,'Chest',0,.168);
  const neck=joint(chest,'Neck',0,.27);
  const {head,lids,opening,lower,lipFrame,gaze,expressionKeys}=makeCharacter(T,data.look,true,true);
  const headScale=size/height;
  const socket=joint(neck,'HeadSocket',0,.535*headScale+.031,.009);
  socket.scale.setScalar(headScale);
  socket.add(head);
  head.position.set(0,0,0);
  const palette=new Map();
  let serial=0;
  function mesh(o,label,geo,color,x=0,y=0,z=0,metal=0){
    const colorValue=new T.Color(color),key=colorValue.getHexString()+'/'+metal;
    if(!palette.has(key)){
      const material=new T.MeshStandardMaterial({color:colorValue,roughness:metal ? .34 : .79,metalness:metal});
      material.name=label+'_'+key.replace('/','_');
      palette.set(key,material);
    }
    const obj=new T.Mesh(geo,palette.get(key));
    obj.name='Wardrobe_'+label+'_'+(++serial);
    obj.position.set(x,y,z);
    o.add(obj);
    return obj;
  }
  const ball=(o,key,c,x,y,z,w,h,d,metal)=>mesh(o,key,new T.SphereGeometry(1,20,14).scale(w,h,d),c,x,y,z,metal);
  const box=(o,key,c,x,y,z,w,h,d,metal)=>mesh(o,key,new T.BoxGeometry(w,h,d),c,x,y,z,metal);
  function seam(o,c,r,points){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    return mesh(o,'Seam',new T.TubeGeometry(path,14,r,6,false),c);
  }
  // Rings are ordered bottom to top. Depth can shift per ring for shoes,
  // a forward knee and tailored clothing. The outer contour owns its normals.
  function form(o,key,c,rings,wide=1,count=24){
    const pts=[],tri=[];
    for(let i=0;i<rings.length;i++){
      const [y,w,d,z=0]=rings[i];
      for(let j=0;j<count;j++){
        const t=2*Math.PI*j/count;
        pts.push(Math.sin(t)*w*wide,y,Math.cos(t)*d+z);
        if(i===0)continue;
        const a=(i-1)*count+j,b=(i-1)*count+(j+1)%count;
        tri.push(a,b,b+count,a,b+count,a+count);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(tri);g.computeVertexNormals();
    return mesh(o,key,g,c);
  }
  const band=(o,key,c,y,w,d,h,wide=1)=>form(o,key,c,[
    [y-h*.5,w*.85,d*.85],[y-h*.42,w,d],[y+h*.42,w,d],[y+h*.5,w*.88,d*.88]],wide);
  const kit=costume(T,{suit,cloth,edge,deep,leather,silver,ink,cream,mesh,box,ball,band,form,seam});
  const torso=joint(chest,'Jacket');
  torso.scale.x=width;
  const hip=.096*width;
  const skin=looks.skin[data.look.skin][1];
  form(hips,'Seat',pants,[[-.078,.01,.029],[-.064,.15,.105],[-.017,.182,.127],[.067,.157,.111],[.095,.145,.106]],width);
  form(spine,'Midriff',formal?cream:deep,[[-.046,.148,.106],[.031,.136,.091],[.087,.127,.074],[.104,.121,.068]],width);
  band(spine,'Waist',leather,-.014,.164,.121,.048,width);
  box(spine,'Clasp',silver,0,-.014,.122,.066,.039,.015,.68);
  box(spine,'ClaspInset',ink,0,-.014,.131,.038,.019,.004);
  form(torso,'Top',cloth,[[-.181,.138,.1],[-.172,.159,.118],[-.136,.166,.12],[-.073,.168,.113],
    [.027,.181,.125],[.112,.198,.14,.008],[.177,.198,.135,.005],[.211,.178,.114],[.247,.098,.085],[.253,.07,.067]],1,40);
  band(torso,'Hem',deep,-.149,.171,.125,.042);
  if(!formal)band(torso,'WaistPiping',edge,-.132,.171,.126,.01);
  form(neck,'Throat',skin,[[-.1,.083,.082],[-.032,.073,.07],[.027,.06,.062],[.113,.062,.069,.006]]);
  band(torso,'Neckline',street?deep:formal?cream:ink,.243,.103,.097,.072);
  if(kit)kit.body(torso);
  else if(cape){
    form(torso,'Mantle',cloth,[[.136,.216,.155],[.17,.201,.159],[.204,.188,.143],
      [.237,.156,.141],[.267,.11,.112],[.278,.085,.08]]);
    band(torso,'Braid',edge,.144,.216,.16,.017);
    for(const s of [-1,1])seam(torso,edge,.007,[[s*.1,.239,.107],[s*.052,.2,.146],[0,.159,.163]]);
    ball(torso,'Compass',silver,0,.15,.161,.048,.048,.012,.64);
    ball(torso,'Enamel',deep,0,.15,.171,.037,.037,.008);
    box(torso,'Needle',edge,0,.15,.181,.025,.04,.007).rotation.z=-.53;
    seam(torso,leather,.021,[[-.123,.139,.103],[0,-.004,.135],[.113,-.142,.088]]);
    box(torso,'Buckle',silver,.033,-.052,.132,.043,.036,.009,.5).rotation.z=.68;
  }else if(scarf){
    band(torso,'ScarfWrap',edge,.229,.143,.147,.103);
    band(torso,'ScarfFold',edge,.257,.132,.139,.063).rotation.z=.08;
    ball(torso,'ScarfKnot',edge,-.085,.226,-.113,.064,.058,.069);
    seam(torso,cream,.006,[[-.056,-.17,.113],[-.048,-.036,.115],[.032,.082,.143],[.109,.17,.12]]);
    for(const x of [-.032,.032])box(torso,'Chevron',edge,x,.023,.132,.074,.012,.012).rotation.z=(x>0?1:-1)*.41;
  }else if(coat){
    band(torso,'Lapel',deep,.242,.133,.123,.078);
    band(torso,'Nape',edge,.271,.135,.125,.021);
    for(const s of [-1,1]){
      seam(torso,deep,.022,[[.094*s,.218,.099],[.107*s,.156,.122],[.022*s,.02,.132]]);
      for(const y of [-.102,-.044,.014,.072])ball(torso,'Brass',silver,.058*s,y,y>.03? .14:.116,.014,.014,.01,.65);
    }
    band(torso,'Sash',edge,-.15,.174,.129,.055);
    box(torso,'SashBuckle',silver,0,-.151,.132,.06,.043,.008,.62);
  }else if(space){
    band(torso,'Seal',edge,.265,.115,.11,.027);
    band(torso,'Collar',silver,.226,.137,.123,.033);
    box(torso,'LifePack',ink,0,.074,-.147,.273,.274,.122);
    box(torso,'Battery',edge,0,.134,-.214,.155,.06,.025);
    box(torso,'Console',ink,0,.103,.139,.143,.115,.034);
    for(let i=-1;i<=1;i++)box(torso,'Signal',i?cream:edge,i*.04,.103,.159,.024,.044,.006,.22);
  }else if(formal){
    form(torso,'Shirt',cream,[[.025,.003,.003,.126],[.115,.063,.021,.139],[.213,.091,.038,.099],[.249,.079,.021,.075]]);
    ball(torso,'Knot',edge,0,.21,.14,.024,.022,.017);
    seam(torso,edge,.013,[[0,.215,.137],[0,.142,.163],[0,.078,.16]]);
    for(const y of [.012,-.036,-.084])ball(torso,'Button',silver,0,y,.125,.01,.01,.008,.62);
  }else if(street){
    ball(torso,'Hood',cloth,0,.184,-.106,.187,.1,.141);
    band(torso,'Cowl',deep,.238,.133,.145,.065);
    for(const x of [-.041,.041])seam(torso,edge,.005,[[x,.226,.141],[x,.174,.16],[x*1.2,.113,.165]]);
    for(const [r,c] of [[.07,edge],[.047,cloth]])ball(torso,'Emblem',c,0,.017,.131,r,r,.008);
  }else{
    band(torso,'Collar',cloth,.242,.128,.119,.072);
    band(torso,'CollarRim',edge,.269,.131,.121,.014);
    seam(torso,cream,.005,[[0,-.166,.122],[0,-.068,.115],[0,.03,.128],[0,.119,.152],[0,.21,.12],[0,.269,.123]]);
    box(torso,'Tab',silver,0,.172,.146,.014,.042,.009,.55);
    for(const i of [-1,1])seam(torso,edge,.009,[[.027*i,.107,.148],[.106*i,.147,.128],[.17*i,.16,.08]]);
  }
  const panels=dress(T,base,torso,data);
  const sides=[];
  for(const s of [-1,1]){
    const suffix=s>0?'_L':'_R';
    if(formal)seam(torso,deep,.012,[[0,.012,.135],[.074*s,.13,.144],[.105*s,.223,.091]]);
    if(!kit&&!space&&!formal&&!coat&&!cape){
      seam(torso,deep,.008,[[.07*s,-.11,.115],[.106*s,-.063,.1],[.136*s,-.017,.075]]);
    }
    if(space||!street){
      box(hips,'Pocket',leather,.164*s,.026,.021,.052,.093,.125).rotation.z=.075*s;
      box(hips,'Latch',silver,.192*s,.036,.035,.011,.034,.028,.6);
    }
    const arm=joint(chest,'UpperArm'+suffix,.192*width*s,.176);
    if(cape||coat){
      ball(arm,'Mantlet',cape?cloth:deep,s*.012,.009,0,.103,.087,.107);
      band(arm,'Piping',edge,-.038,.102,.102,.018);
    }
    const elbow=joint(arm,'Forearm'+suffix,0,-.282);
    const hand=joint(elbow,'Hand'+suffix,0,-.253);
    const sleeve=formal?cream:cloth;
    form(arm,'Sleeve',sleeve,[[-.299,.062,.064],[-.253,.071,.074],[-.147,.077,.082],[-.036,.088,.09],
      [.018,.083,.087],[.055,.054,.068],[.073,.003,.003]]);
    band(arm,'ArmBand',space?ink:formal?deep:edge,-.128,.082,.088,space ? .078 : .037);
    if(space){
      ball(arm,'Pauldron',cream,s*.017,.009,0,.111,.098,.115);
      band(arm,'Pulse',edge,-.128,.086,.092,.013);
    }
    ball(elbow,'Elbow',formal?cream:deep,0,0,0,.064,.066,.069);
    form(elbow,'ForeSleeve',sleeve,[[-.249,.046,.049],[-.222,.05,.054],[-.186,.061,.064],
      [-.086,.071,.074],[-.037,.069,.071],[.01,.059,.065]]);
    band(elbow,'Cuff',formal?cream:ink,-.227,.056,.062,.056);
    band(elbow,'CuffEdge',formal?silver:edge,-.207,.061,.066,.013);
    kit?.arm(s,arm,elbow);
    if(s>0&&!kit){
      ball(elbow,'Watch',silver,.054,-.226,0,.014,.028,.03,.49);
      ball(elbow,'Crystal',ink,.064,-.226,0,.008,.024,.026);
    }
    const glove=space||['solar','wing','pulse'].includes(suit)?ink:cape||coat?leather:skin;
    ball(hand,'Wrist',glove,0,-.004,0,.034,.043,.039);
    ball(hand,'Palm',glove,0,-.056,0,.032,.063,.05);
    ball(hand,'Thumb',glove,-.017*s,-.069,.043,.017,.045,.02).rotation.x=-.43;
    for(let i=0;i<4;i++){
      const len=[.034,.045,.05,.046][i];
      const finger=joint(hand,'Finger'+(i+1)+suffix,0,-.087,(i-1.5)*.022);
      ball(finger,'Knuckle',glove,0,-len*.46,0,.012,len*.73,.013);
      ball(finger,'FingerTip',glove,-.006*s,-len*1.44,0,.011,len*.55,.0115).rotation.z=-s*.29;
    }

    const thigh=joint(hips,'Thigh'+suffix,hip*s,0);
    const shin=joint(thigh,'Shin'+suffix,0,-upperLeg);
    const foot=joint(shin,'Foot'+suffix,0,-lowerLeg);
    form(thigh,'Trouser',pants,[[-.427,.062,.069],[-.368,.077,.076],[-.286,.079,.088],
      [-.196,.09,.105],[-.066,.098,.121],[.014,.088,.104],[.049,.043,.052]]);
    if(!formal){
      seam(thigh,deep,.005,[[s*.095,-.056,.02],[s*.086,-.176,.026],[s*.071,-.355,.027]]);
      if(s<0){
        band(thigh,'ThighStrap',ink,-.161,.095,.115,.04);
        box(thigh,'ToolPocket',deep,-.094,-.158,0,.054,.117,.133);
        box(thigh,'Flap',cloth,-.12,-.13,0,.016,.05,.134);
      }
    }
    ball(shin,'Knee',pants,0,0,.003,.068,.075,.078);
    form(shin,'Trouser',pants,[[-.355,.056,.063],[-.319,.059,.061],[-.244,.068,.071,-.007],
      [-.144,.076,.081,-.012],[-.081,.076,.079,-.01],[.002,.066,.067]]);
    kit?.leg(shin);
    if(space)ball(shin,'KneePad',cream,0,-.019,.064,.065,.083,.035);
    const shoe=formal?leather:space?cream:deep;
    form(shin,'Boot',shoe,[[-.426,.06,.064],[-.344,.061,.069],[-.286,.069,.076]]);
    if(suit==='solar')band(shin,'BootTop',silver,-.29,.084,.094,.033);
    else band(shin,'BootTop',formal?leather:edge,-.29,.073,.081,.028);
    form(foot,'Sole',formal?ink:cream,[[-sole,.001,.001,.067],[-sole,.052,.132,.067],[-.088,.07,.142,.069],[-.066,.071,.144,.07],
      [-.057,.068,.14,.07],[-.057,.001,.001,.07]]);
    form(foot,'Shoe',shoe,[[-.071,.07,.14,.07],[-.04,.066,.137,.068],[-.021,.061,.109,.042],
      [.014,.059,.076,.005],[.056,.054,.062],[.06,.001,.001]]);
    for(let i=0;i<3;i++){
      const z=.065+i*.022,y=.015-i*.011;
      seam(foot,formal?ink:edge,.0037,[[-.039,y-.013,z],[0,y,z+.003],[.039,y-.013,z]]);
    }
    sides.push({s,arm,elbow,hand,thigh,shin,foot});
  }
  return {base,panels,frame,spine,hips,chest,neck,head,lids,sides,opening,lower,lipFrame,gaze,expressionKeys};
}
