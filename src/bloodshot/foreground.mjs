// One closed outline in picture coordinates. Keys use the excerpt clock.
// This matches Bloodshot path keys, including the inactive frames before
// the first key and after the last. An editor can request a dashed guide
// outside the range without giving that guide any effect on the picture.
export const keyLimit=16,cornerLimit=24;

export function foregroundAt(keys,frame,guide=false){
  if(!keys?.length)return null;
  if(frame<keys[0].at)return guide?keys[0].points:null;
  const end=keys.at(-1);
  if(frame>end.at)return guide?end.points:null;
  const i=keys.findIndex(k=>k.at>=frame),b=keys[i];
  if(b.at===frame)return b.points;
  const a=keys[i-1],t=(frame-a.at)/(b.at-a.at);
  return a.points.map(([x,y],j)=>[x+t*(b.points[j][0]-x),y+t*(b.points[j][1]-y)]);
}

const cross=([x,y],[l,t],[r,b])=>(l-x)*(b-y)-(t-y)*(r-x);
function overlaps(a,b,c,d){
  if(a.some((v,k)=>Math.max(v,b[k])<Math.min(c[k],d[k])||Math.min(v,b[k])>Math.max(c[k],d[k])))return false;
  return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
}
function simple(points){
  const n=points.length;
  let area=0;
  for(let i=0;i<n;i++){
    const a=points[i],b=points[(i+1)%n];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<.5)return 0;
    area+=a[0]*b[1]-a[1]*b[0];
    for(let j=i+2;j<n;j++)if(j!==n-1||i)
      if(overlaps(a,b,points[j],points[(j+1)%n]))return 0;
  }
  return Math.abs(area)>=2?Math.sign(area):0;
}

// Validate the in-between frames too. Two valid outlines can twist into
// a bow tie during a move, exposing pixels the creator meant to protect.
export function validForeground(keys,{frames,width,height}){
  if(!Array.isArray(keys)||!keys.length||keys.length>keyLimit)return false;
  const corners=keys[0]?.points?.length;
  if(!Number.isInteger(corners)||corners<3||corners>cornerLimit)return false;
  let last=-1;
  for(const k of keys){
    if(!k||!Object.hasOwn(k,'at')||!Object.hasOwn(k,'points')||Object.keys(k).length!==2||
      !Number.isInteger(k.at)||k.at<=last||k.at>=frames||
      !Array.isArray(k.points)||k.points.length!==corners||
      !k.points.every(p=>Array.isArray(p)&&p.length===2&&p.every((v,i)=>
        Number.isInteger(v)&&v>=0&&v<=(i?height:width))))return false;
    last=k.at;
  }
  const winding=simple(keys[0].points);
  if(!winding)return false;
  for(let f=keys[0].at+1;f<=last;f++)if(simple(foregroundAt(keys,f))!==winding)return false;
  return true;
}

// Fill only the covered runs inside the tracked patch. Pixel centers lie
// half a pixel inside the canvas path. The same runs block the touch area.
export function protectPixels(touched,{x,y,w,h},points){
  if(!points)return;
  const ys=points.map(p=>p[1]);
  const end=Math.min(y+h,Math.ceil(Math.max(...ys)-.5));
  for(let row=Math.max(y,Math.ceil(Math.min(...ys)-.5));row<end;row++){
    const at=row+.5,cuts=[];
    for(let i=0;i<points.length;i++){
      const [a,b]=points[i],[c,d]=points[(i+1)%points.length];
      if((b>at)!==(d>at))cuts.push(a+(c-a)*(at-b)/(d-b));
    }
    cuts.sort((a,b)=>a-b);
    for(let i=0;i+1<cuts.length;i+=2){
      const start=Math.max(0,Math.ceil(cuts[i]-.5)-x);
      const until=Math.min(w,Math.ceil(cuts[i+1]-.5)-x);
      if(until>start)touched.fill(1,(row-y)*w+start,(row-y)*w+until);
    }
  }
}

export function attachForeground(project,keys){
  if(!keys?.length)return;
  const start=keys[0].at;
  const path=points=>[...points.map(([x,y],i)=>[i?'L':'M',x,y]),['Z']];
  const commands=keys.length===1?path(keys[0].points):keys.map(k=>({at:k.at-start,value:path(k.points)}));
  project.media.foreground={type:'path',viewbox:project.size,fill:'#FFFFFF',commands};
  project.clips.find(c=>c.id==='mark').matte={clip:'cover',mode:'alpha',invert:true};
  project.clips.push({id:'cover',src:'foreground',track:2,at:start,in:0,duration:keys.at(-1).at-start+1,
    audio:false,fit:'stretch'});
}
