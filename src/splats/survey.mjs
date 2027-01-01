import {levelOf} from './storeys.mjs';
import {ground} from './grade.mjs';

// Inspect a room around the current mark. Work in metres after alignment.
// Each square can vote once, even when thousands of Gaussians cover it.
export const reach=9;
const cell=.12;
const limit=Math.ceil(reach/cell);
const round=n=>Math.round(n*1000)/1000;
export const lengthOf=([a,b,c,d])=>Math.hypot(c-a,d-b);
export function section(model,stop,climbs){
  const m=levelOf(stop);
  const cells=new Map();
  const {data}=model;
  let count=0;
  for(let i=0;i<data.length;i+=16){
    const x=data[i]-stop.east,z=-data[i+2]-stop.north;
    if(Math.abs(x)>reach||Math.abs(z)>reach)continue;
    const base=m||ground(climbs,data[i],-data[i+2]);
    const y=data[i+1]-base;
    if(y<.2||y>=1.96)continue;
    const key=(Math.round(x/cell)+limit)*(limit*2+1)+Math.round(z/cell)+limit;
    let row=cells.get(key);
    if(!row){
      row={x:0,z:0,n:0,bands:0};
      cells.set(key,row);
    }
    row.x+=x;row.z+=z;row.n++;
    row.bands|=1<<Math.min(3,Math.floor((y-.2)/.44));
    count++;
  }
  const tall=[];
  for(const row of cells.values()){
    row.x/=row.n;row.z/=row.n;
    // Require support at three heights. A rug, seat or shelf by itself
    // should never become an invisible barrier across a room.
    if([7,11,13,14,15].includes(row.bands))tall.push(row);
  }
  return {count,cells,tall};
}

function parallelOverlap(line,known){
  const [x,z,a,b]=line,h=lengthOf(line),u=(a-x)/h,v=(b-z)/h;
  const [c,d,e,f]=known;
  if(Math.abs((e-c)*v-(f-d)*u)>lengthOf(known)*.09)return false;
  const s=(c-x)*u+(d-z)*v,t=(e-x)*u+(f-z)*v;
  const overlap=Math.min(h,Math.max(s,t))-Math.max(0,Math.min(s,t));
  return overlap>.35*Math.min(h,lengthOf(known))&&
    Math.abs(((c+e)*.5-x)*v-((d+f)*.5-z)*u)<.22;
}

// A small Hough vote finds long edges at arbitrary angles. Limit the
// number of peaks we refine so a dense or noisy capture stays interactive.
const pitch=.17,offset=Math.ceil(Math.SQRT2*reach/pitch),bins=offset*2+1;
function peaks(points){
  const top=[];
  const votes=new Uint16Array(bins);
  for(let step=0;step<180;step++){
    const t=step*Math.PI/180,u=Math.cos(t),v=Math.sin(t);
    votes.fill(0);
    for(const p of points)votes[offset+Math.round((u*p.x+v*p.z)/pitch)]++;
    for(let i=0;i<bins;i++)if(votes[i]>=9&&votes[i]>(votes[i-1]??0)&&votes[i]>=(votes[i+1]??0))
      top.push({u,v,d:(i-offset)*pitch,n:votes[i]});
  }
  const result=[];
  for(const p of top.sort((a,b)=>b.n-a.n)){
    if(result.some(q=>Math.abs(p.u*q.v-p.v*q.u)<.034&&
        Math.abs(p.d-(p.u*q.u+p.v*q.v>0?q.d:-q.d))<pitch*1.1))continue;
    result.push(p);
    if(result.length>=96)break;
  }
  return result;
}

function fit(row,stop){
  if(row.length<9)return;
  let x=0,z=0;
  for(const p of row){x+=p.x;z+=p.z;}
  x/=row.length;z/=row.length;
  let xx=0,xz=0,zz=0;
  for(const p of row){
    const a=p.x-x,b=p.z-z;
    xx+=a*a;xz+=a*b;zz+=b*b;
  }
  const angle=Math.atan2(2*xz,xx-zz)/2,u=Math.cos(angle),v=Math.sin(angle);
  const noise=Math.sqrt(Math.max(0,xx*v*v-2*xz*u*v+zz*u*u)/row.length);
  if(noise>.052)return;
  let lo=Infinity,hi=-Infinity;
  for(const p of row){
    const d=u*(p.x-x)+v*(p.z-z);
    lo=Math.min(lo,d);hi=Math.max(hi,d);
  }
  if(hi-lo<1.3||row.length<5.5*(hi-lo))return;
  const point=d=>[round(stop.east+x+u*d),round(stop.north+z+v*d)];
  const line=[...point(lo),...point(hi)];
  if(line.some(n=>Math.abs(n)>500))return;
  if(levelOf(stop))line.push(levelOf(stop));
  return {line,support:row.length,score:(hi-lo)/(1+noise*10)};
}

export function wallCandidates(model,stop,known=[],climbs){
  const {count,tall,cells}=section(model,stop,climbs);
  const found=[];
  if(tall.length>=9&&tall.length<=4800){
    for(const {u,v,d} of peaks(tall)){
      const matches=[];
      for(const p of tall)if(Math.abs(u*p.x+v*p.z-d)<.108)matches.push({...p,t:v*p.x-u*p.z});
      matches.sort((a,b)=>a.t-b.t);
      let start=0;
      for(let i=1;i<=matches.length;i++){
        if(i<matches.length&&matches[i].t-matches[i-1].t<.34)continue;
        const part=fit(matches.slice(start,i),stop);
        if(part)found.push(part);
        start=i;
      }
    }
  }
  const choices=[];
  for(const item of found.sort((a,b)=>b.score-a.score)){
    if(known.some(w=>(w[4]??0)===levelOf(stop)&&parallelOverlap(item.line,w))||
       choices.some(c=>parallelOverlap(item.line,c.line)))continue;
    choices.push(item);
    if(choices.length===12)break;
  }
  return {count,cells,tall,choices,dense:tall.length>4800};
}

// Preserve the two sides instead of stretching a solid wall over the door.
// Keep a short jamb on each side. Both segments belong to the same storey.
export function doorway(line,percent=50,width=1.1){
  const [x,z,a,b,...floor]=line,len=lengthOf(line);
  if(!Number.isFinite(percent)||percent<0||percent>100||![.9,1.1,1.6].includes(width)||len<width+.32)return;
  const from=(.16+(len-width-.32)*percent/100)/len,to=from+width/len;
  const at=t=>[round(x+(a-x)*t),round(z+(b-z)*t)];
  return [[x,z,...at(from),...floor],[...at(to),a,b,...floor]];
}
