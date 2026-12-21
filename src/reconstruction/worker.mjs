import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp,readFile,writeFile,mkdir,rm,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { photoLimit } from '../splats/photo-worker.mjs';
import { checkSettings,checkReport,sparseCapture,trainingPoints,totalLimit,maxImages } from './coverage.mjs';
import { installedReconstructionTools } from './tools.mjs';

export class ReconstructionError extends Error {}
const script=fileURLToPath(new URL('./solve.py',import.meta.url));
export const setupHelp='On the Studio host, run npm run setup:reconstruction and restart Studio.';
export const presets={
  draft:{title:'Draft',steps:1800,resolution:720,limit:105000},
  detail:{title:'Fine detail',steps:6000,resolution:1080,limit:116000},
  reflective:{title:'View-dependent color',steps:9000,resolution:1280,limit:118000,degree:2}
};
const inputErrors={
  3:'Use a still JPEG, PNG or WebP from 128 pixels to 24 megapixels and up to 3:1.',
  4:'Use the same crop and orientation throughout, with one lens and one aspect ratio.',
  5:'Too few reliable matches. Add overlapping photos taken from different positions, with sharp stationary details.',
  6:'The lens estimate is outside 25–100 degrees. Check the lens and enter its horizontal angle.',
  7:'Keep the camera upright. Mix in level views and avoid rolling the camera.',
  8:'Both end cameras must match and be clearly separated. Check their order or leave the distance empty.',
  10:'Could not place this photo. Try a nearby view with more shared details and the same lens.',
  11:'This photo duplicates a matched view. Choose another position.',
  12:'Choose photos with at most 32 printed markers in each view.'
};
const missing='The workstation could not finish training. Check GPU support and memory. The camera check is still saved.';
const cancelled=()=>new ReconstructionError('Stopped the reconstruction.');
function check(signal){
  if(signal?.aborted)throw cancelled();
}

async function bounded(file,limit){
  const result=await stat(file);
  if(!result.isFile()||!result.size||result.size>limit)throw new Error('The local result was empty or too large.');
  return readFile(file);
}

function run(exe,args,cwd,env,signal,training=false){
  check(signal);
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,args,{cwd,env,stdio:'ignore',windowsHide:true});
    let expired=false;
    const stop=()=>child.kill('SIGKILL');
    const timer=setTimeout(()=>{expired=true;stop();},training?600000:240000);
    signal?.addEventListener('abort',stop,{once:true});
    // Wait for close even after a spawn error or cancellation before reclaiming this directory.
    child.on('error',()=>{});
    child.once('close',code=>{
      clearTimeout(timer);
      signal?.removeEventListener('abort',stop);
      if(signal?.aborted)reject(cancelled());
      else if(expired)reject(new ReconstructionError('Timed out. Try a smaller set or the draft preset.'));
      else if(code===0)resolve();
      else reject(new ReconstructionError(training?missing:inputErrors[code]??setupHelp));
    });
  });
}

async function verifyBrush({brush,brushHash}){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(brush))hash.update(chunk);
  if(hash.digest('hex')!==brushHash)throw new ReconstructionError(setupHelp);
}

async function job(tools,dir,{kind,options,report,points,image,signal}){
  options=checkSettings(options);
  const locate=kind==='locate',targets=kind==='targets',training=kind!=='coverage'&&!locate&&!targets;
  if(training&&!Object.hasOwn(presets,kind))throw new Error('Choose a training preset.');
  const env=Object.fromEntries(['PATH','SystemRoot','WINDIR','HOME','USERPROFILE','LOCALAPPDATA',
    'APPDATA','SYSTEMDRIVE','PROGRAMDATA','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE','LANG','XDG_RUNTIME_DIR']
    .filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
  Object.assign(env,{TEMP:dir,TMPDIR:dir,TMP:dir,OMP_NUM_THREADS:'3',OPENBLAS_NUM_THREADS:'2'});
  if(training||locate||targets)report=checkReport(report,options);
  if(training||locate){
    if(training)await verifyBrush(tools);
    await writeFile(join(dir,'points.dat'),trainingPoints(points,report),{flag:'wx'});
  }
  const indices=training||locate||targets?report.poses.map(p=>p.index):Array.from({length:options.count},(_,i)=>i);
  if(locate)indices.push(maxImages);
  await mkdir(join(dir,'input'));
  let total=0;
  for(const i of indices){
    check(signal);
    const bytes=await image(i);
    total+=bytes?.length;
    if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>photoLimit||total>totalLimit)
      throw new Error('Choose up to 16 MiB per photo and 320 MiB for the set.');
    await writeFile(join(dir,'input',String(i)),bytes,{flag:'wx',mode:0o600});
  }
  const task=locate||targets?{action:kind,report}:training?{action:'prepare',report}:{action:'solve',...options};
  await writeFile(join(dir,'task.json'),JSON.stringify(task),{flag:'wx'});
  await run(tools.python,['-I','-B',script],dir,env,signal);
  if(targets)return {targets:JSON.parse(await bounded(join(dir,'targets.json'),384*1024))};
  if(locate)return {location:JSON.parse(await bounded(join(dir,'location.json'),4*1024*1024))};
  if(!training){
    report=checkReport(JSON.parse(await bounded(join(dir,'report.json'),128*1024)),options);
    const data=await bounded(join(dir,'points.dat'),report.retained*15);
    return {report,ply:sparseCapture(data,report)};
  }
  const {steps,resolution,limit,degree=0}=presets[kind];
  const dest=join(dir,'output');
  await mkdir(dest);
  await run(tools.brush,[join(dir,'source'),'--total-steps',String(steps),'--sh-degree',String(degree),
    '--max-resolution',String(resolution),'--max-splats',String(limit),'--refine-every',degree?'45':'55',
    '--growth-stop-iter',String(degree?7300:Math.floor(steps*.82)),'--export-every',String(steps),
    '--export-path',dest,'--export-name','scene.ply','--seed','15'],dest,env,signal,true);
  const ply=await bounded(join(dest,'scene.ply'),(degree?22:12)*1024*1024).catch(()=>{throw new ReconstructionError(missing);});
  return {report,ply};
}

export function reconstructionWorker(tools=installedReconstructionTools()){
  if(!tools)return null;
  let active=false;
  return async input=>{
    if(active)throw new ReconstructionError('This workstation is reconstructing another place. Try again shortly.');
    check(input.signal);
    active=true;
    try{
      const dir=await mkdtemp(join(tmpdir(),'gb-photo-set-'));
      try{return await job(tools,dir,input);}
      finally{await rm(dir,{recursive:true,force:true,maxRetries:3});}
    }finally{active=false;}
  };
}
