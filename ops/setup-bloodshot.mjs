// Explicit, per-user install. No shell profiles, sudo, service edits or
// automatic execution of an existing installation.
import {createHash,verify} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {chmod,copyFile,lstat,mkdir,mkdtemp,open,realpath,rename,rm,statfs,writeFile} from 'node:fs/promises';
import {availableParallelism,homedir,tmpdir} from 'node:os';
import {dirname,isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkBloodshot,interruptible} from './check-bloodshot.mjs';

// https://github.com/anomalyco/bloodshot/releases/tag/v0.1.1
// Signature over the release digest, with the public key distributed at
// https://anoma.ly/release/bloodshot/cli/stable/install
const cli={
  name:'bloodshot-0.1.1-linux-x64.tar.gz',bytes:10185789,
  base:'https://github.com/anomalyco/bloodshot/releases/download/v0.1.1/',
  sha:'81e318b5fcd81b150e132d4a982801979933cabb27cb2b17d537fe5045decb1f',
  signature:'BV5/MoJjodri7PIazMIMkqUOeo2zpM4eFRQthLUtHkk0d+gcssR/essMZPl53yWOFbx11AGZDe5HpQKXkK5zBg=='
};
const key='MCowBQYDK2VwAyEADoTMBoPWXhP5a4iUct2A9AMmT5CtHwMiD+sE/iui2Wg=';
// Matched the FFmpeg release signature from FCF986EA15E6E293A5644F10B4322F04D67658D8.
const source={
  name:'ffmpeg-8.1.4.tar.xz',bytes:11782376,base:'https://ffmpeg.org/releases/',
  sha:'8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac'
};

export function setupOptions(args){
  let build=false,offline;
  for(const arg of args){
    if(arg==='--build-ffmpeg'&&!build)build=true;
    else if(arg.startsWith('--offline=')&&!offline&&isAbsolute(arg.slice(10))&&!/[\0\r\n]/u.test(arg))
      offline=arg.slice(10);
    else throw Error('Run npm run setup:bloodshot with optional -- --build-ffmpeg and --offline=/absolute/folder');
  }
  return {build,offline};
}

export function signedRelease(sha){
  return sha===cli.sha&&verify(null,Buffer.from('anomaly.bloodshot.linux-artifact.v1\n'+sha+'\n'),
    {key:Buffer.from(key,'base64'),type:'spki',format:'der'},Buffer.from(cli.signature,'base64'));
}

async function readBundle(spec,offline,signal){
  const invalid=()=>Error('Check the size and SHA-256 of '+spec.name+' against the pinned release.');
  const bytes=Buffer.alloc(spec.bytes);
  let offset=0;
  const read=async stream=>{
    for await(const chunk of stream){
      signal.throwIfAborted();
      if(chunk.length>bytes.length-offset)throw invalid();
      bytes.set(chunk,offset);
      offset+=chunk.length;
    }
  };
  if(offline){
    const file=join(offline,spec.name);
    const info=await lstat(file).catch(()=>null);
    if(!info?.isFile()||info.size!==spec.bytes)throw invalid();
    const handle=await open(file,'r');
    try{await read(handle.createReadStream({autoClose:false}));}
    finally{await handle.close();}
  }else{
    const response=await fetch(spec.base+spec.name,{signal:AbortSignal.any([signal,AbortSignal.timeout(120000)])})
      .catch(()=>{throw Error('Cannot fetch '+spec.name+'. Check network access or use --offline=/absolute/folder.');});
    if(!response.ok||!response.body||!response.url.startsWith('https://')){
      await response.body?.cancel();
      throw Error('Unable to retrieve '+spec.name+'. Use --offline=/absolute/folder to supply the release.');
    }
    await read(response.body);
  }
  const sha=createHash('sha256').update(bytes).digest('hex');
  if(offset!==bytes.length||sha!==spec.sha||(spec===cli&&!signedRelease(sha)))throw invalid();
  return bytes;
}

