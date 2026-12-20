import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {stageThreeFiles} from '../environment-three.mjs';
import {portableWorld} from '../portable-world.mjs';
import {deck} from './page.mjs';

export const playerModules=['rules.mjs','view.mjs','stage.mjs','models.mjs','chart.mjs','sound.mjs'];

export async function packHarbor(config,webBuilds,retain){
  const scratch=await mkdtemp(join(tmpdir(),'gb-harbor-'));
  try{
    const modules=[];
    const paths=[...playerModules.map(file=>[file,file]),['player.css','player.css'],
      ['offline.mjs','scene.mjs'],['../portable-data.mjs','portable-data.mjs']];
    const version=await stageThreeFiles(scratch,paths.map(([name,path])=>[new URL(name,import.meta.url),path]),modules);
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>The sunken observatory · Solo</title><link rel="stylesheet" href="./player.css"></head>
      <body class="hb-solo"><main class="hb"><h1 data-game-title></h1>${deck(false)}</main></body></html>`;
    await writeFile(join(scratch,'index.html'),html);
    await writeFile(join(scratch,'voyage.json'),JSON.stringify(config));
    const output=await portableWorld({directory:scratch,scratch,files:['voyage.json'],modules});
    return await webBuilds.snapshot(output,build=>retain({...build,provenance:{
      source:'harbor',engine:'three',version,offlineHtml:true
    }}));
  }finally{await rm(scratch,{recursive:true,force:true})}
}
