const ratios={wide:[16,9],tall:[9,16],square:[1,1],portrait:[4,5]};
export function photoWindow(w,h,format,zoom,cx,cy){
  const [a,b]=ratios[format]??[w,h];
  const size=Math.min(w/a,h/b);
  const [width,height]=format==='full'?[w,h]:[Math.floor(size)*a,Math.floor(size)*b];
  const sw=width/zoom,sh=height/zoom;
  const x=Math.min(w-sw,Math.max(0,cx-sw/2)),y=Math.min(h-sh,Math.max(0,cy-sh/2));
  return {width,height,sw,sh,x,y,cx:x+sw/2,cy:y+sh/2};
}

// Canvas reads bypass the SVG preview. Reapply its sRGB luminance table
// and signed detail correction to the frozen image before framing.
export function applyPhotoColor(buffer,ramps,k2,k3,k4){
  for(let i=0;i<buffer.length;i+=4){
    const l=Math.min(255,.213*buffer[i]+.715*buffer[i+1]+.072*buffer[i+2]);
    const a=Math.floor(l),b=Math.min(255,a+1),t=l-a;
    for(let c=0;c<3;c++){
      const row=ramps[c],value=row[a]*(1-t)+row[b]*t;
      buffer[i+c]=buffer[i+c]*k2+255*(k3*value+k4);
    }
  }
}
