import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';

// The only external editor the tour can opt into is a local layout writer.
// Never restore inherited provider, dispatch, path or workspace settings.
export function tourOptions(args){
  const fail=()=>new Error('Try npm run tour -- --open --media --blender. Each flag is optional. To pick Blender use --blender=<absolute path>.');
  let media=false,blender,open=false;
  for(const flag of args){
    if(flag==='--media'&&!media)media=true;
    else if(flag==='--open'&&!open)open=true;
    else if(flag==='--blender'&&!blender)blender='blender';
    else if(flag.startsWith('--blender=')&&!blender){
      const path=flag.slice('--blender='.length);
      if(!isAbsolute(path)||/[\r\n\0]/u.test(path))throw fail();
      blender=path;
    }else throw fail();
  }
  return {media,blender,...(open?{open}:undefined)};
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
