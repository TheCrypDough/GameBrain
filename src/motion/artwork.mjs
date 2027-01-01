import {StudioError} from '../studio-fields.mjs';

// Accept still PNGs and common sequential or progressive JPEGs only. The
// browser decodes the exact pinned file, after size and header inspection.
export function dimensions(bytes,type){
  if(type==='image/png'){
    if(bytes.length<33)return;
    for(let pos=8;pos+12<=bytes.length;){
      const n=bytes.readUInt32BE(pos),tag=bytes.toString('ascii',pos+4,pos+8);
      if(n>bytes.length-pos-12||tag==='acTL')return;
      if(tag==='IDAT')return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
      pos+=n+12;
    }
  }
  if(type!=='image/jpeg')return;
  let pos=2;
  while(pos+9<bytes.length){
    if(bytes[pos++]!==255)return;
    while(bytes[pos]===255)pos++;
    if(pos+8>=bytes.length)return;
    const tag=bytes[pos++],n=bytes.readUInt16BE(pos);
    if(n<2||n>bytes.length-pos||tag===218)return;
    if(tag===192||tag===193||tag===194)return [bytes.readUInt16BE(pos+5),bytes.readUInt16BE(pos+3)];
    pos+=n;
  }
}
export async function artwork(studio,p,libraryFiles,id){
  const item=studio.images(p).find(image=>image.id===id);
  return readArtwork(item,libraryFiles);
}
export async function readArtwork(item,libraryFiles){
  if(!item||!libraryFiles)throw new StudioError('Pin the same PNG or JPEG on this project.',409);
  const bytes=await libraryFiles.readImage(item);
  const [w,h]=dimensions(bytes,item.preview)||[];
  if(!(w&&h&&w<=8192&&h<=8192&&w*h<=16777216))
    throw new StudioError('Use a still PNG or JPEG up to 16 megapixels and 8192 pixels on each side.',409);
  return {bytes,type:item.preview};
}
