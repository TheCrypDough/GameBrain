import {parentPort,workerData,isMarkedAsUntransferable} from 'node:worker_threads';
import {filmExchange,performanceExchange} from './film-exchange.mjs';

const exchange=workerData.packet?await performanceExchange(workerData.packet):
  await filmExchange(Buffer.from(workerData.page),workerData.branch);
const handles=new Set(Object.values(exchange.files).map(file=>file.buffer));
parentPort.postMessage(exchange,[...handles].filter(handle=>!isMarkedAsUntransferable(handle)));
