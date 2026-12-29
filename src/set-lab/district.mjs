// Shared, meter-based construction for the viewer, GLB and cost report.
// Cylinders are capped and have two nonzero radii. A box has 12 triangles.
export const triangles=scene=>scene.parts.reduce((n,p)=>n+(p.type==='box'?12:4*p.dim[3]),0);

export function draft(key,s,placement){
  const parts=[],pivots={};
  let group,zone;
  const dark=key==='futurekit'||key==='vstage';
  const finish=s.finish??'brass';
  const lit=s.light!=='off';
  const slots={
    trim:['#edf0d6',.46,.19],hull:['#23404a',.6,.43],edge:['#0b2530',.72,.54],
    black:['#081520',.42,.1],rim:['#465b65',.55,.5],concrete:['#788b8e',.93,0],tile:['#38535e',.9,.06],
    lane:['#efb153',.76,0],wall:['#4a6975',.82,.14],tower:['#355362',.6,.15],
    glass:['#132e44',.32,.18],front:['#5e7a7d',.69,.24],
    mint:lit?['#7ff1de',.4,.08,'#56e9ce']:['#4c6868',.62,.05],
    gold:lit?['#ffe18c',.35,.1,'#ffa434']:['#6e664e',.5,.1],
    finish:{oxide:['#ec5031',.38,.22],mist:['#7cdeca',.5,.14],brass:['#f1a337',.34,.62]}[finish]
  };
  function name(label,layer='object'){group=label;zone=layer;}
  function box(slot,x,y,z,w,h,d,yaw=0,roll=0){
    parts.push({group,zone,slot,type:'box',dim:[w,h,d],at:[x,y,z],rot:[0,yaw,roll]});
  }
  function drum(slot,x,y,z,top,bottom,height,count,pitch=0){
    parts.push({group,zone,slot,type:'drum',dim:[top,bottom,height,count],at:[x,y,z],rot:[pitch,0,0]});
  }
  function motif(target,x,y,z,size){
    if(key!=='futurekit')return;
    const special=target===s.exception;
    if(special&&s.variation==='missing')return;
    const n=special&&s.variation==='double'?2:1;
    for(let i=0;i<n;i++){
      // Each motif has a dark backing and a cutout that reads without emission.
      const a=x+(i-(n-1)/2)*size*.84,b=size*(n===2?.64:1);
      if(s.form==='ring'){
        drum('finish',a,y,z,b*.57,b*.57,b*.22,12,Math.PI/2);
        drum('edge',a,y,z+b*.11,b*.34,b*.34,b*.09,12,Math.PI/2);
        drum('mint',a,y,z+b*.154,b*.16,b*.16,b*.04,10,Math.PI/2);
      }else if(s.form==='fork'){
        for(const d of [-1,1])box('finish',a+d*b*.345,y,z,b*.33,b*1.18,b*.28,0,-d*.28);
        box('mint',a,y-.31*b,z+.14*b,b*.36,b*.14,b*.15);
      }else{
        box('finish',a,y,z,1.34*b,.49*b,.36*b);
        box('edge',a,y-.34*b,z,.51*b,.32*b,.28*b);
        box('gold',a,y,z+.19*b,1.05*b,.09*b,.05*b);
      }
    }
    if(special&&s.variation==='raised'){
      box('trim',x,y+size*.87,z-.25*size,.21*size,2.32*size,.27*size);
      box('finish',x+.19*size,y+size*1.87,z-.24*size,.56*size,.29*size,.29*size);
    }
  }
  function beacon(x,z){
    name('Service beacon');
    pivots[group]=[x,0,z];
    const lod=s.level==='lod',sides=lod?Math.max(4,Number(s.sides)/2):Number(s.sides??10);
    for(const d of [-1,1]){
      box('edge',x+d*.46,.108,z,.27,.216,.63);
      box('finish',x+d*.376,.346,z,.164,.54,.25,0,d*.46);
      if(!lod){
        box('rim',x+d*.46,.215,z+.08,.265,.05,.36);
        box('gold',x+d*.46,.095,z+.319,.174,.036,.018);
      }
    }
    drum('edge',x,.575,z,.37,.295,.25,sides);
    drum('finish',x,.94,z,.34,.46,.52,sides);
    drum('hull',x,1.237,z,.30,.30,.12,sides);
    drum('edge',x,1.499,z,.5,.49,.387,sides);
    drum('finish',x,1.735,z,.346,.531,.13,sides);
    box('black',x,1.5,z+.418,.69,.296,.194);
    box('mint',x-.081,1.505,z+.524,.416,.103,.038);
    if(!lod){
      drum('trim',x,.766,z,.448,.463,.068,sides);
      drum('rim',x,1.323,z,.505,.5,.052,sides);
      box('gold',x+.211,1.506,z+.528,.062,.092,.052);
      box('edge',x,.978,z+.389,.366,.275,.1);
      for(let row=0;row<3;row++)box('trim',x,1.052-row*.082,z+.444,.25,.024,.036);
      for(const sign of [-1,1]){
        box('rim',x+sign*.455,1.474,z,.2,.24,.225);
        box('finish',x+sign*.531,1.475,z,.075,.179,.161);
      }
    }
    motif('beacon',x,.978,z+.51,.37);
  }
  function runway(end){
    name('Practical floor','floor');
    pivots[group]=[0,0,-end];
    box('tile',0,-.11,-end/2,55,.22,end);
    for(let i=1;i<=11&&i*1.45<end;i++)box('edge',0,.004,-i*1.45,50,.008,.017);
    for(let j=-7;j<=7;j++)box('edge',j*1.6,.004,-end/2,.015,.009,end);
    for(const d of [-1,1]){
      box('lane',2.17*d,.009,-end/2,.086,.012,end);
      for(let i=2;i<end;i+=1.22)box('trim',2.38*d,.009,-i,.18,.014,.064);
    }
    box('trim',0,.006,-end+.038,40,.011,.067);
  }
  function city(end){
    name('Virtual deck','city');
    pivots[group]=[0,0,-end];
    box('concrete',0,-.18,-end-38,120,.35,76);
    for(let i=0;i<11;i++){
      const z=-end-1-i*2;
      box('front',0,-.008,z,48,.013,.037);
      for(const d of [-1,1])box('trim',d*2.2,-.005,z,.09,.013,1.37);
    }
    for(let i=-9;i<=9;i++){
      const x=i*3.75,z=-end-21-((i+13)*49%11),h=3+((i+11)*37%15);
      name('Skyline '+(i+10),'city');
      pivots[group]=[x,0,z];
      box('tower',x,h/2,z,3.1,h,3);
      box('glass',x+.35,h*.45,z+1.536,1.61,h*.88,.1);
      box('wall',x,h+.37,z,2.26,.74,2.3);
      for(let j=1;j<h-1;j+=1.15){
        box('edge',x+.29,j+.4,z+1.61,1.75,.096,.09);
        box((i+Math.floor(j))%3?'mint':'gold',x+.32+(i%2)*.4,j+.4,z+1.66,.55,.105,.12);
      }
      box('rim',x-.52,h+.96,z,.18,1.5,.21);
      if(i%3===0)box('gold',x-.52,h+1.77,z,.13,.18,.13);
    }
    const x=key==='futurekit'?6.75:5.4,z=-end-9;
    name('Signal tower','city');
    pivots[group]=[x,0,z];
    box('wall',x,4.32,z,3.78,8.64,4.6);
    box('edge',x-.43,4.27,z+2.305,1.85,7.09,.26);
    box('finish',x+.84,4.11,z+2.326,.225,8.2,.19);
    box('trim',x,8.38,z,4.09,.34,4.88);
    box('glass',x,9.03,z,3.8,.96,4.39);
    box('gold',x,9.38,z+2.22,3.37,.116,.17);
    motif('tower',x,9.92,z+1.9,2.37);
    // Raised transit spine and intermittent marker lights behind the set.
    name('Transit spine','city');
    pivots[group]=[0,0,-end-12];
    box('rim',0,2.04,-end-12,65,.38,1.04);
    box('trim',0,2.18,-end-11.44,65,.115,.14);
    for(let i=-5;i<=5;i++){
      box('edge',i*5.8,.962,-end-12,.48,1.94,.79);
      box('gold',i*5.8,2.11,-end-11.36,.79,.096,.12);
    }
  }
  function bay(x,z,index){
    name(['West bay','Middle bay','East bay'][index+1],'bay');
    pivots[group]=[x,0,z];
    for(const d of [-1,1]){
      box('rim',x+1.537*d,1.87,z,.5,3.74,1.2);
      box('edge',x+1.533*d,.416,z,.665,.832,1.33);
      box('finish',x+1.55*d,2.01,z+.632,.211,2.18,.102);
      box('mint',x+1.344*d,2.17,z+.616,.066,1.57,.068);
      box('trim',x+1.11*d,3.357,z,.25,1.125,.91,0,d*.883);
    }
    box('hull',x,3.735,z,3.78,.853,1.5);
    box('glass',x,3.71,z+.82,2.65,.52,.18);
    box('gold',x,3.715,z+.94,2.37,.083,.12);
    box('trim',x,4.18,z,3.71,.153,1.62);
    motif(index===0?'bay':'regular',x,4.59,z+.648,1.04);
  }
  if(dark){
    const end=key==='vstage'?s.wall/100:12;
    runway(end);city(end);
    if(key==='futurekit')for(const i of [-1,0,1])bay(i*Number(s.pitch),-7.75,i);
    beacon(key==='futurekit'?-1.21:0,key==='vstage'?-5.52:-3.21);
  }else if(key==='platefit'){
    const [x,,z]=placement.point;
    beacon(x,z);
  }else beacon(0,0);
  return {parts,slots,pivots};
}