function extract(cwd,bytes,ffmpeg=false){
  // Only the verified archives reach tar. Skip inherited TAR_OPTIONS and
  // user shell settings, including for the decompressor.
  execFileSync('/usr/bin/tar',[ffmpeg?'-xJf':'-xzf','-','--no-same-owner','--no-same-permissions'],
    {cwd,input:bytes,env:{PATH:'/usr/bin:/bin'},timeout:60000,stdio:['pipe','ignore','ignore']});
}

function compile(cwd,file,args,stop){
  const env={HOME:cwd,TMPDIR:cwd,LC_ALL:'C',PATH:process.env.PATH.split(':').filter(isAbsolute).join(':')};
  for(const name of ['PKG_CONFIG_PATH','CPATH','LIBRARY_PATH','LD_LIBRARY_PATH']){
    if(process.env[name])env[name]=process.env[name].split(':').filter(isAbsolute).join(':');
  }
  const signal=AbortSignal.any([stop,AbortSignal.timeout(1800000)]);
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    // Build tools fork compilers. Reap the group before clearing the staging folder.
    const child=spawn(file,args,{cwd,env,detached:true,stdio:'ignore'});
    const end=()=>{if(child.pid)try{process.kill(-child.pid,'SIGKILL');}catch{}};
    signal.addEventListener('abort',end,{once:true});
    child.on('error',()=>{});
    child.on('close',code=>{
      signal.removeEventListener('abort',end);
      if(code===0&&!signal.aborted)resolve();
      else reject(Error('FFmpeg '+file+' failed. Check the C compiler, GNU make, NASM, pkg-config, x264 and zlib development files.'));
    });
  });
}

// Only the verified release is inspected. A separate FFmpeg build can
// provide these four versioned libraries, but GLU is still needed on Linux.
export function runtimeHint(report,build){
  const missing=new Set([...report.matchAll(/^\s*([\w.-]+) => not found\s*$/gmu)].map(m=>m[1]));
  const required=['libavcodec.so.62','libavformat.so.62','libavutil.so.60','libswscale.so.9'];
  const help=[];
  if(missing.has('libGLU.so.1'))help.push('Install the Linux GLU runtime (libGLU.so.1).');
  if(!build&&required.some(file=>missing.has(file)))
    help.push('Bloodshot needs FFmpeg 8 libraries. Use npm run setup:bloodshot -- --build-ffmpeg to keep a private copy.');
  return help.join(' ');
}

function inspectRuntime(executable,build){
  let report;
  const paths=(process.env.LD_LIBRARY_PATH??'').split(':').filter(isAbsolute).join(':');
  try{
    report=execFileSync('/usr/bin/ldd',[executable],{timeout:8000,encoding:'utf8',maxBuffer:65536,
      env:{PATH:'/usr/bin:/bin',LC_ALL:'C',LD_LIBRARY_PATH:paths},stdio:['ignore','pipe','ignore']});
  }catch{return;} // The real render check still runs on hosts without ldd.
  const help=runtimeHint(report,build);
  if(help)throw Error(help);
}

async function localFFmpeg(stage,root,offline,signal,report){
  const sourceDir=join(stage,'ffmpeg-8.1.4');
  const bytes=await readBundle(source,offline,signal);
  extract(stage,bytes,true);
  report('Verified FFmpeg 8.1.4. Compiling a private copy with x264. This can take several minutes.');
  await compile(sourceDir,'./configure',['--disable-doc','--disable-debug','--disable-static','--enable-shared',
    '--disable-network','--disable-autodetect','--enable-zlib','--disable-ffplay','--disable-avdevice',
    '--enable-gpl','--enable-libx264'],signal);
  await compile(sourceDir,'make',['-j'+Math.min(4,availableParallelism())],signal);
  await mkdir(join(root,'lib'),{mode:0o700});
  for(const name of ['libavcodec.so.62','libavfilter.so.11','libavformat.so.62','libavutil.so.60','libswresample.so.6','libswscale.so.9'])
    await copyFile(join(sourceDir,name.split('.')[0],name),join(root,'lib',name));
  for(const name of ['ffmpeg','ffprobe'])await copyFile(join(sourceDir,name),join(root,'bin',name));
  for(const name of ['LICENSE.md','COPYING.GPLv2','COPYING.LGPLv2.1'])
    await copyFile(join(sourceDir,name),join(root,'FFmpeg-'+name));

  await writeFile(join(root,'bloodshot'),'#!/bin/sh\nset -eu\n'+
    'd=$(cd -P "$(dirname "$0")" && pwd -P)\n'+
    'export PATH="$d/bin:/usr/bin:/bin"\n'+
    'export LD_LIBRARY_PATH="$d/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\n'+
    'exec "$d/bin/bloodshot" "$@"\n',{flag:'wx',mode:0o700});
}

