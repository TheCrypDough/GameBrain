import {readFile} from 'node:fs/promises';
import {publicScene} from '../scene.mjs';
import {offlineScene,offlinePaths,sceneSources} from '../portable.mjs';
import {pathsPlayer} from '../paths-page.mjs';
import {stage} from '../page.mjs';
import {filmCaptions,filmPlan,sequencePlan} from '../film.mjs';

const installed=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replaceAll('\r\n','\n');
const pretty=value=>JSON.stringify(value,null,2)+'\n';

// Reuse the same locked browser toolchain as Weather Signal. Never read a
// workspace package, a creator-supplied script or an arbitrary file path.
async function toolchain(){
  const fixture='../../../fixtures/three/weather-signal/';
  const pkg=JSON.parse(await installed(fixture+'package.json'));
  const lock=JSON.parse(await installed(fixture+'package-lock.json'));
  const three=new URL(import.meta.resolve('three'));
  const version=JSON.parse(await installed(new URL('../package.json',three))).version;
  if(version!==pkg.dependencies.three||version!==lock.packages['node_modules/three'].version)
    throw new Error('Check the pinned Three.js version against the rehearsal player.');
  pkg.name=lock.name=lock.packages[''].name='gamebrain-playable-scene';
  pkg.scripts={dev:'vite --host 127.0.0.1',test:'node check.mjs',build:'vite build --base ./',preview:'vite preview --host 127.0.0.1'};
  return {'project/package.json':pretty(pkg),'project/package-lock.json':pretty(lock),
    'project/public/THREE-LICENSE.txt':await installed(new URL('../LICENSE',three))};
}

export async function threeProject(take,linked){
  const documents=await toolchain();
  for(const [file,name] of sceneSources){
    const source=await installed(file);
    documents['project/runtime/'+name]=source.replaceAll("from './vendor/three.module.js'","from 'three'");
  }
  if(linked)return storyProject(linked,documents);
  const {set,...scene}=publicScene(take.scene,take.location);
  for(const file of ['main.mjs','game.mjs','check.mjs']){
    documents['project/'+file]=await installed('./three/'+file);
  }
  // Vite reads the two JSON modules as data. Play.html is a separate,
  // self-contained comparison copy, outside the working project's dist.
  return {...documents,
    'README.md':await installed('./three/README.md'),
    'Play.html':await offlineScene(take.scene,take.location),
    'Film.vtt':filmCaptions(filmPlan(take.scene)),
    'project/scene.json':pretty(scene),'project/set.json':pretty(set),
    'project/player.css':await installed('../stage.css'),
    'project/index.html':`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Playable scene</title>
  <link rel="stylesheet" href="./player.css">
</head>
<body class="sl-offline">
  <main class="sl"><h1 data-title></h1>${stage(true)}</main>
  <script type="module" src="./main.mjs"></script>
</body>
</html>
`};
}

function filmFor(takes,next){
  const [first]=takes;
  const second=takes[next[first.scene.film]];
  return filmCaptions(sequencePlan([first,second].filter(Boolean).map(t=>filmPlan(t.scene))));
}

async function storyProject({takes,next},documents){
  const data={scenes:takes.map(t=>publicScene(t.scene,t.location)),next};
  return {...documents,
    'README.md':await installed('./three/paths.md'),
    'Play.html':await offlinePaths(data),
    'Film.vtt':filmFor(takes,next),
    'project/story.json':pretty({scenes:takes.map(t=>publicScene(t.scene)),next}),
    'project/sets.json':pretty(takes.map(t=>t.location?.set??null)),
    'project/player.css':await installed('../stage.css')+'\n'+await installed('../paths.css'),
    'project/main.mjs':await installed('./three/paths-main.mjs'),
    'project/check.mjs':await installed('./three/paths-check.mjs'),
    'project/game.mjs':await installed('./three/game.mjs'),
    'project/decisions.mjs':await installed('./three/decisions.mjs'),
    'project/runtime/path-player.mjs':await installed('../path-player.mjs'),
    'project/index.html':`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Playable story</title>
  <link rel="stylesheet" href="./player.css">
</head>
<body class="sl-offline">
  <main class="sl">${pathsPlayer(data,stage)}</main>
  <script type="module" src="./main.mjs"></script>
</body>
</html>
`};
}
