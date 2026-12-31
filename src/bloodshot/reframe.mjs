// The camera and renderer use the same integer crop in square source pixels.
// A guessed camera position across a gap never becomes an observed target.
export const formats=Object.freeze({
  vertical:[9,16,'Vertical'],square:[1,1,'Square'],portrait:[4,5,'Portrait'],
  wide:[16,9,'Wide'],classic:[4,3,'Classic'],scope:[12,5,'Cinema']
});
export const magnifications=[100,115,130,150,175,200];

export function framedSize(w,h,ratio,zoom){
  if(!Object.hasOwn(formats,ratio)||!magnifications.includes(zoom))return;
  const [x,y]=formats[ratio];
  // Use the largest complete block of 4:2:0 pixels, with no stretching.
  const units=Math.floor(Math.min(w/x,h/y)*50/zoom);
  if(units>0)return {width:x*units*2,height:y*units*2};
}

function travel(points,ease){
  const centers=points.slice();
  let left=-1;
  for(const [i,p] of points.entries()){
    if(!p)continue;
    if(left<0)centers.fill(p,0,i);
    else for(let k=left+1;k<i;k++){
      const t=(k-left)/(i-left);
      const progress=ease?t*t*(3-2*t):t;
      const value=key=>points[left][key]+(p[key]-points[left][key])*progress;
      centers[k]={x:value('x'),y:value('y')};
    }
    left=i;
  }
  if(left<0)return;
  centers.fill(points[left],left+1);
  return centers;
}

function weighted(centers,index,radius){
  let x=0,y=0,sum=0;
  for(let i=Math.max(0,index-radius);i<=Math.min(index+radius,centers.length-1);i++){
    const weight=radius+1-Math.abs(i-index);
    x+=centers[i].x*weight;
    y+=centers[i].y*weight;
    sum+=weight;
  }
  return {x:x/sum,y:y/sum};
}

export function compose(track,points,{ratio,zoom,camera,anchor}){
  const {fps,first,mark,width:w,height:h,frames}=track;
  const size=framedSize(w,h,ratio,zoom);
  if(!size||!['steady','exact','locked','keys'].includes(camera)||!Number.isInteger(anchor)||anchor<0||anchor>8||
    !Array.isArray(points)||points.length!==frames)return;
  const keys=camera==='keys';
  // Pins alone drive the camera in this mode. Check the resulting crop
  // against all available positions, including matches between two pins.
  const drivers=keys?points.map(p=>p?.source==='pin'?p:null):points;
  const centers=travel(drivers,keys);
  if(!centers)return;
  const {width,height}=size;
  const ax=(2+anchor%3)/6,ay=(2+Math.floor(anchor/3))/6;
  const offset=(position,margin)=>Math.max(0,Math.min(margin-margin%2,2*Math.round(position/2)));
  const radius=camera==='steady'?Math.max(1,Math.round(fps*.3)):0;
  let missing=0,outside=0,edges=0,firstOutside;
  const moves=points.map((p,i)=>{
    const center=camera==='locked'?centers[mark-first]:weighted(centers,i,radius);
    const a=center.x-width*ax,b=center.y-height*ay;
    const x=offset(a,w-width),y=offset(b,h-height);
    if(w>width&&(a<0||a>w-width)||h>height&&(b<0||b>h-height))edges++;
    if(!p)missing++;
    else if(p.x<x||p.x>=x+width||p.y<y||p.y>=y+height){outside++;firstOutside??=i;}
    return [x,y];
  });
  return {width,height,moves,missing,outside,edges,firstOutside};
}
