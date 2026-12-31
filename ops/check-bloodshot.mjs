// Exercise the same render, media and sound checks as Studio without
// opening a Studio, loading a project or accepting a user media path.
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewHost} from '../src/bloodshot/host.mjs';
import {projectFile} from '../src/bloodshot/project.mjs';
import {runPreviewCommand,verifyMovie} from '../src/bloodshot/preview.mjs';
import {readEnvelope} from '../src/bloodshot/pulse.mjs';
import {soundEnvelope} from '../src/bloodshot/sound-envelope.mjs';
import {tourOptions} from './tour-tools.mjs';

export function checkSettings(args,env){
  if(!args.length){
    const host=previewHost(env.GAMEBRAIN_BLOODSHOT,env.GAMEBRAIN_BLOODSHOT_WSL,env.GAMEBRAIN_BLOODSHOT_WSL_USER);
    if(host)return {host,ffmpeg:env.GAMEBRAIN_FFMPEG,ffprobe:env.GAMEBRAIN_FFPROBE};
  }else if(args.every(flag=>/^--bloodshot(?:-wsl|-user)?=/u.test(flag))){
    try{
      const {bloodshot}=tourOptions(['--media',...args]);
      if(bloodshot)return {host:bloodshot};
    }catch{}
  }
  throw Error('Choose one trusted Bloodshot executable. Use --bloodshot=/absolute/path/to/bloodshot or set GAMEBRAIN_BLOODSHOT.'+
    (process.platform==='win32'?' On Windows include --bloodshot-wsl=Ubuntu and --bloodshot-user=your_linux_user or the matching WSL settings.':''));
}

// Keep the CLI alive long enough for detached render groups and scratch
// files to be reaped even when a terminal is closed mid-check.
export async function interruptible(action){
  const cancel=new AbortController();
  const stop=()=>cancel.abort();
  const events=['SIGINT','SIGTERM','SIGHUP'];
  for(const name of events)process.on(name,stop);
  try{
    const answer=await action(cancel.signal);
    cancel.signal.throwIfAborted();
    return answer;
  }catch(error){
    if(cancel.signal.aborted)throw Error('Stopped the Bloodshot check.');
    throw error;
  }finally{
    for(const name of events)process.off(name,stop);
  }
}

export async function checkBloodshot({host,ffmpeg='ffmpeg',ffprobe='ffprobe'},report,root=tmpdir(),stop){
  const dir=await mkdtemp(join(root,'bloodshot-'));
  let hint='Check access to your temporary folder.';
  try{
    const timeout=AbortSignal.timeout(100000);
    const signal=stop?AbortSignal.any([timeout,stop]):timeout;
    const run=(args,limit=15000)=>runPreviewCommand(host,dir,args,signal,limit);
    const command=async args=>JSON.parse(await run(args));
    const expect=ok=>{if(!ok)throw Error(hint);};
    hint='Check the executable, its runtime libraries and the required Bloodshot version 0.1.1.'+
      (host.wsl?' Check the WSL distribution, non-root Linux account and mounted Windows temp folder.':'');
    expect(await run(['--version'])==='bloodshot 0.1.1');
    report('Bloodshot 0.1.1 started'+(host.wsl?' in WSL.':'.'));

    hint='Check local FFmpeg with lavfi, libx264 and AAC on the machine running Studio.';
    await runPreviewCommand({executable:ffmpeg},dir,['-nostdin','-v','error','-n',
      '-f','lavfi','-i','testsrc2=size=320x180:rate=24',
      '-f','lavfi','-i','anoisesrc=d=0.08:r=48000:a=0.2:s=24,adelay=500:all=1,apad',
      '-t','1','-threads','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-ac','2','shot.mp4'],signal,15000);
    report('Local FFmpeg made a one-second picture and sound test.');

    hint='Check project validation and inspection in Bloodshot 0.1.1.';
    const clips=[0,12].map((at,i)=>({id:'shot'+i,src:'source',track:0,at,in:at,duration:12,fit:'contain'}));
    const project=projectFile([320,180],24,[{key:'source',path:'shot.mp4'}],clips,['shot1']);
    await writeFile(join(dir,'cut.json'),JSON.stringify(project),{mode:0o600,flag:'wx'});
    const cut=await command(['project','validate','cut.json']);
    expect(cut.ok&&cut.frames===24&&cut.markers?.shot1===12);
    const frame=await command(['project','inspect','cut.json','--at','f13']);
    expect(frame.ok&&frame.revision===cut.revision&&frame.at===13&&frame.active?.[0]?.id==='shot1'&&frame.active[0].source_frame==='13');
    report('The second shot starts at frame 12. Frame 13 matched the source.');

    hint='Check FFmpeg 8.1 or later and its libraries on the Bloodshot host.'+
      (host.wsl?' WSL needs its own copy on the minimal PATH or in a trusted wrapper.':'');
    const receipt=JSON.parse(await run(['project','render','cut.json','--from','f4','--to','f16','-o','review.mp4'],45000));
    expect(receipt.audio===true);
    const range={first:4,until:16,frames:12,fps:24};
    hint='Check local ffprobe and the rendered H.264 video and AAC sound.';
    const handle=await verifyMovie(join(dir,'review.mp4'),receipt,project,range,{executable:ffprobe,signal});
    await handle.close();
    signal.throwIfAborted();
    report('Verified 12 frames at 24 fps with AAC across the edit.');

    hint='The preview rendered. Check Bloodshot audio-keys and its FFmpeg audio decoder.';
    const levels=readEnvelope(await soundEnvelope(command,range,true),12);
    expect(levels&&Math.max(...levels.slice(7,11))>.005&&levels[0]<.005);
    report('Found the sound cue in the rendered movie.');
  }catch{
    if(stop?.aborted)throw Error('Stopped the Bloodshot check.');
    throw Error(hint);
  }finally{
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}

if(fileURLToPath(import.meta.url)===process.argv[1]){
  try{
    const flags=process.argv.slice(2);
    const settings=checkSettings(flags,process.env);
    await interruptible(signal=>checkBloodshot(settings,console.log,tmpdir(),signal));
    console.log('Ready for local previews. Try Special delivery → Title the opening → Render and write.');
    if(flags.length)console.log('For the tour, pass the same options after npm run tour -- --media');
    else if(process.env.GAMEBRAIN_LOCAL_FFMPEG!=='1')console.log('Enable GAMEBRAIN_LOCAL_FFMPEG=1 before starting Studio.');
  }catch(error){
    console.error(error.code?'Check the local temporary folder and available space.':error.message);
    process.exitCode=1;
  }
}
