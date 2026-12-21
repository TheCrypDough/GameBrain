import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Worker} from 'node:worker_threads';
import {stageThreeFiles} from '../environment-three.mjs';
import {playerScript} from '../portable-world.mjs';
import {StudioError} from '../studio-fields.mjs';
import {exportPlan} from '../rooms/transfer.mjs';

const modules=['volume','surface','palette','vox','model','ocean','input','walker','bench','stage','tools','project','scene'];
const read=async name=>(await readFile(new URL(name,import.meta.url),'utf8')).replaceAll('\r\n','\n');
const hash=s=>createHash('sha256').update(s).digest('base64');
let shell,building=false;

// Only audited static source and Three.js are cacheable. Never cache rooms.
async function compile(){
  const scratch=await mkdtemp(join(tmpdir(),'gb-blocks-'));
  try{
    const files=modules.map(n=>[new URL('./'+n+'.mjs',import.meta.url),n+'.mjs']);
    files.push([new URL('../splats/cue.mjs',import.meta.url),'cue.mjs']);
    files.push([new URL('../rooms/frame-budget.mjs',import.meta.url),'frame-budget.mjs']);
    const paths=[];
    await stageThreeFiles(scratch,files,paths);
    const [code,styles,template,license,controls]=await Promise.all([playerScript(scratch,paths),
      read('blocks.css'),read('blocks.html'),readFile(join(scratch,'THREE-LICENSE.txt'),'utf8'),read('project.html')]);
    const js=code.replaceAll('\r\n','\n');
    const policy="base-uri 'none'; form-action 'none'; default-src 'none'; script-src 'sha256-"+
      hash(js)+"'; style-src 'sha256-"+hash(styles)+"'";
    const source=template.replace('__STYLE__',()=>styles).replace('__JS__',()=>js)
      .replace('__POLICY__',()=>policy)
      .replace('__LICENSE__',()=>license.replaceAll('&','&amp;').replaceAll('<','&lt;'));
    return {source,policy,controls};
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:4});}
}

let converting=false;
export async function convert(plan){
  if(converting)throw new StudioError('A set is converting to blocks. Try again in a moment.',409);
  converting=true;
  try{return await build(plan);}finally{converting=false;}
}
function build(plan){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./build.mjs',import.meta.url),{workerData:plan,env:{},execArgv:[]});
    const timer=setTimeout(()=>worker.terminate(),15000);
    let result;
    worker.once('message',data=>{result=data;});
    worker.once('error',reject);
    worker.once('exit',code=>{
      clearTimeout(timer);
      if(code===0&&result)resolve(result);
      else reject(new StudioError('Use a smaller layout with fewer overlapping details.',409));
    });
  });
}

export async function blockPage(input,{studio=false,record,context}={}){
  const plan=exportPlan(input);
  if(!plan.walls.length&&!plan.props.length&&!plan.floors.length)throw new StudioError('Draw a room or add an object first.');
  if(building)throw new StudioError('A set is converting to blocks. Try again in a moment.',409);
  building=true;
  try{
    const data=record??await convert(plan);
    shell??=await compile();
    const payload=JSON.stringify(data).replaceAll('<','\\u003c');
    let html=shell.source.replace('__VOLUME__',()=>payload),policy=shell.policy;
    if(studio){
      policy=policy.replace('script-src ',"script-src 'self' ").replace('style-src ',"style-src 'self' ")+"; connect-src 'self'; media-src 'self'; frame-ancestors 'none'";
      html=html.replace('<meta http-equiv="Content-Security-Policy"','<meta name="studio"')
        .replace('<script id="seed"',()=>shell.controls+'<script id="host" type="application/json">'+
          JSON.stringify(context??null).replaceAll('<','\\u003c')+'</script><script id="seed"')
        .replace(/<\/body><\/html>\s*$/u,'<!--studio-guide--></body></html>');
    }
    return {policy,html:html.trimEnd()};
  }catch(e){
    if(e instanceof StudioError)throw e;
    throw new StudioError('Could not build this workshop. Check the Studio files and try again.',409);
  }finally{building=false;}
}
