import { lanes, road, clamp } from './plan.mjs';

// The lower gate is on the left. East is down on this rotated plan.
const scale=(canvas)=>canvas.dataset.orientation==='yes'?[canvas.height/79,canvas.width/44]:[canvas.width/79,canvas.height/44];
export function pick(canvas,event,grip=-1) {
  const b=canvas.getBoundingClientRect();
  const turned=canvas.dataset.orientation==='yes';
  const u=(event.clientX-b.left)/b.width,v=(event.clientY-b.top)/b.height;
  const d=(turned?1-v:u)*79-4;
  const x=(turned?u:v)*44-22;
  if(grip<0) {
    grip=lanes.findIndex((at,i)=>i>=1&&i<=3&&Math.abs(d-at)<6);
  }
  return { index:grip, x:clamp(Math.round(x),-6,6) };
}

export function drawPlan(canvas,set,previous,view,width,height) {
  if(canvas.width!==width||canvas.height!==height) { canvas.width=width;canvas.height=height; }
  canvas.dataset.orientation=view.turn?'yes':'no';
  const g=canvas.getContext('2d'), [a,b]=scale(canvas);
  g.setTransform(1,0,0,1,0,0);
  if(view.turn){
    g.translate(0,height);
    g.rotate(-Math.PI/2);
    [height,width]=[width,height];
  }
  const left=d=>(d+4)*a, top=x=>(x+22)*b;
  const radius=Math.max(4,Math.min(a,b)*.7),moving=view.mode==='walk';
  g.fillStyle='#162725';g.fillRect(0,0,width,height);
  g.lineWidth=1;
  g.strokeStyle='#223532';g.beginPath();
  for(let x=-22;x<=22;x+=4) {g.moveTo(0,top(x));g.lineTo(width,top(x));}
  for(let d=0;d<=76;d+=4) {g.moveTo(left(d),0);g.lineTo(left(d),height);}
  g.stroke();
  const bank=(x,d,size,color,shape=false)=>{
    g.beginPath();
    if(shape) {
      const u=left(d),v=top(x);
      g.moveTo(u,v-size);g.lineTo(u+size*.8,v);g.lineTo(u,v+size);g.lineTo(u-size*.8,v);g.closePath();
    } else g.arc(left(d),top(x),size,0,Math.PI*2);
    g.fillStyle=color;g.fill();
  };
  function trace(model,offset=0,ink='#e9dfb5') {
    g.strokeStyle=ink;g.beginPath();
    for(let i=0;i<=128;i++)g.lineTo(left(i/2),top(model.spine[i]+offset));
    g.stroke();
  }
  g.fillStyle='#405350';g.beginPath();
  for(let i=0;i<=128;i++)g.lineTo(left(i/2),top(set.spine[i]-set.config.width/2));
  for(let i=128;i>=0;i--)g.lineTo(left(i/2),top(set.spine[i]+set.config.width/2));
  g.closePath();g.fill();
  trace(set,-set.config.width/2);trace(set,set.config.width/2);
  g.fillStyle='#728d7c';
  for(const {x,d,size,depth} of set.lots) g.fillRect(left(d-size/2),top(x-depth/2),size*a,depth*b);
  for(const prop of set.props) bank(prop.x,prop.d,radius*.57,'#cf8c69');
  if(previous&&view.showBefore) {
    g.setLineDash([6,7]);g.lineWidth=3;trace(previous,0,'#fb9c76');
    g.strokeStyle='#fb9c76';g.lineWidth=1.75;
    for(const {x,d,size,depth} of previous.lots)g.strokeRect(left(d-size/2),top(x-depth/2),size*a,depth*b);
    g.setLineDash([]);
  }
  for(const star of set.stars)bank(star.x,star.d,radius*1.17,moving&&view.walk.lit.includes(star.id)?'#598177':'#ffce58',true);
  bank(0,71,2.68*b,'#fff0c6');bank(0,71,1.84*b,'#b84328');bank(0,71,.88*b,'#ffe89c');
  g.fillStyle='#e2e7d1';g.textAlign='left';
  g.font='bold '+Math.max(12,Math.round(height*.044))+'px system-ui';
  const label=(text,x,d,y=0)=>{
    g.save();
    g.translate(left(d),top(x));
    if(view.turn)g.rotate(Math.PI/2);
    g.fillText(text,0,y);
    g.restore();
  };
  label('GATE',-17,view.turn?2:-1.8);
  label(view.turn?'N ↑':'N →',-17,64);
  if(view.drag) for(const d of lanes.slice(1,-1)) {
    const x=road(set,d);
    bank(x,d,radius*1.62,'#14291c');bank(x,d,radius*1.24,'#abffe1');
    g.fillStyle='#23392e';g.textAlign='center';
    g.font='bold '+Math.round(radius*1.45)+'px system-ui';
    label(String(d/16),x,d,.48*radius);
  }
  if(moving) {
    bank(view.walk.x,view.walk.d,radius*1.51,'#101d16');
    bank(view.walk.x,view.walk.d,radius,'#93f9e5');
  }
}
