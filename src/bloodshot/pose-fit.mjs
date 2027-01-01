import {bloodshotRelease} from './release.mjs';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,rm,statfs,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {regularFile} from '../studio-files.mjs';
import {runPreviewCommand} from './preview.mjs';
import {observations,styles,wave} from './pose-take.mjs';

const invalid=()=>new StudioError('Review one visible performer over two to eight seconds.');
const failed=()=>new StudioError('Could not fit this move. Use Bloodshot 0.1.1 or 0.1.2. Try a steadier, full-body view.',409);
const MiB=1024*1024;
async function output(dir,name,max){
  const {handle,info}=await regularFile(join(dir,'result',name));
  try{
    if(info.size<32||info.size>max)throw failed();
    const bytes=await handle.readFile();
    if(bytes.length!==info.size)throw failed();
    return bytes;
  }finally{await handle.close();}
}

function verifyRig(glb,frames,fps){
  if(glb.toString('ascii',0,4)!=='glTF'||glb.readUInt32LE(4)!==2||glb.readUInt32LE(8)!==glb.length||
     glb.toString('ascii',16,20)!=='JSON')throw failed();
  const g=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  if(g.buffers?.length!==1||g.buffers[0].uri!=null||g.images?.length||g.animations?.length!==1||
     g.skins?.length!==1||g.skins[0].joints?.length!==21||!g.animations[0].samplers?.length)throw failed();
  for(const item of g.animations[0].samplers){
    const timeline=g.accessors[item.input];
    if(timeline.count!==frames||timeline.min[0]!==0||Math.abs(timeline.max[0]-(frames-1)/fps)>.00001)throw failed();
  }
}

function prepare(fields){
  if(!Object.hasOwn(styles,fields.style))throw invalid();
  let data;
  try{data=JSON.parse(fields.take);}catch{throw invalid();}
  const {fps,width,height,frames}=data??{};
  const take={fps,width,height,frames};
  let input;
  try{input=observations(take);}catch{throw invalid();}
  const sample=JSON.stringify(take)===JSON.stringify(wave());
  const keep=fields.keep!==undefined;
  const title=fields.title?.trim();
  if(keep?(!title||title.length>100||!/^[a-f0-9]{64}$/u.test(fields.keep)):title!==undefined)throw invalid();
  return {input,keep,title,sample};
}

export function performanceJob(host,{scratchRoot,libraryFiles}){
  return async({store,p,fields,check,response})=>{
    const {input,keep,title,sample}=prepare(fields);
    if(keep&&!libraryFiles)throw new StudioError('Enable Library storage to keep a take.',409);
    const {style}=fields,frames=input.frames.length,fps=input.fps;
    const flags=style==='steady'?['--steady','--ground']:style==='ground'?['--ground']:[];
    const controller=new AbortController(),{signal}=controller;
    const stop=()=>controller.abort();
    const current=()=>{check();signal.throwIfAborted();if(response.destroyed)throw failed();};
    let dir;
    response.once('close',stop);
    try{
      current();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      const {bsize,bavail}=await statfs(scratchRoot);
      if(bsize*bavail<64*MiB)throw new StudioError('Free 64 MiB on the Studio host to fit this move.',409);
      dir=await mkdtemp(join(scratchRoot,'bloodshot-'));
      await writeFile(join(dir,'move.json'),JSON.stringify(input),{flag:'wx',mode:0o600,signal});
      const run=(args,ms)=>runPreviewCommand(host,dir,args,signal,ms);
      current();
      const release=bloodshotRelease(await run(['--version'],10000));
      if(!release)throw failed();
      const status=JSON.parse(await run(['performance','mocap','move.json','-o','result',...flags],60000));
      current();
      if(status.ok!==true||status.frames!==frames||status.fps!==fps)throw failed();
      const glb=await output(dir,'capture.glb',3*MiB);
      verifyRig(glb,frames,fps);
      const digest=createHash('sha256').update(glb).digest('hex');
      current();
      if(keep){
        if(digest!==fields.keep)throw new StudioError('The move changed. Preview it again before keeping this take.',409);
        const [saved]=await libraryFiles.retainGeneratedSet([{filename:'performance.glb',bytes:glb}],([file])=>{
          current();
          return [store.library.keepPerformance(p,{title,frames,fps,release,style:styles[style],sample},file)];
        });
        return saved;
      }
      const bvh=await output(dir,'capture.bvh',MiB);
      const fit=JSON.parse(await output(dir,'fit.json',MiB));
      const {projected_px:projection,detector_residual_px:residual}=fit;
      if(!bvh.toString('ascii').includes('Frames: '+frames+'\n')||fit.fps!==fps||fit.frames!==frames||
         projection.length!==frames||!Number.isFinite(residual.median)||!Number.isFinite(residual.p90)||
         !projection.every(row=>row.length===18&&row.every(v=>v.length===2&&v.every(Number.isFinite))))throw failed();
      current();
      return {glb:glb.toString('base64'),bvh:bvh.toString('base64'),projection,residual,digest,frames,fps,release};
    }catch(error){
      if(!response.destroyed)throw error instanceof StudioError?error:failed();
    }finally{
      response.off('close',stop);
      if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3});
    }
  };
}
