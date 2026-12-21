import { parentPort,workerData } from 'node:worker_threads';
import { createStreetFiles } from './exchange.mjs';

// Only a checked Studio recipe. No file names, modules or code from the client.
parentPort.postMessage(createStreetFiles(workerData));
