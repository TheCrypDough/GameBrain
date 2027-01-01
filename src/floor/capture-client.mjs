// Read the rendered pixels during the same draw. Never send scene data,
// document titles or a screenshot of the surrounding Studio.
export function freezeFrame(canvas){
  const scale=Math.min(1,2048/canvas.width,2048/canvas.height,1024/Math.sqrt(canvas.width*canvas.height));
  const w=Math.floor(canvas.width*scale),h=Math.floor(canvas.height*scale);
  const still=document.createElement('canvas');
  still.width=w;still.height=h;
  const brush=still.getContext('2d',{willReadFrequently:true});
  if(!brush||!w||!h||w*h>1024*1024)throw new Error('Check the preview size before capturing this picture.');
  brush.imageSmoothingQuality='high';
  brush.drawImage(canvas,0,0,w,h);
  return still;
}
export async function pinPicture(base,still,fields){
  const {width:w,height:h}=still;
  const image=still.getContext('2d').getImageData(0,0,w,h);
  const url=base+'/project-art/frame?'+new URLSearchParams({...fields,w,h});
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/octet-stream',Accept:'application/json'},
    body:image.data,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error(response.status===401?'Sign in again before keeping a frame.':'Check the project Library and try again.');
  const {assetId,versionId}=await response.json();
  if(![assetId,versionId].every(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/u.test(id)))throw new Error('Check the project Library for this picture.');
  return {asset:'/studio/library/assets/'+assetId,version:versionId,art:base+'/project-art?image='+versionId};
}
