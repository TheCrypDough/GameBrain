import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { delivery } from './delivery.mjs';
import { lens } from './page.mjs';

export async function packScout(take,verified) {
  const {movie,credits}=delivery(take,verified);
  const scratch=await mkdtemp(join(tmpdir(),'gb-walk-'));
  try{
    const modules=[];
    const source=['plan','field','view','festival','map','music','player'].map(name=>[name+'.mjs',name+'.mjs']);
    source.push(['offline.mjs','scene.mjs'],['../portable-data.mjs','portable-data.mjs']);
    await stageThreeFiles(scratch,source.map(([file,path])=>[new URL(file,import.meta.url),path]),modules);
    const files=['camera.json'];
    for(const key of ['terrain','city','street']){
      const name=key+'.bin';
      files.push(name);
      await writeFile(join(scratch,name),Buffer.from(movie.geometry[key],'base64'));
      delete movie.geometry[key];
    }
    await writeFile(join(scratch,'camera.json'),JSON.stringify({movie,credits}));
    const title=movie.geometry.landmark?'Bell Hill':'A location study';
    const html=`<!doctype html>
      <html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title} · Walkable shot</title><link rel="stylesheet" href="./player.css"></head>
      <body><main class="gs-desk">
        <header class="gs-head"><h1>${title}</h1><span>GameBrain · Walkable shot</span></header>
        <div class="gs-work">${lens()}
          <section class="gs-control">
            <div class="gs-row"><strong>Camera stops</strong><span data-active></span></div>
            <canvas width="780" height="454" data-map role="img" aria-label="North-up map of the terrain and route"></canvas>
            <div class="gs-row gs-steps" data-marks></div>
            <p>Turn sound on and preview the route. Pause it anywhere. Choose <b>Step into this frame</b> for street level on open ground. Walk around and choose <b>Return to film</b> to resume from the same frame.</p>
            <p>Choose a stop to change your starting point. The map shows the camera path. Use the arrows or the touch controls on foot.</p>
          </section>
        </div>
        <section class="gs-more"><h2>Credits</h2><ul data-credit></ul>
          <p>Camera study and score made with GameBrain. This is a model for creative review. Check the source licenses before sharing it.</p>
        </section></main></body></html>`;
    const base=`*{box-sizing:border-box}body{background:#0e191b;color:#f3e9d3;margin:0;padding:1.1rem;font:16px/1.55 system-ui,sans-serif;}
      main{max-width:1240px;margin:auto}button,input{font:inherit;cursor:pointer}h1,h2{line-height:1.1}h2{font-size:1.08rem}
      main.gs-desk{margin:0 auto} .gs-head span{font-size:.88rem;color:#abcbbd;} .gs-work .gs-view{min-width:0}
      .gs-view .gs-timeline input{flex:1} .gs-control [data-active]{font-size:.85rem}
      @media (max-width:560px){body{padding:.65rem}.gs-head span{font-size:.75rem}}`;
    await writeFile(join(scratch,'player.css'),base+'\n'+await readFile(new URL('./scout.css',import.meta.url),'utf8'));
    await writeFile(join(scratch,'index.html'),html);
    const output=await portableWorld({directory:scratch,scratch,files,modules});
    return await readFile(join(output,'index.html'));
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:3});}
}
