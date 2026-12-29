import {ensure,bounds,spriteMap} from './sequence.mjs';
import {checkPictures} from './file.mjs';

const imageError='Use a still PNG, JPEG or WebP up to 16 MB and 26 megapixels.';
function jpeg(view){
  let i=2;
  while(i+4<view.byteLength&&view.getUint8(i++)===255){
    while(view.getUint8(i)===255)i++;
    const tag=view.getUint8(i++),length=view.getUint16(i);
    if([192,193,194].includes(tag))return [view.getUint16(i+5),view.getUint16(i+3)];
    if(tag===218||length<2)break;
    i+=length;
  }
  return [];
}
// Bound a source before asking the browser to decode it. Read one at a time,
// orient camera photos in the decoder and draw to a fresh raster before use.
export function dimensions(data,pngOnly=false){
  const view=new DataView(data);
  const id=i=>String.fromCharCode(...new Uint8Array(data,i,4));
  if(view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a&&id(12)==='IHDR'){
    let i=8;
    while(i+12<=data.byteLength){
      const tag=id(i+4);
      if(tag==='acTL')break;
      if(tag==='IDAT')return [view.getUint32(16),view.getUint32(20)];
      i+=view.getUint32(i)+12;
    }
  }
  if(pngOnly)return [];
  if(view.getUint16(0)===0xffd8)return jpeg(view);
  if(id(0)==='RIFF'&&id(8)==='WEBP'){
    const bits=(i,n=65535)=>view.getUint32(i,true)&n;
    if(id(12)==='VP8 ')return [bits(26,16383),view.getUint16(28,true)&16383];
    if(id(12)==='VP8L')return [1+bits(21,16383),1+(view.getUint32(21,true)>>>14&16383)];
    if(id(12)==='VP8X'&&!(view.getUint8(20)&2))return [1+bits(24,16777215),1+bits(27,16777215)];
  }
  return [];
}
export function board(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  return canvas;
}
export function png(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(data=>data?resolve(data):
    reject(new Error('This device could not make a PNG. Try a smaller sheet.')),'image/png'));
}
export async function prepare(blob,expected){
  ensure(blob.size>=32&&blob.size<=16*1024*1024,imageError);
  let w,h,image;
  try{
    [w,h]=dimensions(await blob.arrayBuffer(),!!expected);
    ensure(w&&h&&w<=12000&&h<=12000&&w*h<=26_000_000,imageError);
    image=await createImageBitmap(blob);
  }catch{throw new Error(imageError)}
  try{
    ensure(Math.max(w,h)===Math.max(image.width,image.height)&&w*h===image.width*image.height,imageError);
    if(expected)ensure(image.width===expected.width&&image.height===expected.height,'A picture no longer matches this take.');
    const scale=Math.min(1,1280/Math.max(w,h));
    const width=Math.max(1,Math.round(image.width*scale)),height=Math.max(1,Math.round(image.height*scale));
    const canvas=board(width,height),ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,width,height);
    const bytes=await png(canvas);
    return {width,height,canvas,png:bytes,size:bytes.size};
  }finally{image.close()}
}
export async function prepareAll(files,kept,progress,expected){
  const result=[];
  for(const [i,file] of files.entries()){
    progress(i+1,files.length);
    const picture=await prepare(file,expected?.[i]);
    result.push(picture);
    checkPictures([...kept,...result]);
  }
  return result;
}
export function draw(ctx,t,row,pictures,w=t.width,h=t.height){
  const pic=pictures[row.source];
  ctx.drawImage(pic.canvas,...bounds(w,h,pic.width,pic.height,row,t.fit));
}
export function sheet(t,pictures,size){
  const map=spriteMap(t,size),canvas=board(map.width,map.height),ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  for(const [i,row] of t.exposures.entries()){
    const {x,y,w,h}=map.poses[i];
    ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    draw(ctx,t,row,pictures,w,h);
    ctx.restore();
  }
  return canvas;
}
