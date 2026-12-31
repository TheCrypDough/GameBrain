import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { previewHost } from '../src/bloodshot/host.mjs';

// Enable local editors only with explicit flags.
// Never restore inherited provider, dispatch, path or workspace settings.
export function tourOptions(args){
  const fail=()=>new Error('Try npm run tour -- --open --media --blender. To pick local programs use --blender=<absolute path> or --media with --render-browser=<absolute path> or --bloodshot=<absolute path>. On Windows supply --bloodshot-wsl=<distro> and --bloodshot-user=<Linux user>.');
  const executable=path=>{
    if(!isAbsolute(path)||/[\r\n\0]/u.test(path))throw fail();
    return path;
  };
  let media=false,blender,browser,open=false;
  const local=new Map();
  for(const flag of args){
    if(flag==='--media'&&!media)media=true;
    else if(flag==='--open'&&!open)open=true;
    else if(flag==='--blender'&&!blender)blender='blender';
    else if(flag.startsWith('--blender=')&&!blender)blender=executable(flag.slice('--blender='.length));
    else if(flag.startsWith('--render-browser=')&&!browser)browser=executable(flag.slice('--render-browser='.length));
    else {
      const match=/^--(bloodshot|bloodshot-wsl|bloodshot-user)=([^\r\n\0]+)$/u.exec(flag);
      if(!match||local.has(match[1]))throw fail();
      local.set(match[1],match[2]);
    }
  }
  const bloodshot=previewHost(local.get('bloodshot'),local.get('bloodshot-wsl'),local.get('bloodshot-user'));
  if((local.size&&!bloodshot)||((browser||bloodshot)&&!media))throw fail();
  return {media,blender,...(bloodshot?{bloodshot}:{}),...(browser?{browser}:{}),...(open?{open}:undefined)};
}

export async function checkBlender(executable){
  if(!executable)return;
  try{
    const {stdout}=await promisify(execFile)(executable,
      ['--background','--factory-startup','--disable-autoexec','--version'],
      {timeout:10000,maxBuffer:65536,windowsHide:true});
    const version=/^Blender (\d+\.\d+(?:\.\d+)?)\b/mu.exec(stdout)?.[1];
    if(version)return {executable,version};
  }catch{}
}
