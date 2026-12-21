// Furniture uses the declared collision footprint. Every part of a piece
// belongs to its one editable ID. Positive local depth points north.
export function furnish(item,frame,simple){
  const {width:w,depth:d,height:h,finish:f,kind}=item;
  const body=(surface,x,y,z,a,b,c,shape='box',options)=>frame(
    surface,x*w,y*d,z*h,a*w,b*d,c*h,shape,options);
  const bronze='brass',dark='iron';
  if(kind==='block'||simple)return body(f,0,0,.5,1,1,1);
  if(kind==='cabinet'){
    body(f,0,.45,.5,.99,.1,1);
    for(const i of [-1,1]){
      body(f,i*.476,0,.5,.048,1,1);
      body(bronze,i*.475,-.49,.5,.018,.04,.97);
    }
    for(let j=0;j<=5;j++){
      const z=j*.184+.04;
      body(f,0,0,z,1,.99,.033);
      if(j===5)break;
      const colors=[0xf9d78e,0x325268,0x95402b,0xa18c70,0x367575,0xd4bf8d,0xb97b4c];
      for(let i=0;i<14;i++){
        if((j+i*3)%11===2)continue;
        const ht=.094+((i*5+j*7)%9)*.006;
        const x=i*.062-.405;
        body('books',x,.045,z+.017+ht/2,.056,.6,ht,'box',{tint:colors[(i*3+j)%7]});
        if((i+j)%3===2)body(bronze,x,-.26,z+.045,.05,.012,.004);
      }
    }
    body(dark,0,.03,.019,.95,.86,.038);
    return;
  }
  if(['bench','sofa','table'].includes(kind)){
    const soft=kind==='sofa',level=soft?.4:.9;
    for(const i of [-1,1])for(const j of [-1,1]){
      body(dark,i*.413,j*.35,level/2,.05,.086,level,'tube');
      body(bronze,i*.413,j*.35,.049,.051,.088,.095,'tube');
    }
    if(soft){
      body('oak',0,0,.287,.96,.92,.14);
      body(f,0,.384,.659,.99,.22,.68);
      for(const i of [-1,1]){
        body(f,i*.45,-.095,.5,.1,.8,.5);
        body(f,i*.202,-.103,.423,.392,.758,.194);
        body(f,i*.202,.186,.74,.394,.165,.477,'box',{tilt:-9});
        body('chalk',i*.303,-.025,.676,.16,.23,.34,'box',{tilt:-10,roll:14*i});
      }
    }else{
      body(f,0,0,.9,.97,.96,.12);
      for(let i=0;i<5;i++)body(f,0,(i-2)*.20,.98,1,.192,.04);
      body(bronze,0,-.485,.89,.93,.018,.038);
      for(const i of [-1,1])body(dark,i*.41,0,.44,.03,.74,.064);
    }
    return;
  }
  if(kind==='lamp'){
    body(dark,0,0,.017,.82,.82,.034,'tube');
    body(f,0,0,.42,.083,.083,.835,'tube');
    body('lamp',0,0,.876,.62,.62,.132,'orb');
    body(f,0,0,.938,1,1,.076,'shade');
    body(dark,0,0,.985,.11,.11,.03,'tube');
    return;
  }
  if(kind==='plant'){
    body(f,0,0,.144,.88,.88,.285,'pot');
    body('cedar',0,0,.288,.84,.84,.012,'tube');
    body(bronze,0,0,.26,.91,.91,.018,'tube');
    for(let i=0;i<16;i++){
      const turn=i*137.507;
      const a=turn*Math.PI/180,span=i%4*.16+.18,branch=.68-i%4*.09;
      body('leaf',.24*span*Math.cos(a),.24*span*Math.sin(a),.29+branch*.5,.23,.11,branch,'orb',
        {yaw:turn,roll:-Math.atan2(w*span*.56,h*branch)*180/Math.PI,
          tint:i%3===0?0x7ca95b:i%3===1?0x285942:0x50814b});
    }
    return;
  }
  // An astronomical instrument with a tilted ecliptic and nested brass rings.
  body('steel',0,0,.03,.88,.88,.06,'tube');
  body(f,0,0,.079,.77,.77,.04,'tube');
  body('cedar',0,0,.192,.44,.44,.215,'tube');
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    body(f,.218*Math.sin(a),.218*Math.cos(a),.19,.025,.025,.185,'tube');
  }
  body(f,0,0,.296,.65,.65,.048,'tube');
  body(dark,0,0,.319,.62,.62,.017,'tube');
  body(f,0,0,.614,.03,.03,.558,'tube');
  body('lamp',0,0,.64,.212,.212,.14,'orb');
  for(const [angle,tilt,r] of [[21,8,.92],[105,0,.83],[8,69,.87],[-25,-56,.64],[90,90,.46]]){
    const radius=Math.min(w,d)*r;
    frame(f,0,0,h*.64,radius,radius,radius,'ring',{yaw:angle,tilt});
  }
  body('jade',.25,-.22,.735,.14,.14,.092,'orb');
  body('red',-.31,.165,.56,.121,.121,.079,'orb');
  body('chalk',-.12,-.14,.64,.06,.06,.04,'orb');
}
