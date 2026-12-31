import {parentPort,workerData} from 'node:worker_threads';
import {gradePixels} from '../look/grade.mjs';

const {width,height,look}=workerData;
parentPort.on('message',frame=>{
  const result=gradePixels(frame,width,height,look);
  parentPort.postMessage(result,[result.buffer]);
});
