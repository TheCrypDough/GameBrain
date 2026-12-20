// The light and ink keys assume the source was composited on pure black or
// white. Store straight alpha so the atlas can go onto a different background.
export function keyPixel([r,g,b,a],key){
  if(key==='keep')return [r,g,b,a];
  if(key==='green'){
    const excess=Math.max(0,g-Math.max(r,b));
    const opacity=Math.min(1,Math.max(0,(100-excess)/80));
    return opacity?[r,Math.round(g-excess*(1-opacity)),b,Math.round(a*opacity)]:[0,0,0,0];
  }
  const white=key==='white',opacity=white?255-Math.min(r,g,b):Math.max(r,g,b);
  if(!opacity)return [0,0,0,0];
  const channel=n=>Math.round(white?255-(255-n)*255/opacity:n*255/opacity);
  return [channel(r),channel(g),channel(b),Math.round(a*opacity/255)];
}
