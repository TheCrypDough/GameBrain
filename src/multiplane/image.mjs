// Decode only a version that the project image route has verified. Repaint
// into a new surface so metadata and the original encoded file stay private.
export async function decodePlate(blob){
  const image=await createImageBitmap(blob);
  try{
    const size=Math.min(1,2048/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*size));
    canvas.height=Math.max(1,Math.round(image.height*size));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas;
  }finally{image.close();}
}

export async function loadPlate(url){
  const res=await fetch(url,{signal:AbortSignal.timeout(35000)});
  if(res.redirected||res.status===401)throw new Error('Sign in to Studio to load this picture.');
  if(!res.ok)throw new Error('Check the original PNG or JPEG. Pin the same version in Library and reopen the shot.');
  try{return await decodePlate(await res.blob());}
  catch{throw new Error('Could not read this picture. Use a still PNG or JPEG.');}
}

export const projectPlate=(base,id)=>loadPlate(base+'/content/launch-clips/images/'+id);
