import {parentPort,workerData} from 'node:worker_threads';
import {deflateSync} from 'node:zlib';
import {rasterAction} from '../cels/game-raster.mjs';

try{
  const {rgba,...timing}=rasterAction(workerData);
  parentPort.postMessage({...timing,pixels:deflateSync(rgba).toString('base64')});
}catch(error){
  parentPort.postMessage({issue:error.message});
}
