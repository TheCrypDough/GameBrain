import {parentPort,workerData,isMarkedAsUntransferable} from 'node:worker_threads';
import {filmExchange} from './film-exchange.mjs';

const exchange=await filmExchange(Buffer.from(workerData.page),workerData.branch);
const handles=new Set(Object.values(exchange.files).map(file=>file.buffer));
parentPort.postMessage(exchange,[...handles].filter(handle=>!isMarkedAsUntransferable(handle)));
