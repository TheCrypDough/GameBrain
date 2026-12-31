import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {lstatSync} from 'node:fs';
import {readFile} from 'node:fs/promises';

// Read-only allowlist. Check every byte before the browser executes a local
// module. Opening a project must never install a model or contact a CDN.
export const version='1.5.0';
export const poseModel='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
export const posePackage='https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-'+version+'.tgz';
export const integrity='xO/MMBsBGxJAdFMWOh4B95tPC4sP1p7qIYL3M3Is69r/h7/Vc0dfYAj4+MQRXQDG8TwwPzflgldiH/2FGrX6EQ==';
export const components={
  'vision_bundle.mjs':[168229,'841243fae6e875aabc14ee1578edb8ca3eb718aaa2914685dedb9ad198a5e43e'],
  'vision_wasm_module_internal.js':[345266,'359a23ccd39f2f4184bc5938d5788c859eff7f0760c36dc29b5facc3522210c8'],
  'vision_wasm_module_internal.wasm':[13793942,'9551169cf8ba633aef26ce709ec4fc9084540b119706440f66ce8f967418cf1a'],
  'pose.task':[5777746,'59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'],
  LICENSE:[12331,'8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8'],
  NOTICE:[1385978,'44210917e6f97ec62d50fdf5910325779fa61b3007cbeaf688476ebeffd043db']
};
export function poseHome(env=process.env,win=process.platform==='win32',home=homedir()){
  const local=win?(env.LOCALAPPDATA||join(home,'AppData','Local')):(env.XDG_DATA_HOME||join(home,'.local','share'));
  const root=env.GAMEBRAIN_POSE_TOOLS||join(local,win?'GameBrain':'gamebrain','tools','pose-vision',version);
  if(!isAbsolute(root))throw new Error('Choose an absolute directory for pose tools.');
  return root;
}
export function validateComponent(name,bytes){
  if(!Object.hasOwn(components,name))return false;
  const [length,hash]=components[name];
  return bytes.length===length&&createHash('sha256').update(bytes).digest('hex')===hash;
}
function present(dir,name){
  const info=lstatSync(join(dir,name),{throwIfNoEntry:false});
  return info?.isFile()&&info.size===components[name][0];
}
export function installedPose(){
  try{
    const dir=poseHome();
    if(Object.keys(components).every(k=>present(dir,k)))return dir;
  }catch{/* Optional. A sample still works without a detector. */}
  return null;
}
export async function poseComponent(dir,name){
  if(!dir||!Object.hasOwn(components,name)||!present(dir,name))return null;
  const bytes=await readFile(join(dir,name));
  return validateComponent(name,bytes)?bytes:null;
}
