import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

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

export function writeGlb(scene,animations=[]){
  return new GLTFExporter().parseAsync(scene,{binary:true,animations,trs:true,onlyVisible:true});
}
