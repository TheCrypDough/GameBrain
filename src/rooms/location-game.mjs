import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {stageThreeFiles} from '../environment-three.mjs';
import {portableWorld} from '../portable-world.mjs';
import {StudioError,required} from '../studio-fields.mjs';

const runtime=['geometry','navigation','daylight','surface','mesh','shell','furnish','world','visit-input',
  'flights','stair-walk','stair-mesh','location-route'];
const modules=[...runtime.map(file=>[file+'.mjs',file+'.mjs']),['location-player.mjs','scene.mjs'],
  ['location-game.html','index.html'],['location-game.css','player.css'],['../portable-data.mjs','portable-data.mjs']];

// Only the virtual set, re-playable controls and chosen public words travel.
// The build record retains the link to the private source inside Studio.
async function renderGame({clean,fields},title,goal){
  const scratch=await mkdtemp(join(tmpdir(),'gb-location-play-'));
  try{
    const paths=[];
    await stageThreeFiles(scratch,modules.map(([file,name])=>[new URL(file,import.meta.url),name]),paths);
    await writeFile(join(scratch,'route.json'),JSON.stringify({clean,fields,title,goal}),{flag:'wx',mode:0o600});
    const output=await portableWorld({directory:scratch,scratch,files:['route.json'],modules:paths});
    return await readFile(join(output,'index.html'));
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:4});}
}

export async function locationGame(p,source,key,input,{store,webBuilds,check,response}){
  if(!webBuilds)throw new StudioError('Enable private web builds on the Studio host.',409);
  if(input.confirm!=='yes')throw new StudioError('Review the full layout, route and player text before building.');
  const label=required(input.label,'Revision name',80);
  const title=required(input.title,'Title on the player',64);
  const goal=required(input.goal,'Player direction',180);
  if(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(title+goal))
    throw new StudioError('Use a single line of plain text for each player field.');
  const routes=store.locationWalks,walk=routes.open(p,source,key);
  if(!walk.marks)throw new StudioError('Save a route that moves at least 1.3 metres from its starting point.');
  const content=await renderGame(walk,title,goal);
  const verify=()=>{
    check();
    if(response.destroyed||routes.open(p,source,key).digest!==walk.digest)throw new StudioError('Reopen the original route.',409);
  };
  verify();
  const reuse=async prior=>{
    if(prior.sha256!==createHash('sha256').update(content).digest('hex'))
      throw new StudioError('That revision has a different game. Choose a new revision name.',409);
    await webBuilds.verify(store.revisionWebBuild(p,prior.id).build);
    verify();
    return prior.id;
  };
  const [prior]=routes.games(p,key,label);
  if(prior)return reuse(prior);
  const concurrent=new Error('Revision already saved');
  try{
    return await webBuilds.assemble([{path:'index.html',content}],build=>{
      verify();
      const saved=routes.keepGame(p,key,label,{...build,locationGame:{walk:key,digest:walk.digest},
        provenance:{source:'location-game',engine:'three',version:1,offlineHtml:true}});
      if(!saved)throw concurrent; // assemble discards this copy before we verify the first one
      return saved;
    });
  }catch(error){
    if(error!==concurrent)throw error;
    return reuse(routes.games(p,key,label)[0]);
  }
}
