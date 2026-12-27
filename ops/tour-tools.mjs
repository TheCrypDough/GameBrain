import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';

// The only external editor the tour can opt into is a local layout writer.
// Never restore inherited provider, dispatch, path or workspace settings.
export function tourOptions(args){
  const fail=()=>new Error('Try npm run tour -- --open --media --blender. To pick local programs use --blender=<absolute path> or --media --render-browser=<absolute path>.');
  const executable=path=>{
    if(!isAbsolute(path)||/[\r\n\0]/u.test(path))throw fail();
    return path;
  };
  let media=false,blender,browser,open=false;
  for(const flag of args){
    if(flag==='--media'&&!media)media=true;
    else if(flag==='--open'&&!open)open=true;
    else if(flag==='--blender'&&!blender)blender='blender';
    else if(flag.startsWith('--blender=')&&!blender)blender=executable(flag.slice('--blender='.length));
    else if(flag.startsWith('--render-browser=')&&!browser)browser=executable(flag.slice('--render-browser='.length));
    else throw fail();
  }
  if(browser&&!media)throw fail();
  return {media,blender,...(browser?{browser}:{}),...(open?{open}:undefined)};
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
