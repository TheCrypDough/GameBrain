// Dedicated process for a private first visit. Never import the normal
// provider configuration before removing inherited Studio settings.
import { execFile } from 'node:child_process';
import { lstat,mkdir,realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const options=process.argv.slice(2);
if(options.length>1||options.length===1&&options[0]!=='--media'){
  throw new Error('Start with npm run tour or npm run tour -- --media.');
}
const root=await realpath(fileURLToPath(new URL('..',import.meta.url)));
const directory=join(root,'.gamebrain-tour');
await mkdir(directory,{recursive:true,mode:0o700});
const info=await lstat(directory);
if(info.isSymbolicLink()||!info.isDirectory()||await realpath(directory)!==directory)
  throw new Error('Use a checkout with its own .gamebrain-tour folder.');
for(const name of Object.keys(process.env)){
  if(/^(?:GAMEBRAIN_|OPENBOT_|OLLAMA_|LMSTUDIO_|GOOGLE_|GEMINI_|OPENAI_|ANTHROPIC_|HIGGSFIELD_|ELEVENLABS_|TRIPO_|STATE_DIRECTORY$)/i.test(name))delete process.env[name];
}
Object.assign(process.env,{GAMEBRAIN_DATA_DIR:directory,GAMEBRAIN_MISSION_DISPATCH:'0',GAMEBRAIN_PORT:'0',
  OPENBOT_AUTOMATION_DIR:join(directory,'offline-agents')});
if(options[0]==='--media'){
  try{
    for(const tool of ['ffmpeg','ffprobe']){
      const {stdout}=await promisify(execFile)(tool,['-version'],{timeout:5000,windowsHide:true});
      if(!stdout.startsWith(tool+' version '))throw new Error('Check '+tool);
    }
    process.env.GAMEBRAIN_LOCAL_FFMPEG='1';
  }catch{
    console.log('FFmpeg or ffprobe is unavailable. Starting with the playable scene and sprite preview.');
  }
}
console.log('GameBrain tour · separate projects in .gamebrain-tour · no automatic missions');
console.log('Open the local address and choose Studio. Enter the key in your browser only. Press Ctrl+C here to stop.');
const {startStudio}=await import('../src/studio-server.mjs');
await startStudio({tour:true});
