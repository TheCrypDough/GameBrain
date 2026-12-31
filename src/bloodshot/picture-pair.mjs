import {join,posix} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {inspectionOutput} from './inspect.mjs';

function check(ok){
  if(!ok)throw new StudioError('Studio could not verify both pictures. Reopen this cut and choose the two frames again.',409);
}

// Ask for the same exact pixel regions in both stills. Each patch
// needs its own px prefix. Otherwise Bloodshot uses fractions.
export function frameRegions(width,height){
  const [cols,rows]=width>height?[4,3]:[3,4];
  const patches=[{name:'frame',rect:[0,0,width,height]}];
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const w=width/cols,h=height/rows;
    patches.push({name:'p'+(y*cols+x),rect:[x*w,y*h,(x+1)*w,(y+1)*h]});
  }
  return {cols,rows,patches};
}

const unit=n=>Number.isFinite(n)&&n>=0&&n<=255;
export function readRegions(report,width,height,patches){
  check(report?.width===width&&report.height===height&&report.ren_orig_w===width&&report.ren_orig_h===height&&
    report.resized===false&&Array.isArray(report.patches)&&report.patches.length===patches.length);
  return patches.map(({name,rect},i)=>{
    const region=report.patches[i];
    check(region?.name===name&&Array.isArray(region.rect)&&region.rect.length===4&&
      region.rect.every((n,j)=>n===rect[j])&&[region.ref_luma,region.ren_luma,region.mae].every(unit));
    const color=values=>{
      check(Array.isArray(values)&&values.length===3&&values.every(unit));
      return values.map(Math.round);
    };
    return {a:region.ref_luma,b:region.ren_luma,delta:region.mae,
      colorA:color(region.ref_mean),colorB:color(region.ren_mean)};
  });
}

export async function comparePictures({dir,range,project,command}){
  const [width,height]=project.size;
  check(width===1280&&height===720||width===720&&height===1280);
  const {cols,rows,patches}=frameRegions(width,height);
  const images=[];
  let revision;
  for(const [i,n] of range.pair.entries()){
    const file=i?'after.png':'before.png';
    const receipt=await command(['project','still','cut.json','--at','f'+n,'-o',file]);
    check(receipt?.ok===true&&receipt.frames===1&&receipt.range?.[0]===n&&receipt.range?.[1]===n+1&&
      receipt.size?.[0]===width&&receipt.size?.[1]===height&&receipt.rate===project.rate&&
      receipt.codec==='png'&&receipt.transparent===false&&typeof receipt.out==='string'&&posix.basename(receipt.out)===file&&
      /^[a-f0-9]{64}$/u.test(receipt.revision)&&(!i||revision===receipt.revision));
    revision=receipt.revision;
    const png=await inspectionOutput(join(dir,file),5*1024*1024);
    check(receipt.bytes===png.length&&png.length>=24&&png.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
      png.readUInt32BE(16)===width&&png.readUInt32BE(20)===height);
    images.push(png.toString('base64'));
  }
  const spec=patches.map(({name,rect})=>'px:'+name+':'+rect.join(',')).join(';');
  const report=await command(['measure','compare','before.png','after.png','--json','--patches',spec]);
  const [whole,...regions]=readRegions(report,width,height,patches);
  return {width,height,cols,rows,frames:range.pair,fps:range.fps,images,whole,regions};
}
