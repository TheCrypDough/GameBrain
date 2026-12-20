
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { blenderSceneWriter } from '../blender-scene.mjs';
import { inspectMedia } from '../inspect-media.mjs';
import { StudioError } from '../studio-fields.mjs';
import { bake } from './path.mjs';
import { frameView,stage } from './stage.mjs';

const script=fileURLToPath(new URL('../blender/camera-move.py',import.meta.url));
const dimensions={wide:[768,432],tall:[432,768],square:[640,640],scope:[840,360]};

async function movie(work,take,world,size,check){
  const [width,height]=size,path=join(work,'camera.mp4');
  const child=spawn(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',[
    '-nostdin','-v','error','-protocol_whitelist','pipe','-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,
    '-framerate',String(take.fps),'-i','pipe:0','-map_metadata','-1','-an','-threads','2','-filter_threads','1',
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','15','-preset','veryfast','-movflags','+faststart',path
  ],{cwd:work,windowsHide:true,timeout:120000,killSignal:'SIGKILL',stdio:['pipe','ignore','ignore']});
  const closed=once(child,'close');
  async function* frames() {
    for (const pose of take.samples) {
      check();
      yield Buffer.from(frameView(world,pose,width,height).pixels.buffer);
      await setImmediate();
    }
  }
  try{
    const [[code]]=await Promise.all([closed,pipeline(frames(),child.stdin)]);
    if(code!==0) throw Error('Encoding failed.');
  }catch(error){
    if(child.exitCode===null&&!child.killed)child.kill('SIGKILL');
    await closed.catch(()=>{});
    throw error;
  }
  const {streams}=await inspectMedia(path,{formatWhitelist:'mov'});
  const [video]=streams;
  if(streams.length!==1||video.codec!=='h264'||video.frameRate!==take.fps+'/1'||video.frameCount!==take.samples.length||
    video.width!==width||video.height!==height) throw Error('Unexpected video stream.');
  return {filename:'camera-guide.mp4',bytes:await readFile(path)};
}

// Native work runs only on an explicit authenticated save. A fresh scene is
// assembled from numeric poses. Neither project code nor imported files run.
export function createMoveExporter({executable,encode,scratchRoot,libraryFiles}) {
  if(!libraryFiles||!executable&&!encode)return;
  const writer=executable&&blenderSceneWriter(executable,script);
  let busy=false;
  async function keep({library,projectId,id,stamp,check}){
    if(busy)throw new StudioError('Another camera export is in progress. Try again shortly.',409);
    const moves=library.moves;
    const take=moves.get(projectId,id);
    if(take.stamp!==stamp)throw new StudioError('Open the saved version before exporting.',409);
    const prior=moves.outputs(projectId,id);
    busy=true;
    let work;
    try{
      for(const row of prior) {
        try {await libraryFiles.verify(library.version(row.asset_id,row.id))}
        catch{throw new StudioError('A camera file is missing or changed. Restore the saved files from your Studio backup.',409)}
      }
      check();
      const files=[];
      let blender;
      const data=bake(take.spec),world=stage(take.spec),size=dimensions[take.spec.shape];
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      work=await mkdtemp(join(scratchRoot,'camera-'));
      if(writer&&!prior.some(r=>r.kind==='scene')) {
        const spec=join(work,'move.json'),out=join(work,'move.blend');
        const marks=take.spec.keys.map(key=>key.frame);
        await writeFile(spec,JSON.stringify({data,world,marks,size}),{flag:'wx',mode:0o600});
        blender=await writer(work,out,[spec,out]);
        files.push({filename:'camera-source.blend',bytes:await readFile(out)});
      }
      check();
      if(encode&&!prior.some(r=>r.kind==='guide'))files.push(await movie(work,data,world,size,check));
      check();
      return await libraryFiles.retainGeneratedSet(files,snapshots=>{
        check();
        return moves.pin(projectId,id,stamp,snapshots.map(row=>({...row,blender})),prior.map(row=>row.id));
      });
    }catch(error){
      if(error instanceof StudioError) throw error;
      throw new StudioError('Camera export failed. Check Blender, FFmpeg and free space on the host. No new files were pinned.',409);
    }finally{
      try{if(work)await rm(work,{recursive:true,force:true,maxRetries:3})}
      finally{busy=false}
    }
  }
  keep.tools=[...(writer?['scene']:[]),...(encode?['guide']:[])];
  return keep;
}
