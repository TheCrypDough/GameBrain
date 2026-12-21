// Plan coordinates are metres east and north, with a positive turn toward
// north from the east axis. Compass headings use clockwise from north.
export const degree=Math.PI/180;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const range=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1]);
export const plus=([x,y],[dx,dy])=>[x+dx,y+dy];
export const minus=([x,y],[dx,dy])=>[x-dx,y-dy];
export const bearing=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])/degree;
export function rotate([x,y],angle){
  const a=angle*degree,c=Math.cos(a),s=Math.sin(a);
  return [c*x-s*y,s*x+c*y];
}
export function local(w,d,n=0){
  return plus(w.a,rotate([d,n],bearing(w.a,w.b)));
}
export function projection(w,point){
  return rotate(minus(point,w.a),-bearing(w.a,w.b));
}
export function ontoPlan(sheet,[u,v]){
  return plus(sheet.center,rotate([(u-.5)*sheet.width,(.5-v)*sheet.width/sheet.aspect],sheet.angle));
}
export function fromPlan(sheet,point){
  const [x,y]=rotate(minus(point,sheet.center),-sheet.angle);
  return [.5+x/sheet.width,.5-y*sheet.aspect/sheet.width];
}
export function calibrate(sheet,a,b,metres){
  const distance=range(a,b);
  if(distance<.001)throw new Error('Pick two different points on the floor plan.');
  if(!Number.isFinite(metres)||metres<=0)throw new Error('Enter a known length in metres.');
  for(const p of [a,b])if(fromPlan(sheet,p).some(v=>v<-.0001||v>1.0001))
    throw new Error('Keep both marks on the floor plan.');
  const k=metres/distance;
  const center=plus(a,minus(sheet.center,a).map(v=>v*k));
  return {...sheet,center,width:sheet.width*k,measure:{a:fromPlan(sheet,a),b:fromPlan(sheet,b),metres}};
}

const epsilon=.0000001;
function turn(a,b,c){
  return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
}
export function segment(a,b,c,d){
  if([0,1].some(i=>Math.max(a[i],b[i])<Math.min(c[i],d[i])-epsilon||
    Math.min(a[i],b[i])>Math.max(c[i],d[i])+epsilon))return false;
  const sign=t=>t>epsilon?1:t<-epsilon?-1:0;
  return sign(turn(a,b,c))*sign(turn(a,b,d))<=0&&sign(turn(c,d,a))*sign(turn(c,d,b))<=0;
}
function signed(points){
  let sum=0;
  points.forEach(([x,y],i)=>{
    const [x2,y2]=points[(i+1)%points.length];
    sum+=x*y2-y*x2;
  });
  return sum*.5;
}
export const area=points=>Math.abs(signed(points));

export function contains(points,x,y){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}

// Ear clipping with a separate simplicity check. A concave floor preserves
// the outdoor space at its edges, rather than filling the convex hull.
export function triangles(points){
  const n=points.length;
  if(n<3||n>128||area(points)<.04)throw new Error('Draw a larger floor with three to 128 corners.');
  for(let i=0;i<n;i++){
    const a=points[i],b=points[(i+1)%n];
    if(range(a,b)<.04)throw new Error('Move these two corners farther apart.');
    for(let j=i+2;j<n;j++){
      if(!i&&j===n-1)continue;
      if(segment(a,b,points[j],points[(j+1)%n]))throw new Error('Keep the edges of a floor from crossing.');
    }
  }
  const live=points.map((_,i)=>i),faces=[];
  if(signed(points)<0)live.reverse();
  while(live.length>3){
    const next=live.findIndex((b,i)=>{
      const a=live.at(i-1),c=live[(i+1)%live.length];
      const A=points[a],B=points[b],C=points[c];
      if(turn(A,B,C)<=epsilon)return false;
      return !live.some(k=>a!==k&&b!==k&&c!==k&&turn(A,B,points[k])>=-epsilon&&
        turn(B,C,points[k])>=-epsilon&&turn(C,A,points[k])>=-epsilon);
    });
    if(next<0)throw new Error('Remove a doubled edge from this floor.');
    faces.push([live.at(next-1),live[next],live[(next+1)%live.length]]);
    live.splice(next,1);
  }
  faces.push(live);
  return faces;
}
