// Explicit host setup only. No models or Python wheels are bundled in Studio.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { modelUrl,photoTools,weightHash,weightSize } from '../src/splats/tools.mjs';

if(process.argv.length!==2)throw new Error('Run npm run setup:splats without arguments.');
const {root,python}=photoTools();
const choices=[];
if(existsSync(python))choices.push([python]);
const found=spawnSync('uv',['python','find','3.12'],{windowsHide:true,timeout:10000,encoding:'utf8'});
if(found.status===0&&found.stdout.trim())choices.push([found.stdout.trim()]);
choices.push(['python3.12'],['py','-3.12'],['python3'],['python']);
const chosen=choices.find(([command,...args])=>spawnSync(command,[...args,'-I','-c',
  'import sys,venv,ensurepip;sys.exit(0 if (3,12)<=sys.version_info[:2]<=(3,14) else 1)'],
  {windowsHide:true,timeout:8000,stdio:'ignore'}).status===0);
if(!chosen)throw new Error('Install Python 3.12 with venv and pip or make Python 3.12 available via uv.');
const [command,...args]=chosen;
const script=fileURLToPath(new URL('./setup-splats.py',import.meta.url));
const result=spawnSync(command,[...args,'-I','-B',script,root,modelUrl,weightHash,String(weightSize)],
  {windowsHide:true,stdio:'inherit'});
if(result.status!==0)process.exitCode=1;