async function location(data,build){
  if(!isAbsolute(data)||/[:\x00-\x1f\x7f]/u.test(data))throw Error('Use an absolute, single-line XDG_DATA_HOME without a colon.');
  let current=join(data,'.');
  for(const part of ['','gamebrain','tools','bloodshot']){
    current=join(current,part);
    await mkdir(current,{recursive:true,mode:0o700});
    const info=await lstat(current);
    if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o022)||await realpath(current)!==current)
      throw Error('Use an owner-controlled XDG data directory and GameBrain tools folder without symlinks.');
  }
  return join(current,'0.1.1-linux-x64'+(build?'-ffmpeg-8.1.4':''));
}

async function requireEmptyPath(target){
  const found=await lstat(target).catch(error=>{if(error.code!=='ENOENT')throw error;});
  if(found)throw Error('Kept the existing installation. Use npm run check:bloodshot with your trusted executable.');
}

export async function installBloodshot({build,offline},signal,report=console.log){
  if(process.platform!=='linux'||process.arch!=='x64'||process.getuid()===0)
    throw Error('Run setup as a regular user on x86-64 Linux or inside Ubuntu WSL. For an existing renderer use npm run check:bloodshot.');
  const target=await location(process.env.XDG_DATA_HOME||join(homedir(),'.local','share'),build);
  await requireEmptyPath(target);
  const parent=dirname(target);
  const {bsize,bavail}=await statfs(parent);
  if(bsize*bavail<(build?800:64)*1024*1024)throw Error('Make room in the user data directory for the private install.');
  const archive=await readBundle(cli,offline,signal);
  signal.throwIfAborted();
  report('Verified the Bloodshot 0.1.1 Linux release and its signature.');
  const stage=await mkdtemp(join(parent,'.install-'));
  try{
    const root=join(stage,'release');
    const bin=build?join(root,'bin'):root;
    await mkdir(bin,{recursive:true,mode:0o700});
    extract(bin,archive);
    await chmod(join(bin,'bloodshot'),0o700);
    inspectRuntime(join(bin,'bloodshot'),build);
    if(build)await localFFmpeg(stage,root,offline,signal,report);
    signal.throwIfAborted();
    report('Checking the staged renderer with a temporary edit.');
    await checkBloodshot({host:{executable:join(root,'bloodshot')}},report,tmpdir(),signal);
    await requireEmptyPath(target);
    signal.throwIfAborted();
    await rename(root,target);
    return join(target,'bloodshot');
  }finally{
    await rm(stage,{recursive:true,force:true,maxRetries:3});
  }
}

if(fileURLToPath(import.meta.url)===process.argv[1]){
  try{
    const options=setupOptions(process.argv.slice(2));
    const executable=await interruptible(signal=>installBloodshot(options,signal));
    const quoted="'"+executable.replaceAll("'","'\\''")+"'";
    console.log('Installed for your account. Run the Linux tour from this checkout.');
    console.log('npm run tour -- --media --bloodshot='+quoted);
    console.log('For your own Studio set GAMEBRAIN_LOCAL_FFMPEG=1 and GAMEBRAIN_BLOODSHOT='+quoted);
  }catch(error){
    console.error(error.code?'Check the Linux tools directory, archive, tar with xz support and available space.':error.message);
    process.exitCode=1;
  }
}
