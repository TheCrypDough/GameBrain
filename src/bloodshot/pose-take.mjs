// A local rehearsal transfers 17 points per pose. Each point is image x,y
// in pixels, hip-relative x,y,z in metres (up +Y, camera +Z), visibility.
// The head carries a centre and two coarse unit directions. Neither
// individual face measurements nor fingers, file details or audio travel.
export const indices=[11,12,13,14,15,16,23,24,25,26,27,28,29,30,31,32];
export const bones=[[0,1],[0,2],[1,2],[1,3],[3,5],[2,4],[4,6],[1,7],[2,8],[7,8],
  [7,9],[9,11],[11,13],[13,15],[11,15],[8,10],[10,12],[12,14],[14,16],[12,16]];
const rnd=x=>+x.toFixed(5);
export function bodyPoints(result,width,height){
  if(result.landmarks?.length!==1||result.worldLandmarks?.length!==1)return null;
  const point=i=>{
    const p=result.landmarks[0][i],world=result.worldLandmarks[0][i];
    return [p.x*width,p.y*height,world.x,-world.y,-world.z,Math.min(1,Math.max(0,p.visibility??0))];
  };
  const l=point(7),r=point(8),head=l.map((x,i)=>(x+r[i])/2);
  // Quantise directions. Discard measured facial proportions immediately.
  const axis=(a,b)=>{
    const delta=[2,3,4].map(i=>a[i]-b[i]),magnitude=Math.hypot(...delta);
    return magnitude>.005?delta.map(v=>Math.round(20*v/magnitude)/20):[0,0,0];
  };
  if(l[5]>.35&&r[5]>.35&&point(0)[5]>.35)head.push(...axis(l,r),...axis(point(0),head));
  return [head,...indices.map(point)].map(v=>v.map(rnd));
}

// Authored practice blocking. The same private solver handles a camera take.
export function wave(){
  const frames=Array.from({length:73},(_,i)=>{
    const t=i/72,lift=Math.sin(t*Math.PI)**1.3,angle=.42+lift*2.05,wobble=Math.sin(t*Math.PI*6)*lift*.42;
    const dx=-.06+.12*t,dy=.99-.052*Math.cos(t*Math.PI*2);
    const point=(x,y,z)=>[400+310*(x+dx),681-310*(y+dy),x,y,z,.995].map(rnd);
    const joints=[[...point(0,.68,.017),1,0,0,0,-.3,.95]];
    for(const side of [1,-1]){
      const put=(n,x,y,z)=>{joints[n+(side===1?0:1)]=point(x*side,y,z);};
      put(1,.187,.48,0);
      const a=side===1?angle:.22,b=side===1?angle+lift*.54+wobble:.16;
      const x=.187+.288*Math.sin(a),y=.48-.288*Math.cos(a);
      put(3,x,y,.05);
      put(5,x+.245*Math.sin(b),y-.245*Math.cos(b),.122);
      put(7,.102,0,0);
      put(9,.14,.522-dy,.074);
      put(11,.17,.101-dy,-.041);
      put(13,.17,.067-dy,-.102);
      put(15,.185,.07-dy,.116);
    }
    return joints;
  });
  return {fps:24,width:800,height:720,frames};
}

const bad='Choose two to eight seconds with one visible performer.';
const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
export function validateMotion({fps,width,height,frames}){
  if(![12,24,30].includes(fps)||![width,height].every(n=>Number.isInteger(n)&&n>=64&&n<=4096)||
    !Array.isArray(frames)||frames.length<fps*2+1||frames.length>fps*8+1)throw new Error(bad);
  let count=0,missing=0,longest=0,worst=-1,attention=-1;
  for(const [i,row] of frames.entries()){
    if(row!==null){
      if(!Array.isArray(row)||row.length!==17)throw new Error(bad);
      for(const [slot,point] of row.entries()){
        if(!Array.isArray(point)||point.length!==6&&!(slot===0&&point.length===12&&point.slice(6).every(n=>valid(n,-1,1)))||!valid(point[0],-width,width*2)||
           !valid(point[1],-height,height*2)||![2,3,4].every(k=>valid(point[k],-4,4))||!valid(point[5],0,1))
          throw new Error(bad);
      }
    }
    if(row&&[1,2,7,8].every(k=>row[k][5]>.35)){count++;missing=0;}
    else longest=Math.max(longest,++missing);
    const hidden=row?row.filter(([x,y,,,,v])=>v<.65||x<0||x>=width||y<0||y>=height).length:17;
    if(hidden>worst){worst=hidden;attention=i;}
  }
  if(count/frames.length<.65||longest>fps/2)throw new Error('Keep both shoulders and hips visible. Trim past the gap or try a clearer angle.');
  return {count,worst,attention};
}

export function observations(take){
  validateMotion(take);
  const {fps,width,height,frames}=take;
  const picture=row=>{
    if(!row)return null;
    const out=Array.from({length:33},()=>[0,0,0,0,0,0]);
    const head=row[0];
    out[7]=out[8]=head.slice(0,6);
    // Rebuild a generic, fixed-size head for Bloodshot's orientation solve.
    // Both ears still project to the original centre on average.
    if(head.length===12){
      const px=Math.hypot(row[1][0]-row[2][0],row[1][1]-row[2][1]);
      const scale=Math.min(width,height,px/.38);
      const offset=([x,y,z],size)=>[head[0]+scale*x*size,head[1]-scale*y*size,
        head[2]+x*size,head[3]+y*size,head[4]+z*size,head[5]].map(rnd);
      out[7]=offset(head.slice(6),.077);
      out[8]=offset(head.slice(6),-.077);
      out[0]=offset(head.slice(9),.10);
    }
    indices.forEach((id,i)=>{out[id]=row[i+1];});
    return out;
  };
  return {version:1,fps,size:[width,height],frames:frames.map(picture)};
}
export const styles={steady:'Steady',direct:'Free',ground:'Grounded'};
