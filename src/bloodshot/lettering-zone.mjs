// A protected detail is one rectangle in the clean movie's pixel grid,
// including the first pixel and excluding the right and lower edges.
export function validZone(v,width,height){
  return Array.isArray(v)&&v.length===4&&v.every(Number.isSafeInteger)&&
    v[0]>=0&&v[1]>=0&&v[2]>v[0]&&v[3]>v[1]&&v[2]<=width&&v[3]<=height;
}

// A push grows toward 100%. A rise travels from below. The union of
// these axis-aligned poses contains every intermediate key and backing.
export function coversZone(b,r){
  if(!r)return false;
  const bottom=b.y+b.h+(b.transform?.ty?.[0].value??0);
  return b.x<r[2]&&b.x+b.w>r[0]&&b.y<r[3]&&bottom>r[1];
}

export function clearSpot(first,preferred,boxAt,zone,band){
  for(const place of new Set([first,preferred,'high','low','center'])){
    const box=boxAt(place);
    if(!coversZone(box,zone)&&!coversZone(box,band))return place;
  }
}

// The canvas can have letterboxing on either axis. A first touch on a
// bar is ignored. A drag ending outside is clipped to the actual image.
export function imagePoint({left,top,width:w,height:h},width,height,x,y,clamp=false){
  const scale=Math.min(w/width,h/height);
  if(!(scale>0))return;
  const px=(x-left-(w-width*scale)/2)/scale,py=(y-top-(h-height*scale)/2)/scale;
  if(!clamp&&(px<0||py<0||px>width||py>height))return;
  return [Math.max(0,Math.min(width,Math.round(px))),Math.max(0,Math.min(height,Math.round(py)))];
}
