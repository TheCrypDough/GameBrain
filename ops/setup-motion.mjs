// Run explicitly on a Studio host. Fixed upstream versions, no lifecycle
// scripts, no executable paths extracted from an archive and no overwrite.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,rename,rm,writeFile,lstat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {poseHome,posePackage,poseModel,components,integrity,validateComponent,poseComponent} from '../src/bloodshot/pose-tools.mjs';

if(process.argv.length!==2)throw new Error('Run npm run setup:motion without arguments.');
const root=poseHome();
async function download(url,length){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000)});
  if(!response.ok||!response.body)throw new Error('Cannot download '+url);
  const bytes=Buffer.alloc(length);
  let size=0;
  for await(const chunk of response.body){
    if(size+chunk.length>length)throw new Error('Unexpected download size.');
    bytes.set(chunk,size);
    size+=chunk.length;
  }
  if(size!==length)throw new Error('Incomplete download.');
  return bytes;
}
async function install(){
  const bundle=await download(posePackage,19119284);
  if(createHash('sha512').update(bundle).digest('base64')!==integrity)throw new Error('Unrecognized vision package.');
  await mkdir(dirname(root),{recursive:true,mode:0o700});
  const tmp=await mkdtemp(join(dirname(root),'.pose-'));
  try{
    for(const name of Object.keys(components)){
      const entry='package/'+(name.startsWith('vision_wasm_')?'wasm/':'')+name;
      const bytes=name==='pose.task'?await download(poseModel,components[name][0]):
        execFileSync('tar',['-xzOf','-',entry],{input:bundle,windowsHide:true,timeout:30000,maxBuffer:16*1024*1024});
      if(!validateComponent(name,bytes))throw new Error('Incorrect component '+name);
      await writeFile(join(tmp,name),bytes,{flag:'wx',mode:0o600});
    }
    await rename(tmp,root);
  }finally{
    await rm(tmp,{recursive:true,force:true,maxRetries:3});
  }
}

const found=await lstat(root).catch(error=>{if(error.code!=='ENOENT')throw error;});
if(!found)await install();
else{
  if(!found.isDirectory())throw new Error('Choose a separate GAMEBRAIN_POSE_TOOLS directory.');
  for(const name of Object.keys(components))if(!await poseComponent(root,name))
    throw new Error('Existing files differ. Keep them and select a new GAMEBRAIN_POSE_TOOLS directory.');
}
console.log('Verified local MediaPipe Pose Landmarker in '+root+'. Reopen Capture a performance.');
