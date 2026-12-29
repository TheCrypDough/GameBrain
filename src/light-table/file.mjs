import {ensure,whole,limits,timeline} from './sequence.mjs';

const magic='GameBrain Light Table 1\n',headerLimit=16384;
export const maxFile=limits.bytes+magic.length+4+headerLimit;
const format='Open a complete .gbframes file from the Light table.';
export function checkPictures(pictures){
  whole(pictures.length,1,limits.count,'Pictures');
  let pixels=0,bytes=0;
  for(const {width,height,size} of pictures){
    pixels+=whole(width,1,1280,'Width')*whole(height,1,1280,'Height');
    bytes+=whole(size,1,limits.bytes,'Size');
  }
  ensure(pixels<=limits.pixels&&bytes<=limits.bytes,
    'Split this into shorter takes. Keep the prepared pictures below 32 megapixels and 48 MB in total.');
}

// Only normalized image bytes and editing choices travel. No original names,
// source metadata, location, project identity, crew notes or trace layers.
export function pack({plan,pictures}){
  const {fps,screen,fit,exposures}=timeline(plan,pictures.length);
  const rows=exposures.map(({source,hold,x,y,zoom})=>({source,hold,x,y,zoom}));
  const files=pictures.map(({width,height,png})=>({width,height,size:png.size}));
  checkPictures(files);
  const header=new TextEncoder().encode(JSON.stringify({fps,screen,fit,rows,files}));
  ensure(header.length<=headerLimit,format);
  const length=new DataView(new ArrayBuffer(4));length.setUint32(0,header.length);
  return new Blob([magic,length,header,...pictures.map(p=>p.png)],{type:'application/octet-stream'});
}
export async function unpack(blob){
  ensure(blob.size<=maxFile&&blob.size>magic.length+4,format);
  const prefix=await blob.slice(0,magic.length+4).arrayBuffer();
  ensure(new TextDecoder().decode(prefix.slice(0,-4))===magic,format);
  const bytes=new DataView(prefix).getUint32(magic.length);
  let i=prefix.byteLength+bytes;
  ensure(bytes<=headerLimit&&i<blob.size,format);
  let header;
  try{header=JSON.parse(await blob.slice(prefix.byteLength,i).text())}catch{throw new Error(format)}
  ensure(Array.isArray(header?.files)&&Array.isArray(header.rows)&&header.rows.every(v=>v&&typeof v==='object')&&
    header.files.every(v=>v&&typeof v==='object'),format);
  const {files}=header;
  checkPictures(files);
  const {fps,screen,fit,exposures}=timeline(header,files.length);
  const rows=exposures.map(({source,hold,x,y,zoom})=>({source,hold,x,y,zoom}));
  const pictures=files.map(({width,height,size})=>{
    const start=i;i+=size;
    return {width,height,png:blob.slice(start,i,'image/png')};
  });
  ensure(i===blob.size,format);
  return {plan:{fps,screen,fit,rows},pictures};
}
