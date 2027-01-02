import {cueValue,motionName,propProgress,responses,responseEvent} from './stage-dressing.mjs';

// Original low-poly props in metres. Bake the small parts of each object
// into one solid and, when needed, one light. The same geometry goes to
// the screen, the movie renderer and the editable engine handoffs.
const finish={
  oak:['#854932','#4a2820','#c57e49'],ash:['#5f779a','#293750','#98b6bc'],
  teal:['#237575','#15383e','#4db5ad'],plum:['#883d60','#441e3d','#db8190'],
  red:['#c55233','#762c26','#f88d40'],ivory:['#e4d1a2','#97856b','#fff0c8'],
  black:['#343448','#181927','#73768b'],brass:['#b57d38','#724423','#edc675']
};
const gold='#dda84f',ink='#182031',wood='#542c20',cream='#f9db95',cyan='#64fcf2';

function shapes(item,place,moving){
  const [main,dark,bright]=finish[item.paint];
  const b=(c,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>place('box',c,x,y,z,w,h,d,rx,ry,rz);
  const round=(c,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>place('sphere',c,x,y,z,w,h,d,rx,ry,rz);
  const tube=(c,x,y,z,r,h,rx=0,ry=0,rz=0)=>place('tube',c,x,y,z,r,h,r,rx,ry,rz);
  const taper=(c,x,y,z,r,h,rx=0,ry=0,rz=0)=>place('taper',c,x,y,z,r,h,r,rx,ry,rz);
  const lit=c=>'!'+c;
  const legs=(x,z,height,size=.055)=>{
    for(const i of [-1,1])for(const j of [-1,1]){
      b(dark,x*i,height/2,z*j,size,height,size);
      b(gold,x*i,.055,z*j,size+.003,.019,size+.003);
    }
  };
  const rail=(c,x,y,z,w,h,d,n)=>{
    for(let i=0;i<n;i++)b(c,x+w*((i+.5)/n-.5),y,z,w/n-.012,h,d);
  };
  const border=()=>{
    for(const i of [-1,1]){
      b(dark,1.055*i,2,0,.09,4,.18);
      b(bright,1.055*i,2,.094,.026,4,.01);
    }
    for(const y of [.105,2.95,3.12,3.94])b(dark,0,y,.02,2.2,.1,.14);
    b(gold,0,2.878,.1,2.2,.012,.02);
  };
  switch(item.kind){
    case 'chair':
      legs(.195,.185,.435);
      b(dark,0,.436,0,.49,.06,.475);
      b(main,0,.483,.012,.45,.052,.44);
      for(const i of [-1,1]){
        b(dark,i*.198,.745,-.205,.045,.605,.055,-.09);
        round(gold,i*.198,1.055,-.232,.033,.037,.033);
      }
      rail(main,0,.807,-.22,.35,.31,.024,5);
      for(const y of [.648,.975])b(main,0,y,-.221,.429,.056,.055);
      b(bright,0,.978,-.19,.387,.014,.013);
      break;
    case 'table':
      legs(.766,.323,.706,.081);
      b(dark,0,.651,0,1.52,.122,.649);
      b(main,0,.716,0,1.8,.054,.9);
      rail(bright,0,.75,0,1.8,.018,.896,6);
      b(main,0,.756,0,.48,.012,.904);
      for(const i of [-1,1]){
        b(gold,.199*i,.766,0,.023,.008,.9);
        tube(cream,.48*i,.77,0,.135,.02);
        tube(main,.48*i,.782,0,.102,.006);
        tube(dark,.672*i,.807,-.179,.045,.09);
        tube(gold,.672*i,.848,-.179,.047,.008);
      }
      tube(dark,0,.774,0,.092,.025);
      tube(cream,0,.871,0,.039,.17);
      moving(true);
      round(lit('#ffca58'),0,.992,0,.019,.044,.019,.08);
      break;
    case 'stool':
      for(let i=0;i<3;i++){
        const t=i*Math.PI*2/3;
        tube(dark,Math.sin(t)*.15,.238,Math.cos(t)*.15,.023,.48,-.13,t);
      }
      tube(gold,0,.432,0,.221,.026);
      tube(main,0,.481,0,.232,.075);
      break;
    case 'couch':
      legs(.78,.298,.171,.084);
      b(dark,0,.253,0,1.92,.234,.77);
      b(main,0,.625,-.302,1.9,.61,.21,-.09);
      for(const i of [-1,1]){
        b(main,i*.871,.49,0,.186,.33,.76);
        b(main,i*.387,.42,.067,.759,.145,.62);
        b(bright,i*.391,.698,-.179,.754,.44,.132,-.12);
        b(main,i*.613,.581,.048,.293,.298,.165,-.34,0,.28*i);
        b(gold,i*.871,.601,.387,.138,.012,.012);
      }
      break;
    case 'books':{
      b(dark,0,1.275,-.184,1.315,2.55,.046);
      for(const i of [-1,1])b(main,.634*i,1.275,0,.072,2.55,.43);
      for(let row=0;row<6;row++){
        const y=.115+row*.39;
        b(main,0,y,0,1.27,.046,.421);
        for(let j=0;j<13;j++){
          const code=(row*37+j*53)%31;
          if(code%8===0)continue;
          const x=(j-6)*.091,h=.19+.12*code/31;
          const tint=['#225869','#a34a2b','#a97543','#655274','#7d2738','#2a6659'][code%6];
          moving(row===3&&j===7);
          b(tint,x,y+.022+h/2,.028,.078,h,.294);
          b(gold,x,y+.048+h*.62,.178,.071,.018,.006);
          moving(false);
        }
      }
      b(main,0,2.514,0,1.398,.113,.504);
      b(gold,0,2.457,.224,1.314,.019,.041);
      break;
    }
    case 'lamp':
      tube(dark,0,.032,0,.208,.064);
      tube(gold,0,.072,0,.144,.026);
      tube(dark,0,.823,0,.021,1.498);
      for(const y of [.21,1.17,1.24,1.76])tube(gold,0,y,0,.039,.042);
      round(main,0,1.331,0,.079,.135,.079);
      moving(true);
      taper(lit(item.paint==='teal'?cyan:'#ffda8a'),0,1.601,0,.319,.362);
      tube(main,0,1.417,0,.322,.028);
      tube(gold,0,1.785,0,.188,.026);
      round(main,0,1.83,0,.044,.065,.044);
      break;
    case 'plant':
      taper(main,0,.222,0,.234,.444,Math.PI);
      tube(dark,0,.424,0,.251,.063);
      tube(gold,0,.388,0,.224,.016);
      tube(wood,0,.456,0,.22,.024);
      moving(true);
      for(let j=0;j<13;j++){
        const t=j*2.399,r=.09+j*.019,h=1.057-.031*j;
        round(['#579453','#235950','#729948'][j%3],Math.sin(t)*r,h,Math.cos(t)*r,.078,.418,.047,.296+j*.068,t);
      }
      break;
    case 'rug':
      b(main,0,.008,0,2.63,.012,1.65);
      for(const i of [-1,1]){
        b(dark,0,.015,.734*i,2.63,.004,.092);
        b(gold,0,.016,.655*i,2.63,.003,.018);
        b(bright,1.22*i,.018,0,.039,.004,1.65);
        for(let k=-11;k<=11;k++)b(cream,1.35*i,.009,k*.068,.079,.009,.023);
      }
      for(let j=-2;j<=2;j++){
        b(bright,j*.445,.016,0,.276,.004,.276,0,Math.PI/4);
        b(dark,j*.445,.019,0,.18,.003,.18,0,Math.PI/4);
        b(main,j*.445,.021,0,.089,.003,.089,0,Math.PI/4);
      }
      break;
    case 'clock':
      b(dark,0,.992,0,.585,1.984,.385);
      for(const y of [.134,1.47,2.056])b(main,0,y,0,.66,.168,.458);
      for(const i of [-1,1])tube(bright,.25*i,.86,.18,.038,1.33);
      tube(gold,0,1.752,.21,.226,.077,Math.PI/2);
      tube(cream,0,1.752,.251,.194,.014,Math.PI/2);
      if(item.response){
        for(let i=0;i<60;i++){
          const angle=i*Math.PI/30,major=i%5===0,arm=major ? .167 : .178;
          b(major?ink:main,Math.sin(angle)*arm,1.752+Math.cos(angle)*arm,.260,
            major ? .009 : .0035,major ? .031 : .01,.003,0,0,-angle);
        }
        for(const side of [-1,1]){
          b(gold,.247*side,1.763,.196,.011,.425,.016);
          for(const y of [1.608,1.89])b(bright,.241*side,y,.201,.039,.039,.012,0,0,Math.PI/4);
        }
        tube(gold,0,1.752,.287,.023,.019,Math.PI/2);
        tube(ink,0,1.752,.3,.011,.012,Math.PI/2);
      }
      moving(true);
      if(item.response){
        b('#813d2f',0,1.814,.276,.012,.187,.01);
        b(ink,0,1.891,.276,.022,.022,.012,0,0,Math.PI/4);
      }else b(dark,0,1.824,.264,.012,.144,.009);
      moving(false);
      b(dark,.057,1.751,.265,.114,.018,.009);
      b(gold,0,.941,.198,.021,.852,.014);
      tube(gold,0,.515,.208,.097,.037,Math.PI/2);
      break;
    case 'wall':
    case 'window':
      b(main,0,2,-.081,2.2,4,.125);
      border();
      if(item.kind==='window'){
        b(lit(item.paint==='black'?'#588fbc':'#ffda9d'),0,1.857,.017,1.73,1.951,.048);
        for(const x of [-.864,-.288,.288,.864])b(dark,x,1.852,.053,.041,1.991,.067);
        for(const y of [.886,1.537,2.184,2.835])b(dark,0,y,.062,1.73,.037,.08);
        b(bright,0,.821,.072,1.889,.078,.266);
        if(item.response){
          // The light stays fixed. A brass-edged shutter retracts toward its
          // top rail to reveal the lens, without changing the entire pane.
          b(ink,0,1.228,.13,.535,.555,.12);
          for(const side of [-1,1]){
            b(gold,side*.246,1.223,.21,.036,.528,.055);
            b(gold,0,1.226+side*.249,.213,.53,.039,.068);
            for(const y of [1.014,1.44])round(wood,side*.245,y,.245,.008,.008,.005);
          }
          tube(wood,0,1.224,.194,.201,.024,Math.PI/2);
          tube(lit('#ee7625'),0,1.224,.208,.174,.012,Math.PI/2);
          tube(lit('#ffeab6'),0,1.224,.216,.135,.008,Math.PI/2);
          moving(true);
          b(ink,0,1.232,.229,.45,.457,.015);
          for(let i=0;i<6;i++)b(dark,0,1.044+i*.073,.24,.412,.046,.012);
          b(gold,0,1.019,.249,.435,.025,.019);
          moving(false);
        }
        for(const side of [-1,1])for(let i=0;i<4;i++)
          b(i%2?main:dark,side*(.714+i*.089),1.583,.125,.101,2.57,.115,0,side*.42);
      }else{
        for(const y of [.82,2.62])b(bright,0,y,.012,1.817,.042,.104);
        for(const x of [-.89,.89])b(bright,x,1.721,.012,.044,1.785,.105);
      }
      b(dark,0,.478,.027,2.2,.046,.101);
      break;
    case 'door':
    case 'barrier':
    case 'arch':
    case 'gate':{
      const gate=item.kind==='gate';
      const w=gate ? .81 : .623;
      for(const i of [-1,1]){
        b(dark,(w+1.1)*i/2,1.995,-.154,1.1-w,3.99,.26);
        b(main,(w+.054)*i,1.271,.03,.135,2.542,.19);
        b(gate?lit(cyan):gold,(w-.015)*i,1.213,.12,.024,2.422,.051);
      }
      b(dark,0,3.249,-.154,2*w,1.492,.26);
      b(main,0,2.488,.039,w*2+.302,.159,.221);
      b(gate?lit('#ffa560'):gold,0,2.397,.121,w*2,.031,.042);
      border();
      if(item.kind==='barrier'){
        b(main,0,1.207,0,1.214,2.414,.125);
        for(let i=-3;i<=3;i++)b(i%2?main:bright,i*.173,1.2,.071,.162,2.32,.034);
        for(const y of [.27,2.1]){
          b(dark,0,y,.11,1.206,.137,.05);
          for(const x of [-.54,-.38,.38,.54])round(gold,x,y,.14,.022,.022,.012);
        }
        // Pivot on the jamb. The beam clears the cradle on the opposite side.
        b(ink,-.632,1.12,.157,.206,.339,.072);
        b(ink,.648,1.01,.225,.13,.056,.264);
        for(const z of [.13,.322])b(gold,.648,1.071,z,.124,.14,.034);
        moving(true);
        b(wood,.01,1.12,.226,1.515,.151,.122);
        b('#b97642',.01,1.129,.289,1.497,.104,.008);
        for(const x of [-.63,-.49,.461,.69]){
          b(ink,x,1.12,.226,.064,.165,.153);
          round(gold,x,1.12,.308,.018,.018,.012);
        }
        moving(false);
        tube(gold,-.632,1.12,.228,.048,.243,Math.PI/2);
        tube(ink,-.632,1.12,.351,.028,.011,Math.PI/2);
        b(lit('#ffbd59'),0,.023,.067,1.21,.046,.012);
      }
      if(item.kind==='door'){
        b(main,0,1.207,0,1.214,2.414,.125);
        for(const i of [-1,1])for(const j of [-1,1]){
          b(dark,i*.29,1.23+j*.517,.077,.468,.901,.045);
          b(bright,i*.29,1.23+j*.517,.11,.38,.814,.029);
        }
        b(dark,.474,1.188,.142,.104,.236,.044);
        if(item.response){
          b(gold,.474,1.188,.166,.088,.22,.008);
          b(wood,.474,1.188,.172,.074,.207,.006);
          for(const y of [1.102,1.274])for(const x of [.452,.496])
            round(gold,x,y,.176,.005,.005,.004);
          tube(gold,.474,1.127,.18,.023,.011,Math.PI/2);
          tube(ink,.474,1.134,.189,.009,.012,Math.PI/2);
          b(ink,.474,1.121,.189,.012,.019,.012);
          for(const x of [.209,.387])b(gold,x,1.228,.13,.122,.009,.004);
          for(const i of [-1,1])b(bright,.29,1.228+i*.006,.127,.025,.025,.012,0,0,Math.PI/4);
        }
        moving(true);
        round(gold,.474,1.203,.218,.058,.058,.085);
        if(item.response){
          tube(gold,.335,1.203,.251,.029,.291,0,0,Math.PI/2);
          tube(wood,.311,1.203,.251,.031,.16,0,0,Math.PI/2);
          for(const x of [.222,.241,.381,.4])tube(gold,x,1.203,.251,.033,.012,0,0,Math.PI/2);
          round(lit('#ffce75'),.188,1.203,.251,.044,.042,.042);
        }
        moving(false);
        b(lit('#ffbd59'),0,.023,.067,1.21,.046,.012);
      }
      if(gate)for(let j=0;j<7;j++)b(j===4?lit(cyan):main,(j-3)*.154,2.722,.065,.077,.093,.148,0,0,.42);
      if(item.kind==='arch'){
        place('arch',gold,0,1.853,.098,.6,.561,.5,0,0,0);
        for(const i of [-1,1])b(gold,i*.584,.929,.097,.045,1.858,.048);
      }
      break;
    }
    case 'crate':
      b(main,0,.45,0,.908,.876,.905);
      if(item.response){
        moving(true);
        b(main,0,.93,0,.946,.059,.947);
        b(gold,0,.929,.48,.15,.061,.019);
        moving(false);
      }
      for(const i of [-1,1]){
        for(const j of [-1,1])b(dark,.38*i,.45,.401*j,.123,.897,.151);
        for(const y of [.076,.827]){
          b(bright,0,y,.434*i,.938,.118,.074);
          b(bright,.433*i,y,0,.074,.118,.858);
        }
        b(dark,0,.45,.444*i,.78,.099,.041,0,0,.734);
        b(dark,.444*i,.45,0,.041,.099,.78,-.734);
        b(cream,-.237,.661,.469*i,.139,.076,.017);
        b(gold,.192*i,.893,0,.075,.014,.852);
      }
      break;
    case 'console':
      b(dark,0,.061,0,1.055,.122,.608);
      b(main,0,.431,0,.84,.766,.42);
      b(dark,0,.853,-.028,1.194,.195,.623);
      b(ink,0,1.233,-.268,1.189,.673,.133,-.13);
      b(lit('#135472'),0,1.264,-.189,1.042,.488,.029,-.13);
      for(let j=0;j<11;j++){
        b(lit(j%3===1?cyan:'#ffbc70'),-.452+j*.089,.97,.1,.052,.041,.073);
        const h=.09+(j*7%11)*.023;
        moving(true);
        b(lit(j%3===1?'#5d9bfa':cyan),-.461+j*.093,1.059+h/2,-.121,.066,h,.02,-.13);
        moving(false);
      }
      b(main,0,1.58,-.29,1.18,.052,.14);
      for(const i of [-1,1])b(lit(cyan),i*.308,.455,.214,.023,.495,.033);
      break;
    case 'tree':
      taper(wood,0,.676,0,.148,1.352);
      moving(true);
      for(let i=0;i<4;i++)place('cone',[dark,main,'#286854','#54825a'][i],0,.998+i*.516,0,.79-i*.12,1.29-i*.066,.76-i*.121,0,i*.57,0);
      break;
    case 'stone':
      place('stone',main,0,.257,0,.546,.385,.481,.2,.45,.12);
      place('stone',bright,.29,.117,.25,.351,.235,.27,.16,.32,.18);
      break;
    case 'post':
      b(dark,0,.677,0,.115,1.354,.115);
      b(main,0,.143,0,.173,.286,.173);
      b(gold,0,1.242,0,.15,.027,.15);
      b(main,0,1.554,0,.31,.042,.31);
      b(main,0,1.319,0,.272,.029,.272);
      moving(true);
      b(lit(item.paint==='teal'?cyan:'#ffcb70'),0,1.434,0,.186,.216,.186);
      moving(false);
      place('cap',dark,0,1.657,0,.241,.201,.241,0,Math.PI/4,0);
      break;
    case 'bench':
      legs(.781,.181,.45,.101);
      if(item.response){
        b(dark,0,.31,0,1.62,.17,.416);
        b(ink,0,.395,0,1.54,.012,.361);
        b(cream,.13,.403,0,.32,.005,.195,0,.06);
        b('#ad2e25',.13,.405,0,.047,.002,.047,0,Math.PI/4);
      }
      moving(true);
      for(let i=-2;i<=2;i++)b(main,0,.439,i*.098,1.905,.066,.078);
      moving(false);
      for(const i of [-1,1])b(dark,i*.779,.635,-.211,.065,.397,.063,-.13);
      for(const y of [.677,.809])b(bright,0,y,-.212,1.901,.109,.05,-.13);
      break;
  }
}

function assets(T,make){
  const parts=new Map();
  const types={
    box:()=>new T.BoxGeometry(),
    tube:()=>new T.CylinderGeometry(1,1,1,16),
    taper:()=>new T.CylinderGeometry(.58,1,1,16),
    cone:()=>new T.ConeGeometry(1,1,9),
    cap:()=>new T.ConeGeometry(1,1,4),
    sphere:()=>new T.SphereGeometry(1,12,8),
    stone:()=>new T.DodecahedronGeometry(1,0),
    arch:()=>new T.TorusGeometry(1,.047,6,24,Math.PI)
  };
  try{
    return make(type=>{
      if(!parts.has(type))parts.set(type,types[type]());
      return parts.get(type);
    });
  }finally{for(const g of parts.values())g.dispose();}
}

function build(T,item,shape){
  const part=new T.Group();
  const matrix=new T.Matrix4(),normal=new T.Matrix3(),v=new T.Vector3(),c=new T.Color();
  const pivot=item.response?responses[item.kind].pivot:null;
  const detail=new T.Group();
  if(pivot)detail.position.fromArray(pivot);
  let active=false;
  const batches=[0,1,2,3].map(()=>({vertices:[],normals:[],colors:[],indices:[]}));
  shapes(item,(type,color,x,y,z,w,h,d,rx,ry,rz)=>{
    const src=shape(type);
    const glow=color[0]==='!';
    const {vertices,normals,colors,indices}=batches[Number(glow)+(active?2:0)];
    if(active){x-=pivot[0];y-=pivot[1];z-=pivot[2];}
    const offset=vertices.length/3;
    matrix.makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).scale(v.set(w,h,d)).setPosition(x,y,z);
    normal.getNormalMatrix(matrix);
    c.set(glow?color.slice(1):color);
    for(let i=0;i<src.attributes.position.count;i++){
      v.fromBufferAttribute(src.attributes.position,i).applyMatrix4(matrix).toArray(vertices,vertices.length);
      v.fromBufferAttribute(src.attributes.normal,i).applyNormalMatrix(normal).toArray(normals,normals.length);
      c.toArray(colors,colors.length);
    }
    for(let i=0;i<(src.index?.count??src.attributes.position.count);i++)
      indices.push(offset+(src.index?src.index.getX(i):i));
  },enabled=>{active=!!pivot&&enabled;});
  for(const [slot,batch] of batches.entries()){
    const glow=slot%2;
    if(!batch.indices.length)continue;
    const g=new T.BufferGeometry();
    g.setIndex(batch.indices);
    g.setAttribute('position',new T.Float32BufferAttribute(batch.vertices,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(batch.normals,3));
    g.setAttribute('color',new T.Float32BufferAttribute(batch.colors,3));
    const mat=glow?new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}):
      new T.MeshStandardMaterial({vertexColors:true,roughness:.75});
    const mesh=new T.Mesh(g,mat);
    mesh.castShadow=mesh.receiveShadow=!glow;
    (slot>=2?detail:part).add(mesh);
  }
  if(pivot){
    if(!detail.children.length)throw Error('Missing moving part on '+item.kind);
    part.add(detail);
  }
  return part;
}

