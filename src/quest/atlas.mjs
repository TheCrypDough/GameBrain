import {places,exits} from './track.mjs';

export const palettes={
  Verdant:['#2a7977','#65b98b','#c3da82','#a9cb6f','#173f45','#216957','#459668','#eedda2','#354e54','#ca5442'],
  Harvest:['#446976','#7fb3a1','#f0c776','#e7ad5d','#693e35','#984137','#e96e37','#fdd394','#71564d','#65476b'],
  Snow:['#315478','#6cbaca','#e7f8ed','#accfd4','#213e58','#2b5c71','#88b5b3','#fdedce','#61768f','#ce4650'],
  Neon:['#16324b','#197896','#525388','#42376b','#21193b','#593892','#a344b7','#8bf9de','#292c55','#ea458e']
};
export const width=1200,height=720,tile=60;
export const riverY=x=>579-x*.28+52*Math.sin(x/133)+16*Math.sin(x/39);
function paint(g){
  function shape(pts,color,stroke=false,w=1){
    g.beginPath();g.moveTo(...pts[0]);
    for(const p of pts.slice(1))g.lineTo(...p);
    if(color){g.closePath();g.fillStyle=color;g.fill();}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke();}
  }
  function dot(x,y,rx,ry,color){
    g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fillStyle=color;g.fill();
  }
  function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h);}
  function circle(x,y,r,color,w){
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.strokeStyle=color;g.lineWidth=w;g.stroke();
  }
  const line=(x,y,a,b,c,w=1)=>shape([[x,y],[a,b]],null,c,w);
  return {shape,dot,rect,line,circle};
}
function terrain(g,p,data){
  const {shape,dot,rect,line}=paint(g);
  const [sea,foam,field,ground,deep,shadow,leaf,sand,rock]=p;
  let seed=7928;
  const random=()=>((seed=seed*16807%2147483647)-1)/2147483646;
  const bright=data.theme==='Neon'?'#ca9dff':'#fffbd7';
  const coast=y=>y<165?-60:(y-168)*.59+34*Math.sin(y/36)+15*Math.sin(y/14);
  const bank=Array.from({length:110},(_,i)=>[coast(i*7),i*7]);
  const shore=[[0,0],...bank,[0,height]];
  g.lineCap='round';g.lineJoin='round';
  rect(0,0,width,height,field);
  for(let i=0;i<350;i++)dot(25+random()*1160,random()*720,30+random()*122,10+random()*34,(random()<.5?ground:leaf)+'27');
  for(let i=0;i<1400;i++){
    const x=random()*width,y=random()*height;
    line(x,y,x+random()*12,y-3,random()<.5?bright+'57':deep+'25',1.8);
  }
  // Headwaters, floodplain and a broad bank of shallow water.
  const river=Array.from({length:243},(_,i)=>{
    const x=i*5;return [x,riverY(x)];
  });
  for(const [w,c] of [[65,deep+'18'],[49,sand],[36,foam],[21,sea]])shape(river,null,c,w);
  shape(shore,sea,sand,39);shape(shore,sea,foam,21);shape(shore,sea);
  for(let i=0;i<330;i++){
    const y=220+random()*510,x=random()*(coast(y)-40);
    if(x>0)line(x,y,x+random()*19,y,bright+'52',1.8);
  }
  for(let i=0;i<105;i++){
    const x=80+random()*1110,y=random()*60+8;
    if(data.points.some(([u,v])=>Math.abs(u*tile-x)<72&&Math.abs(v*tile-y)<65))continue;
    const h=random()*79+31,r=h*.86;
    dot(x,y,r,12,shadow+'38');
    shape([[x-r,y],[x,y-h],[x+r,y]],deep);
    shape([[x-r,y],[x,y-h],[x-4,y-25],[x+17,y-3]],rock);
    shape([[x-r*.48,y-h*.52],[x,y-h],[x+r*.36,y-h*.64],[x+2,y-h*.7],[x-3,y-h*.55],[x-9,y-h*.61]],bright);
  }
  // Distinct stands of trees leave a clearing around every settlement.
  const trees=[];
  for(let stand=0;stand<68;stand++){
    const cx=random()*width,cy=random()*height;
    for(let i=0;i<23;i++){
      const x=cx+(random()-.5)*192,y=cy+(random()-.5)*118;
      if(x<coast(y)+24||Math.abs(y-(river[Math.min(242,Math.max(0,Math.round(x/5)))][1]))<40||
        data.points.some(([u,v])=>Math.hypot(x-u*tile,y-v*tile)<73))continue;
      trees.push([x,y,10+random()*22,random()]);
    }
  }
  for(const [x,y,h,n] of trees.sort((a,b)=>a[1]-b[1])){
    const w=h*.39;
    dot(x+3,y,w,3,deep+'42');
    rect(x-1,y-10,3,12,deep);
    if(n<.58){
      shape([[x-w,y-3],[x,y-h],[x+w,y-3]],deep);
      shape([[x-w,y-5],[x,y-h],[x+2,y-9]],n<.3?leaf:shadow);
      shape([[x-w*.65,y-h*.42],[x,y-h],[x+w*.56,y-h*.46]],data.theme==='Snow'?bright:leaf);
    }else{
      dot(x,y-h*.48,w,h*.38,shadow);
      dot(x-2,y-h*.64,w*.92,h*.31,leaf);
      dot(x-w*.28,y-h*.78,w*.51,h*.14,n<.8?ground:bright+'77');
    }
  }
  const points=data.points.map(([u,v])=>[u*tile,v*tile]);
  for(const road of data.roads){
    const path=[points[road[0]],points[road[1]]];
    shape(path,null,deep+'80',13);shape(path,null,sand,9);
    g.setLineDash([3,8]);shape(path,null,rock+'9c',2);g.setLineDash([]);
  }
  for(const [x,y] of points){
    dot(x+5,y+6,48,22,deep+'58');
    dot(x,y+2,44,21,rock);dot(x,y-3,44,21,sand);dot(x,y-4,39,18,field);
  }
  g.save();g.translate(58,625);
  for(let i=0;i<8;i++){
    g.rotate(Math.PI/4);
    shape([[0,i%2?-24:-42],[7,0],[0,8],[-7,0]],i%2?'#f2dc9d':'#fff7d4',sea,1);
    shape([[0,i%2?-24:-42],[7,0],[0,0]],'#a47b49');
  }
  g.fillStyle='#fff8d3';g.font='bold 17px Georgia,serif';g.textAlign='center';g.fillText('N',0,-46);g.restore();
}
function marker(g,p,i,changed){
  const {shape,dot,rect,line}=paint(g);
  const [,,field,,deep,shadow,,sand,rock,roof]=p;
  const cream='#fff2c4',light='#ffcf62',navy='#183140';
  const tile=changed?'#087e81':roof;
  function house(x,y,w,h,hat,c=tile){
    rect(x-w/2,y-h,w,h,sand);rect(x+w*.15,y-h,w*.35,h,rock);
    rect(x-w*.17,y-h*.55,w*.25,h*.55,navy);rect(x+w*.29,y-h*.74,3,5,light);
    shape([[x-w*.68,y-h],[x-w*.07,y-h-hat],[x+w*.72,y-h]],c,deep,1.6);
    shape([[x-w*.07,y-h-hat],[x+w*.13,y-h],[x+w*.72,y-h]],deep+'7a');
    line(x-w*.67,y-h,x-w*.07,y-h-hat,cream,1.8);
  }
  function flag(x,y,c){
    line(x,y,x,y-29,navy,3);
    shape([[x,y-29],[x+22,y-24],[x,y-16]],c);dot(x,y-30,2,2,light);
  }
  switch(i){
    case 0:house(-3,-8,28,33,23);house(-23,2,24,16,17);house(18,7,29,24,17);break;
    case 1:
      shape([[-36,4],[-25,-32],[-8,-49],[4,-26],[15,-32],[35,4]],rock,deep,2);
      shape([[-34,1],[-25,-32],[-9,-49],[-17,-16],[-7,-9]],sand);
      dot(3,-4,11,15,navy);
      for(const x of [-24,17,24])shape([[x,2],[x-6,-6],[x+1,x===24?-22:-16],[x+5,-4]],light,cream,1);break;
    case 2:
      house(3,4,30,38,23);house(24,7,15,14,10);
      g.save();g.translate(-4,-33);g.rotate(.39);
      for(let i=0;i<4;i++){
        g.rotate(Math.PI/2);rect(-1,-36,3,36,deep);rect(2,-36,7,24,cream);
      }
      dot(0,0,5,5,roof);g.restore();break;
    case 3:
      for(const [x,y,w] of [[11,-8,19],[-14,4,22]]){
        shape([[x-w,y],[x,y-w*1.75],[x+w,y]],tile,deep,2);
        shape([[x-w,y],[x,y-w*1.75],[x,y]],sand);
        shape([[x-w*.35,y],[x,y-w],[x+w*.35,y]],deep);
      }
      flag(-7,-18,cream);dot(23,5,8,3,deep);
      shape([[17,4],[20,-11],[23,-4],[26,-15],[29,4]],light);break;
    case 4:
      for(const x of [-24,0,24])house(x,3,19,x===0?45:27,15);
      rect(-30,-16,60,22,rock);rect(-10,-8,20,14,navy);dot(0,-9,10,8,navy);
      for(let j=-28;j<32;j+=10)rect(j,-21,6,7,sand);dot(0,-9,4,4,light);break;
    case 5:house(0,3,27,50,22);rect(-18,-41,36,4,deep);rect(-9,-51,18,10,light);rect(-3,-51,3,10,deep);break;
    case 6:rect(-26,-33,52,10,rock);house(-19,5,18,36,16);house(19,5,18,36,16);rect(-7,-32,14,7,light);break;
  }
  if(changed==='Pennants')flag(22,-27,'#ffca41');
  if(changed==='Bloom')for(let j=0;j<7;j++){
    dot(-25+j*8,9,5,5,shadow);dot(-25+j*8,6,4,4,j%2?cream:'#fe9086');
  }
  if(changed==='Beacon'){
    const glow=g.createRadialGradient(0,-38,1,0,-38,62);
    glow.addColorStop(0,'#fffbd4');glow.addColorStop(.28,'#ffb739bb');glow.addColorStop(1,field+'00');
    dot(0,-38,62,62,glow);
  }
}
function traveler(g,hero){
  const {shape,dot,rect,line}=paint(g);
  g.save();g.translate(-31,-5);
  const navy='#112537',cloth=hero==='envoy'?'#51d5be':'#ffbd40';
  dot(0,0,15,5,'#0004');
  line(13,0,16,-36,navy,3);dot(16,-36,4,4,cloth);
  rect(-7,-12,5,12,navy);rect(3,-12,5,12,navy);
  shape([[-13,-6],[-7,-25],[7,-25],[11,-6]],cloth,navy,2);
  dot(0,-29,12,12,navy);dot(1,-31,10,10,cloth);dot(3,-28,8,7,navy);
  dot(2,-29,1,2,'#fff');dot(7,-29,1,2,'#fff');g.restore();
}
export function atlas(canvas){
  const layer=document.createElement('canvas');
  layer.width=width;layer.height=height;
  const g=canvas.getContext('2d'),pen=paint(g);
  let stamp;
  return function draw(data,m,editing=-1){
    const p=palettes[data.theme],key=JSON.stringify([data.theme,data.points,data.roads]);
    if(key!==stamp){terrain(layer.getContext('2d'),p,data);stamp=key;}
    g.drawImage(layer,0,0);
    const goal=m.end==='first'?0:m.end==='second'?3:-1;
    const available=exits(data,m.here);
    for(const [i,[u,v]] of data.points.entries()){
      const active=editing>=0?i===editing:m.here===i;
      const can=editing===-1&&m.hero&&!m.finished&&available.includes(i);
      const gold='#ffce63',ink='#152937';
      g.save();g.translate(u*tile,v*tile);
      if(active){pen.circle(0,-16,57,ink,10);pen.circle(0,-16,57,gold,6);}
      if(can)pen.circle(0,-13,50,'#fff8dd',4);
      marker(g,p,i,goal===i&&data.memory);
      if(m.hero&&i===m.here)traveler(g,m.hero);
      const label=data[places[i]].trim()||'…';
      g.font='bold 20px system-ui,sans-serif';g.textAlign='center';
      const w=Math.min(166,g.measureText(label).width+39);
      g.fillStyle=active?gold:ink;g.beginPath();g.roundRect(-w/2,25,w,34,10);g.fill();
      g.fillStyle=active?ink:'#fffaec';g.fillText(label,0,48,w-16);
      if(m.visits[i]&&i!==m.here)pen.dot(0,24,4,4,gold);
      g.restore();
    }
  };
}
