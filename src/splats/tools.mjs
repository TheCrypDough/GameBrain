import { join,isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { readFileSync,statSync } from 'node:fs';

export const depthRevision='4472b7362082ad9968fee890ca0f1e5aca36b93d';
export const weightHash='afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c';
export const weightSize=99060839;
export const modelUrl='https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/'+depthRevision+'/onnx/model.onnx?download=true';

export function photoTools(env=process.env,win=process.platform==='win32',home=homedir()){
  const local=win?(env.LOCALAPPDATA||join(home,'AppData','Local')):(env.XDG_DATA_HOME||join(home,'.local','share'));
  const root=env.GAMEBRAIN_PHOTO_TOOLS||join(local,win?'GameBrain':'gamebrain','tools','photo-depth');
  if(!isAbsolute(root))throw new Error('Choose an absolute directory for the photo tools.');
  const venv=join(root,'python');
  return {root,venv,python:join(venv,...(win?['Scripts','python.exe']:['bin','python'])),
    model:join(root,'depth-anything-v2-small.onnx'),marker:join(root,'gamebrain-depth.json')};
}
export function installedPhotoTools(){
  try{
    const t=photoTools();
    const info=JSON.parse(readFileSync(t.marker,'utf8'));
    if(info.format===1&&info.installed===true&&info.model===weightHash&&statSync(t.python).isFile()&&statSync(t.model).size===weightSize)return t;
  }catch{/* Optional host component. Opening Studio never installs tools. */}
  return null;
}
