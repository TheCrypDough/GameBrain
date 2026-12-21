import { homedir } from 'node:os';
import { join,isAbsolute } from 'node:path';
import { readFileSync,statSync } from 'node:fs';

export function reconstructionTools(env=process.env,win=process.platform==='win32',home=homedir()){
  const local=win?(env.LOCALAPPDATA||join(home,'AppData','Local')):(env.XDG_DATA_HOME||join(home,'.local','share'));
  const root=env.GAMEBRAIN_RECONSTRUCTION_TOOLS||join(local,win?'GameBrain':'gamebrain','tools','reconstruction');
  if(!isAbsolute(root))throw new Error('Choose an absolute directory for reconstruction tools.');
  return {root,marker:join(root,'gamebrain-reconstruction.json'),
    python:join(root,'python',...(win?['Scripts','python.exe']:['bin','python'])),
    brush:join(root,win?'brush_app.exe':'brush_app'),
    brushHash:win?'37e46cbf808b9983dd15a5f9a25328dbe43e7e06d53c4f59fbeaeb10e3a5b34a':
      '13d28ee06a388bc4e987774e890b594d60a75bba26064e82b4ee338a78f158a4'};
}
export function installedReconstructionTools(){
  try{
    const t=reconstructionTools();
    const info=JSON.parse(readFileSync(t.marker,'utf8'));
    if(info.format===1&&info.installed===true&&info.brush==='0.3.0'&&info.pycolmap==='4.2.1'&&
       statSync(t.python).isFile()&&statSync(t.brush).isFile())return t;
  }catch{/* Optional. No Python process or network request on startup. */}
  return null;
}
