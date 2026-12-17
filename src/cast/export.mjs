import { parentPort, workerData } from 'node:worker_threads';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { makeCharacter, performance } from './model.mjs';

// Three reads two in-memory Blobs via the browser FileReader API. This
// adapter lives only in this export worker. No paths or image inputs.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => {
      this.result = result;
      this.onloadend();
    });
  }
};
function portrait() {
  const rig = makeCharacter(T, workerData.look);
  return { scene: rig.base, clip: performance(T, rig, workerData.pose, workerData.voice) };
}
const { scene, clip } = workerData.shots
  ? (await import('./blocking-take.mjs')).blockingTake(workerData.shots)
  : portrait();
const exported = await new GLTFExporter().parseAsync(scene, {
  binary: true, animations: [clip], trs: true, onlyVisible: true
});
parentPort.postMessage(exported, [exported]);