export function objectBounds(T,item){
  if(!item)throw Error('Select a stage object.');
  const box=new T.Box3().setFromObject(item,true);
  return [...box.getCenter(new T.Vector3()).toArray(),...box.getSize(new T.Vector3()).toArray()]
    .map(n=>Math.round(n*1000));
}

export function dressingRig(T){
  const group=new T.Group(),cache=new Map(),details=[];
  group.name='Set dressing';
  function trim(keep){
    for(const [key,part] of cache){
      if(keep?.has(key))continue;
      part.traverse(mesh=>{if(mesh.isMesh){mesh.geometry.dispose();mesh.material.dispose();}});
      cache.delete(key);
    }
  }
  let prior;
  function arrange(items){
    if(prior===items)return;
    prior=items;
    details.length=0;
    const keep=new Set();
    group.clear();
    assets(T,shape=>{
      for(const [i,item] of (items??[]).entries()){
        const key=item.kind+'-'+item.paint+(item.response?'-response':'');
        if(!cache.has(key))cache.set(key,build(T,item,shape));
        keep.add(key);
        const part=cache.get(key).clone();
        if(item.response){
          const node=part.children.at(-1);
          node.name=motionName(i);
          details.push({node,event:responseEvent(item),move:responses[item.kind],cue:item.cue});
        }
        // Draw after the floor, in placement order. A newly arranged set
        // and a reloaded one can allocate their materials in opposite order.
        part.renderOrder=i+1;
        part.name='Prop_'+String(i+1).padStart(2,'0')+'_'+item.kind;
        part.rotation.y=item.yaw*Math.PI/180;
        part.scale.setScalar(item.scale/100);
        part.position.set(item.x/100,item.y/100,item.z/100);
        group.add(part);
      }
    });
    trim(keep);
  }
  function respond(walk,frame){
    for(const {node,event,move,cue} of details){
      node[move.channel][move.axis]=cueValue(move.samples,propProgress(event,walk,cue,frame));
    }
  }
  return {group,arrange,respond,close(){details.length=0;group.clear();trim();}};
}
