import { Worker } from 'node:worker_threads';

export function renderGlb(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./export.mjs', import.meta.url), { workerData, execArgv: [] });
    const timer = setTimeout(() => { void worker.terminate(); }, 30000);
    let output;
    worker.once('message', value => { output = value; });
    worker.once('error', reject);
    worker.once('exit', status => {
      clearTimeout(timer);
      if (status || !output) reject(new Error('Studio GLB export failed.'));
      else resolve(Buffer.from(output));
    });
  });
}
