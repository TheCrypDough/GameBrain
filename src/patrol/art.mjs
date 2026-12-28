import {center,columns,height,cell,distances} from './track.mjs';
import {begin,ray,hz} from './physics.mjs';

const tile=40,blue='#60f8ef',gold='#ffda74',mint='#90ffb9';
const lights={
  Harbor:['#071523','#143b4b','#205869','#448d99','#38b7a1','#537a91'],
  Ember:['#27141a','#532e28','#994a2a','#d4884e','#aba658','#936e75'],
  Orchid:['#130f2c','#322858','#55428b','#9180cc','#6ab3d4','#6678b7']
};
const team=['#ffab65','#e9a3ff'];
const tau=2*Math.PI;
function disk(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
}
function line(c,color,width,...points){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();
  for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.stroke();
}
function glow(c,x,y,r,color,alpha=.3){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.save();c.globalAlpha=alpha;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
}
function label(c,text,x,y,bg,fg='#061425',size=18){
  c.font='800 '+size+'px system-ui';
  const half=c.measureText(text).width/2+7;
  x=Math.max(half+3,Math.min(c.canvas.width-half-3,x));
  c.fillStyle=bg;c.beginPath();c.roundRect(x-half,y-size*.66,2*half,size*1.32,5);c.fill();
  c.textAlign='center';c.textBaseline='middle';c.fillStyle=fg;c.fillText(text,x,y+.5);
}
function wall(c,x,y,p,k){
  c.fillStyle='#0007';c.fillRect(x+3,y+4,41,42);
  c.fillStyle=p[0];c.fillRect(x,y,40,40);
  c.fillStyle=p[2];c.fillRect(x+1,y+1,38,34);
  c.fillStyle=p[1];c.fillRect(x+4,y+5,32,26);
  c.fillStyle=p[3];c.fillRect(x+2,y+1,36,3);
  const bar=k%4!==0;
  if(bar){
    for(let n=7;n<=31;n+=6)line(c,p[2],3,x+n,y+7,x+n,y+29);
    line(c,p[3],1,x+3,y+33,x+37,y+33);
    c.fillStyle=k%5?p[3]:gold;c.fillRect(x+6,y+9,7,4);
  }else{
    line(c,p[2],4,x+5,y+6,x+35,y+30);line(c,p[2],4,x+5,y+30,x+35,y+6);
    for(const i of [6,34])for(const j of [6,29])disk(c,x+i,y+j,1.6,p[3]);
  }
}
function reeds(c,x,y,p,k){
  c.fillStyle=p[4]+'25';c.fillRect(x,y,40,40);
  for(let i=0;i<19;i++){
    const u=x+4+(i*19+k)%32,v=y+14+(i*i+17*i+k)%24;
    const dx=i%3*4-3;
    line(c,p[4]+(i%2?'aa':'6a'),3,u,v,u+dx,v-6-i%7);
    if(i%3===1)line(c,mint+'a0',2,u+dx,v-8,u+dx*1.4,v-12);
  }
}
function floor(c,w,p){
  const g=c.createLinearGradient(0,0,630,560);
  g.addColorStop(0,p[1]);g.addColorStop(.39,p[0]);g.addColorStop(.65,p[1]);g.addColorStop(1,p[0]);
  c.fillStyle=g;c.fillRect(0,0,960,560);
  for(let j=0;j<height;j++)for(let i=0;i<columns;i++){
    const kind=w.map[j][i],x=i*tile,y=j*tile,k=cell(i,j);
    if(kind==='#'){wall(c,x,y,p,k);continue;}
    if(kind==='~'){reeds(c,x,y,p,k);continue;}
    if((i+j)%3===0){c.fillStyle='#ffffff05';c.fillRect(x+1,y+1,39,39);}
    if((k*k+17*k)%11<4)line(c,p[5]+'4a',2,x+3,y+7+k%23,x+11+k%25,y+7+k%23);
    if(k%13===2)line(c,p[5]+'2f',1,x+18,y+12,x+18,y+32,x+23,y+32);
  }
  c.strokeStyle=p[3];c.lineWidth=3;c.strokeRect(1,1,958,558);
}
function cone(c,g,r,color){
  const spread=r.data.angle*Math.PI/360,reach=r.data.range;
  const x=g.x*tile,y=g.y*tile;
  c.beginPath();c.moveTo(x,y);
  for(let i=0;i<=96;i++){
    const angle=g.face-spread+2*spread*i/96;
    const radius=tile*ray(r.world,g,angle,reach);
    c.lineTo(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius);
  }
  c.closePath();
  const grad=c.createRadialGradient(x,y,0,x,y,tile*reach);
  grad.addColorStop(0,color+'99');grad.addColorStop(1,color+'19');
  c.fillStyle=grad;c.fill();c.strokeStyle=color+'9a';c.lineWidth=1.6;c.stroke();
}
function guardColor(g){
  return g.mode==='Alert'?'#ff5469':g.mode==='Suspicious'?gold:g.mode==='Searching'?'#ffeac7':team[g.i];
}
function actor(c,point,color,scout=false){
  c.save();c.translate(point.x*tile,point.y*tile);c.rotate(point.face);
  disk(c,-3,3,15,'#030917a8');
  if(scout&&point.hidden)c.globalAlpha=.62;
  c.fillStyle=color;c.beginPath();c.moveTo(22,0);c.lineTo(12,-6);c.lineTo(12,6);c.fill();
  c.fillStyle='#071629';c.beginPath();c.roundRect(-9,-14,16,28,6);c.fill();
  line(c,color,4,-5,-11,2,-11);line(c,color,4,-5,11,2,11);
  disk(c,1,0,10,color);disk(c,2,0,7,'#122333');
  if(scout)line(c,'#ebfffa',4,6,-4,6,4);
  else{line(c,color,3,3,-5,3,5);line(c,'#e8fff8',2,5,-2,5,2);}
  c.restore();
}
function objects(c,r,editing){
  for(const k of r.world.keys){
    if(r.keys.has(k))continue;
    const point=center(k);
    c.save();c.translate(point.x*tile,point.y*tile+Math.sin(r.tick*.05)*2);c.rotate(Math.PI/4);
    glow(c,0,0,40,gold,.4);
    c.fillStyle='#312428';c.fillRect(-10,-10,20,20);
    c.strokeStyle=gold;c.lineWidth=3;c.strokeRect(-9,-9,18,18);c.fillStyle='#fff1ac';c.fillRect(-4,-4,8,8);
    c.restore();
  }
  for(const k of r.world.flags){
    const {x,y}=center(k);
    label(c,'⚑',x*tile,y*tile,k===r.flag?mint:'#dcecff');
  }
  const out=center(r.data.gate),x=out.x*tile,y=out.y*tile;
  glow(c,x,y,49,mint);
  c.strokeStyle=mint;c.lineWidth=3;c.strokeRect(x-16,y-16,32,32);
  label(c,r.world.total>r.keys.size&&!editing?String(r.world.total-r.keys.size):'↗',x,y,mint);
}
function pathLines(c,w){
  for(const [i,path] of w.paths.entries()){
    c.save();c.setLineDash([5,8]);c.lineCap='round';
    line(c,team[i],3,...path.flatMap(k=>{const {x,y}=center(k);return [x*tile,y*tile];}));
    c.restore();
  }
  for(const [s,k] of Object.entries(w.points)){
    if(s==='@'||s==='G')continue;
    const {x,y}=center(k);
    const atStart=s==='A'||s==='C';
    label(c,s,x*tile,y*tile+(atStart?(y<1?29:-29):0),'AB'.includes(s)?team[0]:team[1],undefined,16);
  }
}

