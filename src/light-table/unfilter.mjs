// Decode only the two verified, non-interlaced 8-bit PNG formats the Studio
// keeps. The candidate scanlines have already been bounded and checked.
function paeth(a,b,c){
  const p=a+b-c;
  const x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);
  return x<=y&&x<=z?a:y<=z?b:c;
}
export function unfilter(bytes,width,height,channels){
  const stride=width*channels,pixels=new Uint8Array(stride*height);
  for(let y=0;y<height;y++){
    const offset=y*(stride+1),filter=bytes[offset];
    for(let x=0;x<stride;x++){
      const i=y*stride+x;
      const a=x>=channels?pixels[i-channels]:0;
      const b=y?pixels[i-stride]:0;
      const c=y&&x>=channels?pixels[i-stride-channels]:0;
      const base=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c);
      pixels[i]=bytes[offset+1+x]+base;
    }
  }
  return pixels;
}
