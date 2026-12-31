// Dedicated process for a private first visit. Never import the normal
// provider configuration before removing inherited Studio settings.
import { execFile } from 'node:child_process';
import { lstat,mkdir,realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkBlender,tourOptions } from './tour-tools.mjs';

const {media,blender,browser,bloodshot,open}=tourOptions(process.argv.slice(2));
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
if(media){
  try{
    for(const tool of ['ffmpeg','ffprobe']){
      const {stdout}=await promisify(execFile)(tool,['-version'],{timeout:5000,windowsHide:true});
      if(!stdout.startsWith(tool+' version '))throw new Error('Check '+tool);
    }
    process.env.GAMEBRAIN_LOCAL_FFMPEG='1';
    if(bloodshot){
      process.env.GAMEBRAIN_BLOODSHOT=bloodshot.executable;
      if(bloodshot.wsl){
        process.env.GAMEBRAIN_BLOODSHOT_WSL=bloodshot.wsl.distro;
        process.env.GAMEBRAIN_BLOODSHOT_WSL_USER=bloodshot.wsl.user;
      }
      console.log('Bloodshot selected for local previews. Try Special delivery → Title the opening → Render and write.');
    }
  }catch{
    console.log('FFmpeg or ffprobe is unavailable. Starting with the playable scene and sprite preview.');
  }
}
const editor=await checkBlender(blender);
if(editor)console.log('Blender '+editor.version+' · available for layout and miniature set exports only');
else if(blender)console.log('Blender could not start. Use the playable page, scene or engine kit without the Blender files.');
console.log('GameBrain tour · separate projects in .gamebrain-tour · no automatic missions');
console.log((open?'Opening Studio.':'Open the local address and choose Studio.')+' Enter the key in your browser only. Press Ctrl+C here to stop.');
const {startStudio}=await import('../src/studio-server.mjs');
await startStudio({tour:true,tourBlender:editor?.executable,tourRenderBrowser:browser,open});
