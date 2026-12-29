import {pack,unpack,maxFile} from '../light-table/file.mjs';
import {pose} from '../light-table/sequence.mjs';
import {size} from './subjects.mjs';

const ceiling=8192;
export const limit=maxFile+ceiling+4;

// Prefix the private version choices once, without putting notes in URLs,
// request headers, exported frames, filenames or managed picture bytes.
export function encodeDesign(info,pictures){
  const bytes=new TextEncoder().encode(JSON.stringify(info));
  if(!bytes.length||bytes.length>ceiling)throw new Error('Shorten the view notes.');
  const length=new DataView(new ArrayBuffer(4));length.setUint32(0,bytes.length);
  const plan={screen:'square',fps:24,fit:'contain',rows:pictures.map((_,i)=>pose(i))};
  return new Blob([length,bytes,pack({plan,pictures})],{type:'application/octet-stream'});
}

export async function decodeDesign(blob){
  if(blob.size>limit||blob.size<6)throw new Error('Check the drawing size.');
  const first=await blob.slice(0,4).arrayBuffer();
  const end=new DataView(first).getUint32(0)+4;
  if(end>ceiling+4||end>=blob.size)throw new Error('Check the drawing notes.');
  const json=new TextDecoder('utf-8',{fatal:true}).decode(await blob.slice(4,end).arrayBuffer());
  return {meta:JSON.parse(json),media:blob.slice(end)};
}

export async function layers(media,order){
  const {plan,pictures}=await unpack(media);
  const {rows}=plan;
  if(rows.length!==order.length||plan.screen!=='square'||plan.fps!==24||plan.fit!=='contain')
    throw new Error('Check the three images and ink layers.');
  return rows.map((row,i)=>{
    const picture=pictures[row.source];
    if(row.hold!==2||row.x!==0||row.y!==0||row.zoom!==100||
      order[i]==='ink'&&(picture.width!==size||picture.height!==size))
      throw new Error('Check the original dimensions of the ink layer.');
    return picture;
  });
}
