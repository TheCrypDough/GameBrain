import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {stageThreeFiles} from '../environment-three.mjs';
import {portableWorld} from '../portable-world.mjs';
import {playerPage} from './player-page.mjs';
import {street} from './plan.mjs';

export const streetModules=['plan.mjs','mesh.mjs','kit.mjs','light.mjs','world.mjs','sound.mjs','map.mjs','player.mjs'];

export async function packageStreet(input,builds,accept){
  const config=street(input);
  const scratch=await mkdtemp(join(tmpdir(),'gb-street-'));
  try {
    const modules=[];
    const paths=[...streetModules.map(file=>[file,file]),['player.css','player.css'],
      ['offline.mjs','scene.mjs'],['../portable-data.mjs','portable-data.mjs']];
    const version=await stageThreeFiles(scratch,paths.map(([file,path])=>[new URL(file,import.meta.url),path]),modules);
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Lantern Lane</title><link rel="stylesheet" href="./player.css"></head>
      <body class="ll-alone"><main><h1></h1>${playerPage(true)}</main></body></html>`;
    await writeFile(join(scratch,'index.html'),html);
    await writeFile(join(scratch,'lane.json'),JSON.stringify(config));
    const output=await portableWorld({directory:scratch,scratch,files:['lane.json'],modules});
    return await builds.snapshot(output,build=>accept({...build,provenance:{source:'street',engine:'three',version,offlineHtml:true}}));
  } finally {await rm(scratch,{recursive:true,force:true,maxRetries:3});}
}
