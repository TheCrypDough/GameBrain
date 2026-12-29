import {parentPort,workerData} from 'node:worker_threads';
import {deflateSync} from 'node:zlib';
import {rasterAction} from '../cels/game-raster.mjs';
import {photograph} from '../light-table/player.mjs';

try{
  const {rgba,...timing}=workerData.preparedTake?await photograph(workerData):rasterAction(workerData);
  parentPort.postMessage({...timing,pixels:deflateSync(rgba).toString('base64')});
}catch(error){
  parentPort.postMessage({issue:error.message});
}
