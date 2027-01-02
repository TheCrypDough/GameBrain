// No project data, user code or network. Build once from installed modules
// in a worker so that Studio can keep handling other requests.
import {parentPort,workerData} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {posix} from 'node:path';
import {rigModules} from './rig-modules.mjs';
import {stageLibraries} from './stage-libraries.mjs';
import {rollup} from '@rollup/wasm-node';

const three=new URL(import.meta.resolve('three'));
const modules=new Map([
  ['workspace/study-pair.mjs',new URL('../workspace/study-pair.mjs',import.meta.url)],
  ...['sheets','draw','settings','art-model','drawing-notes','art-desk','shot-review','registration','editor','offline'].map(name=>
    ['exposure/'+name+'.mjs',new URL('../exposure/'+name+'.mjs',import.meta.url)]),
  ...['sequence','file','pictures'].map(name=>['light-table/'+name+'.mjs',new URL('../light-table/'+name+'.mjs',import.meta.url)]),
  ...['boot','play','scene','boards','journeys','cuts'].map(name=>
    ['rule-lab/'+name+'.mjs',new URL('../rule-lab/'+name+'.mjs',import.meta.url)]),
  ...['choice','model','plates','frame','image','offline','play'].map(name=>
    ['multiplane/'+name+'.mjs',new URL('../multiplane/'+name+'.mjs',import.meta.url)]),
  ...['model','paint','places','study','offline'].map(name=>['cels/'+name+'.mjs',new URL('../cels/'+name+'.mjs',import.meta.url)]),
  ...['offline','trip','ride-desk','ride-reel','replay-desk','edit-angles','rally','skimmer','trip-controls','opening-player','shots','meeting','partner','escort','stride','traveller','traversal','compass','plan','scene','grid','mesh','light','surfaces','canopy']
    .map(name=>['landscape/'+name+'.mjs',new URL('../landscape/'+name+'.mjs',import.meta.url)]),
  ['environment/sampler.mjs',new URL('../environment-sampler.mjs',import.meta.url)],
  ['environment-plants.mjs',new URL('../environment-plants.mjs',import.meta.url)],
  ['story-lab/rehearsal.mjs',new URL('../story-lab/rehearsal.mjs',import.meta.url)],
  ...['offline','track','rules','atlas','play','interlude','replies','portrait','roads','journey','terrain','scene','costume','arrival'].map(name=>
    ['quest/'+name+'.mjs',new URL('../quest/'+name+'.mjs',import.meta.url)]),
  ...['offline','track','play','walk','map','scene'].map(name=>
    ['voxel/'+name+'.mjs',new URL('../voxel/'+name+'.mjs',import.meta.url)]),
  ...['volume','palette','surface'].map(name=>
    ['blocks/'+name+'.mjs',new URL('../blocks/'+name+'.mjs',import.meta.url)]),
  ...['offline','track','rules','home','scene','play','residents'].map(name=>
    ['life/'+name+'.mjs',new URL('../life/'+name+'.mjs',import.meta.url)]),
  ...['offline','track','physics','art','palette','play','scene','input','architecture','guide'].map(name=>
    ['range/'+name+'.mjs',new URL('../range/'+name+'.mjs',import.meta.url)]),
  ...['offline','play','art','track','physics','crossing'].map(name=>
    ['patrol/'+name+'.mjs',new URL('../patrol/'+name+'.mjs',import.meta.url)]),
  ...['offline','play','play-loop','film','cue-player','hint-player','watch','crossing','tile-grid','art','track','physics','player-drawing'].map(name=>
    ['levels/'+name+'.mjs',new URL('../levels/'+name+'.mjs',import.meta.url)]),
  ...['offline','play','paint','player','rival','rules','sounds','live-sound'].map(name=>
    ['encounter/'+name+'.mjs',new URL('../encounter/'+name+'.mjs',import.meta.url)]),
  ...['branch-rules','inside-offline','inside-player','inside-story','inside-voice','inside-rules','inside-talk','inside-frame','stage-frame','stage-blocking','stage-acting','stage','stage-optics','stage-focus','stage-site','stage-ground','stage-landscape','stage-set','stage-dressing','stage-floor','stage-furniture','stage-material','stage-style','speech-shapes','stage-voice','stage-cues','signals','stage-photo','stage-model','shot']
    .map(name=>['figure/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ['look/profiles.mjs',new URL('../look/profiles.mjs',import.meta.url)],
  ...['game-client','game-scene','game-motion','game-visit','conversation','game-garden','garden-layout',...rigModules]
    .map(name=>['figure/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ...['look','model'].map(name=>['cast/'+name+'.mjs',new URL('../cast/'+name+'.mjs',import.meta.url)]),
  ...['three.module.js','three.core.js'].map(file=>['cast/'+file,new URL(file,three)])
]);
const job=await rollup({
  input:({cel:'cels/offline.mjs',timing:'exposure/offline.mjs',challenge:'rule-lab/boot.mjs',multiplane:'multiplane/offline.mjs',landscape:'landscape/offline.mjs',inside:'figure/inside-offline.mjs',quest:'quest/offline.mjs',voxel:'voxel/offline.mjs',life:'life/offline.mjs',shooter:'range/offline.mjs',stealth:'patrol/offline.mjs',levels:'levels/offline.mjs',
    encounter:'encounter/offline.mjs',movement:'figure/game-client.mjs'})[workerData.game],
  plugins:[{
    name:'movement-player',
    resolveId(id,parent){
      if(workerData.game==='inside'&&stageLibraries.has(id))return id;
      if(workerData.game==='inside'&&id==='/cast/three.module.js')return id.slice(1);
      const file=parent?posix.join(posix.dirname(parent),id):id;
      if(!modules.has(file))throw new Error('Unknown player dependency.');
      return file;
    },
    async load(id){
      const text=stageLibraries.has(id)?stageLibraries.get(id).toString('utf8'):await readFile(modules.get(id),'utf8');
      return text.replace(/\r\n?/gu,'\n');
    }
  }]
});
try{
  const {output}=await job.generate({format:'es',inlineDynamicImports:true,compact:true});
  if(output.length!==1||output[0].type!=='chunk'||output[0].imports.length||output[0].dynamicImports.length){
    throw new Error('The game controller requires other files.');
  }
  const license=await readFile(new URL('../LICENSE',three),'utf8');
  const code=((['levels','stealth','multiplane','timing','challenge'].includes(workerData.game)?'':'/* Three.js\n'+license+' */\n')+output[0].code).replace(/\r\n?/gu,'\n').replace(/<\/script/giu,'<\\/script');
  parentPort.postMessage(code);
}finally{await job.close();}
