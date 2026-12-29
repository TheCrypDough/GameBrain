// Generated geometry only. This worker has no model upload, paths, user
// scripts, browser session, project identifiers or external texture URLs.
import {parentPort,workerData} from 'node:worker_threads';
import {registerHooks} from 'node:module';
import {landSettings} from './plan.mjs';
import {createGrid,landscapePlants} from './grid.mjs';

const packages=new Map([
  ['../cast/three.module.js',import.meta.resolve('three')],
  ['../cast/GLTFExporter.js',import.meta.resolve('three/addons/exporters/GLTFExporter.js')],
  ['../cast/fflate.module.js',import.meta.resolve('three/addons/libs/fflate.module.js')],
  ['../environment/sampler.mjs',new URL('../environment-sampler.mjs',import.meta.url).href]
]);
registerHooks({resolve(name,context,next){
  return packages.has(name)?{shortCircuit:true,url:packages.get(name)}:next(name,context);
}});
const {sceneFile}=await import('./model.mjs');
const {blenderSheet}=await import('./kit.mjs');

// Limit the browser Blob adapter to the worker, as in cast/export.mjs.
globalThis.FileReader??=class {
  readAsArrayBuffer(blob){
    blob.arrayBuffer().then(result=>{this.result=result;this.onloadend();});
  }
};
const plan=landSettings(workerData.land),grid=createGrid(plan);
const plants=workerData.mode==='bare'?[]:landscapePlants(grid,plan);
const source={...workerData,plan,grid,plants};
const model=await sceneFile(source);
const {sheet}=blenderSheet(source);
parentPort.postMessage({model,sheet},[model]);