function footstepRange(c,w,cursor,data){
  if(w.map[cursor.y][cursor.x]==='#')return;
  const costs=distances(w,cell(cursor.x,cursor.y));
  for(let i=0;i<costs.length;i++){
    if(costs[i]<0||costs[i]>data.noise)continue;
    const x=i%columns*tile,y=Math.floor(i/columns)*tile;
    c.fillStyle=blue+'36';c.fillRect(x+1,y+1,38,38);
    if(costs[i]===data.noise)disk(c,x+20,y+20,3,blue);
  }
}
function chart(c,route){
  const points=route.flatMap(({x,y})=>[x*tile,y*tile]);
  c.save();c.lineJoin='round';c.lineCap='round';
  line(c,'#092338aa',7,...points);
  c.setLineDash([8,6]);line(c,blue,3,...points);
  c.restore();
  for(const {x,y,wait,picked} of route){
    if(wait){disk(c,x*tile,y*tile,6,blue);disk(c,x*tile,y*tile,3,'#123148');}
    if(picked)label(c,String(picked),x*tile,y*tile,gold,undefined,15);
  }
}

const cache=new WeakMap();
export function paint(canvas,data,w,camera,{run,trace=false,cursor,grid=false,arcOn=true,hearing=false,route=null}={}){
  const c=canvas.getContext('2d'),p=lights[data.theme],r=run??begin(data,w);
  let bg=cache.get(canvas);
  if(!bg||bg.w!==w||bg.p!==p){
    const layer=document.createElement('canvas');layer.width=960;layer.height=560;
    floor(layer.getContext('2d'),w,p);bg={w,p,layer};cache.set(canvas,bg);
  }
  c.drawImage(bg.layer,0,0);
  if(grid){
    for(let x=40;x<960;x+=40)line(c,'#d9eefe20',1,x,0,x,560);
    for(let y=40;y<560;y+=40)line(c,'#d9eefe20',1,0,y,960,y);
  }
  if(run||arcOn)for(const g of r.guards)cone(c,g,r,guardColor(g));
  if(!run||trace)pathLines(c,w);
  if(cursor&&hearing)footstepRange(c,w,cursor,data);
  objects(c,r,!run);
  if(route?.length)chart(c,route);
  if(run&&r.wave){
    const {at,radius,x,y,lure,costs}=r.wave,age=(r.tick-at)/29;
    c.fillStyle=(lure?gold:blue)+'19';
    for(let i=0;i<costs.length;i++)if(costs[i]>=0&&costs[i]<=radius&&Math.abs(costs[i]-age*radius)<.65)
      c.fillRect((i%columns)*tile,Math.floor(i/columns)*tile,40,40);
    if(lure)disk(c,x*tile,y*tile,6,gold);
  }
  if(trace)for(const pos of r.trace)disk(c,pos.x*tile,pos.y*tile,2.8,pos.hot?'#ff6353':blue+'bb');
  for(const g of r.guards){
    const color=guardColor(g),x=g.x*tile,y=g.y*tile;
    glow(c,x,y,31,color,.26);actor(c,g,color);
    if(g.mode!=='Patrol'){
      const top=y<49?y+35:y-28;
      label(c,g.mode==='Searching'?'…':g.mode==='Alert'?'!':'?',x,top,color);
      c.fillStyle='#141326';c.fillRect(x-20,top+13,40,5);
      c.fillStyle=color;c.fillRect(x-20,top+13,40*Math.min(1,g.meter/(data.exposure*hz)),5);
    }
  }
  const x=r.x*tile,y=r.y*tile;
  glow(c,x,y,46,blue,r.hidden?.1:.4);actor(c,r,blue,true);
  if(!run)label(c,'You',x,y<40?y+30:y-30,blue,undefined,15);
  if(r.flash){c.strokeStyle='#ff637f';c.lineWidth=10;c.strokeRect(0,0,960,560);}
  if(run&&data.theme==='Harbor'){
    for(let i=0;i<76;i++){
      const u=(i*347-r.tick*1.8%990+990)%990,v=(i*53+r.tick*5)%570;
      line(c,'#b1eaff29',1,u,v,u-4,v+10);
    }
  }
  if(cursor){
    c.strokeStyle='#ffffff';c.lineWidth=3;c.strokeRect(cursor.x*tile+2,cursor.y*tile+2,36,36);
  }
  if(r.won){
    c.fillStyle='#060f1b8c';c.fillRect(0,0,960,560);
    label(c,'Escaped',480,250,mint,undefined,37);
    label(c,r.alerts+' alerts  ·  '+r.retries+' retries  ·  '+(r.tick/hz).toFixed(2)+' s',480,308,'#0c1e32','#efffff',20);
  }
}
