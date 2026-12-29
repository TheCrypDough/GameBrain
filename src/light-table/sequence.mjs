// A pose occupies [start, end). All editing and playback use integer frame
// boundaries. Multiple poses may share an image and differ in framing or time.
export const screens={
  wide:['Landscape · 16:9',1280,720],tall:['Portrait · 9:16',720,1280],
  square:['Square · 1:1',960,960],classic:['Classic · 4:3',1088,816]
};
export const limits={count:48,frames:1200,pixels:32_000_000,bytes:48*1024*1024};
export const empty=()=>({fps:24,screen:'wide',fit:'contain',rows:[]});
export const pose=source=>({source,hold:2,x:0,y:0,zoom:100});
export function ensure(ok,message){if(!ok)throw new Error(message)}
export function whole(n,min,max,label){
  ensure(Number.isInteger(n)&&n>=min&&n<=max,`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}
export function timeline(plan,count){
  const {fps,screen,fit,rows}=plan;
  whole(fps,1,60,'Frames per second');
  ensure(Object.hasOwn(screens,screen)&&typeof screen==='string','Choose a picture shape.');
  ensure(['contain','cover'].includes(fit),'Choose Fit or Fill.');
  whole(count,0,limits.count,'Pictures');
  ensure(Array.isArray(rows)&&rows.length>=count&&rows.length<=limits.count,'Use at most 48 poses.');
  const [,width,height]=screens[screen],used=new Set();
  let frames=0;
  const exposures=rows.map(({source,hold,x,y,zoom},index)=>{
    whole(source,0,count-1,'Picture');
    used.add(source);
    whole(hold,1,240,'Hold');whole(x,-100,100,'Across');whole(y,-100,100,'Down');whole(zoom,25,400,'Scale');
    const start=frames;
    frames+=hold;
    ensure(frames<=limits.frames,'Shorten the holds to keep this take within 1,200 frames.');
    return {index,source,hold,x,y,zoom,start,end:frames};
  });
  ensure(used.size===count,'Remove unused pictures.');
  return {fps,screen,fit,width,height,frames,exposures};
}
export function at(t,frame){
  return t.exposures.find(row=>frame>=row.start&&frame<row.end);
}
export function compact({rows,...rest},pictures){
  const order=[...new Set(rows.map(row=>row.source))];
  const plan={...rest,rows:rows.map(row=>({...row,source:order.indexOf(row.source)}))};
  timeline(plan,order.length);
  return {plan,pictures:order.map(i=>pictures[i])};
}
export function bounds(w,h,pw,ph,{x,y,zoom},fit){
  const scale=(fit==='cover'?Math.max:Math.min)(w/pw,h/ph)*zoom/100;
  const width=pw*scale,height=ph*scale;
  return [(w-width)/2+x*w/100,(h-height)/2+y*h/100,width,height];
}
export function spriteMap(t,size){
  const columns=Math.ceil(Math.sqrt(t.exposures.length*t.height/t.width));
  const cellWidth=Math.round(t.width*size/Math.max(t.width,t.height));
  const cellHeight=Math.round(t.height*size/Math.max(t.width,t.height));
  const rows=Math.ceil(t.exposures.length/columns);
  const poses=t.exposures.map(({index,start,end,hold})=>({
    x:index%columns*cellWidth,y:Math.floor(index/columns)*cellHeight,w:cellWidth,h:cellHeight,start,end,hold
  }));
  return {format:'gamebrain.sprites.v1',fps:t.fps,frames:t.frames,boundaries:'Zero based. End exclusive.',
    columns,rows,width:cellWidth*columns,height:cellHeight*rows,poses};
}
